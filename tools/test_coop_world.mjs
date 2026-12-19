// node tools/test_coop_world.mjs — 联机复现房主的单机洞穴：旧存档种子生成结果不变，复现结果与单机一致，坏记录退回联机洗牌。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../src/' + file + '.js', import.meta.url), 'utf8');
const load = worldgen => vm.runInNewContext([
  read('10_boot').match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
  read('20_worldcode'), worldgen, '({generateWorld, WORLD_CODE})'
].join('\n'), {});
const now = load(read('25_worldgen'));
const hash = w => {
  let h = w.seed | 0;
  for (const v of w.prims) h = Math.imul(h ^ Math.round(v * 1000), 16777619);
  return [h >>> 0, w.prims.length, w.nodes.length, w.nodes.map(n => n.name || '').join('|')].join(':');
};
const old = process.argv[2] && load(readFileSync(process.argv[2], 'utf8'));
for (const seed of [2617, 3061, 921, 48213377, 10000001]) {
  const solo = now.generateWorld(seed, now.WORLD_CODE());
  assert.equal(solo.gen.length, 3);
  if (old) assert.equal(hash(solo), hash(old.generateWorld(seed, old.WORLD_CODE())), '单机洞穴不应改变 ' + seed);
  // 经过 JSON（出发配置）后复现，必须和房主的单机洞穴相同
  const gen = JSON.parse(JSON.stringify(solo.gen));
  const copy = now.generateWorld(seed, now.WORLD_CODE(), gen);
  assert.equal(hash(copy), hash(solo), '复现应与单机一致 ' + seed);
  assert.equal(copy.gen, null);
  // 没有房主记录或记录损坏时，按原来的联机洗牌生成（各端一致）
  const shared = now.generateWorld(seed, now.WORLD_CODE(), true);
  const broken = now.generateWorld(seed, now.WORLD_CODE(), gen.map(g => ({ ...g, p: g.p.slice(1) })));
  assert.equal(hash(broken), hash(shared));
}
console.log('PASS: solo worlds unchanged, host replay matches solo, bad records fall back to shared shuffle');
