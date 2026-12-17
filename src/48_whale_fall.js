// 永寂深渊 · 鲸落。局部坐标 +Z 朝裂隙，原点在粉砂床上，洞心与裂隙正下方均可直达底部。
class WhaleFall {
  constructor(room, seed) {
    this.room = room;
    const rnd = mulberry32(seed ^ 0x37ab01), V = THREE.Vector3;
    const group = this.group = new THREE.Group();
    group.name = '鲸落';
    group.position.set(room.x,room.floorY,room.z);
    group.rotation.y = Math.atan2(room.axisX,room.axisZ);
    group.updateMatrix();
    const xyz=[], idx=[], mineral=[], dust=[], phase=[];
    const spore = (p,r,drift) => {
      dust.push(p.x,p.y,p.z);
      phase.push(r,rnd()*6.283,drift);
    };
    // 沿弯曲骨轴扫掠不规则截面。骨端收口，粗骨按同一中心线分段注册碰撞。
    function bone(points,radii,rich=.5,steps=12,sides=9) {
      const curve = new THREE.CatmullRomCurve3(points,false,'catmullrom',.43);
      const frames = curve.computeFrenetFrames(steps,false), path = curve.getSpacedPoints(steps);
      const salt = rnd()*6.283;
      let prev, lastR;
      for (let i=0;i<=steps;i++) {
        const t=i/steps, v=t*(radii.length-1), k=Math.min(radii.length-2,Math.floor(v));
        const r=lerp(radii[k],radii[k+1],v-k), p=path[i];
        const world=p.clone().applyMatrix4(group.matrix);
        if (i && Math.max(r,lastR)>.115) Colliders.add(prev.x,prev.y,prev.z,world.x,world.y,world.z,(lastR+r)*.43,'whale');
        prev=world; lastR=r;
        for (let j=0;j<sides;j++) {
          const a=j*2*Math.PI/sides;
          const rad=r*(1+.068*Math.cos(3*a+salt+t)+.032*Math.sin(5*a+9*t));
          const q=p.clone().addScaledVector(frames.normals[i],rad*Math.cos(a)).addScaledVector(frames.binormals[i],rad*Math.sin(a));
          const n=xyz.length/3, next=j===sides-1?n-j:n+1;
          xyz.push(q.x,q.y,q.z);
          mineral.push(rich*(.82+.18*Math.cos(salt+a*2+t*8)));
          if(i) idx.push(n-sides,next-sides,next,n-sides,next,n);
          if (q.y>.2 && rnd()<rich*.085) spore(q,.06+rnd()*.15,0);
        }
        if (i===0 || i===steps) {
          const n=xyz.length/3-sides;
          for(let j=1;j<sides-1;j++) idx.push(n,n+j+(i?0:1),n+j+(i?1:0));
        }
      }
    }
    // 从肩胛高处弯向陷入淤泥的尾端，每节保留独立的关节面、棘突和横突。
    const spine = new THREE.CatmullRomCurve3([
      new V(-9.5,3.46,-5.3),new V(-6,5.18,-6.4),new V(-1,5.65,-6.8),new V(5,4.1,-6.2),
      new V(9.4,1.48,-4.9),new V(13,.59,-1.6),new V(14,.31,3.2),new V(17,.04,6.8)
    ]);
    const count=38;
    for(let i=0;i<count;i++) {
      const t=i/count, p=spine.getPointAt(t), d=spine.getTangentAt(t);
      const side=new V(-d.z,0,d.x).normalize(), up=new V().crossVectors(side,d);
      const pt=(x,y,z)=>p.clone().addScaledVector(d,x).addScaledVector(up,y).addScaledVector(side,z);
      const s=(1-.78*smooth(.22,1,t))*(.94+.12*rnd());
      bone([pt(-.44,0,0),p,pt(.44,0,0)],[.49*s,.59*s,.44*s,.56*s,.47*s],.87,7,12);
      bone([pt(-.24,.21*s,0),pt(.15,.85*s,0),pt(.68,1.5*s,.12*s)],[.24*s,.17*s,.034*s],.65,6,7);
      for(const sign of [-1,1]) {
        bone([p,pt(.07,.26*s,sign*.72*s),pt(.22,.22*s,sign*1.13*s)],[.27*s,.17*s,.115*s],.41,5,7);
        if(i<2 || i>17) continue;
        const f=(i-2)/15, span=2.58+1.97*Math.sin(Math.PI*(f*.86+.06));
        const broken = (i===5 && sign===1)||(i===11 && sign<0)||i===16;
        const pitch = .48+1.22*f+rnd()*.22;
        const rib = [pt(0,.07,sign*.37),pt(.18,.14,sign*span*.48),pt(pitch*.48,-.72,sign*span*.87),
          pt(pitch,-p.y*.54,sign*span),pt(pitch+.28,-p.y*.86,sign*span*.84),pt(pitch+.34,-p.y-.55,sign*span*.56)];
        if(broken) rib.length=3;
        bone(rib,broken?[.34,.21,.165]:[.34,.235,.19,.162,.106],.7,broken?9:20);
      }
    }
    // 头骨转向裂隙。眉弓和颧骨围成通透的眼窝，吻突下是错开的两片下颌。
    const head=(x,y,z)=>new V(-9.3-.91*x+.41*z,y,-5.4+.41*x+.91*z);
    bone([head(0,3.26,0),head(1.5,3.3,0),head(3.2,3.01,0),head(6,2.18,0),head(9.5,1.34,0)],
      [.58,1.32,1.04,.73,.52,.36,.25,.06],.38,28,18);
    for (const s of [-1,1]) {
      const skull = (pts,r,g=.55) => bone(pts.map(([x,y,z])=>head(x,y,z*s)),r,g,18,11);
      skull([[0,3.5,.28],[1.3,4.18,1.27],[2.37,4.04,2.1],[3.5,3.28,2.16],[4.42,2.73,1.18],[8.9,1.4,.12]],
        [.62,.85,.49,.46,.33,.12],.82);
      skull([[.2,3.2,.41],[.53,2.14,1.98],[1.85,1.68,2.19],[3.35,1.94,2.01],[4.5,2.73,1.27]],
        [.72,.55,.33,.26,.41]);
      skull([[.06,3.61,.49],[.6,3.47,1.62],[.89,2.11,2.11],[1.46,1.62,2.09]],[.77,.67,.42,.21]);
      skull([[1.1,2.2,1.95],[1.43,.58,2.56],[4.6,.26,2.12],[7.75,.13,1.22],[9.82,.44,.07]],
        [.52,.64,.38,.28,.2],.28);
      skull([[3.32,2.07,1.95],[4.96,2.12,1.57],[7,1.52,.95],[9.41,1.18,.13]],[.45,.34,.26,.15]);
      for(let j=0;j<21;j++) {
        if(rnd()<.17) continue;
        const f=j/21, x=4.35+f*4.83, y=2.18-f, z=(1.7-1.45*f)*s, h=.26+.27*rnd();
        bone([head(x,y-.11,z),head(x+.04,y-h*.8,z),head(x-.065,y-h-.12,z-.09*s)],[.096,.061,.008],.15,5,6);
      }
      // 半埋的鳍骨和分开的指节。
      const limb=(x,y,z)=>new V(x,y,-6+s*z);
      bone([limb(-6,2.1,3.2),limb(-6.6,.58,4.5),limb(-5,.22,6.3)],[.54,.31,.49],.31);
      for(let j=0;j<5;j++) {
        const a=.15+j*.235, len=2.7+Math.sin(.84*j)*1.23;
        const fin=t=>limb(-5+t*Math.cos(a)*len,.24+.13*Math.sin(4*t)-t*.22,6.2+t*Math.sin(a)*len);
        for(let k=0;k<4;k++) bone([fin(k/4),fin((k+.48)/4),fin((k+.94)/4)],[.125,.09,.12].map(r=>r*(1-k*.18)),.21,4,6);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    geo.setAttribute('aMineral',new THREE.Float32BufferAttribute(mineral,1));
    geo.setIndex(idx); geo.computeVertexNormals();
    const wake = this.wake = {value:-1};
    const wave = `uniform float uWake;
      float wakeAt(float x){
        float t = uWake - abs(x+1.)*.245;
        return smoothstep(0.,1.45,t)*(.58+.42*exp(-.48*max(0.,t-1.45))+.10*sin(1.05*t));
      }`;
    const boneMat=waterShader({
      side:THREE.DoubleSide, uniforms:{uWake:wake},
      vertexShader:`attribute float aMineral; varying vec3 vWorld,vLocal,vN; varying float vRich;
        void main(){vec4 wp=modelMatrix*vec4(position,1.); vWorld=wp.xyz; vLocal=position;
          vN=mat3(modelMatrix)*normal; vRich=aMineral; gl_Position=projectionMatrix*viewMatrix*wp;}`,
      fragmentShader: wave+`
        varying vec3 vWorld,vLocal,vN; varying float vRich;
        void main(){
          vec3 n=normalize(vN), eye=normalize(cameraPosition-vWorld);
          if(dot(n,eye)<0.) n=-n;
          vec3 ray=vWorld-uLPos; float dist=max(.01,length(ray)); vec3 l=-ray/dist;
          float cone=smoothstep(uLCone.x-.015,uLCone.y,dot(-l,uLDir));
          vec2 uv=vLocal.xy+vec2(vLocal.z*.53,vLocal.z*.77);
          float stain=cdVN(uv*2.4), grain=cdVN(uv*vec2(19.,44.));
          float crust=cdVN(uv*8.+stain*3.);
          float rim=pow(1.-clamp(dot(n,eye),0.,1.),2.);
          vec3 bone=mix(vec3(.117,.086,.051),vec3(.48,.41,.276),stain)*(.56+.52*grain+.23*crust);
          vec3 light=uLCol*cone*(.14+.86*max(0.,dot(n,l)))/(dist*dist+1.7);
          float wet=smoothstep(-.10,.48,vLocal.y);
          float glow=wakeAt(vLocal.x);
          vec3 bio=mix(vec3(.012,.54,.62),vec3(.25,.22,.94),smoothstep(.42,.91,stain));
          float dots=smoothstep(.66,.88,.57*grain+.43*crust);
          // 发光菌落自发光，不像骨面反射那样经历灯头到骨面的去程衰减。
          // 中远景补偿细小光点的像素覆盖率，仍由 cdWater 统一处理浑水和消隐。
          float range=length(cameraPosition-vWorld);
          float detail=1.+uAbyssDark*(.72+4.9*smoothstep(3.,19.,range));
          vec3 lightFilm=bio*(.014+glow*detail)*vRich*(.16+.42*rim+1.9*dots);
          vec3 col=bone*(light+cdFloodL(n,vWorld)*1.65+(.035+glow*.32)*(.62+.38*n.y))+lightFilm;
          gl_FragColor=vec4(cdWater(col*(.23+.77*wet),vWorld),1.);
        }`
    });
    group.add(new THREE.Mesh(geo,boneMat));
    // 附着光点和上升的孢子共用一个点云；深度测试遮挡，避免隔着头骨透出光点。
    for(let i=0;i<560;i++) {
      const p=spine.getPointAt(rnd()*.83);
      p.x+=rnd()*2-1; p.z+=(rnd()-.5)*9; p.y=.45+4*rnd();
      spore(p,.045+rnd()*.155,.4+rnd()*.6);
    }
    const motes=new THREE.BufferGeometry();
    motes.setAttribute('position',new THREE.Float32BufferAttribute(dust,3));
    motes.setAttribute('aSeed',new THREE.Float32BufferAttribute(phase,3));
    const motesMat=waterShader({
      transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
      uniforms:{uWake:wake,uPixels:{value:720}},
      vertexShader:wave+`
        uniform float uPixels; attribute vec3 aSeed; varying vec3 vTint;
        void main(){vec3 p=position; float s=aSeed.y, a=wakeAt(p.x);
          float f=fract(.056*uWake*aSeed.z+s); float fade=1.;
          if(aSeed.z>0.) { p.y+=f*7.; p.xz+=vec2(sin(s+f*5.),cos(2.*s+f*4.))*.65;
            fade=sin(f*3.14159)*a; }
          vec4 mv=modelViewMatrix*vec4(p,1.); float d=length(mv.xyz);
          vTint=mix(vec3(.12,1.,.94),vec3(.89,.46,1.),smoothstep(4.,6.,s));
          vTint*=fade*(.045+2.2*a)*(.69+.31*sin(s*4.+uWake*1.6))*(1.-smoothstep(10.,32.,d))*exp(-.05*d);
          gl_PointSize=clamp(uPixels*aSeed.x/max(1.,-mv.z),1.,58.);
          gl_Position=projectionMatrix*mv;}`,
      fragmentShader:`varying vec3 vTint; void main(){
        vec2 p=gl_PointCoord-.5; float r=dot(p,p);
        gl_FragColor=vec4(vTint*(exp(-r*104.)+.16*exp(-r*17.))*exp(-uTurb*6.),1.);}`
    });
    ALL_PATCHED.push(boneMat,motesMat);
    this.pixels=motesMat.uniforms.uPixels;
    group.add(new THREE.Points(motes,motesMat));
    group.visible=false;
  }
  update(dt,p,pixels) {
    const h=this.room, height=p.y-h.floorY, r2=(p.x-h.x)**2+(p.z-h.z)**2;
    this.group.visible=height<52 && height>-8 && r2<78*78;
    if (!this.group.visible) { this.wake.value=-1; return; }
    this.pixels.value=pixels;
    // 每次从上层进入可再见到一次；在遗骸旁悬停或短暂离开不会反复触发。
    if (this.wake.value<0 && height<15 && r2<28*28) this.wake.value=0;
    if (this.wake.value>=0) this.wake.value+=dt;
  }
}
