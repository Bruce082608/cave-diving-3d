// =====================================================================
//  训练水域：潜水学校专用的固定小地图，与玩家存档的洞穴分开。九门课共用一张图：
//  天坑（0）—— 主绳 —— 转角（1）—— 训练厅（2）—— 岔路口（3）—— 东厅（4）/ 北厅（5）
//   ├ 洞口室（6）：没有主绳，学员自己布线
//   ├ 训练厅旁的支洞（7）：没有主绳，练跳线
//   └ 井口（8）—— 四十米厅（9）—— 百米厅（10）：减压与深潜
//  返回值与 generateWorld 同形，后续建网格、布绳、岸站沿用同一套流程。只有通向 hall 的路会铺主绳。
// =====================================================================
const SCHOOL_SEED = 240418;
function schoolWorld() {
  const seed = SCHOOL_SEED, prims = [];
  const cen = { id: 0, x: 0, z: 0, R: 24, name: '训练天坑', bottom: -20, bell: 4, mound: 12.5 };
  const room = (type, x, y, z, rx, ry, rz, name) => ({ x, y, z, type, tier: 0, rx, ry, rz, fk: .56, name, adj: [] });
  const nodes = [
    { x: 0, y: cen.bottom + 5.5, z: 0, type: 'cenote', tier: 0, cen, rx: cen.R, ry: 6, rz: cen.R, name: cen.name, adj: [] },
    room('junction', 47, -17, 16, 6.5, 4.2, 6.5),
    room('chamber', 79, -20, 30, 12, 6.5, 11, '风铃厅'),
    room('junction', 107, -24, 13, 6.5, 4.4, 6.5),
    room('hall', 140, -28, 36, 14, 7, 13, '石林厅'),
    room('hall', 134, -26, -20, 14, 7, 12, '帷幔厅'),
    room('junction', 47, -14.5, -24, 9, 4.8, 8),
    room('junction', 74, -19, 66, 7.5, 4.6, 7.5),
    room('junction', 12, -25, -40, 8, 5, 8),
    room('chamber', 15, -45, -48, 13, 6.5, 12, '水晶厅'),
    room('hall', 6, -96, -62, 19, 10, 17, '幽蓝厅'),
  ];
  nodes.forEach((n, i) => { n.id = i; });
  const edges = [], tunnels = [];
  // [起点, 终点, 半径, 横向弯曲, 竖向弯曲, 收窄处半径]
  for (const [a, b, r0, bow, dip, neck] of [
    [0, 1, 3.3, 4, -1], [1, 2, 2.8, -4, 1.2], [2, 3, 2.4, 4, -1.4, 1.35], [3, 4, 2.7, 4, 1], [3, 5, 2.5, -4, -1],
    [0, 6, 3.6, -3, .5], [2, 7, 2, 4, -1, 1.25], [0, 8, 3.8, 3, 0], [8, 9, 3.9, 2, 0], [9, 10, 4.2, 5, 0],
  ]) {
    const A = nodes[a], B = nodes[b], L = Math.hypot(B.x - A.x, B.z - A.z), L3 = Math.hypot(L, B.y - A.y), shaft = L3 > L * 1.25;
    const e = { a, b, vertical: shaft, other(u) { return u === this.a ? this.b : this.a; } }, n = Math.max(8, Math.round(L3 / 4)), pts = [];
    const sx = L > .5 ? -(B.z - A.z) / L : 1, sz = L > .5 ? (B.x - A.x) / L : 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n, env = Math.sin(Math.PI * t), lat = bow * Math.sin(t * 5.2) * env;
      let r = r0 * (1 + .1 * Math.sin(t * 11 + a * 2 + b)) * (a ? 1 : 1 + .5 * (1 - smooth(0, .5, t)));
      if (neck) r = lerp(r, neck, 1 - smooth(.06, .16, Math.abs(t - .5)));
      pts.push({ x: lerp(A.x, B.x, t) + sx * lat, y: lerp(A.y, B.y, t) + dip * env, z: lerp(A.z, B.z, t) + sz * lat, r });
    }
    for (let i = 0; i < n; i++) { const p = pts[i], q = pts[i + 1]; prims.push(0, p.x, p.y, p.z, q.x, q.y, q.z, p.r, q.r, shaft ? .95 : neck ? .82 : .7, shaft ? 0 : neck ? .3 : .55, 0); }
    e.len = pts.reduce((s, p, i) => i ? s + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y, p.z - pts[i - 1].z) : 0, 0);
    e.tun = { e, kind: r0 > 3 ? 'wide' : 'medium', style: shaft ? 'shaft' : 'normal', pts, restr: null, decorated: !shaft && !neck, len: e.len };
    edges.push(e); tunnels.push(e.tun); A.adj.push(e); B.adj.push(e);
  }
  for (const n of nodes) if (n.cen) prims.push(2, cen.x, cen.bottom, cen.z, 0, 0, 0, cen.R, cen.bell, cen.mound, 0, 0); else addRoomPrimitive(prims, n, seed);
  return { seed, cenotes: [cen], nodes, edges, tunnels, bypasses: [], spurs: [], squeezes: [], hiddenAbyss: null,
    prims: new Float32Array(prims), bounds: [-96, -122, -110, 168, 56, 96], gen: null };
}
// 沿水道从一个节点走到另一个节点的中心线
function schoolRoute(...ids) {
  const out = [], w = game.world;
  for (let i = 1; i < ids.length; i++) {
    const e = w.edges.find(e => (e.a === ids[i - 1] && e.b === ids[i]) || (e.b === ids[i - 1] && e.a === ids[i]));
    const pts = e.tun.pts.map(p => new THREE.Vector3(p.x, p.y, p.z));
    if (e.b === ids[i - 1]) pts.reverse();
    out.push(...(i > 1 ? pts.slice(1) : pts));
  }
  return out;
}
