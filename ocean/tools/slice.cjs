// 切开看：node ocean/tools/slice.cjs 输出.ppm 轴 固定值 a0 a1 b0 b1 步长   轴 z：横 x 竖 y；轴 x：横 z 竖 y；轴 y：横 x 竖 z
const fs = require('fs'), {load} = require('./lib.cjs'), X = load(['ocean/src/27_sea_map.js']), {W} = X; X.ctx.SEA_SEED = 7170419;
W.setup(new Float32Array(0), 1, [-1272, -300, -1272, 1272, 130, 1272]); const w = X.seaWorld(W.height); W.setup(w.prims, w.seed, w.bounds);
for (const job of process.argv.slice(2)) {
  const [out, ax, ...r] = job.split(','), [c, a0, a1, b0, b1, st] = r.map(Number), nx = Math.round((a1 - a0) / st), ny = Math.round((b1 - b0) / st), px = Buffer.alloc(nx * ny * 3);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = a0 + i * st, b = ax === 'y' ? b0 + j * st : b1 - j * st, [x, y, z] = ax === 'z' ? [a, b, c] : ax === 'x' ? [c, b, a] : [a, c, b], f = W.field(x, y, z), g = ax !== 'y' && Math.abs(b / 10 - Math.round(b / 10)) < st / 20 ? 30 : 0;
    const v = f <= 0 ? [214, 190, 140] : y > 0 ? [240, 248, 252] : [70, 150, 200]; for (let k = 0; k < 3; k++) px[(j * nx + i) * 3 + k] = v[k] - g;
  }
  fs.writeFileSync(out, Buffer.concat([Buffer.from(`P6 ${nx} ${ny} 255\n`), px]));
}
