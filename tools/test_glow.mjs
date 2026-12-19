// node tools/test_glow.mjs — 使用可控现实时间验证读档、逐根衰减和光源纹理扩容。
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const THREE=await import('data:text/javascript;base64,'+Buffer.from(read('assets/lib/three.module.min.js')).toString('base64'));
const main=read('src/80_main.js'), render=read('src/40_render.js');
let wall=1000000;
const game={t:0,glowsticks:[]}, worldGroup=new THREE.Group();
const {restore,snapshot,step,U}=vm.runInNewContext([
  read('src/10_boot.js').match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
  render.match(/function glowTexture[\s\S]+?\n}/)[0],
  'const U={uGlow:{value:glowTexture()},uGlowCount:{value:0}};',
  main.match(/const glowGeometry =[\s\S]+?(?=function interact\()/)[0],
  main.match(/function updateGlowsticks[\s\S]+?\n}/)[0],
  'function restore(save){',main.match(/if \(Array.isArray\(save\?\.glowsticks\)\) \{[\s\S]+?\n  }/)[0],'}',
  '({restore,step:updateGlowsticks,U,snapshot:()=>({',main.match(/glowsticks: game\.glowsticks\.map.*/)[0],'})})'
].join('\n'),{THREE,game,worldGroup,camera:new THREE.PerspectiveCamera(),Date:{now:()=>wall}});
restore({updatedAt:wall-300000,glowsticks:[[1,2,3],[4,5,6,wall-600000],[0,0,0,NaN],
  ...Array.from({length:256},()=>[0,0,0,wall])]});
step(0);
assert.equal(U.uGlowCount.value,257);
assert.equal(U.uGlow.value.image.height,2);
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
assert.equal(U.uGlowCount.value,256);
assert.equal(game.glowsticks[0].strength,.5);
wall+=300000; step(0);
assert.equal(worldGroup.children.length,0);
console.log('PASS: wall-clock fade, 10-minute expiry, legacy and new saves, 257 lights and cleanup');
