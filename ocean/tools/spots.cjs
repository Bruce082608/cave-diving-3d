// 核对鱼群和大型动物的位置：离海床、岩壁够不够远。node ocean/tools/spots.cjs
const {load, root} = require('./lib.cjs'), fs = require('fs'), path = require('path'), {W, ctx} = load(['ocean/src/27_sea_map.js']), vm = require('vm');
vm.runInContext('var SEA_SEED = 7170419;', ctx); const w = ctx.X.seaWorld(W.height); W.setup(w.prims, w.seed, w.bounds);
const src = fs.readFileSync(path.join(root, 'ocean/src/44_sea_fauna.js'), 'utf8'), cut = src.slice(src.indexOf('const SEA_SCHOOLS'), src.indexOf('const SeaFauna'));
vm.runInContext(cut.replace(/const /g, 'var '), ctx);
for (const s of ctx.SEA_SCHOOLS) {
  if (s.at) { const [x, y, z] = s.at, r = s.radius || Math.max(...s.spread), h = s.tall ? s.tall / 2 : s.spread[1], top = y + h, low = y - h; let min = 1e9; for (let a = 0; a < 12; a++) for (const q of [low, y, top]) min = Math.min(min, W.field(x + Math.cos(a * .52) * r, q, z + Math.sin(a * .52) * r)); console.log(s.m.padEnd(16), s.form, s.at.join(), '海床', W.height(x, z).toFixed(1), '中心', W.field(x, y, z).toFixed(1), '边缘最近', min.toFixed(1), min < 0 ? '  ← 撞到岩石' : ''); }
}
if (process.argv[2]) { const [cx, cz, R, need] = process.argv[2].split(',').map(Number), out = []; for (let x = cx - R; x <= cx + R; x += 8) for (let z = cz - R; z <= cz + R; z += 8) { let m = 1e9; for (const y of [-20, -32, -44]) for (let a = 0; a < 8; a++) m = Math.min(m, W.field(x + Math.cos(a * .785) * need, y, z + Math.sin(a * .785) * need)); if (m > 1) out.push([Math.hypot(x - cx, z - cz) | 0, x, z, +m.toFixed(1), W.height(x, z) | 0]); } out.sort((a, b) => a[0] - b[0]); console.log(out.slice(0, 12).map(o => o.join(' ')).join('\n')); }
