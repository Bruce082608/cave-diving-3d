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
    read('45_decor').split('function jitterGeo')[0], read('45_decor').match(/const LineIndex = [\s\S]*?\n};/)[0],
    '({generateWorld, WORLD_CODE, WF, buildGuidelines, buildFlowstones, karstClearance, Colliders, WallLife})'
  ].join('\n'), { THREE, ALL_PATCHED: [], patchMaterial: m=>m });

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
    geometry.setAttribute('normal',new THREE.BufferAttribute(data.nor,3));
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
  life.update(s.p,2);
  assert.ok(life.batches[s.variant+4].count && life.batches[s.variant+12].count);
  group.traverse(m=>{
    if(!m.isMesh) return;
    for(const attr of Object.values(m.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
  });
  life.update(q.set(900,900,900),3);
  assert.ok(life.batches.every(m=>!m.visible && !m.count));
  console.log('两档细节、网格附着、顺序一致性、远距剔除通过');
}
