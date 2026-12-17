// 滴水形成的钟乳群按裂缝成排生长。形状库只生成一次，摆放和碰撞不依赖画质。
function flowstoneGeometry(seed, pendant, low) {
  const rnd=mulberry32(seed), phase=rnd()*6.28, {sin,cos}=Math;
  const sides=low?14:40, rows=low?16:46, geo=new KarstMesh();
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
    const n=low?6:14;
    geo.strip(n,low?5:11,(i,k,u)=>{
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
  return g;
}

function buildFlowstones(world,group,clear,low) {
  const mat=patchMaterial(new THREE.MeshStandardMaterial({
    vertexColors:true,roughness:.59,side:THREE.DoubleSide
  }),{tri:true,silt:.07});
  mat.defines.CD_FLOWSTONE='';
  ALL_PATCHED.push(mat);
  const forms=Array.from({length:8},(_,i)=>flowstoneGeometry(i*117+39,i<4,low));
  const distant=low?forms:Array.from({length:8},(_,i)=>flowstoneGeometry(i*117+39,i<4,true));
  const V=THREE.Vector3, pose=new THREE.Object3D();
  let total=0;
  for(const n of world.nodes){
    if(!n.formation) continue;
    const hall=n.type==='hall', small=n.type==='grotto';
    const rnd=mulberry32(world.seed^Math.imul(n.id+1,0x391da));
    const batches=forms.map(()=>[]);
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
        // 从岩面多埋入一小段，避免低画质网格与精确场值的偏差露出根部。
        pose.position.set(x,y+dir*.12,z).sub(center);
        pose.rotation.y=rnd()*6.28;
        pose.scale.set(rad,len+.12,rad*(.81+rnd()*.45));
        pose.updateMatrix();
        const slot=(hanging?0:4)+Math.floor(rnd()*4);
        batches[slot].push({matrix:pose.matrix.clone(),tint});
        if(rad>.075){
          const mid=y-dir*len*.53, id=hanging?'tite':'mite';
          Colliders.add(x,y,z,x,mid,z,rad*.83,id);
          Colliders.add(x,mid,z,x,tip.y+dir*rad*.42,z,rad*(hanging?.33:.51),id);
        }
        total++;
      }
    }
    // 整厅共用一次距离判断。近景保留主脊与伴生细管，远景降低截面分段数。
    const lod=new THREE.LOD();
    lod.position.copy(center);
    function level(shapes, distance){
      const layer=new THREE.Group();
      batches.forEach((items,i)=>{
        if(!items.length) return;
        const mesh=new THREE.InstancedMesh(shapes[i],mat,items.length);
        items.forEach(({matrix,tint},j)=>{mesh.setMatrixAt(j,matrix);mesh.setColorAt(j,tint);});
        mesh.name=(i<4?'钟乳石帘/':'流石笋群/')+n.name;
        mesh.castShadow=mesh.receiveShadow=true;
        mesh.computeBoundingSphere();
        layer.add(mesh);
      });
      lod.addLevel(layer,distance,.08);
    }
    level(forms,0);
    if(!low) level(distant,Math.max(n.rx,n.ry,n.rz)+6);
    group.add(lod);
  }
  return total;
}
