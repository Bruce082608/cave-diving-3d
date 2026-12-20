// 岩壁上的软体群落。局部 Y 沿岩面法线伸入水中，-Z 指向岩壁上方。
function colonyGeometry(mesh) {
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(mesh.pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(mesh.rgb,3));
  g.setIndex(mesh.index);
  g.computeVertexNormals();
  compactNormals(g);
  return g;
}

// 贴底的薄壳、起伏的肉瓣、隆起的孔唇和内陷的出水孔共用一条连续剖面。
function spongeColony(seed, fine) {
  const rnd=mulberry32(seed), mesh=new KarstMesh(), {cos,sin}=Math;
  const colors=[[.07,.32,.83],[.25,.29,.83],[.046,.53,.59],[.19,.58,.88]];
  const body=colors[seed%4];
  // 低矮的铁锈色附着层把相邻肉瓣的根部连接起来。
  mesh.lathe(new THREE.Vector3(),[[-.22,0,.18],[-.14,.49,.32],[.008,.51,.48],[.041,.39,.7],[.065,0,.49]],
    fine?60:16,[.31,.081,.043],seed,.68,.145);
  for(let i=0;i<(fine?31:17);i++){
    const a=i*2.4, d=i===0?0:.14+.34*Math.sqrt(rnd());
    const x=d*cos(a), z=.68*d*sin(a), r=i===0?.26:i<10?.13+.11*rnd():.042+.089*rnd();
    const crust=i>9 && rnd()<.48;
    const c=crust?(rnd()<.55?[.47,.072,.05]:[.72,.34,.055]):(rnd()<.32?colors[Math.floor(4*rnd())]:body);
    const h=(.46+.42*rnd())*r, b=6.28*rnd(), lip=.07+.16*rnd();
    const profile=[[-.2,0,.14],[-.16,.81,.25],[0,1,.54],[h*.51,.94,.83],[h*.87,.65,.93],
      [h,.34,1],[1.1*h,lip*1.21,1.26],[1.06*h,lip,.75],[.61*h,lip*.73,.09],[.52*h,0,.04]];
    mesh.strip(profile.length-1,fine?(i<10?36:17):10,(k,j,u)=>{
      const [y,w,l]=profile[k], t=Math.max(y/h,0);
      const wrinkles=.15*sin(3*u+b)+.079*cos(6*u-b)+.05*sin(10*u+b+k*.3);
      const radius=w*r*(1+wrinkles);
      const p=new THREE.Vector3(x+radius*cos(u)+t*t*.24*r*cos(b),
        y+t*r*w*(wrinkles*.36+.1*sin(u+b)),z+radius*.83*sin(u)+t*t*.19*r*sin(b));
      return [p,c,l*(.91+wrinkles*.6)];
    });
  }
  return colonyGeometry(mesh);
}

// 柔软的羽状侧枝，各枝上单列生长的水螅体由杯状体和放射触手组成。
function hydroidColony(seed, fine) {
  const rnd=mulberry32(seed), mesh=new KarstMesh(), V=THREE.Vector3, {cos,sin}=Math;
  const gold=[.76,.45,.18], twig=[.57,.39,.21], white=[.81,.96,1], blue=[.32,.61,.85];
  function stem(curve, steps, sides, width, color) {
    let p,x,z;
    mesh.strip(steps,sides,(i,j,a)=>{
      const t=i/steps;
      if(!j){
        p=curve(t);
        const tangent=curve(t+.001).sub(p).normalize();
        x=new V(0,0,1).cross(tangent).normalize();
        z=x.clone().cross(tangent);
      }
      const r=width*(1-.81*t);
      return [p.clone().addScaledVector(x,r*cos(a)).addScaledVector(z,r*sin(a)),color,.65+.5*t];
    });
  }
  function polyp(p, phase){
    if(!fine){
      mesh.lathe(p,[[0,.002,.5],[.011,.008,1],[.018,0,1.2]],3,white,phase);
      return;
    }
    mesh.lathe(p,[[0,.0015,.6],[.006,.003,.84],[.012,.005,1.33],[.015,0,.96]],6,blue,phase);
    p.y+=.011;
    for(let j=0;j<9;j++){
      const a=phase+2.4*j, r=.008+.004*sin(2*a), h=.01+.006*cos(a*3+phase);
      mesh.strip(2,1,(k,l)=>{
        const t=k*.5, w=(l-.5)*(.0026-.0023*t), d=t*r;
        return [p.clone().add(new V(d*cos(a)-w*sin(a),t*h+.003*sin(t*3.14),d*sin(a)+w*cos(a))),white,1.35];
      },false);
    }
  }
  for(let i=0;i<3;i++){
    const side=i-1, lean=side*(.12+.12*rnd()), height=(i===1?.62:.46)+rnd()*.15;
    const b=rnd()*6.28, depth=.35+.15*rnd();
    const trunk=t=>new V(side*.055+t*lean+.015*sin(b+5*t),-.04+height*t*.92,-depth*t*t+.039*sin(4*t+b));
    stem(trunk,fine?24:10,fine?8:4,fine?.008:.011,gold);
    for(let j=0;j<12;j++){
      const t=.32+j*.055, root=trunk(t), sign=j%2?1:-1;
      const span=(.13+.087*rnd())*(1-.45*t**4), dz=rnd()*.15-.075;
      const arch=u=>root.clone().add(new V(sign*span*u,.09*u-.087*u*u+.018*sin(3*u),dz*u-.081*sin(2.47*u)+.026*u*u));
      stem(arch,fine?10:5,fine?5:3,fine?.0033:.0047,twig);
      const count=fine?7:4;
      for(let k=1;k<=count;k++) polyp(arch((k-.14)/count),j*1.3+k);
    }
  }
  return colonyGeometry(mesh);
}

function colonyMaterial(hydroid, time) {
  const mat=patchMaterial(new THREE.MeshStandardMaterial({
    side:THREE.DoubleSide, vertexColors:true, roughness:hydroid?.59:.79
  }));
  ALL_PATCHED.push(mat);
  mat.defines[hydroid?'CD_HYDROID':'CD_SPONGE']='';
  const water=mat.onBeforeCompile;
  mat.onBeforeCompile=shader=>{
    water(shader);
    // 微距观察时压低灯斑峰值，仍保留孔底、孔缘和白色触手的明暗差。
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      vec3 beam=reflectedLight.directDiffuse;
      float peak=max(beam.r,max(beam.g,beam.b));
      float reduction=1./(1.+1.46*peak);
      reflectedLight.directDiffuse*=reduction;
      reflectedLight.directSpecular*=reduction;
    `);
    if(hydroid){
      // 与 Silt.update 的缓流同相，二次权重使根部固定，末梢有额外的相位延迟。
      shader.uniforms.uCurrentTime=time;
      shader.vertexShader='uniform float uCurrentTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 q=instanceMatrix[3].xyz*vec3(.33,.41,.29);
        float h=max(0.,position.y), t=uCurrentTime*.21;
        vec3 flow=vec3(sin(q.z+t)+cos(q.y*1.3-t*.7),
          .55*(sin(q.x*1.1+t*.8)+cos(q.z*.9-t*.6)),sin(q.y+t*.9)+cos(q.x-t*.5));
        vec3 localFlow=flow*mat3(instanceMatrix);
        transformed.xz+=h*h*(.076*localFlow.xz+.048*vec2(sin(6.*t+q.z-4.*h),cos(5.*t+q.x-6.*position.x)));
      `);
    } else {
      shader.fragmentShader=shader.fragmentShader.replace('void main() {',`
        vec3 cdPorous(vec2 tissue, vec3 base){
          float marbling=cdVN(tissue*.23);
          tissue+=marbling*1.3;
          float fleck=cdVN(tissue*2.7);
          vec2 cell=floor(tissue);
          float jitter=cdH2(cell);
          vec2 delta=fract(tissue)-.5+.35*(vec2(jitter,cdH2(cell+11.))-.5);
          float radius=length(delta);
          float d=radius-.095-.146*jitter;
          float fade=1.-smoothstep(.24,1.1,length(fwidth(tissue)));
          float pore=1.-smoothstep(-.074,.025,d);
          float rim=(1.-smoothstep(.0,.1,abs(d-.052)))*(.42-delta.y);
          base*=max(.02,.21+.83*marbling+fade*(.54*fleck-1.1*pore));
          return base+fade*(rim*.53+smoothstep(.76,.95,fleck)*.28)*vec3(.7,.85,.86);
        }
        void main() {
      `).replace('#include <color_fragment>',`
        #include <color_fragment>
        // 三轴混合避免侧面的孔洞拉成长槽。
        vec3 weight=pow(abs(normalize(vCdN)),vec3(6.));
        weight/=dot(weight,vec3(1.));
        vec3 coord=vCdW*64.;
        diffuseColor.rgb=cdPorous(coord.yz,diffuseColor.rgb)*weight.x
                        +cdPorous(coord.xz,diffuseColor.rgb)*weight.y
                        +cdPorous(coord.xy,diffuseColor.rgb)*weight.z;
      `);
    }
  };
  return mat;
}

class WallLife {
  constructor(world, chunks, group, low) {
    this.time={value:0};
    this.sites=[];
    this.low=low;
    // 网格来自并发 worker，先按位置排序，避免完成顺序改变生长点。
    const rocks=chunks.map(m=>({attributes:m.geometry.attributes,matrix:m.matrixWorld,boundingSphere:m.worldSphere||m.geometry.boundingSphere})).sort((a,b)=>{
      const p=a.boundingSphere.center,q=b.boundingSphere.center;
      return p.x-q.x||p.z-q.z||p.y-q.y;
    });
    for(const n of world.nodes){
      if(!n.formation) continue;
      const rnd=mulberry32(world.seed^Math.imul(n.id+1,0x862ad));
      const reach=1.17*Math.max(n.rx,n.ry,n.rz);
      const near=rocks.filter(g=>g.boundingSphere.center.distanceTo(n)<reach+g.boundingSphere.radius);
      const size=n.type==='hall'?116:n.type==='grotto'?2:8;
      const sites=[],p=new THREE.Vector3(),normal=p.clone();
      for(let j=0;j<size*55 && sites.length<size && near.length;j++){
        const rock=near[Math.floor(rnd()*near.length)];
        const {position:pos,normal:nor}=rock.attributes;
        const idx=Math.floor(rnd()*pos.count);
        p.fromBufferAttribute(pos,idx);
        if (rock.matrix) p.applyMatrix4(rock.matrix);
        const r2=((p.x-n.x)/n.rx)**2+((p.y-n.y)/n.ry)**2+((p.z-n.z)/n.rz)**2;
        if(r2>1.29||p.y>-.8) continue;
        normal.fromBufferAttribute(nor,idx).normalize();
        if(Math.abs(normal.y)>.76 || sites.some(s=>s.p.distanceToSquared(p)<1.1)) continue;
        const q=p.clone().addScaledVector(normal,.39);
        if(WF.field(q.x,q.y,q.z)<.22 || Colliders.resolve(q,.3)) continue;
        const x=new THREE.Vector3(normal.z,0,-normal.x).normalize();
        const z=x.clone().cross(normal);
        const frame=new THREE.Matrix4().makeBasis(x,normal,z).setPosition(p);
        const scale=.7+.83*rnd(), mix=rnd();
        const pose=angle=>frame.clone().multiply(new THREE.Matrix4().makeRotationY(angle))
          .scale(new THREE.Vector3(scale,scale,scale));
        sites.push({p:p.clone(),normal:normal.clone(),room:n.id,variant:Math.floor(4*rnd()),
          sponge:mix<.8?pose(rnd()*6.28):null, hydroid:mix>.44?pose(rnd()*1.18-.59):null});
      }
      this.sites.push(...sites);
    }
    this.batches=[];
    for(const [key,build] of [['sponge',spongeColony],['hydroid',hydroidColony]]){
      const mat=colonyMaterial(key==='hydroid',this.time);
      for(const fine of [false,true]){
        for(let i=0;i<4;i++){
          const capacity=this.sites.filter(s=>s[key]&&s.variant===i).length;
          const m=new THREE.InstancedMesh(build(73+i,fine),mat,capacity);
          m.name=key==='hydroid'?'羽状水螅':'多孔海绵';
          m.frustumCulled=false;
          m.receiveShadow=true;
          m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          m.count=0;
          this.batches.push(m);
          group.add(m);
        }
      }
    }
  }
  update(camera,time,view) {
    this.time.value=time;
    for(const m of this.batches) m.count=0;
    const fine2=this.low?8:30;
    for(const site of this.sites){
      const d2=site.p.distanceToSquared(camera);
      if(d2>24**2 || (view && view.planes.some(plane=>plane.distanceToPoint(site.p)<-2))) continue;
      const i=site.variant+(d2<fine2?4:0);
      if(site.sponge){
        const m=this.batches[i];
        m.setMatrixAt(m.count++,site.sponge);
      }
      if(site.hydroid && d2<14**2){
        const m=this.batches[i+8];
        m.setMatrixAt(m.count++,site.hydroid);
      }
    }
    for(const m of this.batches){
      m.visible=m.count>0;
      if(m.visible) m.instanceMatrix.needsUpdate=true;
    }
  }
}
