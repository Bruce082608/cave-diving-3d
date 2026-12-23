// 百米层的独立模型。沿用世界种子，在地形完成后布置，不影响洞网、引导绳和存档编号。
// 萤石为削角立方体，六个主晶面、十二条解理斜面和八个三角形角面。
function fluoriteGeometry() {
  const points = [], indices = [];
  const face = vertices => {
    const start = points.length/3;
    for (const p of vertices) points.push(...p);
    const [a,b,c] = vertices.map(p=>new THREE.Vector3(...p));
    const outward = b.sub(a).cross(c.sub(a)).dot(a) > 0;
    for (let j=2; j<vertices.length; j++) {
      const i = start+j;
      indices.push(start, outward ? i-1 : i, outward ? i : i-1);
    }
  };
  const k = .91;
  for (let axis=0; axis<3; axis++) {
    const xyz = (a,b,c) => axis === 0 ? [a,b,c] : axis === 1 ? [c,a,b] : [b,c,a];
    for (const s of [-1,1]) {
      face([xyz(s,k,k),xyz(s,-k,k),xyz(s,-k,-k),xyz(s,k,-k)]);
      for (const t of [-1,1]) {
        face([xyz(s,t*k,k),xyz(s*k,t,k),xyz(s*k,t,-k),xyz(s,t*k,-k)]);
        if (!axis) for (const u of [-1,1])
          face([[s,t*k,u*k],[s*k,t,u*k],[s*k,t*k,u]]);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function deepMaterial(fish,cat=false) {
  const mat=waterShader({
    side:fish?THREE.DoubleSide:THREE.FrontSide,
    vertexShader:`
      varying vec3 vW,vN,vP,vColor;
      varying float vSkin;
      ${fish ? 'attribute vec3 aTint; attribute float aSkin,aJaw,aFlex;' : ''}
      void main(){
        vec3 p=position;
        vec3 norm=normal;
        ${fish ? `
          float t=instanceColor.r;
          float beat=instanceColor.b;
          p.y-=aJaw*(.008*sin(t*.54)+.097*instanceColor.g);
          float tail=smoothstep(-.26,1.26,-p.x);
          float phase=t+p.x*5.1;
          float amp=.155+.12*beat;
          p.z+=sin(phase)*tail*amp;
          norm.x-=norm.z*cos(phase)*tail*amp*5.1;
          p.y+=.018*sin(phase*.65)*tail;
          p.z+=abs(aFlex)*.051*sin(phase*.7)-aFlex*.2*beat;
          p.y+=abs(aFlex)*.044*cos(phase*.64);
          vSkin=aSkin;
          vColor=aTint;` : `
          vSkin=1.0;
          vColor=instanceColor;`}
        vP=position;
        vW=(instanceMatrix*vec4(p,1.)).xyz;
        vN=normalize(mat3(instanceMatrix)*norm);
        gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
      }`,
    fragmentShader:`
      varying vec3 vW,vN,vP,vColor;
      varying float vSkin;
      void main(){
        vec3 n=normalize(vN);
        vec3 eye=cameraPosition-vW;
        float range=length(eye);
        vec3 v=eye/max(range,.001);
        if(dot(n,v)<0.) n=-n;
        vec3 ray=vW-uLPos;
        float d=max(.001,length(ray));
        vec3 l=-ray/d;
        float cone=smoothstep(uLCone.x-.02,uLCone.y,dot(-l,uLDir));
        vec3 light=uLCol*(cone+.012)*exp(-uBeamLoss*max(0.,d-2.))/(d*d+3.);
        float spec=pow(max(0.,dot(reflect(-l,n),v)),42.);
        float rim=pow(max(0.,1.-dot(n,v)),2.);
        vec3 base=vColor;
        vec3 glow;
        ${fish ? `
          // 在鱼体局部坐标中取样，斑纹随身体摆动。
          vec2 uv=vP.xy+vP.z*vec2(.37,.69);
          float grain=cdVN(uv*255.);
          float pores=smoothstep(.78,.97,cdVN(uv*105.));
          float spots=cdVN(uv*18.+cdVN(uv*44.)*.87);
          float marble=cdVN(uv*5.3+spots);
          float pattern=${cat ? 'mix(.38,1.52,smoothstep(.32,.72,spots*.55+marble*.45))' : '(.47+.44*marble+.37*spots)'};
          base*=mix(1.,pattern*(.81+.35*grain-.39*pores),vSkin);
          // 抑制近距离光斑过曝，保留牙尖和浅色腹部的层次。
          light/=1.+.32*light;
          spec*=.34+.55*grain;
          glow=base*(.007+.022*rim)+vec3(.001,.002,.003)*rim;
        ` : `
          // 次大坐标给出与晶棱的距离，叠加色带、内部裂纹与斜面反光。
          vec3 a=abs(vP);
          float edge=max(min(a.x,a.y),min(max(a.x,a.y),a.z));
          vec2 plane=vP.xy+vP.z*vec2(.67,-.92);
          float cloud=cdVN(plane*2.6)+.22*cdVN(plane*14.);
          float fracture=abs(fract(dot(vP,vec3(1.6,2.4,-.7))+.19*cloud)-.5);
          float vein=(1.-smoothstep(.0,.028,fracture))*cloud;
          float zone=smoothstep(.43,.7,edge+.22*cloud);
          float side=.55+.45*dot(n,normalize(vec3(-.4,1.,.35)));
          float gleam=smoothstep(.885,.92,edge);
          base=mix(vColor,vec3(.18,.16,.51),.55*zone);
          base=mix(base,vec3(.78,.94,1.),.13*gleam+.23*vein);
          glow=base*(.007+.038*side+.029*vein+.038*cloud+.028*rim+.058*gleam)
            *(.41+.59*smoothstep(-1.,.6,vP.y));
        `}
        vec3 lit=base*cdFloodL(n,vW)+(base*(.15+.64*max(0.,dot(n,l)))+.07*spec)*light;
        for(int i=0;i<uGlowCount;i++) {
          vec4 g=cdGlow(i);
          vec3 delta=g.xyz-vW;
          lit+=base*cdGlowCol(i)*g.w*.3/(dot(delta,delta)+.5);
        }
        glow*=exp(-range*.045)*(1.-smoothstep(19.,33.,range))*(1.-.65*uFlood);
        gl_FragColor=vec4(cdWater(lit+glow,vW,0.),1.);
      }`
  });
  ALL_PATCHED.push(mat);
  return mat;
}

// 椭圆巡游路线在生成时检查净空。几何体在相机附近合批，鱼和晶簇分别裁剪。
class DeepLife {
  constructor(world) {
    this.clusters=[];
    this.routes=[];
    this.nearby=[];
    this.pose=new THREE.Object3D();
    this.color=new THREE.Color();
    this.time=0;
    this.callIn=2.6;
    this.source=new THREE.Vector3();
    this.right=new THREE.Vector3();
    this.nose=new THREE.Vector3();
    this.haloMatrix=new THREE.Matrix4();
    for (const n of world.nodes) {
      if (n.y > -86) continue;
      const rnd=mulberry32(world.seed ^ Math.imul(n.id+1,0x37769b));
      const hall=n.type==='hall', pit=n.type==='hiddenAbyss';
      const count=pit?21:hall?14:n.type==='chamber'?6:n.type==='abyss'?5:2;
      this.seedFluorite(n,rnd,count);
      if (hall || pit || n.type==='chamber' || n.type==='abyss' || n.earthHall)
        this.seedFish(n,rnd,pit ? 4 : hall ? 2 : 1);
    }
    this.group=new THREE.Group();
    const batch=(name,geo,mat,count)=>{
      const mesh=new THREE.InstancedMesh(geo,mat,Math.max(count,1));
      mesh.name=name;
      mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0,this.color);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.count=0;
      this.group.add(mesh);
      return mesh;
    };
    this.stones=batch('萤石晶簇',fluoriteGeometry(),deepMaterial(false),
      this.clusters.reduce((sum,c)=>sum+c.crystals.length,0));
    this.fish=batch('皱腮鲨',deepFishGeometry(false),deepMaterial(true),this.routes.length);
    this.catfish=new CatfishSchool(world);
    this.cats=batch('巨型鲶鱼',deepFishGeometry(true),deepMaterial(true,true),this.catfish.fish.length);
    // 柔光片仅覆盖晶簇周围，保留深度测试，不能隔墙看见。
    const haze=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
      uniforms:{uAbsorb:U.uAbsorb,uTurb:U.uTurb,uFlood:U.uFlood},
      vertexShader:`
        varying vec2 vUv; varying vec3 vCol;
        uniform vec3 uAbsorb;
        uniform float uTurb,uFlood;
        void main(){
          vUv=uv;
          vec4 mv=viewMatrix*instanceMatrix[3];
          float d=length(mv.xyz);
          vCol=instanceColor*exp(-(uAbsorb+uTurb+.09)*d)*(1.-smoothstep(15.,26.,d))*(1.-uFlood);
          mv.xy+=position.xy*instanceMatrix[0].x;
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader:`
        varying vec2 vUv; varying vec3 vCol;
        void main(){
          vec2 q=2.*vUv-1.;
          float r=dot(q,q);
          gl_FragColor=vec4(vCol*max(0.,exp(-5.*r)-.007),1.);
        }`
    });
    this.halos=batch('深水微光',new THREE.PlaneGeometry(),haze,this.clusters.length);
    this.halos.renderOrder=11;
    this.group.visible=false;
  }
  seedFluorite(n,rnd,count) {
    const V=THREE.Vector3, up=new V(0,1,0), normal=new V(), mat=new THREE.Matrix4();
    const pit=n.type==='hiddenAbyss', start=this.clusters.length;
    // 从洞内向外寻找首次碰到的岩面，按当地法线嵌入晶根。深渊另在岩底放置。
    for(let i=0;i<count*5 && this.clusters.length-start<count;i++) {
      const a=rnd()*6.283, r=.23+.59*rnd();
      const wall=i%3===0;
      const p=new V(n.x+Math.cos(a)*n.rx*r,pit&&!wall?n.floorY+4:n.y,n.z+Math.sin(a)*n.rz*r);
      const dir=wall?new V(Math.cos(a),rnd()-.57,Math.sin(a)).normalize():new V(0,-1,0);
      if(WF.field(p.x,p.y,p.z)<1) continue;
      let hit=false;
      for(let step=0;step<55;step++){
        p.addScaledVector(dir,.45);
        if(WF.field(p.x,p.y,p.z)<=0){hit=true;break;}
      }
      if(!hit) continue;
      for(let j=0,delta=.225;j<6;j++,delta*=.5)
        p.addScaledVector(dir,WF.field(p.x,p.y,p.z)>0?delta:-delta);
      // 交叠洞壁和分块接缝附近可能出现距离场跳变，跳过没有实际表面的位置。
      if (p.y > -85 || Math.abs(WF.field(p.x,p.y,p.z)) > .08) continue;
      normal.fromArray(WF.grad(p.x,p.y,p.z,_g3));
      if(normal.dot(dir)>-.48 || this.clusters.some(c=>c.p.distanceToSquared(p)<6)) continue;
      const scale=.75*(.63+rnd()*.47)*(n.type==='hall'||pit?1.27:1);
      if(Colliders.resolve(p.clone().addScaledVector(normal,.35),.35*scale)) continue;
      const rotation=new THREE.Quaternion().setFromUnitVectors(up,normal);
      const hue=rnd()<.66?0x3fdec9:0x9672ff;
      const crystals=[];
      const total=7+Math.floor(rnd()*6);
      for(let j=0;j<total;j++){
        const angle=j*2.4, t=Math.sqrt(j/total), spread=t*.61*scale;
        const radius=(.33-.20*t)*(.83+.38*rnd())*scale;
        const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd()*.85-.42,angle,rnd()*.88-.44));
        const center=new V(Math.cos(angle)*spread,radius*(j?.30:.85),Math.sin(angle)*spread)
          .applyQuaternion(rotation).add(p);
        mat.compose(center,q.premultiply(rotation),new V(radius,radius,radius));
        const color=new THREE.Color(hue).lerp(new THREE.Color(0x82d5ff),.42*rnd()).multiplyScalar(.47+.5*rnd());
        crystals.push({matrix:mat.clone(),color});
      }
      // 不规则的小晶粒围住主晶根，避免晶簇像悬在岩面上。
      const chips=mulberry32(9571+i*79+n.id);
      for(let j=0;j<18;j++){
        const a=chips()*6.283, r=(.38+chips()*.4)*scale;
        const h=(.045+chips()*.093)*scale;
        const offset=new V(Math.cos(a)*r,.018,Math.sin(a)*r).applyQuaternion(rotation);
        const root=p.clone().add(offset);
        if(Math.abs(WF.field(root.x,root.y,root.z))>h) continue;
        const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(chips(),a,chips()));
        mat.compose(root,q.premultiply(rotation),new V(h,h,h));
        crystals.push({matrix:mat.clone(),color:new THREE.Color(hue).multiplyScalar(.12+.18*chips())});
      }
      this.clusters.push({p,crystals,scale,variant:hue===0x3fdec9?1:-1,halo:p.clone().addScaledVector(normal,.48*scale)});
    }
  }
  seedFish(n,rnd,count) {
    const pit=n.type==='hiddenAbyss', V=THREE.Vector3, start=this.routes.length;
    for(let i=0;i<count*42 && this.routes.length-start<count;i++){
      const a=6.283*rnd(), r=.53*rnd();
      const center=new V(n.x+Math.cos(a)*r*n.rx,n.y+(rnd()-.38)*n.ry*.88,n.z+Math.sin(a)*r*n.rz);
      if(pit) center.y=n.floorY+4+rnd()*8;
      const size=(1.43+rnd()*.48)*(n.earthHall ? .68 : 1);
      const rx=Math.min(8,n.rx*(.18+.19*rnd())), rz=Math.min(7,n.rz*(.17+.2*rnd()));
      const phase=6.283*rnd(), speed=(rnd()<.5?-1:1)*(.36+.22*rnd())/Math.sqrt(rx*rz);
      // 即使游到相邻路线的最近点，鱼之间也保留至少六米。
      const radius=Math.hypot(Math.max(rx,rz),.38);
      if(center.y>-86 || this.routes.some(f=>f.center.distanceTo(center)<f.radius+radius+6)) continue;
      const f={center,rx,rz,phase,size,speed,radius,callAt:-10,offset:0,beat:phase,escape:0,bitten:false};
      let clear=true;
      for(let j=0;j<48;j++){
        const p=this.position(f,j*Math.PI/24);
        if(WF.field(p.x,p.y,p.z)<1.05*size || Colliders.resolve(p,.91*size)){clear=false;break;}
      }
      if(clear) this.routes.push(f);
    }
  }
  position(f,a) {
    return this.pose.position.set(f.center.x+Math.cos(a)*f.rx,f.center.y+.38*Math.sin(2*a+f.phase),
      f.center.z+Math.sin(a)*f.rz);
  }
  react(f,dt,p,diver,dx,dy,dz) {
    const pos=this.pose.position, aim=new THREE.Vector3().subVectors(p,pos);
    const distance=aim.length();
    aim.normalize();
    if(dt>0 && diver){
      if(f.dive!==game.dives){
        f.dive=game.dives;
        f.bitten=false;
        f.escape=0;
      }
      // 只在接触时扑咬。体长放大后，贴近躯干不应在数米外触发攻击。
      const nose=this.nose.set(dx,dy,dz).normalize().multiplyScalar(.84*f.size).add(pos);
      if(!f.bitten && (distance<.86 || nose.distanceTo(p)<.82) && fishClear(pos,p,.04)){
        f.bitten=true;
        CareerDive.bite();
        // 沿远离玩家的切向游走。反转时补偿累计角度，防止位置跳变。
        if(dx*aim.x+dy*aim.y+dz*aim.z>0){
          f.offset+=2*this.time*f.speed;
          f.speed=-f.speed;
          dx=-dx; dy=-dy; dz=-dz;
        }
        f.escape=4;
        diver.gas=Math.max(0,diver.gas-12*diver.tanks[diver.active].L);
        diver.stress=Math.min(1,diver.stress+.46);
        diver.heart=Math.max(diver.heart,Math.min(185,diver.heart+43));
        game.dmg=1.55;
        audio.heartbeat(1,diver.heart);
      }
    }
    const sprint=smooth(0,1.5,f.escape), strike=smooth(3.57,3.88,f.escape);
    const turn=strike;
    const yaw=-Math.atan2(dz,dx);
    const delta=-Math.atan2(aim.z,aim.x)-yaw;
    const facing=yaw+turn*Math.atan2(Math.sin(delta),Math.cos(delta));
    const pitch=lerp(Math.atan2(dy,Math.hypot(dx,dz)),Math.asin(clamp(aim.y,-1,1)),turn);
    // 扑咬后沿已验证净空的椭圆加速离场，保持游动相位连续。
    f.offset+=dt*f.speed*(5.6*sprint*(1-strike)-.78*turn);
    f.beat+=dt*(4.3+9*sprint);
    f.escape=Math.max(0,f.escape-dt);
    const gape=smooth(3.79,3.93,f.escape);
    return {yaw:facing,pitch,dir:aim,sprint,gape,
      lunge:clamp(distance-1.15*f.size,-.36,.12*f.size)*strike};
  }
  halo(p,size,color,intensity) {
    const i=this.halos.count++, m=this.haloMatrix;
    m.makeScale(size,size,size).setPosition(p);
    this.halos.setMatrixAt(i,m);
    this.halos.setColorAt(i,this.color.copy(color).multiplyScalar(intensity));
  }
  update(dt,p,listener,diver,view) {
    const lights=U.uFluorite.value;
    for(const light of lights) light.w=0;
    this.group.visible=p.y<-3;
    if(!this.group.visible) return;
    this.catfish.update(dt,p,diver,this.cats,this.pose,this.color,view);
    if(p.y>=-45){
      this.group.visible=this.cats.count>0;
      this.stones.count=this.halos.count=this.fish.count=0;
      return;
    }
    this.time+=dt;
    const {stones,fish,pose}=this;
    stones.count=fish.count=this.halos.count=0;
    this.nearby.length=0;
    for(const c of this.clusters){
      c.distanceSq=c.p.distanceToSquared(p);
      if(c.distanceSq>40*40) continue;
      if(c.distanceSq<144) this.nearby.push(c);
      for(const crystal of c.crystals){
        stones.setMatrixAt(stones.count,crystal.matrix);
        stones.setColorAt(stones.count++,crystal.color);
      }
      this.halo(c.halo,2.8*c.scale,c.crystals[0].color,.009);
    }
    this.nearby.sort((a,b)=>a.distanceSq-b.distanceSq);
    for(let i=0;i<Math.min(lights.length,this.nearby.length);i++){
      const c=this.nearby[i];
      lights[i].set(c.halo.x,c.halo.y,c.halo.z,c.variant*(1-smooth(36,144,c.distanceSq)));
    }
    // 深水区独立计时。仅在鸣叫到期时查询远处鱼的位置，绘制仍按原距离裁剪。
    const callDue=dt>0 && listener && (this.callIn-=dt)<=0;
    let nearest=null, distanceSq=Infinity;
    for(const f of this.routes){
      const visible=f.center.distanceToSquared(p)<=48*48;
      if(!visible && !callDue) continue;
      const a=f.phase+this.time*f.speed+f.offset;
      this.position(f,a);
      if(callDue){
        const dist=pose.position.distanceToSquared(p);
        if(dist<distanceSq){
          nearest=f;
          distanceSq=dist;
          this.source.copy(pose.position);
        }
      }
      if(!visible) continue;
      const dx=-Math.sin(a)*f.rx*f.speed, dz=Math.cos(a)*f.rz*f.speed;
      const dy=.76*Math.cos(2*a+f.phase)*f.speed;
      const reaction=this.react(f,dt,p,diver,dx,dy,dz);
      pose.rotation.set(.06*Math.sin(a*3),reaction.yaw,reaction.pitch,'YZX');
      pose.position.addScaledVector(reaction.dir,reaction.lunge);
      pose.scale.setScalar(f.size);
      pose.updateMatrix();
      (f.matrix ||= new THREE.Matrix4()).copy(pose.matrix);
      if(view && view.planes.some(plane=>plane.distanceToPoint(pose.position)<-2*f.size)) continue;
      fish.setMatrixAt(fish.count,pose.matrix);
      // 录音在后半段达到峰值，按实际播放时长控制张口和收颌。
      const progress=f.callDuration ? (this.time-f.callAt)/f.callDuration : 1;
      const gape=smooth(.04,.62,progress)*(1-smooth(.85,1,progress));
      fish.setColorAt(fish.count++,this.color.setRGB(f.beat,f.escape>3.55?reaction.gape:Math.max(gape,reaction.gape),reaction.sprint));
    }
    if(callDue && nearest){
      const ray=this.source.sub(p).normalize();
      const pan=this.right.set(1,0,0).applyQuaternion(listener.quaternion).dot(ray);
      const duration=audio.lanternCall(pan,Math.sqrt(distanceSq),nearest.size);
      // 巨鱼占用声场或录音尚未就绪时，短暂等待后重试。
      this.callIn=1;
      if(duration>0){
        nearest.callDuration=duration;
        nearest.callAt=this.time;
        this.callIn=duration+3+Math.random()*4;
      }
    }
    for(const mesh of this.group.children) if(mesh.count){
      mesh.instanceMatrix.needsUpdate=true;
      mesh.instanceColor.needsUpdate=true;
    }
  }
}
