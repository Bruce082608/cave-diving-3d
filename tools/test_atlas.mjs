// node tools/test_atlas.mjs — 使用游戏实际的光锥、胶囊索引及连续计时。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../src/' + file + '.js',import.meta.url),'utf8');
const lib = readFileSync(new URL('../assets/lib/three.module.min.js',import.meta.url));
const THREE = await import('data:text/javascript;base64,'+lib.toString('base64'));
const V = THREE.Vector3, origin=new V(0,-8,0);
const U = {
  uLPos:{value:origin}, uLDir:{value:new V(0,0,-1)}, uLCone:{value:new THREE.Vector2(Math.cos(.16),.998)},
  uLCol:{value:new V(54,52,50)}, uBeamLoss:{value:.072}
};
const fish={f:[]}, wallLife={sites:[]}, game={world:{nodes:[]}};
const deepLife={group:{visible:true},routes:[],catfish:{fish:[]},clusters:[]};
let calls=0, saved=0, blocked=false;
const {DiveAtlas,Colliders,entries}=vm.runInNewContext([
  read('10_boot').match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
  read('45_decor').split('function jitterGeo')[0],
  read('75_atlas'),
  '({DiveAtlas,Colliders,entries:ATLAS_ENTRIES})'
].join('\n'),{THREE,U,fish,game,wallLife,deepLife,abyssFish:null,camera:{position:origin},
  WF:{field:(x,y,z)=>blocked && z<-1.4 && z>-1.9 ? -1 : 3}, traceField:()=>5,
  achievementNotice(){calls++;}, CareerDive:{revisit:()=>false,observe(){},scan(){}}, DiveProfile:{collected(){saved++;}}});
assert.equal(entries.length,new Set(entries.map(e=>e.id)).size);
assert.ok(entries.every(e=>e.name && e.note && e.habitat));
const atlas=new DiveAtlas();
atlas.photo=()=>null;
const tick=(n,active=true)=>{for(let i=0;i<n;i++) atlas.update(.05,active);};
const small=()=>({on:true,fade:1,species:0,size:.21,p:new V(0,-8,-4)});
fish.f.push(small());
tick(9);
assert.equal(atlas.found.size,0);
fish.f[0]=small();
tick(9);
U.uLCol.value.x=0; tick(1);
U.uLCol.value.x=54; tick(9);
tick(1,false); tick(9);
U.uLDir.value.set(1,0,0); tick(1);
U.uLDir.value.set(0,0,-1);
blocked=true; tick(11);
blocked=false;
assert.equal(saved,0);
Colliders.add(-1,-8,-2,1,-8,-2,.4,'col');
tick(10);
assert.ok(atlas.found.has('col') && !atlas.found.has('silver'));
Colliders.list.length=0; Colliders.map.clear();
tick(9);
assert.ok(!atlas.found.has('silver'));
tick(1);
assert.equal(atlas.found.get('silver').depth,8);
tick(30);
assert.equal(calls,2);
assert.equal(saved,2);
deepLife.routes.push({matrix:new THREE.Matrix4().makeTranslation(0,-8,-5),center:new V(0,-8,-5)});
game.world.nodes.push({name:'巨人厅',x:0,y:-8,z:-4,rx:20,ry:12,rz:20});
tick(10);
assert.ok(atlas.found.has('shark') && atlas.found.has('pillars'));
const restored=new DiveAtlas([...atlas.found.values(),{id:'invalid',depth:9},null]);
assert.deepEqual([...restored.found.keys()],[...atlas.found.keys()]);
assert.equal(new DiveAtlas().found.size,0);
console.log('PASS: beam, timing, interruption, independent targets, occlusion, discovery and save restore');
