// node tools/test_halls.mjs — 同时验证场、生成网格、附着点与障碍物。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../src/' + file + '.js', import.meta.url), 'utf8');
const library = readFileSync(new URL('../assets/lib/three.module.min.js', import.meta.url));
const THREE = await import('data:text/javascript;base64,' + library.toString('base64'));
const { generateWorld, WORLD_CODE, WF, buildGuidelines, buildFlowstones, karstClearance, Colliders, WallLife } =
  vm.runInNewContext([
    read('10_boot').match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
    read('20_worldcode'), read('25_worldgen'), read('43_karst'), read('43_flowstone'), read('43_wall_life'),
    read('45_decor').split('function spireGeo(')[0], read('45_decor').match(/const LineIndex = [\s\S]*?\n};/)[0],
    '({generateWorld, WORLD_CODE, WF, buildGuidelines, buildFlowstones, karstClearance, Colliders, WallLife})'
  ].join('\n'), { THREE, performance, Int8Array, Uint8Array, ALL_PATCHED: [], patchMaterial: m=>m });

for (const seed of [2617, 2601, 921]) {
  const world = generateWorld(seed, WORLD_CODE());
  WF.setup(world.prims, seed, world.bounds);
  const worker = vm.runInNewContext('(' + WORLD_CODE.toString() + ')()');
  worker.setup(world.prims, seed, world.bounds);
  const halls = world.nodes.filter(n=>n.type==='hall');
  const lines = buildGuidelines(world);
  const region = {...world, nodes:halls};
  Colliders.map.clear();
  Colliders.list.length=0;
  const group = new THREE.Group();
  const clear = karstClearance(world,lines);
  const count = buildFlowstones(region,group,clear,seed===921);
  assert.ok(count>100*halls.length);
  for (const n of halls) {
    // 内部存在岩柱与开阔水域，且有多层顶板或平台。
    let rock=0, water=0, levels=0;
    for (let u=-.6;u<.61;u+=.08) for(let v=-.6;v<.61;v+=.08) {
      const x=n.x+u*n.rx, z=n.z+v*n.rz;
      const d=WF.field(x,n.y,z);
      assert.equal(d,worker.field(x,n.y,z));
      if (d<-.2) rock++;
      if (d>2) water++;
      let layers=0, wet=false;
      for (let y=n.y-n.ry; y<n.y+n.ry;y+=.5) {
        const open=WF.field(x,y,z)>.2;
        if (!wet && open) layers++;
        wet=open;
      }
      if (layers>1) levels++;
    }
    assert.ok(rock && water>40 && levels, n.name+' '+[rock,water,levels]);
  }
  const q=new THREE.Vector3();
  for(const {pts} of world.tunnels) for(const p of pts) {
    if(!halls.some(n=>q.copy(n).distanceTo(p)<Math.max(n.rx,n.rz))) continue;
    assert.ok(WF.field(p.x,p.y,p.z)>.32);
    assert.ok(!Colliders.resolve(q.copy(p),.32));
  }
  for(const {pts} of lines) for(let i=1;i<pts.length;i++) {
    const steps=Math.ceil(pts[i-1].distanceTo(pts[i])/.18);
    for(let k=0;k<steps;k++){
      q.lerpVectors(pts[i-1],pts[i],k/steps);
      if(world.nodes.some(n=>n.formation && q.distanceTo(n)<Math.max(n.rx,n.rz))){
        assert.ok(WF.field(q.x,q.y,q.z)>.15, '岩面遮挡主绳 '+seed+' '+q.toArray());
      }
      assert.ok(!Colliders.resolve(q,.28), '石柱遮挡主绳');
    }
  }
  console.log(seed,halls.length,'座大厅',count,'组钟乳石、石笋');
  if(seed!==2617) continue;
  const chunks=[];
  for(const n of halls){
    const data=worker.meshChunk(n.x-13,n.y-11,n.z-13,32,27,32,.8);
    assert.ok(data && data.idx.length>1000);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(data.pos,3));
    geometry.setAttribute('normal',new THREE.BufferAttribute(new Int8Array(data.nor),3,true));
    geometry.setIndex(new THREE.BufferAttribute(data.idx,1));
    geometry.computeBoundingSphere();
    chunks.push({geometry});
  }
  const life=new WallLife(region,chunks,group,false);
  const other=new WallLife(region,chunks.reverse(),new THREE.Group(),true);
  assert.deepEqual(life.sites,other.sites);
  for(const n of halls){
    const sites=life.sites.filter(s=>s.room===n.id);
    assert.ok(sites.some(s=>s.hydroid) && sites.some(s=>s.sponge));
  }
  const roots=new Set();
  for(const {geometry:g} of chunks) {
    const a=g.attributes.position;
    for(let i=0;i<a.count;i++) roots.add(q.fromBufferAttribute(a,i).toArray().join());
  }
  for(const s of life.sites) assert.ok(roots.has(s.p.toArray().join()));
  const s=life.sites.find(s=>s.sponge && s.hydroid);
  // 海绵沿岩面铺开：一座大厅的群落要盖住成片的岩壁，不是孤立的一团。
  for(const n of halls) {
    const area=life.sites.filter(s=>s.room===n.id && s.sponge).reduce((sum,{skin:{pos,index}})=>{
      const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
      for(let i=0;i<index.length;i+=3) {
        a.fromArray(pos,3*index[i]); b.fromArray(pos,3*index[i+1]).sub(a); c.fromArray(pos,3*index[i+2]).sub(a);
        sum+=b.cross(c).length()/2;
      }
      return sum;
    },0);
    assert.ok(area>150,n.name+' 群落面积 '+area.toFixed(0));
    assert.ok(life.sites.filter(s=>s.room===n.id).reduce((sum,s)=>sum+s.tufts.length,0)>60);
  }
  // 水螅成丛：绝大多数在一米内有同伴。
  const tufts=life.sites.flatMap(s=>s.tufts.map(m=>new THREE.Vector3().setFromMatrixPosition(m)));
  assert.ok(tufts.filter(a=>tufts.some(b=>a!==b && a.distanceTo(b)<1)).length>tufts.length*.9);
  life.finish(s);
  life.update(s.p,2);
  const grown=life.live.get(s);
  assert.ok(grown.mesh[1].visible && !grown.mesh[0].visible && grown.shells.count>5);
  assert.ok(grown.mesh[0].geometry.index.count*4<grown.mesh[1].geometry.index.count);
  assert.ok(life.batches.slice(4).some(m=>m.count));
  // 长出来的表面贴着岩壁，厚度在几十厘米以内。
  { const g=grown.mesh[1].geometry, used=new Set(g.index.array); let off=0;
    for(const i of used) { q.fromBufferAttribute(g.attributes.position,i).add(s.p); if(Math.abs(WF.field(q.x,q.y,q.z))>.55) off++; }
    assert.ok(off<used.size*.02,'离开岩壁的顶点 '+off+'/'+used.size); }
  group.traverse(m=>{
    if(!m.isMesh) return;
    for(const attr of Object.values(m.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
  });
  life.update(q.set(900,900,900),3);
  assert.ok(life.batches.every(m=>!m.visible && !m.count));
  assert.ok(!life.live.size,'远处的群落已释放');
  console.log('两档细节、网格附着、顺序一致性、远距剔除通过');
}
