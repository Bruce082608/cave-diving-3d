// node tools/test_glow.mjs — 使用可控现实时间验证读档、逐根衰减，以及逐像素只算最近 8 根。
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const THREE=await import('data:text/javascript;base64,'+Buffer.from(read('assets/lib/three.module.min.js')).toString('base64'));
const main=read('src/80_main.js'), render=read('src/40_render.js');
let wall=1000000;
const game={t:0,glowsticks:[]}, worldGroup=new THREE.Group();
const {restore,snapshot,step,U}=vm.runInNewContext([
  'const ROPE_COLORS=[{}], SETTINGS={};',read('src/10_boot.js').match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
  render.match(/function glowTexture[\s\S]+?\n}/)[0],
  'const U={uGlow:{value:glowTexture(3)},uGlowCount:{value:0}};',
  main.match(/const glowGeometry =[\s\S]+?(?=function interact\()/)[0],
  main.match(/const GLOW_LIT_MAX[\s\S]+?\nfunction updateGlowsticks[\s\S]+?\n}/)[0],
  'function restore(save){',main.match(/if \(Array.isArray\(save\?\.glowsticks\)\) \{[\s\S]+?\n  }/)[0],'}',
  '({restore,step:updateGlowsticks,U,snapshot:()=>({',main.match(/glowsticks: game\.glowsticks\.map.*/)[0],'})})'
].join('\n'),{THREE,game,worldGroup,camera:new THREE.PerspectiveCamera(),Date:{now:()=>wall}});
restore({updatedAt:wall-300000,glowsticks:[[1,2,3],[4,5,6,wall-600000],[0,0,0,NaN],
  ...Array.from({length:256},()=>[0,0,0,wall])]});
step(0);
assert.equal(game.glowsticks.length,257);
assert.equal(U.uGlowCount.value,8);
assert.equal(U.uGlow.value.image.height,3);
assert(Array.from(U.uGlow.value.image.data.slice(0,32)).every(Number.isFinite));
assert.equal(game.glowsticks[0].strength,.5);
game.t+=100000; step(.01);
assert.equal(game.glowsticks[0].strength,.5);
const save=snapshot();
wall+=600000; step(0);
assert.equal(worldGroup.children.length,0);
assert.equal(U.uGlowCount.value,0);
wall=1000000+299999; restore(save); step(0);
assert.equal(game.glowsticks.length,257);
assert(game.glowsticks[0].strength>0 && game.glowsticks[0].strength<.001);
wall++; step(0);
assert.equal(U.uGlowCount.value,8);
assert.equal(game.glowsticks[0].strength,.5);
wall+=300000; step(0);
assert.equal(worldGroup.children.length,0);
// 一串 20 根、离相机 1..20 米：只取最近 8 根，近处满亮，入选边界附近渐隐，名额外为零。
restore({updatedAt:wall,glowsticks:Array.from({length:20},(_,i)=>[i+1,0,0,wall])});
step(0);
assert.equal(U.uGlowCount.value,8);
const lit=[];
for (let i=0;i<8;i++) lit.push([U.uGlow.value.image.data[i*4],U.uGlow.value.image.data[i*4+3]]);
lit.sort((a,b)=>a[0]-b[0]);
assert.deepEqual(lit.map(([x])=>x),[1,2,3,4,5,6,7,8]);
assert(Math.abs(lit[0][1]-1.65)<1e-6 && lit[7][1]>0 && lit[7][1]<lit[6][1] && lit[6][1]<=1.65);
console.log('PASS: wall-clock fade, 10-minute expiry, legacy and new saves, nearest-8 lighting and cleanup');
