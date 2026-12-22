// node tools/make_rescue_sites.mjs — 为全服共探的搜寻委托挑选地点，写入 server/rescue-sites.json。换常驻图后重新运行。
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../src/' + file + '.js', import.meta.url), 'utf8');
const { generateWorld, WORLD_CODE, WF, marchY } = vm.runInNewContext([
  read('10_boot').match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
  read('20_worldcode'), read('25_worldgen'), read('45_decor').match(/function marchY[\s\S]*?\n}/)[0],
  '({generateWorld, WORLD_CODE, WF, marchY})'].join('\n'), {});
const world = generateWorld(2617, WORLD_CODE(), true);
let hash = world.seed | 0;
for (const v of world.prims) hash = Math.imul(hash ^ Math.round(v * 1000), 16777619);
const terrain = `contact-v2:1:${world.prims.length}:${hash >>> 0}`;
WF.setup(world.prims, world.seed, world.bounds);

// 只用有绳可循的主洞道：从绳边走开几米，落在开阔、平坦、能直接看到绳的洞底。
let state = 26170;
const rnd = () => (state = Math.imul(state ^ state >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0, (state >>> 0) / 4294967296);
const open = (x, y, z, r) => WF.field(x, y, z) > r;
const sites = [];
for (const t of world.tunnels) for (let i = 3; i < t.pts.length - 3; i++) {
  const p = t.pts[i];
  if (p.y > -9 || p.y < -72 || world.cenotes.some(c => Math.hypot(p.x - c.x, p.z - c.z) < 38)) continue;
  for (let k = 0; k < 5; k++) {
    const a = rnd() * Math.PI * 2, d = 2 + rnd() * 5, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    const clear = [.25, .5, .75, 1].every(f => open(p.x + (x - p.x) * f, p.y, p.z + (z - p.z) * f, .7));
    const floor = clear && marchY(x, p.y, z, -1, 9);
    if (!floor) continue;
    const level = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([u, v]) => marchY(x + u, floor + 1, z + v, -1, 3));
    if (level.some(y => y == null || Math.abs(y - floor) > .5) || !open(x, floor + .8, z, .7)) continue;
    const at = [x, floor + .08, z].map(v => Math.round(v * 100) / 100);
    if (sites.some(s => Math.hypot(...s.map((v, j) => v - at[j])) < 26)) continue;
    sites.push(at);
    break;
  }
}
writeFileSync(new URL('../server/rescue-sites.json', import.meta.url),
  '{"terrain":' + JSON.stringify(terrain) + ',"sites":[\n' + sites.map(s => JSON.stringify(s)).join(',\n') + '\n]}\n');
const depths = sites.map(s => -s[1]).sort((a, b) => a - b);
console.log(terrain, sites.length, '处，深度', depths[0], '–', depths.at(-1), '中位', depths[depths.length >> 1]);
