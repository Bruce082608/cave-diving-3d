// 找花园鳗能安家的沙地：坡缓、少珊瑚。node ocean/tools/sand.cjs 中心x,中心z,范围 …
const {load} = require('./lib.cjs'), {W, ctx} = load(['ocean/src/27_sea_map.js']), vm = require('vm');
vm.runInContext('var SEA_SEED = 7170419;', ctx); const w = ctx.X.seaWorld(W.height); W.setup(w.prims, w.seed, w.bounds);
for (const a of process.argv.slice(2)) {
  const [cx, cz, R] = a.split(',').map(Number), out = [];
  for (let x = cx - R; x <= cx + R; x += 12) for (let z = cz - R; z <= cz + R; z += 12) {
    let live = 0, sand = 0, sl = 0, n = 0; const h = W.height(x, z); if (h > -5 || h < -40) continue;
    for (let i = 0; i < 24; i++) { const an = i * 2.4, r = 14 * Math.sqrt((i + .5) / 24), X = x + Math.cos(an) * r, Z = z + Math.sin(an) * r, m = W.masks(X, Z), g = W.ground(X, Z); live += m[1]; sand += m[0]; sl += Math.hypot(g[1], g[2]); n++; }
    out.push([x, z, +h.toFixed(1), +(live / n).toFixed(2), +(sand / n).toFixed(2), +(sl / n).toFixed(2)]);
  }
  out.sort((a, b) => a[3] + a[5] * .5 - b[3] - b[5] * .5); console.log(a, 'x z 深 活礁 沙 坡'); out.slice(0, 6).forEach(o => console.log('  ', o.join(' ')));
}
