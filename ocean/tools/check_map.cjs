// node ocean/tools/check_map.cjs [输出目录]  检查洞穴：洞顶厚度、洞口是否敞开、中心线是否走得通，并导出平面图数据
const fs = require('fs'), path = require('path'), {load} = require('./lib.cjs');
const X = load(['ocean/src/27_sea_map.js']), {W} = X;
X.ctx.SEA_SEED = 7170419;
W.setup(new Float32Array(0), 1, [-1280, -330, -1280, 1280, 130, 1280]);
const w = X.seaWorld(W.height);
W.setup(w.prims, w.seed, w.bounds);
let bad = 0;
const say = (...a) => { bad++; console.log('！', ...a); };
for (const n of w.nodes) {
  if (n.type === 'cenote') { console.log('潜点', n.name.padEnd(5, '　'), '海床', n.cen.bottom.toFixed(1)); continue; }
  const H = W.height(n.x, n.z), roof = H - (n.y + n.ry);
  // 洞口要能从节点中心水平或向上走到开阔水域：沿 16 个方向找最远能到的地方
  let open = 0;
  for (let i = 0; i < 24; i++) for (const up of [0, .35, 1.2]) {
    const a = i * Math.PI / 12, l = Math.hypot(1, up), dx = Math.cos(a) / l, dz = Math.sin(a) / l, dy = up / l;
    let t = 0; while (t < 60 && W.field(n.x + dx * t, n.y + dy * t, n.z + dz * t) > .5) t += .5;
    if (n.y + dy * t > W.height(n.x + dx * t, n.z + dz * t) + .3) open++;
  }
  const hole = w.holes.some(h => Math.hypot(h.x - n.x, h.z - n.z) < n.rx);
  if (n.open && !open && !hole) say(n.key, n.name, '标了洞口但不通开阔水域，海床', H.toFixed(1), '顶', (n.y + n.ry).toFixed(1));
  if (!n.open && roof < 2.5) say(n.key, n.name || '', '洞顶太薄', roof.toFixed(1));
  if (W.field(n.x, n.y, n.z) < 1.5) say(n.key, '中心太窄', W.field(n.x, n.y, n.z).toFixed(2));
}
let len = 0;
for (const e of w.edges) {
  len += e.len;
  const A = w.nodes[e.a], B = w.nodes[e.b];
  let min = 9, thin = 99, at = null;
  for (const p of e.tun.pts) {
    const f = W.field(p.x, p.y, p.z); if (f < min) { min = f; at = p; }
    const near = [A, B].some(n => Math.hypot(p.x - n.x, p.z - n.z) < Math.max(n.rx, n.rz) + 4);
    if (!near) thin = Math.min(thin, W.height(p.x, p.z) - p.y - p.r);
  }
  if (min < .62) say(A.key + '-' + B.key, '最窄处', min.toFixed(2), at && [at.x, at.y, at.z].map(v => v.toFixed(0)).join());
  if (thin < 2) say(A.key + '-' + B.key, '上方岩层只有', thin.toFixed(1));
}
for (const h of w.holes) { let ok = true; for (let y = h.y + 1; y > h.y - 6; y -= .5) if (W.field(h.x + h.r * .1, y, h.z) < .6) ok = false; if (!ok) say('天窗堵住', h.x, h.z, h.y.toFixed(1)); }
console.log('节点', w.nodes.length, '水道', w.edges.length, '总长', (len / 1000).toFixed(2), 'km  图元', w.prims.length / 12, ' 问题', bad);
if (process.argv[2]) fs.writeFileSync(path.join(process.argv[2], 'map.json'), JSON.stringify({nodes: w.nodes.map(n => [n.key || n.name, n.x, n.y, n.z, n.rx, n.rz, n.name || '']), edges: w.edges.map(e => e.tun.pts.map(p => [p.x, p.y, p.z, p.r])), holes: w.holes}));
// 单次取值耗时
for (const [name, x, y, z] of [['开阔', 200, -20, -760], ['崖壁旁', -60, -50, -541], ['洞里', 24, -41, -764]]) { const t = performance.now(); let s = 0; for (let i = 0; i < 40000; i++) s += W.field(x + i % 7 * .1, y, z); console.log(name, 'field', ((performance.now() - t) / 40).toFixed(2), 'µs', (s / 40000).toFixed(2)); }
for (const [i, j, k, c] of [[0, -1, -37, false], [1, -2, -32, true], [-3, -2, -23, true], [2, -1, -25, false]]) { const t = performance.now(), r = W.chunk(i, j, k, 40, c); console.log('网格块', i, j, k, (performance.now() - t).toFixed(0), 'ms', r ? r.pos.length / 4 + ' 顶点 ' + r.idx.length / 3 + ' 面' : '空'); }
{ const t = performance.now(), r = W.light(-120, -136, -760, 80, 48, 80, 3, [.2, .95, .2]); console.log('天光体积', (performance.now() - t).toFixed(0), 'ms', r.length); }
