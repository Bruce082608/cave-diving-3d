// node tools/test_seating.mjs — 悬空石块会被清掉，石笋、钟乳石、落石的根部整圈埋在岩石里。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../src/' + file + '.js', import.meta.url), 'utf8');
const library = readFileSync(new URL('../assets/lib/three.module.min.js', import.meta.url));
const THREE = await import('data:text/javascript;base64,' + library.toString('base64'));
const { generateWorld, WORLD_CODE, WF, planChunks, runJob, looseParts, dropLoose, buildDecor, buildGuidelines, SPIRE_ROOT } =
  vm.runInNewContext([
    read('10_boot').match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
    read('20_worldcode'), read('25_worldgen'), read('30_mesher').split('async function generateChunks')[0],
    read('43_karst'), read('45_decor').split('// ---------- 引导绳渲染')[0], read('45_decor').match(/const LineIndex = [\s\S]*?\n};/)[0],
    // 地标群另有测试，这里只看散布的石笋、石柱和落石
    'buildKarst=()=>0; buildFlowstones=()=>0;',
    '({generateWorld,WORLD_CODE,WF,planChunks,runJob,looseParts,dropLoose,buildDecor,buildGuidelines,SPIRE_ROOT})',
  ].join('\n'), { THREE, ALL_PATCHED: [], patchMaterial: m => m, Q: () => ({ geo: 0 }), buildFlowstones: null });

const seed = 2617, h = .9, world = generateWorld(seed, WORLD_CODE());
world.voxel = h;
WF.setup(world.prims, seed, world.bounds);

// 已知这里有两块石头浮在水里，后一块跨在两个网格块之间。只算它们周围的网格块。
for (const at of [[6.2, -42.7, -183], [-40.8, -40, -342.8]]) {
const rock = new THREE.Vector3(...at), reach = 4;
const jobs = planChunks(world, h, 28).jobs.filter(({ o, n, h: s }) =>
  rock.toArray().every((v, a) => v + reach > o[a] && v - reach < o[a] + (n[a] + 1) * s));
const rows = jobs.map(j => runJob(WF, j)).filter(m => m.pos);
for (const m of rows) m.loose = looseParts(m);
const near = m => {
  let count = 0;
  for (const i of m.idx) if (rock.distanceTo(new THREE.Vector3(...[0, 1, 2].map(a => m.pos[3 * i + a] / 1024 + m.center[a]))) < 1.2) count++;
  return count;
};
const total = () => rows.reduce((s, m) => s + near(m), 0), triangles = () => rows.reduce((s, m) => s + m.idx.length, 0);
assert(WF.field(...rock) < 0 && total() > 60, '样本石块还在原处');
const before = triangles(), rocks = dropLoose(rows);
assert(rocks.length >= 1);
assert.equal(total(), 0, '网格里已经没有这块石头');
assert(triangles() > before * .9, '洞壁不受影响');
WF.clearRocks(rocks);
assert.equal(WF.field(...rock), 1, '碰撞也一起清掉');
WF.clearRocks([]);
console.log('清掉悬空石块', rocks.length, '涉及网格块', jobs.length);
}

// 根部整圈采样：每个点都要在岩石里。
const group = new THREE.Group(), m4 = new THREE.Matrix4(), v = new THREE.Vector3();
const material = new THREE.MeshStandardMaterial();
buildDecor(world, material, material, group, buildGuidelines(world), []);
let checked = 0;
const bare = { tite: 0, mite: 0, col: 0 }, seen = { tite: 0, mite: 0, col: 0, rock: 0 };
for (const mesh of group.children) {
  const p = mesh.geometry.attributes.position, ys = Array.from({ length: p.count }, (_, i) => p.getY(i));
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const type = lo < -.95 ? 'tite' : Math.abs(lo - SPIRE_ROOT) < .01 ? 'mite' : lo === 0 ? 'col' : 'rock';
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m4);
    seen[type]++;
    if (type === 'rock') continue;
    const ends = type === 'tite' ? [hi] : type === 'mite' ? [lo] : [lo, hi];
    const open = ys.some((y, k) => ends.some(e => Math.abs(y - e) < 1e-6)
      && WF.field(...v.fromBufferAttribute(p, k).applyMatrix4(m4)) > .02);
    if (open) bare[type]++;
    checked++;
  }
}
console.log('抽查', JSON.stringify(seen), '根部露出', JSON.stringify(bare));
assert(seen.tite > 3000 && seen.mite > 1200 && seen.col > 30 && seen.rock > 120, '洞里的石头没有变稀');
assert((bare.tite + bare.mite + bare.col) / checked < .01, '根部不露在水里');
