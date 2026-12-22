// 从游戏里取出潜水员网格（摆成给侧挂瓶让位的姿势），供 diver.py 渲染。先 node build.js。
const fs=require('fs'),path=require('path'),{pathToFileURL}=require('url'),puppeteer=require('puppeteer-core');
const ROOT=path.join(__dirname,'../..'),OUT=process.env.KIT_OUT||path.join(ROOT,'data/kit');fs.mkdirSync(OUT,{recursive:true});
(async()=>{const b=await puppeteer.launch({channel:'chrome',args:['--use-angle=d3d11']});try{const p=await b.newPage();
p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto(pathToFileURL(ROOT+'/洞穴潜水.html').href+'?debug&seed=2617');
await p.waitForSelector('#loading.hidden',{timeout:90000});
const r=await p.evaluate(()=>{
  const {THREE,buildDiverPattern,buildDiverModel}=__dbg;
  const pat=buildDiverPattern(0xe0601c);
  const m=buildDiverModel(new THREE.MeshBasicMaterial(),0xe0601c,pat);
  m.loopRig.scale.setScalar(1);m.hoses.scale.setScalar(1);
  for(const l of m.limbs){ // A-pose：手臂外展，给两肋侧挂瓶让位
    l.arm.rotation.z=l.s*.62; l.arm.rotation.x=.05;
    l.elbow.rotation.z=-l.s*.34; l.elbow.rotation.x=-.36;
    l.hip.rotation.z=l.s*.075; l.knee.rotation.z=-l.s*.03;
  }
  m.mesh.updateMatrixWorld(true); m.mesh.skeleton.update();
  const pos=pat.geo.attributes.position,nor=pat.geo.attributes.normal,n=pos.count,P=new Float32Array(n*3),N=new Float32Array(n*3),v=new THREE.Vector3(),w=new THREE.Vector3();
  for(let i=0;i<n;i++){v.fromBufferAttribute(pos,i);w.copy(v).addScaledVector(new THREE.Vector3().fromBufferAttribute(nor,i),.001);
    m.mesh.applyBoneTransform(i,v);m.mesh.applyBoneTransform(i,w);P.set([v.x,v.y,v.z],i*3);w.sub(v).normalize();N.set([w.x,w.y,w.z],i*3);}
  const b64=a=>{const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s);};
  const tot=pat.geo.index.count;
  return {n,tris:tot/3,pos:b64(P),nor:b64(N),col:b64(m.mesh.geometry.attributes.color.array),sur:b64(pat.geo.attributes.surface.array),uv:b64(pat.geo.attributes.uv.array),
    idx:b64(new Uint32Array(pat.geo.index.array)),pieces:pat.pieces.map((q,i)=>[q.bone.name,q.start,pat.pieces[i+1]?.start??tot]),
    bones:Object.fromEntries(m.mesh.skeleton.bones.map(b=>[b.name,b.getWorldPosition(new THREE.Vector3()).toArray()]))};
});
const d={};for(const k of ['pos','nor','col','sur','uv','idx'])fs.writeFileSync(OUT+'/diver_'+k+'.bin',Buffer.from(r[k],'base64'));
fs.writeFileSync(OUT+'/diver.json',JSON.stringify({n:r.n,pieces:r.pieces,bones:r.bones}));
console.log(r.n,r.tris,[...new Set(r.pieces.map(q=>q[0]))].join(' '),JSON.stringify(r.bones).slice(0,900));
}finally{await b.close();}})();
