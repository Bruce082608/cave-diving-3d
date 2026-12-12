// =====================================================================
//  休闲模式导航：在潜水板草图上选目的地 → 沿你游过的路线（游动轨迹 + 到过的引导绳 + 自己布的线）寻路
//  → 屏幕上的箭头一路指引。只用你到过的地方（不剧透没去过的洞）；轨迹之间的捷径都要视线畅通（不穿岩壁）。
// =====================================================================
const NAV_LOOK = 6;      // 箭头指向路线上前方约 6 m 的点（而不是直线指向终点，免得指进岩壁）
const NAV_ARRIVE = 3.5;
const Nav = {
  dest: null,            // { x, y, z, name, exit }
  path: null,            // [Vector3]：当前位置 → 目的地
  g: null, gKey: '',
  prog: 0, remain: 0, replanT: 0,
  tgt: new THREE.Vector3(), _v: new THREE.Vector3(),
  shown: false,

  enabled() { return DIFF().nav && !game.observer; },
  clear() { this.dest = null; this.path = null; this.prog = 0; this.hideMark(); this.syncMapBar(); },

  // ---------- 路线图 ----------
  graph() {
    let n = 0; for (const t of game.trails) n += t.length;
    const key = n + ':' + game.trails.length + ':' + game.lines.length + ':' + game.lines.reduce((s, l) => s + (l.permanent ? 0 : l.pts.length), 0) + ':' + game.explore.cells.size;
    if (this.g && this.gKey === key) return this.g;
    const C = 5, P = [], E = [], H = new Map();
    const cell = (v) => Math.floor(v / C);
    const hk = (ix, iy, iz) => (ix + 600) + (iy + 600) * 1200 + (iz + 600) * 1440000;
    const forNear = (x, y, z, cb) => {
      const ix = cell(x), iy = cell(y), iz = cell(z);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const arr = H.get(hk(ix + a, iy + b, iz + c));
        if (arr) for (const i of arr) cb(i);
      }
    };
    // 1.5 m 内已有节点就复用：同一条路多次游过会自然合并成一条
    const add = (x, y, z) => {
      let best = -1, bd = 2.25;
      forNear(x, y, z, (i) => { const q = P[i], d2 = (q.x - x) ** 2 + (q.y - y) ** 2 + (q.z - z) ** 2; if (d2 < bd) { bd = d2; best = i; } });
      if (best >= 0 && WF.field((P[best].x + x) / 2, (P[best].y + y) / 2, (P[best].z + z) / 2) > 0.1) return best;
      const i = P.push(new THREE.Vector3(x, y, z)) - 1; E.push([]);
      const k = hk(cell(x), cell(y), cell(z)); let arr = H.get(k); if (!arr) H.set(k, arr = []); arr.push(i);
      return i;
    };
    const link = (a, b) => { if (a === b || E[a].includes(b)) return; E[a].push(b); E[b].push(a); };
    const poly = (pts) => {
      let prev = -1, px = 0, py = 0, pz = 0;
      for (const [x, y, z] of pts) {
        if (prev < 0) { prev = add(x, y, z); px = x; py = y; pz = z; continue; }
        const L = Math.hypot(x - px, y - py, z - pz), m = Math.max(1, Math.ceil(L / 2.5));
        for (let k = 1; k <= m; k++) { const t = k / m; const id = add(px + (x - px) * t, py + (y - py) * t, pz + (z - pz) * t); link(prev, id); prev = id; }
        px = x; py = y; pz = z;
      }
    };
    for (const t of game.trails) if (t.length > 1) poly(t.filter(q => q[1] < -0.3));
    const ex = game.explore;
    for (const l of game.lines) {
      if (!l.permanent) { poly(l.pts.map(q => [q.x, q.y, q.z])); continue; }
      let run = [];   // 永久引导绳：只用你到过的区段
      for (const q of l.pts) {
        if (ex.has(q.x, q.y, q.z)) run.push([q.x, q.y, q.z]);
        else { if (run.length > 1) poly(run); run = []; }
      }
      if (run.length > 1) poly(run);
    }
    this.g = { P, E, forNear, los: new Map() };
    this.gKey = key;
    return this.g;
  },
  clearLine(a, b, thr = 0.22) {
    const L = a.distanceTo(b), m = Math.max(1, Math.ceil(L / 0.7));
    for (let k = 1; k < m; k++) {
      const t = k / m;
      if (WF.field(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t) < thr) return false;
    }
    return true;
  },
  // 邻接：轨迹 / 绳本身的连线 + 4.5 m 内视线畅通的捷径（搜索时才检查，结果缓存）
  neighbors(g, i, out) {
    out.length = 0;
    for (const j of g.E[i]) out.push(j);
    const p = g.P[i], N = g.P.length;
    g.forNear(p.x, p.y, p.z, (j) => {
      if (j === i || g.E[i].includes(j)) return;
      const q = g.P[j];
      if ((q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2 > 4.5 * 4.5) return;
      const key = i < j ? i * N + j : j * N + i;
      let ok = g.los.get(key);
      if (ok === undefined) { ok = this.clearLine(p, q); g.los.set(key, ok); }
      if (ok) out.push(j);
    });
    return out;
  },
  // 把任意一点接到路线图上：最近的几个节点里取第一个视线畅通的
  attach(g, p, needLos = true) {
    const P = g.P, cand = [];
    for (let i = 0; i < P.length; i++) {
      const d2 = P[i].distanceToSquared(p);
      if (cand.length < 10 || d2 < cand[cand.length - 1].d2) {
        cand.push({ i, d2 }); cand.sort((a, b) => a.d2 - b.d2); if (cand.length > 10) cand.pop();
      }
    }
    if (!cand.length) return -1;
    if (needLos) for (const c of cand) if (c.d2 < 30 * 30 && this.clearLine(p, P[c.i], 0.12)) return c.i;
    return cand[0].i;
  },
  astar(g, s, t) {
    const P = g.P, N = P.length;
    const gs = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const heap = [];   // [f, i] 二叉堆
    const push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const pk = (k - 1) >> 1; if (heap[pk][0] <= heap[k][0]) break; [heap[pk], heap[k]] = [heap[k], heap[pk]]; k = pk; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    gs[s] = 0; push(P[s].distanceTo(P[t]), s);
    const nb = [];
    for (let it = 0; heap.length && it < 60000; it++) {
      const [, i] = pop();
      if (closed[i]) continue;
      if (i === t) break;
      closed[i] = 1;
      for (const j of this.neighbors(g, i, nb)) {
        if (closed[j]) continue;
        const c = gs[i] + P[i].distanceTo(P[j]);
        if (c < gs[j]) { gs[j] = c; from[j] = i; push(c + P[j].distanceTo(P[t]), j); }
      }
    }
    if (!isFinite(gs[t])) return null;
    const ids = [];
    for (let i = t; i >= 0; i = from[i]) ids.push(i);
    ids.reverse();
    return { ids, cost: gs[t] };
  },
  // 拉直：在视线畅通的前提下跳过中间节点，箭头不会左右乱晃
  smooth(pts) {
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = Math.min(pts.length - 1, i + 8);
      while (j > i + 1 && !this.clearLine(pts[i], pts[j], 0.3)) j--;
      out.push(pts[j]); i = j;
    }
    return out;
  },

  // ---------- 规划 ----------
  route(from, dest) {
    const g = this.graph();
    if (!g.P.length) return null;
    const s = this.attach(g, from), t = this.attach(g, this._v.set(dest.x, dest.y, dest.z), false);
    if (s < 0 || t < 0) return null;
    const r = s === t ? { ids: [s], cost: 0 } : this.astar(g, s, t);
    if (!r) return null;
    const pts = [from.clone(), ...r.ids.map(i => g.P[i].clone())];
    const end = new THREE.Vector3(dest.x, dest.y, dest.z);
    if (this.clearLine(pts[pts.length - 1], end, 0.15)) pts.push(end);
    return { pts: this.smooth(pts), cost: r.cost + from.distanceTo(g.P[s]) };
  },
  plan(from) {
    const r = this.route(from, this.dest);
    this.replanT = 1.5;
    if (!r) { this.path = null; return false; }
    this.path = r.pts; this.prog = 0;
    return true;
  },
  setDest(dest, quiet = false) {
    this.dest = dest;
    const ok = this.plan(game.diver.pos);
    if (!ok) { UI.toast('找不到通往那里的已知路线 —— 只能沿你游过的地方导航', 'warn', 4000); this.dest = null; this.syncMapBar(); return false; }
    this.measure(game.diver.pos);
    if (!quiet) UI.toast('导航：' + dest.name + ' · 约 ' + Math.round(this.remain) + ' m', '', 3200);
    this.syncMapBar();
    if (game.mapOpen) UI.drawMap(game);
    return true;
  },
  exitPoint(c) {
    const sh = shores[c.id];
    return sh ? { x: sh.drop.x, y: -1.6, z: sh.drop.z } : { x: c.x, y: -1.6, z: c.z };
  },
  toNearestExit() {
    const from = game.diver.pos;
    let best = null;
    for (const c of game.world.cenotes) {
      if (!game.discovered.has(c.id)) continue;
      const e = this.exitPoint(c);
      const r = this.route(from, e);
      if (r && (!best || r.cost < best.cost)) best = { cost: r.cost, dest: { ...e, name: c.name + '（出口）', exit: true } };
    }
    if (!best) { UI.toast('找不到通往出口的已知路线', 'warn', 3500); return; }
    this.setDest(best.dest);
  },
  // 草图上点选：已发现的地点优先，其次是你游过的路线点
  pickAt(clientX, clientY) {
    if (!this.enabled() || !UI.mapProj) return;
    const cv = $('mapCanvas'), r = cv.getBoundingClientRect();
    if (r.width <= 0) return;
    const mx = (clientX - r.left) * cv.width / r.width, my = (clientY - r.top) * cv.height / r.height;
    const proj = UI.mapProj, is2 = UI.mapMode !== '3d', py = game.diver.pos.y;
    const score = (x, y, z) => { const q = proj(x, y, z); if (!q) return Infinity; return (q.x - mx) ** 2 + (q.y - my) ** 2 + (is2 ? (Math.abs(y - py) * 0.6) ** 2 : 0); };
    let best = null, bd = 24 * 24;
    for (const n of game.world.nodes) {
      if (!n.name || !game.discovered.has(n.id)) continue;
      const m = n.type === 'cenote' ? this.exitPoint(n.cen) : (n.mouth || n);
      const s = score(m.x, m.y, m.z);
      if (s < bd) { bd = s; best = { x: m.x, y: m.y, z: m.z, name: n.name + (n.type === 'cenote' ? '（出口）' : ''), exit: n.type === 'cenote' }; }
    }
    if (!best) {
      const g = this.graph();
      let bi = -1; bd = 26 * 26;
      for (let i = 0; i < g.P.length; i++) { const q = g.P[i], s = score(q.x, q.y, q.z); if (s < bd) { bd = s; bi = i; } }
      if (bi >= 0) { const q = g.P[bi]; best = { x: q.x, y: q.y, z: q.z, name: '标记点 · ' + Math.round(-q.y) + ' m 深' }; }
    }
    if (!best) { UI.toast('点在你游过的轨迹或已发现的地点上，才能设为目的地', 'warn', 3500); return; }
    audio.click(0.1);
    this.setDest(best);
  },

  // ---------- 逐帧引导 ----------
  // 找到自己在路线上的位置，算剩余距离和前方约 6 m 的指引点
  measure(p) {
    const pts = this.path;
    if (!pts || pts.length < 2) { this.remain = 0; this.tgt.copy(p); return Infinity; }
    let bestD = Infinity, bestI = this.prog, bestT = 0;
    const lo = Math.max(0, this.prog - 2), hi = Math.min(pts.length - 2, this.prog + 12);
    const ab = this._v;
    for (let i = lo; i <= hi; i++) {
      const a = pts[i], b = pts[i + 1];
      ab.subVectors(b, a); const l2 = ab.lengthSq() || 1e-6;
      const t = clamp(((p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z) / l2, 0, 1);
      const d = Math.hypot(p.x - (a.x + ab.x * t), p.y - (a.y + ab.y * t), p.z - (a.z + ab.z * t));
      if (d < bestD - 0.01) { bestD = d; bestI = i; bestT = t; }
    }
    this.prog = bestI;
    // 剩余距离 + 指引点
    const segL = pts[bestI].distanceTo(pts[bestI + 1]);
    let rem = segL * (1 - bestT);
    for (let i = bestI + 1; i < pts.length - 1; i++) rem += pts[i].distanceTo(pts[i + 1]);
    this.remain = rem;
    let need = NAV_LOOK, i = bestI, t = bestT;
    for (;;) {
      const a = pts[i], b = pts[i + 1], L = a.distanceTo(b), left = L * (1 - t);
      if (need <= left || i >= pts.length - 2) { this.tgt.copy(a).lerp(b, Math.min(1, t + need / Math.max(L, 1e-6))); break; }
      need -= left; i++; t = 0;
    }
    return bestD;
  },
  update(dt, d) {
    if (!this.dest) return;
    if (!this.enabled()) { this.hideMark(); return; }
    const p = d.pos;
    const end = this.path ? this.path[this.path.length - 1] : null;
    if (end && (p.distanceTo(end) < NAV_ARRIVE || Math.hypot(p.x - this.dest.x, p.y - this.dest.y, p.z - this.dest.z) < NAV_ARRIVE)) {
      UI.toast(this.dest.exit ? '已到出口 · ' + this.dest.name.replace('（出口）', '') + ' —— 注意减压，慢慢上浮' : '已到达 · ' + this.dest.name, '', 4500);
      audio.beep(1500, 2, 0.04);
      this.clear();
      return;
    }
    this.replanT -= dt;
    const off = this.measure(p);
    if ((!this.path || off > 9) && this.replanT <= 0) { this.plan(p); this.measure(p); }
    this.drawMark(p);
  },
  hideMark() { if (this.shown) { $('navMark').classList.add('hidden'); this.shown = false; } },
  drawMark(p) {
    const el = $('navMark');
    if (!this.path || game.mapOpen || !game.hud) { this.hideMark(); return; }
    if (!this.shown) { el.classList.remove('hidden'); this.shown = true; }
    const W = innerWidth, H = innerHeight;
    const v = this._v.copy(this.tgt).applyMatrix4(camera.matrixWorldInverse);   // 相机空间：x 右、y 上、-z 前
    const ndc = this.tgt.clone().project(camera);
    let x, y, rot, onScreen = v.z < -0.3 && Math.abs(ndc.x) < 0.8 && Math.abs(ndc.y) < 0.72;
    if (onScreen) {
      x = (ndc.x + 1) / 2 * W; y = (1 - ndc.y) / 2 * H; rot = 180;
    } else {
      let a = Math.atan2(v.x, v.y);
      if (Math.abs(v.x) < 1e-3 && Math.abs(v.y) < 1e-3) a = Math.PI;
      // 贴在画面中部的一圈上（避开顶部罗盘和底部的仪表）
      x = W / 2 + Math.sin(a) * W * 0.3; y = H * 0.44 - Math.cos(a) * H * 0.2; rot = a * 180 / Math.PI;
    }
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    el.classList.toggle('on', onScreen);
    const arr = el.firstElementChild;
    arr.style.transform = `rotate(${Math.round(rot)}deg)`;
    const dy = this.tgt.y - p.y;
    const vert = dy > 2.5 ? ' · 往上' : dy < -2.5 ? ' · 往下' : '';
    const txt = `<b>${this.dest.name}</b><span>${Math.round(this.remain)} m${vert}</span>`;
    if (el._txt !== txt) { el.lastElementChild.innerHTML = txt; el._txt = txt; }
  },

  // ---------- 草图上的导航条 ----------
  syncMapBar() {
    const bar = $('mapNav');
    if (!bar) return;
    const on = this.enabled() && game.state === 'diving';
    bar.classList.toggle('hidden', !on);
    if (!on) return;
    $('btnNavClear').classList.toggle('hidden', !this.dest);
    $('mapNavInfo').textContent = this.dest ? '导航：' + this.dest.name + ' · 约 ' + Math.round(this.remain) + ' m' : '点击草图上的轨迹或地点，设为目的地';
  },
};
