// 远端潜水员仅参与渲染。原点在面镜，局部 -Z 为视线，躯干独立从站姿转到泳姿。
const RemoteDivers = (() => {
  const pool = [], colors = [0xffb83e, 0x46e0cd, 0xff7150, 0x89aaff];
  const forward = new THREE.Vector3(), offset = new THREE.Vector3(), origin = new THREE.Vector3();
  const lamp = new THREE.Vector3(0, .109, -.139);
  const range = 24, angle = .16;

  function suitMaterial(options) {
    const mat = patchMaterial(new THREE.MeshStandardMaterial(options), { caustic: false });
    const water = mat.onBeforeCompile;
    // 整套装备使用同一屏幕网点渐隐，保留不透明深度，防止看到背面和重叠零件。
    mat.onBeforeCompile = shader => {
      water(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        float coverage = opacity * smoothstep(.13, .48, distance(cameraPosition, vCdW));
        if (coverage < 1.0 && coverage <= fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.00584))))) discard;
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

  function makeBeam() {
    // 锥壳只画迎光的一层，轮廓按视线夹角软化；实际岩面照明由 SpotLight 负责。
    const geo = new THREE.CylinderGeometry(.025, .025 + Math.tan(angle), 1, 24, 1, true);
    geo.translate(0, -.5, 0).rotateX(Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { power: { value: 0 }, reach: { value: 1 }, uAbsorb: U.uAbsorb,
        uTurb: U.uTurb, uScat: U.uScat, uSiltScat: U.uSiltScat, uBeamLoss: U.uBeamLoss },
      vertexShader: `
        varying vec3 vPos, vNormalEye;
        varying float vT;
        uniform float reach;
        void main() {
          vT = -position.z;
          vec3 p = position;
          p.xy *= (.025 + vT * .16138 * reach) / (.025 + vT * .16138);
          p.z *= reach;
          vPos = (modelViewMatrix * vec4(p, 1.)).xyz;
          vNormalEye = normalMatrix * normal;
          gl_Position = projectionMatrix * vec4(vPos, 1.);
        }`,
      fragmentShader: `
        varying vec3 vPos, vNormalEye;
        varying float vT;
        uniform vec3 uAbsorb;
        uniform float reach, power, uScat, uTurb, uSiltScat, uBeamLoss;
        void main() {
          float d = length(vPos), z = vT * reach;
          float edge = smoothstep(0., .82, dot(normalize(vNormalEye), -normalize(vPos)));
          float fade = smoothstep(.18,.7,d) * (1. - smoothstep(.68,1.,vT));
          vec3 trans = exp(-(uAbsorb + uTurb) * (z + d) - uBeamLoss * max(0.,z-2.));
          float scatter = power * (uScat + .65*uSiltScat) * .12 / (.45 + z);
          gl_FragColor = vec4(vec3(1.,.96,.9) * trans * scatter * edge * fade, 1.);
        }`
    });
    const beam = new THREE.Mesh(geo, mat);
    beam.position.copy(lamp);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -range / 2), range * .54);
    return beam;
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
      kick:!!d.kicking && !game.paused,jet:d.dpvThrust>.1 && !game.paused,still:game.paused,climb};
  }

  function makeDiver() {
    const root=new THREE.Group();
    root.name='RemoteDiver';
    const material=suitMaterial({vertexColors:true,roughness:.53,metalness:.16});
    const model=buildDiverModel(material,colors[0]);
    const lens=new THREE.Mesh(new THREE.SphereGeometry(.027,16,10),
      suitMaterial({color:0xa3c5cd,emissive:0xfff6e5}));
    lens.position.copy(lamp);
    lens.scale.z=.35;
    const beam=makeBeam();
    model.head.add(lens,beam);
    const contact=new THREE.Mesh(new THREE.PlaneGeometry(.82,.63),new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`varying vec2 p;
        void main(){p=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 p;
        void main(){float shade=1.-smoothstep(.0,1.,dot(p,p)); gl_FragColor=vec4(.005,.01,.012,.48*shade);}`
    }));
    contact.rotation.x=-Math.PI/2;
    contact.position.set(0,-1.594,0);
    root.add(model.mesh,contact);
    const spot=new THREE.SpotLight(0xfff6e5,0,range,angle,.55,1.7);
    scene.add(root, spot, spot.target);
    return {root,...model,material,lens,beam,spot,contact,id:null,slot:-1};
  }

  const half=Math.PI/2;
  function pose(d,p,blend) {
    const {body,head,dpv}=d;
    const wet=d.wet;
    const read=(key,fallback=0)=>Number.isFinite(p[key])?p[key]:fallback;
    for (const key of ['along','across','jump','stride','cycle']) {
      const value=read(key);
      d[key]=blend===1 ? value : lerp(d[key],value,blend);
    }
    const jump=clamp(d.jump,0,1);
    const gait=clamp(Math.hypot(d.along,d.across),0,1)*(1-wet)*(1-jump);
    const drive=p.kick ? .68+.32*smooth(0,1.6,p.speed) : .14*smooth(.1,1.1,p.speed);
    d.drive=blend===1 ? drive : lerp(d.drive,drive,blend);
    const swim=d.drive, paddle=p.dpv?0:swim;
    const step=Math.sin(d.stride), breath=Math.sin(d.cycle);
    head.rotation.x=d.pitch*(1-wet)*.65;
    body.position.y=-.117*wet-.028*gait*Math.abs(step)-.033*jump;
    body.rotation.set(-half*wet-.085*gait-.12*jump,.096*step*gait,.036*breath*swim);
    dpv.scale.setScalar(p.dpv ? 1 : .00001);
    dpv.position.set(0,-.33,-.39);
    for (const {s,arm,elbow,wrist,hip,knee,ankle,blade,tip} of d.limbs) {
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
      // 握持推进器时双腕落在握把上，正常游动时前伸、外划、屈肘收回。
      const pull=Math.sin(d.cycle*.5+s*.42), sweep=Math.cos(d.cycle*.5+s*.42);
      const groundArm=p.climb ? 1.77+.68*swing : .13-.41*swing*d.along;
      const reach=p.dpv ? 2.29 : 2.08+paddle*(.15+.51*pull)+.064*breath;
      const brace=s>0?1.16:.5;
      arm.rotation.set(lerp(lerp(groundArm,brace,jump),reach,wet),0,
        s*lerp(.16-.08*jump,p.dpv ? .07:.29+.28*paddle*(1+sweep),wet));
      elbow.rotation.set(lerp(.22+.24*lift+(s>0?1.98:1.28)*jump,
        p.dpv ? .87:.96-.33*paddle*pull,wet),s*wet*.13,
        -s*lerp(.09+.46*jump,p.dpv ? .17:.46+.25*paddle*sweep,wet));
      wrist.rotation.set(lerp(.06,p.dpv?-.05:.13-.36*paddle*sweep,wet),
        -s*(.3+.9*wet),-s*(.06+.23*paddle*wet));
    }
    if (d.slot!==p.slot) d.setColor(colors[p.slot]);
    d.slot=p.slot;
  }
  const targetRotation = new THREE.Quaternion(), angles = new THREE.Euler();
  function draw(d, p, dt) {
    const { root, spot, beam, lens } = d;
    const target=offset.fromArray(p.p);
    const reset = d.id !== p.id || p.at - d.lastAt > 650 || root.position.distanceToSquared(target)>2.25;
    if (reset) {
      d.id = p.id;
      d.yaw = 0;
    }
    d.lastAt = p.at;
    // 在两次网络更新之间平滑移动。同步判定仍然使用收到的原始坐标。
    const blend = reset ? 1 : 1 - Math.exp(-dt * 22);
    root.position.lerp(target, blend);
    if (!reset && p.state==='diving' && WF.field(root.position.x,root.position.y,root.position.z)<.08) {
      root.position.copy(target);
    }
    forward.fromArray(p.f).normalize();
    const horizontal = Math.hypot(forward.x, forward.z);
    if (horizontal > .0001) d.yaw = Math.atan2(-forward.x, -forward.z);
    const wet=Number.isFinite(p.wet) ? clamp(p.wet,0,1) : +(p.state==='diving');
    d.wet=reset ? wet : lerp(d.wet,wet,blend);
    d.pitch=Math.atan2(forward.y,horizontal);
    targetRotation.setFromEuler(angles.set(d.pitch*d.wet,d.yaw,p.roll*d.wet,'YXZ'));
    root.quaternion.slerp(targetRotation, blend);
    forward.set(0, 0, -1).applyQuaternion(root.quaternion);
    // 相机可能从背后穿过蛙鞋，需按整条身体轴线而非只按头部测距。
    offset.subVectors(camera.position, root.position);
    const dist = offset.length();
    const axis=origin.set(0,-Math.cos(half*d.wet),Math.sin(half*d.wet)).applyQuaternion(root.quaternion);
    offset.addScaledVector(axis,-clamp(offset.dot(axis),p.dpv ? -.62 : -.14,1.6+.45*d.wet));
    const fade = smooth(.26, .72, offset.length()) * (1 - smooth(48, 60, dist));
    root.visible = fade > 0;
    spot.intensity = 0;
    if (!reset && d.state==='entering' && d.lastY>=0 && root.position.y<0 && dist<18) {
      bubbles.spawn(root.position.clone().setY(-.35),70,.46);
    }
    d.state=p.state; d.lastY=root.position.y;
    d.contact.visible=p.state==='shore' || p.state==='surface';
    pose(d,p,blend);
    DiverWash.emit(d,p,forward,dt,reset,dist);
    if (!root.visible) return;
    d.material.opacity = lens.material.opacity = fade;
    const power = p.light * (p.dpv ? DPV_I : PRIMARY_I) * .68 * (1 - .8 * U.uFlood.value);
    lens.material.emissiveIntensity = power * .12;
    beam.visible = false;
    if (power <= 0) return;
    origin.copy(lamp).applyQuaternion(root.quaternion).add(root.position);
    if (WF.field(origin.x, origin.y, origin.z) < .04) return;
    const hit = traceField(origin, forward, range);
    spot.position.copy(origin);
    spot.target.position.copy(origin).add(forward);
    // 给光斑留出平滑衰减的余量，光束本身止于第一处岩壁。
    spot.distance = Math.min(range, hit * 1.45 + .5);
    spot.intensity = power * fade * smooth(.08, .54, hit) * Math.exp(-U.uTurb.value * hit);
    beam.visible = hit > .1;
    beam.material.uniforms.reach.value = hit;
    beam.material.uniforms.power.value = power * fade;
  }

  // 灯数决定整个场景的着色器变体。载入合作洞穴时固定灯数，并让预热帧实际画到
  // 带骨骼和顶点色的潜水服、灯镜和光束，避免首位队友入水时重新编译。
  function prepare(count) {
    DiverWash.prepare();
    while (pool.length < count) pool.push(makeDiver());
    for (const d of pool) {
      d.pitch=0; d.wet=1;
      pose(d, {slot:0, speed:0, dpv:true}, 1);
      d.root.position.set(0, 0, -4).applyQuaternion(camera.quaternion).add(camera.position);
      d.root.quaternion.copy(camera.quaternion);
      d.root.visible = d.beam.visible = true;
    }
  }

  function update(dt, peers) {
    for (const d of pool) {
      if (d.id !== null && peers.some(p => p.id === d.id)) continue;
      d.id = null;
      d.root.visible = false;
      d.spot.intensity = 0;
    }
    for (const p of peers) {
      const d = pool.find(a => a.id === p.id) || pool.find(a => a.id === null);
      if (d) draw(d, p, dt);
    }
    DiverWash.update(dt);
  }

  function clear() {
    for (const d of pool) {
      scene.remove(d.root, d.spot, d.spot.target);
      d.mesh.skeleton.dispose();
      d.mesh.geometry.dispose();
      d.contact.geometry.dispose();
      d.contact.material.dispose();
      for (const mat of [d.material, d.lens.material]) {
        const index = ALL_PATCHED.indexOf(mat);
        if (index >= 0) ALL_PATCHED.splice(index, 1);
        mat.dispose();
      }
      d.lens.geometry.dispose();
      d.beam.geometry.dispose();
      d.beam.material.dispose();
      d.spot.dispose();
    }
    pool.length = 0;
    DiverWash.clear();
  }

  return { prepare, update, clear, visibleState, motion, advance };
})();
