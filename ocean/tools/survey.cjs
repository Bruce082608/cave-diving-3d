// 不开浏览器：各海域可测绘的格子数，以及绕一圈能测到多少。node ocean/tools/survey.cjs
const fs = require('fs'), path = require('path'), vm = require('vm'), { load, root } = require('./lib.cjs');
const { W, ctx } = load(['ocean/src/27_sea_map.js']), src = fs.readFileSync(path.join(root, 'ocean/src/71_sea_survey.js'), 'utf8').split('\nif (SEA)')[0];
Object.assign(ctx, { WF: W, bi: a => a, UI: { discovery: n => console.log('  完成', n) }, audio: { hallDiscovery() {} } });
const T = vm.runInContext(`${src}; class Explore { constructor() { this.cells = new Map(); } decode(k) { return k; } addCell(k) { this.cells.set(k, 1); } }; const game = { explore: new Explore() }; SeaSurvey.start(); ({ SeaSurvey, game })`, ctx);
const q = T.SeaSurvey; console.log('可测绘', (q.open * 400 / 1e6).toFixed(2), 'km²');
for (const z of q.zones) {
  // 顺着同心圈游，圈距 60 m，离海床 12 m
  let len = 0; for (let r = Math.max(8, z.r - 26); r > 0; r -= 60) for (let a = 0; a < 6.283; a += 3 / r) { const x = z.x + Math.cos(a) * r, y0 = W.heightFast(x, z.z + Math.sin(a) * r); if (y0 > -1.5) continue; T.game.explore.addCell({ x, y: Math.min(-1, y0 + 12), z: z.z + Math.sin(a) * r }); len += 3; }
  console.log(z.name, z.cells.size, '格', q.share(z) + '%', '游程约', Math.round(len), 'm');
}
