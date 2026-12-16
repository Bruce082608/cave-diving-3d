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

// 提灯鮟鱇。鱼吻朝 +X，按截面塑出隆起的颅骨和细尾柄，鳍膜和鳍条共用轮廓。
// 合并成一个几何体，发光器的强度单独写入顶点。
function lanternFishGeometry() {
  const V = THREE.Vector3, xyz=[], colors=[], emission=[], jaw=[], ids=[];
  let lower=false;
  const skin=0x243143, fin=0x354459, bone=0xc3bba2, ink=0x060811, cyan=0x60e6ed;
  function vert(p,col,glow=0) {
    xyz.push(p.x,p.y,p.z);
    colors.push(col.r,col.g,col.b);
    emission.push(glow);
    jaw.push(lower ? smooth(.21,.62,p.x) : 0);
    return emission.length-1;
  }
  function part(geo,tint,glow=0) {
    const col=new THREE.Color(tint), pos=geo.attributes.position, start=emission.length;
    for (let i=0;i<pos.count;i++) vert(new V().fromBufferAttribute(pos,i),col,glow);
    for (const i of geo.index.array) ids.push(start+i);
  }
  function oval(x,y,z,a,b,c,col,glow=0) {
    part(new THREE.SphereGeometry(1,14,10).scale(a,b,c).translate(x,y,z),col,glow);
  }
  function strand(path,r,col,glow=0) {
    part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path),path.length*3,r,6,false),col,glow);
  }
  const sections = [
    [-.74,.025,.025,.018],[-.58,.015,.047,.04],[-.4,.015,.088,.079],
    [-.23,.005,.177,.147],[-.03,0,.263,.225],[.16,-.005,.302,.256],
    [.245,.003,.294,.264],[.32,.049,.208,.241],[.397,.098,.112,.209],
    [.475,.083,.089,.176],[.556,.057,.066,.112],[.61,.023,.02,.017]
  ];
  const top=new THREE.Color(0x10182a), belly=new THREE.Color(0x536071);
  const rim=20;
  for (let i=0;i<sections.length;i++) {
    const [x,y,h,w]=sections[i];
    for (let j=0;j<rim;j++) {
      const a=j*2*Math.PI/rim;
      const k=vert(new V(x,y+h*Math.cos(a),w*Math.sin(a)),top.clone().lerp(belly,.5-.48*Math.cos(a)));
      const m=j ? k-1 : k+rim-1;
      if (i) ids.push(m-rim,m,k,k,k-rim,m-rim);
    }
  }
  function fan(root, tips) {
    const start=vert(root,new THREE.Color(skin));
    tips.forEach((p,i)=>{
      const k=vert(p,new THREE.Color(i%2?0x1a2b41:0x4a7282),.035);
      if (i) ids.push(start,k-1,k);
      if (!(i%2)) strand([root,p],.004,fin);
    });
  }
  fan(new V(-.625,.014,0),Array.from({length:17},(_,i)=>{
    const t=i/8-1;
    return new V(-.846-.162*t*t+.022*(i%2),.018+t*.214,.024*Math.cos(t*4));
  }));
  fan(new V(-.05,.135,0),[new V(.11,.27,0),new V(-.08,.34,0),new V(-.22,.397,0),
    new V(-.22,.302,0),new V(-.32,.328,0),new V(-.323,.219,0),new V(-.46,.225,0),new V(-.42,.118,0),new V(-.51,.069,0)]);
  // 上颌前突，长下颌在鳃盖前开合。牙根沿两道弧形牙床排列，尖端向咽喉弯曲。
  lower=true;
  oval(.408,-.225,0,.233,.067,.194,skin);
  oval(.427,-.195,0,.205,.045,.17,0x300f20);
  lower=false;
  for (const s of [-1,1]) {
    // 斜压的骨质眉弓，窄而深陷的琥珀色虹膜和竖瞳。
    oval(.353,.111,s*.209,.076,.053,.037,ink);
    oval(.365,.105,s*.237,.041,.024,.013,0xff7119,.53);
    oval(.371,.105,s*.248,.008,.024,.006,ink);
    oval(.383,.111,s*.25,.005,.005,.004,0xffdeb2,.64);
    strand([new V(.14,.245,s*.112),new V(.257,.213,s*.187),new V(.356,.143,s*.226),
      new V(.412,.111,s*.206),new V(.502,.119,s*.13)],.023,skin,.026);
    for(let j=0;j<3;j++){
      const x=.24-j*.091;
      part(new THREE.ConeGeometry(.033,.21-j*.022,8).rotateZ(.62)
        .translate(x-.034,.30-j*.01,s*.079),fin,.018);
    }
    for(const bottom of [false,true]) {
      lower=bottom;
      const path=bottom
        ? [new V(.238,-.136,s*.211),new V(.404,-.201,s*.192),new V(.561,-.179,s*.139),new V(.632,-.154,0)]
        : [new V(.238,-.136,s*.211),new V(.38,-.008,s*.192),new V(.537,.0,s*.126),new V(.597,.012,0)];
      strand(path,.025,0x493849,.019);
      const lip=new THREE.CatmullRomCurve3(path);
      for(let j=0;j<14;j++){
        const f=.154+.824*(j+(bottom ? .45 : 0))/14;
        const p=lip.getPointAt(f), sign=bottom?1:-1;
        const length=(j%3===1 ? .171:j%3===2 ? .075:.108)*smooth(.06,.42,f);
        // 每根牙以四段截面收尖。
        const first=emission.length;
        for(let k=0;k<=4;k++) for(let m=0;m<6;m++){
          const t=k/4,a=m*Math.PI/3,r=(.012+(j%3===1 ? .005:0))*(1-.99*t);
          const q=new V(p.x+r*Math.cos(a)+length*t*(.17-.42*t),p.y+sign*length*t,
            p.z+r*Math.sin(a)-s*t*t*.016);
          const idx=vert(q,new THREE.Color(bone).multiplyScalar(.52+t*.48),.034+.025*t);
          const prev=m?idx-1:first+k*6+5;
          if(k) ids.push(prev-6,idx-6,idx,prev-6,idx,prev);
        }
      }
    }
    lower=false;
    for (let j=0;j<3;j++) {
      const x=.204-j*.043;
      strand([new V(x,.105,s*.228),new V(x-.038,.011,s*.26),new V(x-.019,-.09,s*.246)],.009,ink);
    }
    fan(new V(.129,-.067,s*.222),Array.from({length:11},(_,j)=>{
      const a=j*.116;
      return new V(-.23+.22*a,-.045-.206*a,s*(.29+.132*Math.sin(a*2.6)));
    }));
    for(let j=2;j<=6;j++) {
      const [x,y,h,w]=sections[j];
      for (let i=0;i<2;i++) {
        const [px,py,ph,pw]=sections[j-1], t=.5+.5*i;
        const r=.006+.006*Math.sin((j-1)*.52);
        oval(lerp(px,x,t),lerp(py, y,t)-.31*lerp(ph,h,t),s*.963*lerp(pw,w,t),r*1.25,r,r,cyan,.23);
      }
    }
  }
  strand([new V(.176,.26,0),new V(.203,.425,0),new V(.379,.594,0),
    new V(.58,.587,0),new V(.681,.449,0),new V(.672,.345,0)],.012,0x527886,.049);
  oval(.672,.319,0,.05,.066,.05,cyan,1.55);
  oval(.681,.31,0,.042,.046,.049,0xc9ffff,2.1);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute('aTint',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('aLight',new THREE.Float32BufferAttribute(emission,1));
  geo.setAttribute('aJaw',new THREE.Float32BufferAttribute(jaw,1));
  geo.setIndex(ids); geo.computeVertexNormals();
  return geo;
}

function deepMaterial(fish) {
  const mat=waterShader({
    side:fish?THREE.DoubleSide:THREE.FrontSide,
    vertexShader:`
      varying vec3 vW,vN,vP,vColor;
      varying float vLight;
      ${fish ? 'attribute vec3 aTint; attribute float aLight,aJaw; uniform float uTime;' : ''}
      void main(){
        vec3 p=position;
        ${fish ? `
          float t=uTime*4.3+instanceColor.r;
          p.y-=aJaw*(.018*sin(t*.54)+.11*instanceColor.g);
          float wave=sin(t+p.x*5.4);
          float tail=smoothstep(.0,.94,-p.x);
          p.z+=wave*tail*.162;
          p.y+=sin(t*.64+3.0*p.x)*smoothstep(.3,.57,p.y)*.024;
          p.y+=sin(t*.77)*smoothstep(.25,.42,abs(p.z))*.055;
          vLight=aLight*(.9+.1*sin(t*.51+3.0*p.x));
          vColor=aTint;` : `
          vLight=1.0;
          vColor=instanceColor;`}
        vP=p;
        vW=(instanceMatrix*vec4(p,1.)).xyz;
        vN=normalize(mat3(instanceMatrix)*normal);
        gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
      }`,
    fragmentShader:`
      varying vec3 vW,vN,vP,vColor;
      varying float vLight;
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
          // 只在诱饵和发光器附近显出眼眶、额头与鳃盖。
          float lure=length(vP-vec3(.67,.32,0.));
          float sheen=.035/(lure*lure+.045);
          base*=.88+.22*cdVN(vP.xy*68.);
          glow=vColor*vLight+vec3(.12,.69,.82)*sheen*(base+.045*rim)*max(0.,n.y*.48+.52);
          glow+=vec3(.003,.016,.022)*rim;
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
        for(int i=0;i<uGlow.length();i++) {
          if(uGlow[i].w<=0.) continue;
          vec3 delta=uGlow[i].xyz-vW;
          lit+=base*uGlowCol*uGlow[i].w*.3/(dot(delta,delta)+.5);
        }
        glow*=exp(-range*.045)*(1.-smoothstep(19.,33.,range))*(1.-.65*uFlood);
        gl_FragColor=vec4(cdWater(lit+glow,vW,0.),1.);
      }`
  });
  ALL_PATCHED.push(mat);
  return mat;
}

// 椭圆巡游路线在生成时检查净空。几何体在相机附近合批，无须为发光器添加全场点光源。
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
    this.haloMatrix=new THREE.Matrix4();
    this.lure=new THREE.Vector3();
    this.lureColor=new THREE.Color(0x67e8ff);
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
    this.fish=batch('提灯鮟鱇',lanternFishGeometry(),deepMaterial(true),this.routes.length);
    // 柔光片仅覆盖发光器周围，保留深度测试，不能隔墙看见。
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
    this.halos=batch('深水微光',new THREE.PlaneGeometry(),haze,this.routes.length+this.clusters.length);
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
      const scale=(.63+rnd()*.47)*(n.type==='hall'||pit?1.27:1);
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
    for(let i=0;i<count*12 && this.routes.length-start<count;i++){
      const a=6.283*rnd(), r=.53*rnd();
      const center=new V(n.x+Math.cos(a)*r*n.rx,n.y+(rnd()-.38)*n.ry*.88,n.z+Math.sin(a)*r*n.rz);
      if(pit) center.y=n.floorY+4+rnd()*8;
      const size=(.94+rnd()*.37)*(n.earthHall ? .62 : 1);
      const rx=Math.min(8,n.rx*(.18+.19*rnd())), rz=Math.min(7,n.rz*(.17+.2*rnd()));
      const phase=6.283*rnd(), speed=(rnd()<.5?-1:1)*(.36+.22*rnd())/Math.sqrt(rx*rz);
      // 即使游到相邻路线的最近点，鱼之间也保留至少六米。
      const radius=Math.hypot(Math.max(rx,rz),.38);
      if(center.y>-86 || this.routes.some(f=>f.center.distanceTo(center)<f.radius+radius+6)) continue;
      const f={center,rx,rz,phase,size,speed,radius,callAt:-10};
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
  halo(p,size,color,intensity) {
    const i=this.halos.count++, m=this.haloMatrix;
    m.makeScale(size,size,size).setPosition(p);
    this.halos.setMatrixAt(i,m);
    this.halos.setColorAt(i,this.color.copy(color).multiplyScalar(intensity));
  }
  update(dt,p,listener) {
    const lights=U.uFluorite.value;
    for(const light of lights) light.w=0;
    this.group.visible=p.y<-45;
    if(!this.group.visible) return;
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
      const a=f.phase+this.time*f.speed;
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
      pose.rotation.set(.06*Math.sin(a*3),-Math.atan2(dz,dx),Math.atan2(dy,Math.hypot(dx,dz)),'YZX');
      pose.scale.setScalar(f.size);
      pose.updateMatrix();
      fish.setMatrixAt(fish.count,pose.matrix);
      // 录音在后半段达到峰值，按实际播放时长控制张口和收颌。
      const progress=f.callDuration ? (this.time-f.callAt)/f.callDuration : 1;
      const gape=smooth(.04,.62,progress)*(1-smooth(.85,1,progress));
      fish.setColorAt(fish.count++,this.color.setRGB(f.phase,gape,0));
      this.lure.set(.672,.319,0).applyMatrix4(pose.matrix);
      this.halo(this.lure,.67*f.size,this.lureColor,.069);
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
