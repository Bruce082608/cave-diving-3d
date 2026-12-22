// node tools/test_abyss.mjs — 真实种子、岩面场、骨架与碰撞，不需要 WebGL。
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src = file => readFileSync(new URL('../src/'+file, import.meta.url),'utf8');
const lib = readFileSync(new URL('../assets/lib/three.module.min.js', import.meta.url));
const THREE = await import('data:text/javascript;base64,'+lib.toString('base64'));
const {generateWorld,WORLD_CODE,WF,WhaleFall,Colliders,atHiddenAbyssFloor} = vm.runInNewContext([
  src('10_boot.js').match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],src('20_worldcode.js'),src('25_worldgen.js'),
  src('45_decor.js').split('function spireGeo(')[0],src('48_whale_fall.js'),
  '({generateWorld,WORLD_CODE,WF,WhaleFall,Colliders,atHiddenAbyssFloor})'
].join('\n'),{THREE,ALL_PATCHED:[],waterShader:p=>new THREE.ShaderMaterial(p)});
const fish = vm.runInNewContext(src('48_abyss.js').match(/this.fish = (\[[\s\S]+?\])\.map/)[1]);
const worker=vm.runInNewContext(`(${WORLD_CODE.toString()})()`);
for(const seed of [2617,2601,123,267,54264,726]) {
  const world=generateWorld(seed,WORLD_CODE()), r=world.hiddenAbyss;
  WF.setup(world.prims,seed,world.bounds); worker.setup(world.prims,seed,world.bounds);
  Colliders.list.length=0; Colliders.map.clear();
  const fall = new WhaleFall(r,seed), [bones,spores] = fall.group.children;
  const pt=(x,y,z)=>new THREE.Vector3(x,y,z).applyMatrix4(fall.group.matrix);
  const field=p=>WF.field(p.x,p.y,p.z);
  const min=[Infinity,Infinity];
  for(const [i,z] of [0,9].entries()) for(let h=1.4;h<=128;h+=.25) {
    const p=pt(0,h,z), f=field(p);
    min[i]=Math.min(min[i],f);
    assert.equal(f,worker.field(p.x,p.y,p.z));
    assert(!Colliders.resolve(p,.42));
  }
  assert(Math.min(...min)>.5,`${seed}: descent ${min}`);
  assert(atHiddenAbyssFloor(r,pt(0,.85,0)) && !atHiddenAbyssFloor(r,pt(0,4,0)));
  assert(field(pt(0,55,-11))<0 && field(pt(0,43,-11))>2);
  assert(field(pt(12,4,-19))>1 && field(pt(4,3,-19))<0);
  const swim=fish.map(([y,rx,rz])=>{
    let m=Infinity;
    for(let a=0;a<Math.PI*2;a+=.04) for(let b=-2.5;b<2.6;b+=.5)
      m=Math.min(m,WF.field(r.x+rx*Math.cos(a),r.y+y+b,r.z+rz*Math.sin(a)));
    return +m.toFixed(2);
  });
  assert(Math.min(...swim)>2,`${seed}: swim ${swim}`);
  for(const mesh of [bones,spores]) for(const attr of Object.values(mesh.geometry.attributes)) assert(attr.array.every(Number.isFinite));
  assert(bones.geometry.index.array.every(i=>i<bones.geometry.attributes.position.count));
  assert(Colliders.resolve(pt(-1,5.65,-6.8),.42));
  fall.update(.1,pt(0,20,9),720); assert.equal(fall.wake.value,-1);
  fall.update(.5,pt(0,12,9),720); assert.equal(fall.wake.value,.5);
  fall.update(0,pt(0,5,9),720); assert.equal(fall.wake.value,.5);
  fall.update(.1,pt(0,65,9),720); assert(!fall.group.visible && fall.wake.value===-1);
  console.log(seed,'descent',min.map(v=>v.toFixed(2)),'fish',swim,'triangles',bones.geometry.index.count/3);
}
