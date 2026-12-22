// 滴水形成的钟乳群按裂缝成排生长。形状库只生成一次，摆放和碰撞不依赖画质。
// detail：0 低 / 1 中 / 2 高。中档约为高档三角形的四成，轮廓与碰撞不变。
function flowstoneGeometry(seed, pendant, detail) {
  const rnd=mulberry32(seed), phase=rnd()*6.28, {sin,cos}=Math;
  const sides=[14,24,40][detail], rows=[16,28,46][detail], geo=new KarstMesh();
  const flutes=5+Math.floor(5*rnd()), tilt=rnd()*.17-.085;
  const color=pendant?[.92,.88,.77]:[.87,.79,.64];
  const rings=pendant?3:4+Math.floor(4*rnd());
  geo.strip(rows,sides,(i,j,a)=>{
    const t=i/rows, h=t*1.07-.07;
    const theta=a+.07*sin(t*4+phase);
    const flute=sin(theta*flutes+phase)+.48*sin(theta*(flutes+3)+phase*4);
    const crease=Math.pow(.5+.5*cos(theta*flutes+.21*sin(21*t+a)),4);
    const band=t*rings+.08*sin(a*3+phase)+.045*flute;
    const lip=Math.pow(.5+.5*sin(6.28*band),3);
    const fall=pendant ? (1-t)**.78 : (1-t**3)**.5;
    const r=fall*(.81+.39*Math.exp(-t*10)+.103*flute+.073*sin(3*a+phase)
      +.04*sin(2*a+t*6)+lip*(pendant?.073:.122)-.088*crease+.03*sin(band*22+theta));
    const v=new THREE.Vector3(r*cos(a)+tilt*t,h*(pendant?-1:1),r*sin(a)*.87+.048*sin(7*t));
    return [v,color,(.63+.37*t+.13*lip-.28*crease+.04*flute)*(.95+.06*sin(47*t+a))];
  });
  // 同一滴水带上有细管和次峰，长短、偏心量随主峰变化。
  const shoots=pendant?6:4;
  for(let j=0;j<shoots;j++){
    const a=phase+j*2.4, d=.64+.38*rnd(), length=.21+rnd()*.54;
    const width=(pendant?.09:.2)+rnd()*.23;
    const n=[6,10,14][detail];
    geo.strip(n,[5,8,11][detail],(i,k,u)=>{
      const t=i/n, y=-.09+t*(length+.09);
      const rib=.086*sin(5*u+a)+.076*cos(y*43+sin(u*3));
      const radius=width*(1+rib)*(pendant?(1-t)**.66:Math.sqrt(1-t**3));
      const p=new THREE.Vector3(cos(a)*d*(1-.16*t)+radius*cos(u),pendant?-y:y,
        sin(a)*d*.82*(1-.19*t)+radius*sin(u));
      return [p,color,.56+.37*t+rib];
    });
  }
  // 朝下生长时反转绕序，避免三平面岩纹与光照的法线指向石体内部。
  if(pendant) geo.index.reverse();
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(geo.pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(geo.rgb,3));
  g.setIndex(geo.index);
  g.computeVertexNormals();
  compactNormals(g);
  return g;
}

// 每根石头按自身粗细和到相机的距离选细分：近处高模，中距中模，远处低模。
// 只有近、中两档进手电阴影；石头越粗，换模距离越远。换模带 1.5 米回差，来回游动时不闪。
const FLOW_LOD={sets:[],changed:false,view:new THREE.Frustum(),matrix:new THREE.Matrix4()};
// 检测细长石柱的包围盒，避免一根石头入镜就把整个厅的高模画进屏幕和阴影图。
function stoneIn(frustum,s) {
  for (const p of frustum.planes) {
    const n=p.normal;
    if (n.x*s.x+n.y*s.y+n.z*s.z+p.constant <
        -(Math.abs(n.x)+Math.abs(n.z))*s.width-Math.abs(n.y)*s.height) return false;
  }
  return true;
}
function updateFlowstoneLod(cam,scale){
  camera.updateWorldMatrix(true,false);
  const {view,matrix}=FLOW_LOD;
  view.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  let beam=null;
  if(flashlight.castShadow && flashlight.intensity>0) {
    flashlight.updateWorldMatrix(true,false);
    flashlight.target.updateWorldMatrix(true,false);
    flashlight.shadow.updateMatrices(flashlight);
    beam=flashlight.shadow.getFrustum();
  }
  for(const set of FLOW_LOD.sets) if(set.assign(cam,scale,view,beam)) FLOW_LOD.changed=true;
}
function buildFlowstones(world,group,clear,detail) {
  if (typeof detail === 'boolean') detail = detail ? 0 : 2;
  const mat=patchMaterial(new THREE.MeshStandardMaterial({
    vertexColors:true,roughness:.59,side:THREE.DoubleSide
  }),{tri:true,silt:.07});
  ALL_PATCHED.push(mat);
  // 由近及远的细分档；band 0/1/2 = 近/中/远 映射到其中一档。
  const tiers=[detail,...(detail>1?[1]:[]),...(detail>0?[0]:[])];
  const shapes=tiers.map(t=>Array.from({length:8},(_,i)=>flowstoneGeometry(i*117+39,i<4,t)));
  const tierOf=[[0,0,0],[0,0,1],[0,1,2]][tiers.length-1];
  const V=THREE.Vector3, pose=new THREE.Object3D();
  let total=0;
  for(const n of world.nodes){
    if(!n.formation) continue;
    const hall=n.type==='hall', small=n.type==='grotto';
    const rnd=mulberry32(world.seed^Math.imul(n.id+1,0x391da));
    const stones=[], perForm=new Array(8).fill(0);
    const center=new V(n.x,n.y,n.z);
    const phase=rnd()*6.28, runs=hall?28:small?3:9;
    for(let k=0;k<runs;k++){
      const a=phase+k*2.4, r=.28+.53*rnd(), hanging=k%3!==1;
      const cx=n.x+Math.cos(a)*n.rx*r, cz=n.z+Math.sin(a)*n.rz*r;
      const angle=a+1+rnd(), dx=Math.cos(angle),dz=Math.sin(angle);
      const count=hanging?(hall?26:12):(hall?10:6);
      const extent=Math.min(n.rx,n.rz)*(.1+.19*rnd());
      const height=n.ry*(hanging?.28+.46*rnd():.45+.7*rnd());
      const tint=new THREE.Color().setRGB(.88+.12*rnd(),.81+.14*rnd(),.74+.24*rnd());
      for(let j=0;j<count;j++){
        const t=j?2*rnd()-1:0, across=(rnd()-.5)*extent*.31;
        const x=cx+extent*t*dx-across*dz, z=cz+extent*t*dz+across*dx;
        const dir=hanging?1:-1, max=n.ry*1.3+1;
        const y=marchY(x,n.y,z,dir,max);
        if(y==null) continue;
        const root=new V(x,y,z);
        if(Math.abs(WF.field(x,y,z))>.14 || dir*WF.grad(x,y,z,_g3)[1]>-.34) continue;
        const len=height*(j?(.16+.74*rnd()**2)*(1-.41*Math.abs(t)):1);
        const rad=len*(hanging?.045+.053*rnd():.084+.074*rnd());
        const tip=new V(x,y-dir*len,z);
        if(len<.33 || !clear(root,tip,rad*1.35) || WF.field(x,tip.y,z)<.2 ||
           Colliders.resolve(tip.clone(),rad*.45)) continue;
        const turn=rnd()*6.28, squash=.81+rnd()*.45, form=(hanging?0:4)+Math.floor(rnd()*4);
        // 根部整圈埋进岩面，斜坡上按最低的一侧加深，露出的长度不变。跨在陡坎边上的不要。
        const need=rootDepth(x,y,z,dir,rad*1.3,Math.min(1.6,.3+len*.4));
        if(need==null) continue;
        const tall=(len+need+.24)/1.07;
        pose.position.set(x,y-dir*(len-tall),z).sub(center);
        pose.rotation.y=turn;
        pose.scale.set(rad,tall,rad*squash);
        pose.updateMatrix();
        // 距离按石体中段计算，长石帘的上下两端不会差出一档。
        const mid=y-dir*len*.53;
        stones.push({form,matrix:pose.matrix.clone(),tint,x,y:mid,z,width:rad*2.8+.12,height:len*.65+.25,near:12+10*rad,mid:25+20*rad,band:2});
        perForm[form]++;
        if(rad>.075){
          const id=hanging?'tite':'mite';
          Colliders.add(x,y,z,x,mid,z,rad*.83,id);
          Colliders.add(x,mid,z,x,tip.y+dir*rad*.42,z,rad*(hanging?.33:.51),id);
        }
        total++;
      }
    }
    if(!stones.length) continue;
    const root=new THREE.Group();
    root.position.copy(center);
    const meshes=tiers.map((_,ti)=>perForm.map((count,form)=>{
      if(!count) return null;
      const mesh=new THREE.InstancedMesh(shapes[ti][form],mat,count);
      mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(count*3),3);
      mesh.name=(form<4?'钟乳石帘/':'流石笋群/')+n.name;
      // 远处一档不投影；只有一档（低画质）时本来就不开阴影。
      mesh.castShadow=ti<tiers.length-1;
      mesh.userData.lodShadow=true;
      // 需要投影的实例排在最前，阴影通道只绘制这一段。
      mesh.onBeforeShadow=()=>{ mesh.mainCount=mesh.count; mesh.count=mesh.shadowCount; };
      mesh.onAfterShadow=()=>{ mesh.count=mesh.mainCount; };
      mesh.receiveShadow=true;
      root.add(mesh);
      return mesh;
    }));
    const fill=()=>{
      for(const row of meshes) for(const m of row) if(m) m.count=m.shadowCount=0;
      for(const cast of [true,false]) for(const s of stones){
        if(s.hidden || !!s.cast!==cast) continue;
        const m=meshes[tierOf[s.band]][s.form];
        m.setMatrixAt(m.count,s.matrix); m.setColorAt(m.count,s.tint); m.count++;
        if(cast) m.shadowCount++;
      }
      for(const row of meshes) for(const m of row) if(m){
        m.visible=m.count>0;
        m.castShadow=m.shadowCount>0;
        if(!m.count) continue;
        m.instanceMatrix.needsUpdate=true; m.instanceColor.needsUpdate=true;
        m.computeBoundingSphere();
      }
    };
    const set={assign(cam,scale,view,beam){
      if(!root.visible) return false;
      let changed=false;
      for(const s of stones){
        const d=Math.sqrt((s.x-cam.x)**2+(s.y-cam.y)**2+(s.z-cam.z)**2);
        const b=d<s.near*scale+(s.band===0?1.5:0)?0:d<s.mid*scale+(s.band<2?1.5:0)?1:2;
        const cast=!!beam && tierOf[b]<tiers.length-1 && stoneIn(beam,s);
        const hidden=!cast && !stoneIn(view,s);
        if(hidden!==s.hidden || cast!==s.cast || (!hidden && tierOf[b]!==tierOf[s.band])) changed=true;
        s.band=b; s.cast=cast; s.hidden=hidden;
      }
      if(changed) fill();
      return changed;
    }};
    fill();
    FLOW_LOD.sets.push(set);
    // 石群不再移动，只换各档实例：算一次世界矩阵，之后每帧跳过。
    root.updateMatrixWorld(true);
    root.traverse(o=>{ o.matrixAutoUpdate=false; });
    group.add(root);
  }
  return total;
}
