// node tools/test_guidelines.mjs —— 复现绳段穿岩的位置。只建附近网格，按四种采样间距落岩钉。
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read = name => readFileSync(new URL('../src/' + name + '.js', import.meta.url),'utf8');
const three = readFileSync(new URL('../assets/lib/three.module.min.js', import.meta.url));
const THREE = await import('data:text/javascript;base64,' + three.toString('base64'));
const decor = read('45_decor');
const {generateWorld, WORLD_CODE, buildGuidelines, WF, planChunks, runJob, looseParts, dropLoose, seatGuidelinesOnMesh, rayChunkMeshes} =
  vm.compileFunction([
    read('10_boot').match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
    read('20_worldcode'), read('25_worldgen'), read('30_mesher').split('async function generateChunks')[0],
    decor.match(/function rayChunkMeshes\([\s\S]*?\n\}/)[0],
    decor.match(/function segMeshClear\([\s\S]*?(?=function pushAnchorHardware)/)[0],
    'return {generateWorld, WORLD_CODE, buildGuidelines, WF, planChunks, runJob, looseParts, dropLoose, seatGuidelinesOnMesh, rayChunkMeshes}'
  ].join('\n'), ['THREE','rayData'])(THREE,m=>m);

function nearby(world,h,at) {
  world.voxel=h;
  const jobs=planChunks(world,h,28).jobs.filter(({o,n,h:step})=>
    at.every((v,i)=>v+10>o[i] && v-10<o[i]+(n[i]+1)*step));
  const rows=jobs.map(j=>runJob(WF,j)).filter(m=>m.pos);
  for (const m of rows) m.loose=looseParts(m);
  dropLoose(rows);
  return rows.map(r=>{
    const pos=Float32Array.from(r.pos,(v,i)=>r.center[i%3]+v/1024);
    return {pos,idx:r.idx,worldSphere:new THREE.Box3().setFromArray(pos).getBoundingSphere(new THREE.Sphere())};
  });
}

for (const [seed,a,b,at] of [
  [93505843,3,9,[-313.5,-24.3,124.5]], [76715640,3,12,[85.8,-19.6,288.4]],
  [14431310,30,53,[-269.9,-88.8,174.9]], [35209689,33,57,[-47,-83.9,-331.6]],
  [85189991,50,61,[279.1,-70.5,-197.36]], [51436184,18,36,[-95.66,-56.51,-160.56]],
  [10575468,53,61,[205.52,-98.32,-296.26]], [10575468,61,65,[205.52,-98.32,-296.26]],
  [39511651,35,55,[-252.03,-55.88,3]], [35060204,24,53,[-108.17,-67.04,-205.87]],
  [97573711,64,66,[-14.85,-100.76,-170.42]]
]) {
  const world=generateWorld(seed,WORLD_CODE());
  WF.setup(world.prims,seed,world.bounds);
  const lines=buildGuidelines(world), hubs=world.lineNodes, center=new THREE.Vector3(...at);
  const index=lines.findIndex(l=>l.edge.a===a && l.edge.b===b);
  assert(index>=0,'没有找到复现用的主绳 '+seed);
  let low=Infinity;
  for (const h of [1.15,1,.9,.8]) {
    const meshes=nearby(world,h,at);
    const laid=lines.map(l=>({...l,pts:l.pts.map(p=>p.clone()),ties:l.ties.map(t=>({...t}))}));
    world.lineNodes=new Map([...hubs].map(([id,node])=>[id,{...node,pos:node.pos.clone()}]));
    seatGuidelinesOnMesh(world,laid,meshes);
    const {pts}=laid[index];
    assert(pts[0].equals(world.lineNodes.get(a).pos) && pts.at(-1).equals(world.lineNodes.get(b).pos));
    let checked=0;
    for (let i=1;i<pts.length;i++) {
      const x=pts[i-1], y=pts[i];
      if (Math.min(x.distanceTo(center),y.distanceTo(center))>5) continue;
      const dir=y.clone().sub(x), len=dir.length(), n=Math.ceil(len/.06);
      const tag=`#${seed} · ${h} m · 第 ${i} 段`;
      assert(!rayChunkMeshes(x,dir.normalize(),len,meshes),tag+' 穿过三角网格');
      for (let j=0;j<=n;j++) {
        const p=x.clone().lerp(y,j/(n||1)), f=WF.field(p.x,p.y,p.z);
        assert(f>0,tag+' 穿过碰撞面 '+f);
        low=Math.min(low,f);
      }
      checked++;
    }
    assert(checked && meshes.length,'没有检查到问题位置 '+seed);
  }
  console.log('PASS',seed,'四种精度，最小碰撞场值',low.toFixed(3));
}
