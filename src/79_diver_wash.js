// 扬沙由触底的一端决定。每个姿态包只捎带新泥团的初始状态，后续由各自的水流推进。
const DiverWash = (() => {
  const pending=[], point=new THREE.Vector3(), side=new THREE.Vector3();
  const limit=12, capacity=192;
  let mesh, cursor=0;
  const waves=[];
  const currents=[];
  function addFlows(flows,cam) {
    const now=performance.now();
    for (const [id,p] of game.coop.peers) {
      const a=p.flow;
      if (id===game.coop.room.me || p.state!=='diving' || now-p.at>300 ||
          !Array.isArray(a) || a.length!==6 || !a.every(Number.isFinite)) continue;
      const flow=currents[p.slot] ||= {p:new THREE.Vector3(),v:new THREE.Vector3(),f:new THREE.Vector3()};
      if (flow.p.fromArray(p.p).distanceToSquared(cam)>36*36) continue;
      flow.v.fromArray(a).clampLength(0,6);
      flow.f.fromArray(p.f).normalize();
      flow.kick=clamp(a[3],0,1); flow.dpv=clamp(a[4],0,1); flow.tight=clamp(a[5],0,1);
      flows.push(flow);
    }
  }
  function record(s) {
    if (pending.length>=limit) return;
    pending.push([s.x,s.y,s.z,s.vx,s.vy,s.vz,s.s,s.maxS,s.amax,s.ttl,s.turb,s.vw].map(x=>Math.round(x*100)/100));
  }
  function receive(p) {
    if (p.mud.length>limit) return;
    for (const row of p.mud) {
      if (!Array.isArray(row) || row.length!==12 || !row.every(Number.isFinite)) continue;
      const [x,y,z,vx,vy,vz,size,maxS,amax,ttl,turb,vw]=row;
      point.set(x,y,z);
      if (y>0 || point.distanceToSquared(camera.position)>36*36 || Math.hypot(x-p.p[0],y-p.p[1],z-p.p[2])>8 ||
          Math.hypot(vx,vy,vz)>4 || size<=0 || size>3 || maxS<=0 || maxS>4 || amax<=0 || amax>1.5 ||
          ttl<=0 || ttl>160 || turb<0 || turb>2 || vw<0 || vw>1.5) continue;
      silt.spawn(x,y,z,1,vx,vy,vz,0,1,{remote:true,maxS,ttl,turb,vw});
      // 覆盖 spawn 为本地粒子随机化的分量，避免二次散布。
      Object.assign(silt.p[silt.p.length-1],{x,y,z,vx,vy,vz,fx:vx,fy:vy,fz:vz,s:size,amax,ttl,remote:true});
    }
  }

  // 一次绘制所有队友的涡纹。蹼尖甩出的水在世界空间扩散，转弯时不会跟着人转向。
  function prepare() {
    if (mesh) return;
    const geo=new THREE.InstancedBufferGeometry();
    const quad=new THREE.PlaneGeometry(2,2);
    geo.setIndex(quad.index);
    geo.setAttribute('position',quad.attributes.position);
    geo.setAttribute('center',new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3));
    geo.setAttribute('wave',new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4));
    geo.instanceCount=0;
    const mat=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
      uniforms:{uAbsorb:U.uAbsorb,uTurb:U.uTurb,uCamDay:U.uCamDay,uLDir:U.uLDir,uLPos:U.uLPos,uLCol:U.uLCol},
      vertexShader:`
        attribute vec3 center;
        attribute vec4 wave;
        uniform vec3 uAbsorb,uLDir,uLCol,uLPos;
        uniform float uTurb,uCamDay;
        varying vec2 uvw;
        varying vec3 tint;
        varying float age;
        void main(){
          vec4 eye=modelViewMatrix*vec4(center,1.);
          float d=length(eye.xyz);
          vec3 ray=center-uLPos;
          float beam=smoothstep(.82,.99,dot(normalize(ray),uLDir));
          float light=min(1.,length(uLCol)*beam/(4.+dot(ray,ray)));
          tint=vec3(.57,.87,1.)*(.012+.16*uCamDay+.23*light)*wave.z*exp(-(uAbsorb+uTurb)*d)*smoothstep(.28,.9,d);
          age=wave.y;
          uvw=position.xy;
          float c=cos(wave.w),s=sin(wave.w);
          eye.xy+=mat2(c,s,-s,c)*(uvw*vec2(1.,.64))*wave.x;
          gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader:`
        varying vec2 uvw;
        varying vec3 tint;
        varying float age;
        void main(){
          float a=atan(uvw.y,uvw.x)+age*2.2;
          float r=length(uvw)+.065*sin(3.*a)+.04*sin(7.*a-age*5.);
          float rim=1.-smoothstep(.015,.13,abs(r-.72));
          float foam=(1.-smoothstep(.15,.88,r))*(.3+.16*sin(18.*r+a*4.));
          gl_FragColor=vec4(tint*(rim*smoothstep(-.5,.95,sin(2.*a)) + foam),1.);
        }`
    });
    mesh=new THREE.Mesh(geo,mat);
    mesh.name='DiverWake'; mesh.frustumCulled=false; mesh.renderOrder=10;
    scene.add(mesh);
  }
  function emit(d,p,forward,dt,reset,dist) {
    const jet=p.jet===true;
    if (reset || dist>26 || p.state!=='diving' || p.still || performance.now()-p.at>300 || p.speed<.09) {
      d.wash=0; return;
    }
    const strength=smooth(.08,1.8,p.speed)*(jet?1:p.kick?.8:.3);
    d.wash+=dt*(4+strength*10);
    if (d.wash<1) return;
    d.wash%=1;
    side.set(1,0,0).applyQuaternion(d.root.quaternion);
    for (const limb of d.limbs) {
      if (jet) d.dpv.getWorldPosition(point).addScaledVector(side,limb.s*.075).addScaledVector(forward,-.26);
      else limb.tip.getWorldPosition(point).addScaledVector(forward,-.14);
      if (point.y>=0 || WF.field(point.x,point.y,point.z)<.04) continue;
      const w=waves[cursor] ||= {pos:new THREE.Vector3(),vel:new THREE.Vector3()};
      cursor=(cursor+1)%capacity;
      w.pos.copy(point);
      w.vel.copy(forward).multiplyScalar(jet?-2.7:-.35-strength*.6).addScaledVector(side,limb.s*(jet?.22:.16));
      w.vel.y+=jet?.04:limb.s*Math.cos(d.cycle)*strength*.28;
      w.life=0; w.ttl=jet?1.65:1.18; w.strength=strength; w.spin=limb.s; w.angle=Math.random()*6.28;
    }
  }
  function update(dt) {
    if (!mesh) return;
    const {center,wave}=mesh.geometry.attributes;
    let n=0;
    for (const w of waves) {
      if (w.life>=w.ttl) continue;
      w.life+=dt;
      w.pos.addScaledVector(w.vel,dt);
      const {x,y,z}=w.pos;
      if (y>=0 || WF.field(x,y,z)<0) { w.life=w.ttl; continue; }
      const t=clamp(w.life/w.ttl,0,1);
      center.setXYZ(n,x,y,z);
      wave.setXYZW(n++,.12+t*(.38+.28*w.strength),t,w.strength*(1-t)*(1-t),w.angle+w.spin*t*1.7);
    }
    mesh.visible=n>0; mesh.geometry.instanceCount=n;
    if (n) center.needsUpdate=wave.needsUpdate=true;
  }
  function clear() {
    if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); mesh=null; }
    waves.length=pending.length=cursor=0;
  }
  return {record,flush:()=>pending.splice(0),receive,addFlows,prepare,emit,update,clear};
})();
