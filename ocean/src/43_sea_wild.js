// =====================================================================
//  帕劳 · 生物的钟、住处和随处可见的小群
//  住处按当时的海床现找（规则在 43_sea_habitat.js）。同一张图、同一个钟，每个人算出来都一样，联机不用传鱼的位置。
// =====================================================================
const SeaWild = (() => {
  const V = THREE.Vector3, CELL = 27, TERR = 300, cells = new Map();
  let now = 0, shift = 0, wall = false, gap = false, trip = 1e9, asked = 0, order = null, orderAt = null;
  // ---------- 钟：独自下潜时随游戏走，暂停就停；联机时大家对着服务器的时间 ----------
  const clockNow = () => (Date.now() + shift) / 1000 - 1796000000;
  async function sync() {
    if (SEA_EDITION !== 'web' || !game.coop?.trip?.shared) return;
    // 载入时主线程常被占住，一来一回会量得很长。只信来回最快的那一次，量得不准就隔一会儿再量
    asked = performance.now();
    try { const t = Date.now(), r = await (await fetch('/palau/event', { cache: 'no-store' })).json(), b = Date.now(); if (Number.isFinite(r.now) && b - t < trip) { trip = b - t; shift = r.now + trip / 2 - b; } } catch (e) { /* 对不上钟就用本机的 */ }
  }
  function tick(dt) {
    const shared = !!(game.coop && Coop.trip); if (shared && trip > 250 && performance.now() - asked > 3000) sync(); let t = shared ? clockNow() : now + dt;
    if (!now && !shared) t = 1000 + Math.random() * 9e4;
    gap = shared !== wall || Math.abs(t - now - dt) > .8; wall = shared;
    now = shared && !gap ? now + dt + clamp(t - now - dt, -dt * .2, dt * .2) : t;      // 慢慢追，不跳
  }
  // 这一趟在不在。shiftBy 让不同的群错开
  const here = (tide, shiftBy) => !tide || ((now + shiftBy) % tide[0] + tide[0]) % tide[0] < tide[1];

  // ---------- 给巡游的动物找一圈路 ----------
  const pick = (rng, [a, b]) => a + (b - a) * rng();
  function loop(rule, cx, cz, rng) {
    const [lo, hi] = rule.bed, want = pick(rng, rule.y), N = 9, turn = rng() * 6.283, pts = [], side = rng() < .5 ? -1 : 1;
    for (let i = 0; i < N; i++) {
      const a = turn + side * i / N * 6.283, c = Math.cos(a), s = Math.sin(a); let best = null, score = 1e9;
      for (let r = rule.r * .4; r <= rule.r * 1.7; r += 7) {
        const x = cx + c * r, z = cz + s * r; if (Math.abs(x) > 1180 || Math.abs(z) > 1180) break;
        const h = WF.heightFast(x, z), off = h < lo ? lo - h : h > hi ? h - hi : 0, k = off * 3 + Math.abs(r - rule.r) * .25 + Math.max(0, h + rule.up - want) * 4;
        if (k < score) { score = k; best = [x, Math.max(want, Math.min(h + rule.up + .4, rule.y[1])), z, off]; }
      }
      if (best && best[3] < 6) pts.push([best[0], clamp(best[1] + (rng() - .5) * (rule.y[1] - rule.y[0]) * .2, best[1], rule.y[1]), best[2]]);
    }
    if (pts.length < 6) return null;
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new V(...p)), true, 'centripetal'), p = new V(); let bad = 0;
    for (let i = 0; i < 48; i++) { curve.getPoint(i / 48, p); const h = WF.heightFast(p.x, p.z); // 崖壁是直的：路线不能从礁里穿过去，也不能忽上忽下翻过礁顶
      if (h > -2.2 || h > hi + 6 || h + rule.up * .7 > p.y) return null; if (h + rule.up > p.y) bad++; if (WF.field(p.x, p.y, p.z) < Math.min(9.5, rule.up * .7)) return null; }
    return bad > 9 ? null : pts;
  }
  function settle(rule, cx, cz, rng, far) {
    if (rule.reef && WF.masks(cx, cz)[1] < rule.reef) return null;
    for (let t = 0; t < 40; t++) {
      const a = rng() * 6.283, r = (rule.off || 0) + rng() * far * Math.min(1, t / 3) * (1 + t / 16), path = loop(rule, cx + Math.cos(a) * r, cz + Math.sin(a) * r, rng);
      if (path) return { ...rule, path };
    }
    return null;
  }
  // 全图的大家伙。返回的每一条跟 SEA_CRUISERS 同形
  function rangers() {
    const out = [];
    SEA_RANGERS.forEach((rule, k) => {
      if (!SeaModels.has(rule.m)) return;
      if (rule.at) { const z = SEA_ZONES.find(z => z.id === rule.at); if (z) { const d = settle(rule, z.x, z.z, mulberry32(9100 + k * 77), 60 + rule.r * .5); if (d) out.push({ ...d, shift: k * 397 }); } return; }
      for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) {
        const rng = mulberry32((i + 40) * 7919 ^ (j + 40) * 104729 ^ k * 1299709); if (rng() > rule.p) continue;
        const d = settle(rule, (i + .15 + .7 * rng()) * TERR, (j + .15 + .7 * rng()) * TERR, rng, 90); if (d) out.push({ ...d, shift: rng() * 4000 });
      }
    });
    return out;
  }

  // ---------- 小群：格子走近了才算，走远了就丢 ----------
  function weigh(list, rng, ok) { let sum = 0; for (const e of list) if (ok(e)) sum += e.w; if (!sum) return null; let u = rng() * sum; for (const e of list) if (ok(e) && (u -= e.w) < 0) return e; return null; }
  function shoal(e, x, y, z, rng) {
    const d = { m: e.m, n: e.n, form: e.form, spread: e.spread, radius: e.radius, tall: e.tall, at: [x, y, z] };
    if (e.form === 'stream') {     // 沿着等深线来回，绕成扁扁的一圈
      const [, gx, gz] = WF.ground(x, z), l = Math.hypot(gx, gz), a = l > .05 ? Math.atan2(gx, -gz) : rng() * 6.283, c = Math.cos(a), s = Math.sin(a), A = 13 + rng() * 8, B = 5 + rng() * 4;
      d.path = Array.from({ length: 6 }, (_, i) => { const t = i / 6 * 6.283, u = Math.cos(t) * A, v = Math.sin(t) * B; return [x + c * u - s * v, y + (rng() - .5) * 1.6, z + s * u + c * v]; });
    }
    return d;
  }
  function stock(i, j) {
    const rng = mulberry32((i + 500) * 73856093 ^ (j + 500) * 19349663), out = [];
    const put = (list, chance) => {
      const x = (i + rng()) * CELL, z = (j + rng()) * CELL, go = rng() < chance, seed = rng() * 4294967296 >>> 0; if (!go || Math.abs(x) > 1200 || Math.abs(z) > 1200) return;
      const h = WF.height(x, z), reef = WF.masks(x, z)[1], r2 = mulberry32(seed); if (h > -3.2) return;
      const e = weigh(list, r2, e => SeaModels.has(e.m) && (!e.bed || h >= e.bed[0] && h <= e.bed[1]) && (!e.reef || reef >= e.reef[0] && reef <= e.reef[1])); if (!e) return;
      const k = pick(r2, e.y), y = Math.min(k > 0 ? h + k : k, -1.5); if (y < h + 1 || WF.field(x, y, z) < 1) return;
      out.push({ def: shoal(e, x, y, z, r2), seed });
    };
    const h = WF.heightFast((i + .5) * CELL, (j + .5) * CELL);
    if (h < -60) { put(SEA_SHOALS_BLUE, .8); put(SEA_SHOALS_BLUE, .4); put(h < -88 ? SEA_SHOALS_DEEP : SEA_SHOALS, .75); } else { put(SEA_SHOALS, .95); put(SEA_SHOALS, .85); if (WF.masks((i + .5) * CELL, (j + .5) * CELL)[1] > .3) put(SEA_SHOALS, .9); }
    return out;
  }
  // make(def, 随机数) 造一群。每帧至多造一群，不顿
  function roam(me, schools, make) {
    const ci = Math.floor(me.x / CELL), cj = Math.floor(me.z / CELL);
    if (orderAt !== ci + ',' + cj) {
      orderAt = ci + ',' + cj; order = [];
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) order.push([ci + a, cj + b, a * a + b * b]);
      order.sort((p, q) => p[2] - q[2]);
      for (const [k, c] of cells) if (Math.abs(c.i - ci) > 3 || Math.abs(c.j - cj) > 3) { cells.delete(k); for (const s of c.live) { const n = schools.indexOf(s); if (n >= 0) schools.splice(n, 1); } }
    }
    for (const [i, j] of order) {
      const k = i + ',' + j; let c = cells.get(k);
      if (!c) { cells.set(k, { i, j, wait: stock(i, j), live: [] }); return; }
      if (c.wait.length) { const e = c.wait.pop(), s = make(e.def, mulberry32(e.seed ^ 77)); s.t0 = e.seed % 9000; s.roving = true; c.live.push(s); schools.push(s); return; }
    }
  }

  // ---------- 水里都有谁：自己和看得见的队友 ----------
  const crew = [];
  function divers(me) {
    crew.length = 1; crew[0] = { id: null, p: me };
    if (game.coop) { const t = performance.now(); for (const [id, p] of game.coop.peers) if (id !== game.coop.room?.me && p.state === 'diving' && t - p.at < 2500) crew.push({ id, p: new V(...p.p) }); }
    return crew;
  }
  function nearest(p) { let b = null, d = 1e9; for (const c of crew) { const l = c.p.distanceTo(p); if (l < d) { d = l; b = c; } } return [b, d]; }
  return { sync, tick, here, rangers, roam, divers, nearest, cells, crew, get now() { return now; }, set now(v) { now = v; }, get gap() { return gap; } };
})();
