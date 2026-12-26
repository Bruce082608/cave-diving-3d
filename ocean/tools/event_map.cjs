// node ocean/tools/event_map.cjs  给限时共探的服务生成地图说明 ocean/server/palau.json：地形指纹、范围、补给瓶和搜寻委托的地点。
// 改了 27_sea_map.js 或地形后重跑。补给瓶的位置取自岸站绳上的挂点，test_event.cjs 会核对。
const fs = require('fs'), path = require('path'), {load, root} = require('./lib.cjs');
const X = load(['ocean/src/27_sea_map.js']), {W} = X;
X.ctx.SEA_SEED = 7170419;
W.setup(new Float32Array(0), X.ctx.SEA_SEED, [-1272, -300, -1272, 1272, 130, 1272]);
const w = X.seaWorld(W.height); W.setup(w.prims, w.seed, w.bounds);
let hash = w.seed | 0; for (const v of w.prims) hash = Math.imul(hash ^ Math.round(v * 1000), 16777619);
let state = 71704; const rnd = () => (state = Math.imul(state ^ state >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0, (state >>> 0) / 4294967296);
const floor = (x, y, z, max) => { for (let d = 0; d < max; d += .05) if (W.field(x, y - d, z) <= 0) return y - d; return null; };
const sites = [];
for (const t of w.tunnels) for (let i = 2; i < t.pts.length - 2; i++) {
  const p = t.pts[i]; if (p.y > -9 || p.y < -72) continue;
  for (let k = 0; k < 6; k++) {
    const a = rnd() * Math.PI * 2, d = 1 + rnd() * 4, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    if (![.25, .5, .75, 1].every(f => W.field(p.x + (x - p.x) * f, p.y, p.z + (z - p.z) * f) > .7)) continue;
    const y = floor(x, p.y, z, 9); if (y == null) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([u, v]) => { const q = floor(x + u, y + 1, z + v, 3); return q == null || Math.abs(q - y) > .5; }) || W.field(x, y + .8, z) < .7) continue;
    const at = [x, y + .08, z].map(v => Math.round(v * 100) / 100);
    if (sites.some(s => Math.hypot(...s.map((v, j) => v - at[j])) < 40)) continue;
    sites.push(at); break;
  }
}
const old = path.join(root, 'ocean/server/palau.json'), tanks = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2])) : fs.existsSync(old) ? JSON.parse(fs.readFileSync(old)).tanks : [];
fs.mkdirSync(path.dirname(old), {recursive: true});
fs.writeFileSync(old, JSON.stringify({id: 'PALAUSEA', key: 'palau', name: '全服共探 · 帕劳', terrain: `sea-v1:${w.prims.length}:${hash >>> 0}`, seed: w.seed, reach: 1300, places: w.nodes.length, squeezes: w.squeezes.length, tanks, sites}) + '\n');
console.log(w.prims.length, hash >>> 0, '地点', w.nodes.length, '窄道', w.squeezes.length, '搜寻点', sites.length, '气瓶', tanks.length);
