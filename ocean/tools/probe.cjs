// node ocean/tools/probe.cjs x,z [x,z …]  打印海床高度、坡度与遮罩
const {load} = require('./lib.cjs'), {W} = load();
W.setup(new Float32Array(0), 1, [-1280, -330, -1280, 1280, 130, 1280]);
for (const a of process.argv.slice(2)) { const [x, z] = a.split(',').map(Number), g = W.ground(x, z), m = W.masks(x, z); console.log(a.padEnd(12), 'H', g[0].toFixed(1).padStart(7), ' 坡', Math.hypot(g[1], g[2]).toFixed(2), ' 岩珊草沙', m.map(v => v.toFixed(2)).join(' ')); }
