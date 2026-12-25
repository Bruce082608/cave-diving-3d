// 远端潜水员的渲染；碰撞使用未平滑的快照。原点在面镜，局部 -Z 为视线，躯干独立从站姿转到泳姿。
const RemoteDivers = (() => {
  const pool = [], colors = [0xffb83e, 0x46e0cd, 0xff7150, 0x89aaff];
  const forward = new THREE.Vector3(), offset = new THREE.Vector3(), origin = new THREE.Vector3();
  const predicted = new THREE.Vector3();
  // 光束方向；看表时跟着左手上的灯转开。lampAxis 是灯在手骨坐标系里的朝向。
  const beam = new THREE.Vector3(), lampAxis = new THREE.Vector3();
  { const a=new THREE.Vector3(0,0,-1).applyEuler(handLight.userData.lightBody.rotation); lampAxis.set(a.x,a.z,-a.y); }
  const lamp = new THREE.Vector3(0, .109, -.139);
  const range = 36, angle = .16;
  let darkAdapt=0;
  // 全队只用一盏真实聚光灯照岩壁，给离自己最近、开着灯的队友；其余队友只画水中光柱。
  // 场景灯数在载入时就固定（prepare），换人不会重新编译着色器；每多一盏灯，所有岩壁像素都要多算一次。
  let sharedSpot=null, spotOwner=null;

  function suitMaterial(options) {
    const mat = patchMaterial(new THREE.MeshStandardMaterial(options), { caustic: false, shore: true });
    const water = mat.onBeforeCompile;
    // 仅在远端裁剪区使用屏幕网点渐隐，近处始终保持实体。
    mat.onBeforeCompile = shader => {
      water(shader);
      if(options.vertexColors) shadeDiver(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        if (opacity < 1.0 && opacity <= fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.00584))))) discard;
        #include <map_fragment>`).replace('#include <opaque_fragment>', `
        // 陆地背光时，天空反射勾出深色潜水衣的轮廓。
        if (vCdW.y > 0.) {
          float edge = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.);
          outgoingLight += smoothstep(0., .45, vCdW.y) * uSkyLight *
            (diffuseColor.rgb * .43 + (.012 + .084 * edge) * (.58 + .42 * normal.y));
        }
        #include <opaque_fragment>`);
    };
    ALL_PATCHED.push(mat);
    return mat;
  }

  const visibleState = s => ['shore','entering','diving','exiting','surface'].includes(s);
  const last = new THREE.Vector3();
  let prevState, stride=0, along=0, across=0, cycle=0;
  // 由发起动作的客户端量出实际位移，抵住桌沿时不会继续原地踏步。
  function advance(d,dt) {
    const ground=game.state==='shore' && prevState==='shore';
    const dx=d.pos.x-last.x, dz=d.pos.z-last.z;
    const distance=ground ? Math.hypot(dx,dz) : 0;
    const scale=distance>0 && distance<.5 ? 1/Math.max(distance,dt*1.85,.001) : 0;
    if (scale) stride+=distance*4.9;
    along=damp(along,(-dx*Math.sin(d.yaw)-dz*Math.cos(d.yaw))*scale,24,dt);
    across=damp(across,(dx*Math.cos(d.yaw)-dz*Math.sin(d.yaw))*scale,24,dt);
    cycle+=dt*(1.55+5.6*(d.kicking ? .65+.35*smooth(0,1.6,d.speed) : 0));
    last.copy(d.pos); prevState=game.state;
  }
  function motion(d,c) {
    const entering=c?.kind==='in', exiting=c?.kind==='out';
    const wet=entering ? (c.splashed?smooth(0,1.1,c.t-c.ts):0)
      : exiting ? (c.ph===0?1-smooth(0,c.riseT,c.t):0) : +(game.state==='diving');
    const jump=entering ? smooth(.15,.56,c.t)*(1-wet) : 0;
    const climb=exiting && c.ph===2;
    return {wet,jump,cycle,stride:climb?c.pt*7:stride,along:climb?1:along,across,
      ...(game.state==='diving' ? SwimStroke.motion() : {}),
      kick:!!d.kicking && !game.paused,jet:d.dpvThrust>.1 && !game.paused,still:game.paused,climb};
  }

  let pattern;
  function makeDiver() {
    const root=new THREE.Group();
    root.name='RemoteDiver';
    const material=suitMaterial({vertexColors:true,roughness:.53,metalness:.16});
    if(!pattern) pattern=buildDiverPattern(colors[0]);
    const model=buildDiverModel(material,colors[0],pattern);
    const lens=new THREE.Mesh(new THREE.SphereGeometry(.027,16,10),
      suitMaterial({color:0xa3c5cd,emissive:0xfff6e5}));
    lens.position.copy(lamp);
    lens.scale.z=.35;
    model.head.add(lens);
    const contact=new THREE.Mesh(new THREE.PlaneGeometry(.82,.63),new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`varying vec2 p;
        void main(){p=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 p;
        void main(){float shade=1.-smoothstep(.0,1.,dot(p,p)); gl_FragColor=vec4(.005,.01,.012,.48*shade);}`
    }));
    contact.rotation.x=-Math.PI/2;
    contact.position.set(0,-1.594,0);
    const cord=new THREE.Mesh(new THREE.CylinderGeometry(.007,.007,1,6),
      new THREE.MeshBasicMaterial({color:0xc49937}));
    cord.visible=false; cord.name='TeamTow';
    root.add(model.mesh,contact,cord);
    // 每位队友只记下自己的灯参数，真实灯光由 sharedSpot 按距离分配。
    const spot={position:new THREE.Vector3(),target:{position:new THREE.Vector3()},color:new THREE.Color(0xfff6e5),
      angle,penumbra:.55,distance:range,intensity:0};
    root.userData.mirror=true;     // 站在岸上的队友也映在水里
    scene.add(root);
    return {cord,root,...model,material,lens,spot,contact,id:null,slot:-1};
  }

  const half=Math.PI/2;
  const down=new THREE.Vector3(0,-1,0), dir=new THREE.Vector3();
  const inv=new THREE.Quaternion(), upper=new THREE.Quaternion(), lower=new THREE.Quaternion();
  const palm=new THREE.Quaternion(), euler=new THREE.Euler();
  // 将面镜空间的上臂、前臂、手掌方向逐级换到父骨骼空间，保留固定骨长。
  function swimArm(body,limb,phase,weight,hold,watch) {
    const {s,arm,elbow,wrist}=limb;
    SwimStroke.sample(s,phase);
    const {upperDir,backDir,angles}=SwimStroke;
    dir.copy(upperDir);
    if (hold || watch) {
      // 握灯时手腕稳定朝前，看表时将前臂横到面镜下。
      dir.set(s*.127,-.235,-.139);
      backDir.set(s*.098,-.054,.231);
      angles.set(0,0,0);
      if (watch) {
        dir.set(-.102,-.216,-.184);
        backDir.set(-.246,-.06,.04);
        angles.set(0,-.67,0);   // 手腕前压的角度与第一人称一致，双方看到的光斑落在同一处
      }
    }
    upper.setFromUnitVectors(down,dir.normalize());
    lower.setFromUnitVectors(down,backDir.normalize().negate());
    palm.setFromEuler(euler.set(angles.x,angles.y,angles.z,'YXZ'))
      .multiply(inv.setFromEuler(euler.set(half,0,hold ? 0 : s*half,'ZXY')));
    arm.quaternion.slerp(inv.copy(body.quaternion).invert().multiply(upper),weight);
    elbow.quaternion.slerp(inv.copy(upper).invert().multiply(lower),weight);
    wrist.quaternion.slerp(inv.copy(lower).invert().multiply(palm),weight);
  }
  function gripArm(body,limb,dpv) {
    const {s,arm,elbow,grip}=limb;
    offset.copy(arm.position).applyQuaternion(body.quaternion).add(body.position);
    dir.copy(grip).add(dpv.position);
    SwimStroke.solve(s,dir,offset.x,offset.y,offset.z);
    upper.setFromUnitVectors(down,SwimStroke.upperDir.normalize());
    lower.setFromUnitVectors(down,SwimStroke.backDir.negate().normalize());
    arm.quaternion.copy(body.quaternion).invert().multiply(upper);
    elbow.quaternion.copy(upper).invert().multiply(lower);
  }
  // 头露出水面的队友竖起身子踩水，脚留在水下。
  const upright=(wet,y)=>wet*smooth(-.26,.04,y);
  function pose(d,p,blend) {
    const {body,head,dpv}=d;
    const wet=d.wet, up=d.up||0;
    d.loopRig.scale.setScalar(p.ccr?1:.00001);
    d.openRig.scale.setScalar(p.ccr ? .00001 : 1);
    d.hoses.scale.setScalar(p.loopOn?1:.00001);
    const read=(key,fallback=0)=>Number.isFinite(p[key])?p[key]:fallback;
    for (const key of ['along','across','jump','stride','cycle','strokeL','strokeR','watch']) {
      const value=read(key);
      d[key]=blend===1 ? value : lerp(d[key],value,blend);
    }
    // 相位 0.99 → 0.01 是继续前划，跨过周期边界时按最短弧插值。
    const phase=clamp(read('stroke'),0,1);
    const delta=phase-d.stroke;
    d.stroke=blend===1 ? phase : (d.stroke+(delta-Math.round(delta))*blend+1)%1;
    const jump=clamp(d.jump,0,1);
    const gait=clamp(Math.hypot(d.along,d.across),0,1)*(1-wet)*(1-jump);
    const drive=p.kick ? .68+.32*smooth(0,1.6,p.speed) : .14*smooth(.1,1.1,p.speed);
    d.drive=blend===1 ? drive : lerp(d.drive,drive,blend);
    const swim=d.drive;
    const hold=p.state==='diving' && !p.dpv && (p.torch ?? p.light>0);
    d.equip(!!p.dpv,!!hold,!!p.ccr,!!p.loopOn);
    d.torch.scale.setScalar(hold || p.dpv ? 1 : .00001);
    const step=Math.sin(d.stride), breath=Math.sin(d.cycle);
    head.rotation.x=d.pitch*(1-wet+up)*.65;
    body.position.y=-.117*wet-.028*gait*Math.abs(step)-.033*jump;
    body.rotation.set(-half*(wet-.84*up)-.085*gait-.12*jump,.096*step*gait,.036*breath*swim);
    dpv.scale.setScalar(p.dpv ? 1 : .00001);
    dpv.position.set(0,-.251,-.355);
    for (const limb of d.limbs) {
      const {s,arm,elbow,wrist,hip,knee,ankle,blade,tip}=limb;
      const swing=s*step, lift=Math.max(0,s*Math.cos(d.stride))*gait;
      const kick=s*Math.sin(d.cycle), lag=s*Math.cos(d.cycle);
      // 大步跨出平台后双腿前后分开，入水后再转为髋部带动的交替打腿。
      const thigh=.39*swing*d.along+.23*lift+jump*(.22+s*.46);
      const bend=-.52*lift-jump*(.31-s*.19);
      hip.rotation.set(lerp(thigh,.115+kick*(.035+.29*swim),wet),0,
        lerp(s*.045+.25*swing*d.across,s*.095,wet));
      knee.rotation.x=lerp(bend,-.28-swim*(.16+.23*lag),wet);
      ankle.rotation.x=lerp(-thigh-bend-.23*lift,-1.38+.34*lag*swim,wet);
      // 软蹼尖相对脚踝滞后，水阻在换向时使叶片弯曲。
      blade.scale.setScalar(Math.max(.00001,smooth(.08,.72,jump+wet)));
      blade.rotation.x=.105*lag*swim;
      tip.rotation.x=.045+.28*kick*swim;
      // 岸上、入水和双手握把的基础姿势，只有空闲的手参与划水。
      const groundArm=p.climb ? 1.77+.68*swing : .13-.41*swing*d.along;
      const reach=lerp(2.08,.62,up)+.064*breath;   // 踩水时双手放在水面下
      const brace=s>0?1.16:.5;
      arm.rotation.set(lerp(lerp(groundArm,brace,jump),reach,wet),0,
        s*lerp(.16-.08*jump,.29,wet));
      elbow.rotation.set(lerp(.22+.24*lift+(s>0?1.98:1.28)*jump,
        .96,wet),s*wet*.13,-s*lerp(.09+.46*jump,.46,wet));
      wrist.rotation.set(lerp(.06,.13,wet),-s*(.3+.9*wet),-s*.06);
      const weight=clamp(s<0?d.strokeL:d.strokeR,0,1)*wet;
      limb.glove.scale.setScalar((s>0 && p.dpv) || (s<0 && (hold || p.dpv)) ? .00001 : 1);
      if(p.dpv && s>0) {
        gripArm(body,limb,dpv);
        continue;
      }
      if (s<0 && (hold || p.dpv)) swimArm(body,limb,d.stroke,wet,true,false);
      else if (weight>.001) swimArm(body,limb,d.stroke,weight,false,false);
      if (s<0 && d.watch>.001) swimArm(body,limb,d.stroke,clamp(d.watch,0,1)*wet,false,true);
    }
    if (d.slot!==p.slot) d.setColor(colors[p.slot%colors.length]);
    d.slot=p.slot;
  }
  const targetRotation = new THREE.Quaternion(), angles = new THREE.Euler();
  function draw(d, p, dt) {
    const { root, spot, lens } = d;
    const target=offset.fromArray(p.p);
    const reset = d.id !== p.id || p.at - d.lastAt > 650 || root.position.distanceToSquared(target)>2.25;
    if (reset) {
      d.id = p.id;
      d.yaw = 0;
    }
    d.lastAt = p.at;
    // 在两次网络更新之间平滑移动。同步判定仍然使用收到的原始坐标。
    const blend = reset ? 1 : 1 - Math.exp(-dt * 32);
    let aim=target;
    if (!reset && p.velocity && target.distanceToSquared(camera.position)>2.5*2.5) {
      const dtAhead=CoopMotion.lead(p.velocity,p.rtt,performance.now()-p.at);
      predicted.fromArray(p.velocity).multiplyScalar(dtAhead).add(target);
      if (dtAhead>0 && predicted.y<-.25 && WF.field(predicted.x,predicted.y,predicted.z)>.45) aim=predicted;
    }
    root.position.lerp(aim, blend);
    if (!reset && p.state==='diving' && WF.field(root.position.x,root.position.y,root.position.z)<.08) {
      root.position.copy(target);
    }
    forward.fromArray(p.f).normalize();
    const horizontal = Math.hypot(forward.x, forward.z);
    if (horizontal > .0001) d.yaw = Math.atan2(-forward.x, -forward.z);
    const wet=Number.isFinite(p.wet) ? clamp(p.wet,0,1) : +(p.state==='diving');
    d.wet=reset ? wet : lerp(d.wet,wet,blend);
    d.pitch=Math.atan2(forward.y,horizontal);
    d.up=upright(d.wet,root.position.y);
    targetRotation.setFromEuler(angles.set(d.pitch*(d.wet-d.up),d.yaw,p.roll*(d.wet-d.up),'YXZ'));
    root.quaternion.slerp(targetRotation, blend);
    forward.set(0, 0, -1).applyQuaternion(root.quaternion);
    const dist = camera.position.distanceTo(root.position);
    const fade = 1 - smooth(48, 60, dist);
    root.visible = root.matrixWorldAutoUpdate = fade > 0;      // 没人用的替身有几百根骨骼，不必每帧算
    spot.intensity = 0;
    if (!reset && d.state==='entering' && d.lastY>=0 && root.position.y<0 && dist<18) {
      bubbles.spawn(root.position.clone().setY(-.35),70,.46);
    }
    if (p.leak && p.state==='diving' && dist<18 && (d.leakTimer=(d.leakTimer||0)-dt)<=0) {
      bubbles.spawn(root.position.clone().addScaledVector(forward,-.26),5,.06);
      d.leakTimer=.85;
    }
    d.state=p.state; d.lastY=root.position.y;
    d.contact.visible=p.state==='shore' || p.state==='surface';
    pose(d,p,blend);
    d.spin=lerp(reset?0:d.spin,p.dpv && p.jet && !p.still?58:0,1-Math.exp(-dt*9));
    d.rotor.rotation.z=(d.rotor.rotation.z-d.spin*dt)%(2*Math.PI);
    DiverWash.emit(d,p,forward,dt,reset,dist);
    const tow=game.diver.tow;
    d.cord.visible=!!tow?.active && tow.id===p.id;
    if (d.cord.visible) {
      const end=root.worldToLocal(origin.set(0,-.32,.38).applyMatrix4(camera.matrixWorld));
      const belt=offset.set(0,-.18,.48);
      d.cord.position.lerpVectors(belt,end,.5);
      end.sub(belt);
      d.cord.scale.y=end.length();
      d.cord.quaternion.setFromUnitVectors(d.cord.up,end.normalize());
    }
    if (!root.visible) return;
    d.material.opacity = lens.material.opacity = fade;
    const dpv=p.lampKind==='dpv' || (!p.lampKind && p.dpv), backup=p.lampKind==='backup';
    const power=clamp(p.light,0,1)*(dpv?DPV_I:PRIMARY_I)*fade*(1-.8*U.uFlood.value);
    lens.visible=false;
    if (power<=0 || p.state!=='diving') return;
    beam.copy(forward);
    if (d.torch.scale.x>.5) {
      if (d.watch>.001) beam.lerp(dir.copy(lampAxis).applyQuaternion(d.torch.getWorldQuaternion(inv)),smooth(0,.62,d.watch)).normalize();
      const ll = handLight.userData.lensLocal;
      d.torch.localToWorld(ll ? origin.set(ll.x, ll.z, -ll.y) : origin.set(0,-.153,-.067));
    }
    else origin.copy(lamp).applyQuaternion(root.quaternion).add(root.position);
    lens.position.copy(origin).sub(root.position).applyQuaternion(inv.copy(root.quaternion).invert());
    if (WF.field(origin.x, origin.y, origin.z) < .04) return;
    const hit=traceField(origin,beam,backup?21:range);
    spot.angle=dpv ? .175 : backup ? .12 : angle;
    spot.penumbra=backup ? .4 : .55;
    if (dpv) spot.color.setRGB(.95,.99,1);
    else if (backup) spot.color.setRGB(1,.88,.7);
    else spot.color.setRGB(1,.96,.9);
    lens.visible=true;
    lens.material.emissive.copy(spot.color);
    lens.material.emissiveIntensity=power*.085;
    spot.position.copy(origin);
    spot.target.position.copy(origin).add(beam);
    spot.distance=Math.min(backup?21:range,hit*1.36+.45);
    spot.intensity=power*smooth(.08,.54,hit)*Math.exp(-U.uTurb.value*hit);
    if (hit>.1 && U.uPeerCount.value<3) {
      const i=U.uPeerCount.value++;
      U.uPeerLamp.value[i].set(origin.x,origin.y,origin.z,hit);
      U.uPeerAxis.value[i].set(beam.x,beam.y,beam.z,Math.tan(spot.angle)*1.24);
      const c=spot.color;
      U.uPeerRGB.value[i].set(c.r,c.g,c.b).multiplyScalar(power*(1.25+darkAdapt*1.4));
    }
  }

  // 灯数决定整个场景的着色器变体。载入合作洞穴时固定灯数，并让预热帧实际画到
  // 带骨骼和顶点色的潜水服、灯镜，避免首位队友入水时重新编译。
  function prepare(count) {
    DiverWash.prepare();
    while (pool.length < count) pool.push(makeDiver());
    if (count > 0 && !sharedSpot) {
      sharedSpot=new THREE.SpotLight(0xfff6e5,0,range,angle,.55,1.7);
      scene.add(sharedSpot, sharedSpot.target);
    }
    for (const d of pool) {
      d.pitch=0; d.wet=1;
      pose(d, {slot:0, speed:0, dpv:true}, 1);
      d.root.position.set(0, 0, -4).applyQuaternion(camera.quaternion).add(camera.position);
      d.root.quaternion.copy(camera.quaternion);
      d.root.visible = d.root.matrixWorldAutoUpdate = true;
    }
  }

  function update(dt, peers) {
    U.uPeerCount.value=0;
    const target=game.state==='diving' && game.diver.activeLightKind==='off' ?
      (1-smooth(.001,.08,U.uCamDay.value))*(1-U.uFlood.value) : 0;
    darkAdapt=damp(darkAdapt,target,target>darkAdapt?1.6:6,dt);
    for (const d of pool) {
      if (d.id !== null && peers.some(p => p.id === d.id)) continue;
      d.id = null;
      d.root.visible = d.root.matrixWorldAutoUpdate = false;
      d.spot.intensity = 0;
    }
    for (const p of peers) {
      const d = pool.find(a => a.id === p.id) || pool.find(a => a.id === null);
      if (d) draw(d, p, dt);
    }
    assignSpot();
    DiverWash.update(dt);
  }

  // 现任持灯者只有在别人近出四分之一以上时才让出，避免两人距离相近时灯光来回跳。
  function assignSpot() {
    if (!sharedSpot) return;
    let best=null, bestD=Infinity, ownerD=Infinity;
    for (const d of pool) {
      if (d.id===null || !d.root.visible || d.spot.intensity<=0) continue;
      const dist=d.spot.position.distanceTo(camera.position);
      if (d===spotOwner) ownerD=dist;
      if (dist<bestD) { bestD=dist; best=d; }
    }
    if (spotOwner && ownerD<Infinity && bestD>ownerD*.75) best=spotOwner;
    spotOwner=best;
    if (!best) { sharedSpot.intensity=0; return; }
    const s=best.spot;
    sharedSpot.position.copy(s.position);
    sharedSpot.target.position.copy(s.target.position);
    sharedSpot.color.copy(s.color);
    sharedSpot.angle=s.angle; sharedSpot.penumbra=s.penumbra;
    sharedSpot.distance=s.distance; sharedSpot.intensity=s.intensity;
  }

  function clear() {
    if (sharedSpot) { scene.remove(sharedSpot, sharedSpot.target); sharedSpot.dispose(); sharedSpot=null; }
    spotOwner=null;
    for (const d of pool) {
      scene.remove(d.root);
      d.mesh.skeleton.dispose();
      d.mesh.geometry.dispose();
      d.cord.geometry.dispose(); d.cord.material.dispose();
      d.contact.geometry.dispose();
      d.contact.material.dispose();
      for (const mat of [d.material, d.lens.material]) {
        const index = ALL_PATCHED.indexOf(mat);
        if (index >= 0) ALL_PATCHED.splice(index, 1);
        mat.dispose();
      }
      d.lens.geometry.dispose();
    }
    pattern=null;
    pool.length = U.uPeerCount.value = 0; darkAdapt=0;
    DiverWash.clear();
  }

  // 平滑后的显示位置，头顶名牌跟着它走
  const at = id => { const d = pool.find(a => a.id === id); return d?.root.visible ? d.root.position : null; };
  // 模型的骨骼，供接在人身上的东西（共用气源的软管）取位置
  const rig = id => { const d = pool.find(a => a.id === id); return d?.root.visible ? d : null; };
  return { prepare, update, clear, visibleState, motion, advance, pose, at, rig };
})();
