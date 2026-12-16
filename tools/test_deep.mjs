// node tools/test_deep.mjs — 使用实际地图和 Three.js 几何体，不启动浏览器。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
const library = readFileSync(new URL('../assets/lib/three.module.min.js', import.meta.url));
const THREE = await import('data:text/javascript;base64,' + library.toString('base64'));
const game = {};
const calls = [];
const audio = { lanternCall(...args) { calls.push(args); return 2.5; } };
const U = { uFluorite: {value: Array.from({length:3}, () => new THREE.Vector4())} };
const { generateWorld, WORLD_CODE, WF, dayAt, DeepLife, restoreAchievements, ACHIEVEMENTS } = vm.runInNewContext([
  read('10_boot.js').match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
  read('20_worldcode.js'), read('25_worldgen.js'),
  read('40_render.js').match(/const DAY_FADE_Y = .*/)[0],
  read('80_main.js').match(/function dayAt\(p\) \{[\s\S]*?\n\}/)[0],
  read('45_decor.js').split('function jitterGeo')[0],
  read('49_deep_life.js'), read('75_achievements.js'),
  '({generateWorld, WORLD_CODE, WF, dayAt, DeepLife, restoreAchievements, ACHIEVEMENTS})'
].join('\n'), { THREE, game, audio, U, ALL_PATCHED: [], waterShader: p => new THREE.ShaderMaterial(p) });

for (const seed of [2617, 2601]) {
  const world = game.world = generateWorld(seed, WORLD_CODE());
  WF.setup(world.prims, seed, world.bounds);
  const hall = world.nodes.find(n => n.name === '永夜殿');
  const shaft = world.cenotes[0];
  // 2617 的百米洞厅与井口几乎垂直重叠。连井口正下方也不能有天光。
  assert.equal(dayAt({...hall,y:-101.8}), 0);
  assert.equal(dayAt({...shaft,y:-100}), 0);
  assert.equal(dayAt({...shaft,y:-12}), Math.exp(-12*.028));
  let prev = 1;
  for (let y=0;y>=-100;y--) {
    const day = dayAt({...shaft,y});
    assert.ok(day <= prev && day >= 0);
    prev = day;
  }
  const life = new DeepLife(world);
  assert.ok(life.clusters.length && life.routes.length);
  for (const [i, a] of life.routes.entries()) for (const b of life.routes.slice(i+1)) {
    assert.ok(a.center.distanceTo(b.center) >= a.radius + b.radius + 6);
  }
  for (const {p} of life.clusters) {
    assert.ok(p.y <= -85 && Math.abs(WF.field(p.x,p.y,p.z)) < .12);
  }
  for (const fish of life.routes) for (let i=0;i<96;i++) {
    const p = life.position(fish, i*Math.PI/48);
    assert.ok(p.y < -85 && WF.field(p.x,p.y,p.z) > .55*fish.size);
  }
  life.update(.1, new THREE.Vector3().copy(hall));
  assert.ok(life.stones.count && life.fish.count);
  life.update(.1,life.clusters[0].halo);
  assert.notEqual(U.uFluorite.value[0].w,0);
  const fish = life.routes[0], listener = new THREE.Object3D();
  const near = life.position(fish,fish.phase+life.time*fish.speed).clone();
  near.x -= .5;
  calls.length = 0;
  life.callIn = 0;
  life.update(0,near,listener);
  assert.equal(calls.length,0);
  life.update(.01,near,listener);
  life.update(.01,near,listener);
  assert.equal(calls.length,1);
  assert.ok(calls[0][0] > .95 && calls[0][1] < 1 && calls[0][2] === fish.size);
  assert.ok(life.callIn >= 5.5 && life.callIn <= 9.5);
  life.update(1.8,near,listener);
  assert.equal(life.fish.instanceColor.getY(0),1);
  life.update(.8,near,listener);
  assert.equal(life.fish.instanceColor.getY(0),0);
  assert.equal(calls.length,1);
  // 玩家静止，所有鱼都在绘制范围以外，仍能连续听见不同轮次的叫声。
  const far = new THREE.Vector3(Math.max(...life.routes.map(f=>f.center.x))+80,-90,hall.z);
  life.update(0,far,listener);
  assert.equal(calls.length,1);
  for(let i=0;i<200;i++) life.update(.1,far,listener);
  assert.equal(life.fish.count,0);
  assert.ok(calls.length>=3 && calls.slice(1).every(([pan,d])=>Math.abs(pan)<=1 && d>48));
  const count=calls.length;
  life.update(30,new THREE.Vector3(shaft.x,-12,shaft.z),listener);
  assert.equal(calls.length,count);
  assert.ok(!life.group.visible && U.uFluorite.value.every(v=>v.w===0));
  assert.ok(restoreAchievements({achievements:['abyssEmissary']},world).has('abyssEmissary'));
  assert.equal(Object.values(ACHIEVEMENTS).at(-1).name,'凝视深渊');
  console.log(seed,life.clusters.length,'clusters,',life.routes.length,'fish. Deep water checks passed.');
}
