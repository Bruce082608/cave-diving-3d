// 某点周围离岩石多远：node ocean/tools/clear.cjs x,y,z,半径x,半径y,半径z …
const {load} = require('./lib.cjs'), {W, ctx} = load(['ocean/src/27_sea_map.js']), vm = require('vm');
vm.runInContext('var SEA_SEED = 7170419;', ctx); const w = ctx.X.seaWorld(W.height); W.setup(w.prims, w.seed, w.bounds);
for (const a of process.argv.slice(2)) { const [x, y, z, rx = 4, ry = 2, rz = rx] = a.split(',').map(Number); let m = 1e9; for (let i = 0; i < 24; i++) for (const q of [-1, 0, 1]) m = Math.min(m, W.field(x + Math.cos(i * .262) * rx * Math.sqrt(1 - q * q * .6), y + q * ry, z + Math.sin(i * .262) * rz * Math.sqrt(1 - q * q * .6))); console.log(a, '中心', W.field(x, y, z).toFixed(1), '边缘', m.toFixed(1)); }
