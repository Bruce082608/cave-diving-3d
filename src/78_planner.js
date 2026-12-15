// =====================================================================
//  潜水规划：只沿到过的引导绳找路线，用游戏里同一套减压、用气、CNS 与
//  高压神经综合征模型推算整条剖面，算出每种气体要用多少、随身能带多少、
//  缺的要提前分几次存放到哪里。所有难度可用，高级参数只在完全拟真里开放。
// =====================================================================
const DivePlanner = (() => {
  const STAGE_LITERS = STAGE_L * STAGE_BAR, BACK_LITERS = TANK_L * START_BAR;
  const GAS_ORDER = ['air', 'tx', 'deep'];
  const bandGas = (depth) => depth < 30 ? 'air' : depth < 100 ? 'tx' : 'deep';
  const DEF = { cen: 0, target: null, bottom: 5, dpv: false, ccr: false, sac: 0, sacRest: 0, vh: 0, descDeep: 10, hold: 4, asc: 9, reserve: 'third', stress: 1 };
  let S = Object.assign({}, DEF);   // 规划参数，存进存档
  let active = null;                // 按计划配好装备的那一潜：下潜后日志里叠加计划剖面
  let G = null, gKey = '';          // 路线网缓存
  let last = null;                  // 最近一次的计算结果与草图投影

  // ---------- 路线网 ----------
  function graphKey() {
    return [game.lines.length, game.lines.reduce((s, l) => s + (l.permanent ? 0 : l.pts.length), 0),
      game.explore.cells.size, game.discovered.size].join(':');
  }
  function buildGraph() {
    const w = game.world, ex = game.explore;
    const V = [], adj = [], runs = [];
    const addV = (x, y, z, extra) => { V.push(Object.assign({ x, y, z }, extra)); adj.push([]); return V.length - 1; };
    const link = (a, b, len = Math.hypot(V[a].x - V[b].x, V[a].y - V[b].y, V[a].z - V[b].z)) => { adj[a].push([b, len]); adj[b].push([a, len]); };
    const segs = [];   // 已知绳段 [a, b, 所属的绳]
    const nodeV = new Map();
    const nodeVert = (id) => { let v = nodeV.get(id); if (v == null) { const n = w.nodes[id]; v = addV(n.x, n.y, n.z, { node: id }); nodeV.set(id, v); } return v; };
    const laid = [];
    for (const l of game.lines) {
      const ids = l.pts.map(p => addV(p.x, p.y, p.z, { line: l }));
      const known = [];
      let run = null;
      for (let i = 0; i < ids.length - 1; i++) {
        const A = l.pts[i], B = l.pts[i + 1];
        const k = !l.permanent || ex.has((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2) || (ex.has(A.x, A.y, A.z) && ex.has(B.x, B.y, B.z));
        known.push(k);
        if (k) { link(ids[i], ids[i + 1]); segs.push([ids[i], ids[i + 1], l]); if (!run) runs.push(run = { laid: !l.permanent, ids: [ids[i]] }); run.ids.push(ids[i + 1]); }
        else run = null;
      }
      if (l.permanent && l.edge) {
        // 永久引导绳两端系在洞穴节点上：靠哪一端更近就是哪个节点
        const e = l.edge, nA = w.nodes[e.a], f = l.pts[0], z = l.pts.at(-1);
        const firstIsA = Math.hypot(f.x - nA.x, f.z - nA.z) <= Math.hypot(z.x - nA.x, z.z - nA.z);
        if (known[0]) link(ids[0], nodeVert(firstIsA ? e.a : e.b));
        if (known.at(-1)) link(ids.at(-1), nodeVert(firstIsA ? e.b : e.a));
      } else if (!l.permanent) laid.push(ids);
    }
    // 自己布的线：两端系到附近的别的绳段上（布线时起点就系在 2.5 m 内的绳上），按投影点算距离
    for (const ids of laid) {
      const own = V[ids[0]].line;
      for (const end of [ids[0], ids.at(-1)]) {
        const p = V[end], best = new Map();   // 每条别的绳各取最近的一段
        for (const [a, b, l] of segs) {
          if (l === own) continue;
          const A = V[a], B = V[b], abx = B.x - A.x, aby = B.y - A.y, abz = B.z - A.z;
          const t = clamp(((p.x - A.x) * abx + (p.y - A.y) * aby + (p.z - A.z) * abz) / (abx * abx + aby * aby + abz * abz || 1e-6), 0, 1);
          const d = Math.hypot(p.x - A.x - abx * t, p.y - A.y - aby * t, p.z - A.z - abz * t);
          if (d < 4 && (!best.has(l) || d < best.get(l)[4])) best.set(l, [a, b, t, Math.hypot(abx, aby, abz), d]);
        }
        for (const [a, b, t, len, d] of best.values()) { link(end, a, d + t * len); link(end, b, d + (1 - t) * len); }
      }
    }
    // 每个发现过的天坑：从水面竖直下到井底节点
    const surf = new Map();
    w.nodes.forEach((n, id) => {
      if (n.type !== 'cenote' || !game.discovered.has(n.cen.id)) return;
      const s = addV(n.cen.x, 0, n.cen.z, { surface: n.cen.id });
      link(s, nodeVert(id));
      surf.set(n.cen.id, s);
    });
    return { V, adj, runs, nodeV, surf };
  }
  function graph() {
    const k = graphKey();
    if (!G || k !== gKey) { G = buildGraph(); gKey = k; }
    return G;
  }
  function dijkstra(g, src) {
    const n = g.V.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
    const heap = [[0, src]]; dist[src] = 0;
    const push = (e) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], lastE = heap.pop(); if (heap.length) { heap[0] = lastE; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [d, u] = pop();
      if (d > dist[u]) continue;
      for (const [v, len] of g.adj[u]) { const nd = d + len; if (nd < dist[v]) { dist[v] = nd; prev[v] = u; push([nd, v]); } }
    }
    return { dist, prev };
  }

  // ---------- 目的地候选 ----------
  function candidates(g, sp) {
    const w = game.world, out = [];
    const ok = (v) => v != null && v >= 0 && isFinite(sp.dist[v]);
    const depthOf = (v) => Math.max(0, -g.V[v].y);
    for (const [id, v] of g.nodeV) {
      const n = w.nodes[id];
      if (!n.name || !game.discovered.has(id) || !ok(v) || n.type === 'cenote') continue;
      out.push({ key: 'n' + id, v, label: `${n.name}（${Math.round(depthOf(v))} m）` });
    }
    out.sort((a, b) => depthOf(a.v) - depthOf(b.v));
    // 天坑目的地是水面出口，不是同一平面坐标下的井底绳端。
    const exits = discoveredCenotes().filter(c => c.id !== S.cen && ok(g.surf.get(c.id)));
    out.unshift(...exits.map(c => ({ key:'exit:' + c.id, v:g.surf.get(c.id), label:`${c.name}（单程出水）` })));
    // 自己布的线的尽头：通常就是探索的最前沿
    let li = 0;
    for (const l of game.lines) {
      if (l.permanent) continue;
      li++;
      const tip = l.pts.at(-1), v = nearestVertex(g, sp, tip.x, tip.y, tip.z, 3);
      if (ok(v)) out.push({ key: 'l' + li, v, label: `布线 ${li} 的尽头（${Math.round(depthOf(v))} m）` });
    }
    // 洞里存放的气瓶
    game.staged.forEach((st, i) => {
      const v = nearestVertex(g, sp, st.np.x, st.np.y, st.np.z, 5);
      if (ok(v)) out.push({ key: 's' + i, v, label: `存放的${(GASES[st.gas] || GASES.air).short}瓶（${Math.round(depthOf(v))} m，${Math.round(st.bar)} bar）` });
    });
    let deep = -1;
    g.V.forEach((p, i) => { if (ok(i) && g.adj[i].length && (deep < 0 || p.y < g.V[deep].y)) deep = i; });
    if (deep >= 0) out.push({ key: 'deep', v: deep, label: `${g.runs.length ? '已知最深处' : '井内绳端'}（${Math.round(depthOf(deep))} m）` });
    return out;
  }
  function nearestVertex(g, sp, x, y, z, maxD = Infinity) {
    let best = -1, bd = maxD;
    g.V.forEach((p, i) => {
      if (!isFinite(sp.dist[i]) || p.surface != null) return;
      const d = Math.hypot(p.x - x, p.y - y, p.z - z);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
  function routeTo(g, sp, v) {
    const ids = [];
    for (let u = v; u >= 0; u = sp.prev[u]) ids.push(u);
    ids.reverse();
    let s = 0;
    return ids.map((id, i) => {
      const p = g.V[id];
      if (i) { const q = g.V[ids[i - 1]]; s += Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); }
      return { id, x: p.x, y: p.y, z: p.z, depth: Math.max(0, -p.y), s, surface:p.surface };
    });
  }

  // ---------- 参数 ----------
  const real = () => DIFF().id === 'real';
  function params(carryStages = 0) {
    const st = DiveRecords.stats(), adv = real();
    const dpv = !!S.dpv;
    // 游法分开取样。无推进样本时按游戏的低负荷推进（12 + 22 × 0.04）取整。
    const sacAuto = clamp((dpv ? st.sacDpv : st.sacFin) || (dpv ? 13 : 21), 10, 45);
    const restAuto = st.sacRest ? clamp(st.sacRest, 8, 30) : 13;
    // 日志的 m/min 是负重后的实测值，手填游速也是实际游速。只给空载默认值扣一次阻力。
    const measured = dpv ? st.vDpv : st.vFin;
    const vAuto = measured ? (dpv ? clamp(measured,12,40) : clamp(measured,5,20))
      : (dpv ? 26 : 11) * (1 - (dpv ? .04 : .06) * carryStages);
    const p = {
      dpv, bottom: S.bottom,
      sac: adv && S.sac > 0 ? S.sac : sacAuto,
      sacRest: adv && S.sacRest > 0 ? S.sacRest : restAuto,
      vh: adv && S.vh > 0 ? S.vh : vAuto,
      descDeep: adv ? clamp(S.descDeep || 10, 3, 30) : 10,
      hold: adv ? clamp(S.hold ?? 4, 0, 30) : 4,
      asc: adv ? clamp(S.asc || 9, 3, 12) : 9,
      reserve: adv && S.reserve === 'half' ? 0.5 : 1 / 3,
      stress: adv ? (S.stress || 1) : 1,
      ccr: !!S.ccr,
      sacAuto, restAuto, vAuto, statN: st.n,
    };
    p.vdesc = Math.min(p.vh, dpv ? 24 : 14);
    return p;
  }

  // ---------- 剖面模拟 ----------
  // 终点为另一座天坑水面时单程穿越；其他目标和前置备气潜水均原路返航。
  function simulate(route, p, T0, cns0) {
    const end = route.at(-1), through = end.surface != null && end.surface !== route[0].surface;
    const T = Float64Array.from(T0);
    let anchor = 0, cns = cns0, cnsMax = cns0, t = 0, depth = 0, ceil = 0, gas = 'air', decoMin = 0;
    const hs = { hpns: 0, hpnsAcute: 0, hpnsDepth: 0 };
    let hpnsMax = 0;
    const use = {}, inPos = {};
    for (const g of GAS_ORDER) { use[g] = { in: 0, bottom: 0, out: 0, deco: 0 }; inPos[g] = []; }
    const prof = [[0, 0, 0, 'air']], wps = [{ t: 0, depth: 0, text: '入水', gas: 'air' }];
    let stop = null;
    const step = (dt, nd, phase, s, rest = phase === 'bottom' || phase === 'deco') => {
      // 换气留 3 m 余量：路线在 30 m / 100 m 附近上下起伏时不来回换气
      const mid = (depth + nd) / 2, P = ambP(mid), back = phase === 'out' || phase === 'deco' || (through && nd < depth);
      let g = bandGas(mid);
      if (g !== gas && GAS_ORDER.indexOf(g) < GAS_ORDER.indexOf(gas) && !back && bandGas(mid + 3) === gas) g = gas;
      if (g !== gas && GAS_ORDER.indexOf(g) > GAS_ORDER.indexOf(gas) && back && bandGas(mid - 3) === gas) g = gas;
      const gd = GASES[g];
      if (g !== gas) { wps.push({ t, depth: mid, text: `换${gd.short}（${gd.mix}）`, gas: g }); gas = g; stop = null; }
      // 与实际下潜共用氮、氦双组分组织模型，不能再传旧版的等效惰性气体比例。
      Deco.step(T, mid, dt, gd);
      const po2 = p.ccr ? Math.min(1.28, gd.fO2 * P) : gd.fO2 * P, lim = cnsLimit(po2);
      cns = isFinite(lim) ? cns + 100 / lim * dt : Math.max(0, cns - dt * 100 / 720);
      cnsMax = Math.max(cnsMax, cns);
      const L = (rest ? p.sacRest : p.sac) * p.stress * P * dt * (p.ccr ? CCR_GAS_FACTOR : 1);
      use[g][phase] += L;
      if (through || phase === 'in' || phase === 'bottom') inPos[g].push([s, L]);
      if (typeof hpnsTick === 'function') { hpnsTick(hs, nd, Math.max(0, (nd - depth) / dt), P * gd.fN2, dt * 60 / TS); hpnsMax = Math.max(hpnsMax, hs.hpns); }
      t += dt; depth = nd;
      const r = Deco.ceiling(T, anchor); anchor = r.anchor; ceil = r.c;
      if (t - prof.at(-1)[0] >= 0.5 || g !== prof.at(-1)[3]) prof.push([t, depth, ceil, g]);
    };
    const hold = (min, phase, s, text) => {
      if (min <= 0) return;
      if (text) wps.push({ t, depth, text, gas });
      for (let k = Math.ceil(min / 0.5); k > 0; k--) step(Math.min(0.5, min), depth, phase, s, true);
    };
    // 沿一段绳游过去；深处下降受速度上限约束，往上游时先等减压天花板
    let nextHold = 130;
    const move = (a, b, phase) => {
      const len = Math.hypot(b.x - a.x, b.z - a.z, b.y - a.y), dd = b.depth - a.depth;
      const n = Math.max(1, Math.ceil(len / 2), Math.ceil(Math.abs(dd)));
      for (let i = 1; i <= n; i++) {
        const nd = a.depth + dd * i / n, s = a.s + (b.s - a.s) * i / n, sub = nd - depth;
        if (sub < 0 && (through || phase === 'out')) {
          for (let guard = 0; ceil > Math.max(nd, 0.3) + 0.05 && guard < 4000; guard++) {
            if (!stop || Math.abs(stop.depth - depth) > 0.6) { stop = { t, depth, min: 0, gas }; wps.push(stop); }
            const st = stop;            // 停留中途换气会结束这一站，下一轮另起一站
            step(0.5, depth, 'deco', s); decoMin += 0.5; st.min += 0.5;
          }
        }
        const rate = sub > 0 ? (depth > 100 ? Math.min(p.vdesc, p.descDeep) : p.vdesc) : p.asc;
        step(Math.max(len / n / p.vh, Math.abs(sub) / rate, 1e-3), nd, phase, s);
        if (phase === 'in' && p.hold > 0 && depth >= nextHold) { hold(p.hold, 'in', s, `适应停留 ${p.hold}′`); nextHold += 30; }
      }
    };
    for (let i = 1; i < route.length; i++) move(route[i - 1], route[i], 'in');
    if (!through) {
      wps.push({ t, depth, text: '到达目的地', gas, target: true });
      hold(p.bottom, 'bottom', end.s, p.bottom ? `停留 ${p.bottom}′` : '');
      wps.push({ t, depth, text: '开始返程', gas });
      for (let i = route.length - 1; i > 0; i--) move(route[i], route[i - 1], 'out');
    }
    for (let guard = 0; ceil > 0.3 && guard < 4000; guard++) { step(0.5, depth, 'deco', 0); decoMin += 0.5; }
    prof.push([t, 0, 0, gas]);
    wps.push({ t, depth: 0, text: through ? `${game.world.cenotes[end.surface].name}出水` : '出水', gas: 'air', target:through });
    const merged = [];
    for (const w of wps) {
      if (w.min == null) { merged.push(w); continue; }
      const bin = Math.max(3, Math.ceil((w.depth - 0.05) / 3) * 3), prev = merged.at(-1);
      if (prev && prev.bin === bin && prev.gas === w.gas) prev.min += w.min;
      else merged.push(Object.assign(w, { bin, depth: bin }));
    }
    wps.length = 0; wps.push(...merged);
    for (const w of wps) if (w.min != null) w.text = `减压停留 ${Math.round(w.min)}′`;
    const total = {};
    for (const g of GAS_ORDER) { const u = use[g]; total[g] = u.in + u.bottom + u.out + u.deco; }
    return { through, t, T, cns, cnsMax, hpnsMax, decoMin, use, total, inPos, prof, wps: wps.filter(w => w.min == null || w.min >= 1), dist: end.s, maxDepth: Math.max(...route.map(r => r.depth)) };
  }

  // ---------- 气量核算与备气计划 ----------
  // 洞里存放在路线附近（5 m 内）的气瓶按所在位置计入
  function caveSupply(route) {
    const out = { air: [], tx: [], deep: [] };
    for (const st of game.staged) {
      let best = null, bd = 5;
      for (const r of route) { const d = Math.hypot(r.x - st.np.x, r.y - st.np.y, r.z - st.np.z); if (d < bd) { bd = d; best = r; } }
      if (best && out[st.gas]) out[st.gas].push({ s: best.s, depth: best.depth, L: st.L * Math.max(0, st.bar) });
    }
    return out;
  }
  const mult = (p) => 1 / (1 - p.reserve);
  // 每种气体：含储备要多少、洞里能补多少、随身至少要带多少
  function budget(sim, cave, p) {
    const rows = {};
    for (const g of GAS_ORDER) {
      const need = sim.total[g] * mult(p);
      const caveL = cave[g].reduce((s, c) => s + c.L, 0);
      // 每一段都只能使用已到达的补给；即使第一瓶余气很少，也不能提前抵扣后面的满瓶。
      const supply = cave[g].slice().sort((a,b) => a.s-b.s);
      let before=0, spent=0, available=0, next=0;
      for (const [s,litres] of sim.inPos[g]) {
        while (next<supply.length && supply[next].s<s-.5) available += supply[next++].L;
        spent += litres;
        before = Math.max(before, spent*mult(p)-available);
      }
      const backL = g === 'air' ? BACK_LITERS : 0;
      const carryL = Math.max(need - caveL, before, 0);
      const stages = Math.max(0, Math.ceil((carryL - backL) / STAGE_LITERS - 1e-6));
      rows[g] = { need, caveL, carryL, backL, stages, use: sim.use[g], total: sim.total[g] };
    }
    return rows;
  }
  // 背包：推进器 4 格，每块电池 / 每卷线轴 1 格，每个气瓶 2 格；身上最多挂 STAGE_MAX 个侧挂瓶
  const dpvMin = (sim, p) => Math.max(0, sim.t - sim.decoMin - (sim.through ? 0 : p.bottom)) / TS;
  function batteriesFor(sim, p, raw = false) {
    const realMin = sim.t / TS;
    let n = Math.ceil(realMin / PRIMARY_MIN) - 1;            // 灯里装着一块
    if (p.dpv) n += Math.ceil(dpvMin(sim, p) / DPV_MOTOR_MIN) - 1;   // 推进器只在游动时推，停留和减压不耗电
    return raw ? Math.max(0, n + 1) : clamp(n + 1, 0, PACK_ITEMS.bat.max);   // 再多带一块备用
  }
  function maxTanks(p, bats) {
    const fixed = (p.dpv ? PACK_ITEMS.dpv.cost : 0) + bats + 1 + (p.ccr ? PACK_ITEMS.ccr.cost : 0);
    return Math.min(STAGE_MAX, Math.floor((PACK_CAP - fixed) / 2));
  }
  // 备气点：每种气体在去程第一次用到的地方（深混在过 100 m 处，三混在过 30 m 处）
  function dropPoint(route, g) {
    if (g === 'air') return route.find(r => r.depth >= 6 && r.depth <= 24) || route[1] || route[0];
    const lo = g === 'tx' ? 30 : 100;
    return route.find(r => r.depth >= lo) || route.at(-1);
  }
  function restBody(T, cns) {
    const T2 = Float64Array.from(T);
    for (let m = 0; m < 90; m += 5) Deco.step(T2, 0, 5);
    for (let m = 0; m < 48 * 60 && Deco.ceilGF(T2, GF_LO) > 0.01; m += 5) Deco.step(T2, 0, 5);
    return { T: T2, cns: cns * 0.5 };
  }
  function evaluate(route, T0, cns0) {
    // 只用实际随身的瓶数修正默认速度，不把尚未取到的预存瓶算作出发负重。
    const cave = caveSupply(route), tried = new Set();
    let carried = 0, result;
    while (!tried.has(carried)) {
      tried.add(carried);
      const p = params(carried), sim = simulate(route, p, T0, cns0);
      const rows = budget(sim, cave, p);
      const batsNeed = batteriesFor(sim, p, true), bats = Math.min(batsNeed, PACK_ITEMS.bat.max), cap = maxTanks(p, bats);
      const carry = {}, pre = {};
      let free = cap, preTotal = 0;
      // 优先随身携带深处所需的气体，空位不足的部分才提前布置。
      for (const g of ['deep','tx','air']) {
        carry[g] = Math.min(rows[g].stages, PACK_ITEMS[GAS_TANK_ITEM[g]].max, free);
        free -= carry[g];
        pre[g] = rows[g].stages - carry[g]; preTotal += pre[g];
      }
      result = { p, sim, cave, rows, carry, pre, bats, batsNeed, cap, preTotal };
      carried = cap - free;
      if (params(carried).vh === p.vh) break;
    }
    return result;
  }
  // 备气潜水：游到最深的备气点，系好气瓶就回来（自己呼吸用的气瓶另算）
  // 每种气体一个备气点：空气存到入口附近的减压站，三混、深混存到各自开始用的地方。
  // 备气潜水只随身带目标处那种气；更浅的气（去程、返程、减压）从更浅的备气点取，
  // 取用的量加到那些备气点上。所以从深往浅算，最后按浅到深的顺序执行。
  function supportPlan(route, ev, T0, cns0) {
    if (!ev.preTotal) return null;
    const saveBottom = S.bottom;
    S.bottom = 2;
    const need = Object.assign({}, ev.pre), steps = [];
    try {
      for (const g of ['deep', 'tx', 'air']) {
        const n = need[g];
        if (n <= 0) continue;
        const at = dropPoint(route, g);
        const own = evaluate(route.slice(0, route.indexOf(at) + 1), T0, cns0);
        const ownCarry = { air: 0, tx: 0, deep: 0 };
        ownCarry[g] = own.rows[g].stages;
        const perDive = Math.max(0, Math.min(own.cap, STAGE_MAX, PACK_ITEMS[GAS_TANK_ITEM[g]].max) - ownCarry[g]);
        const dives = perDive > 0 ? Math.ceil(n / perDive) : Infinity;
        if (isFinite(dives)) for (const k of GAS_ORDER.slice(0, GAS_ORDER.indexOf(g))) need[k] += own.rows[k].stages * dives;
        steps.unshift({ g, n, at, own, ownCarry, perDive, dives });
      }
    } finally { S.bottom = saveBottom; }
    const dives = steps.reduce((s, k) => s + k.dives, 0);
    // 备气途中用掉的浅层补给不一定同时留在洞内，只按最终还需预存的瓶数判定硬上限。
    const free = Math.max(0, 10 - game.staged.length);
    return { steps, dives, free, overLimit: ev.preTotal > free };
  }

  // ---------- 计算入口 ----------
  function compute() {
    const g = graph();
    const cenId = discoveredCenotes().some(c => c.id === S.cen) ? S.cen : discoveredCenotes()[0].id;
    S.cen = cenId;
    const src = g.surf.get(cenId);
    if (src == null) return { g, cenId, cands: [], tv: -1, err: '这个天坑还没有下去过。' };
    const sp = dijkstra(g, src);
    const cands = candidates(g, sp);
    let tv = -1;
    if (S.target) {
      // 兼容旧档在另一座井的中心点出的「草图选点」。未探通的出口绝不吸附到邻近绳段。
      const t = S.target;
      const oldExit = t.key === 'pick' && discoveredCenotes().find(c => c.id !== cenId && Math.hypot(c.x-t.x,c.z-t.z)<.8);
      if (oldExit) S.target = {key:'exit:'+oldExit.id, x:oldExit.x, y:0, z:oldExit.z};
      const c = cands.find(c => c.key === S.target.key);
      if (c) tv = c.v;
      else if (!S.target.key?.startsWith('exit:')) tv = nearestVertex(g,sp,t.x,t.y,t.z,8);
    }
    const res = { g, sp, cands, tv, cenId, through:tv >= 0 && g.V[tv].surface != null };
    if (tv < 0 && S.target?.key?.startsWith('exit:')) return Object.assign(res, {err:'请选择不同的出水天坑，并先探通两座天坑之间的引导绳。'});
    if (tv < 0) return Object.assign(res, { err: S.target ? '从这里无法到达原目的地，请重新选点。' :
      !g.runs.length && cands.length ? '首次规划可选择井内绳端，预览下潜和返程。' :
      cands.length ? '选择目的地，或点选草图上的已知绳段。' : '先下水探路，走过的引导绳会出现在这里。' });
    const route = routeTo(g, sp, tv);
    // 换个天坑下水是不是近得多
    let alt = null;
    for (const c of res.through ? [] : discoveredCenotes()) {
      const v = c.id === cenId ? null : g.surf.get(c.id);
      if (v == null) continue;
      const d = dijkstra(g, v).dist[tv];
      if (isFinite(d) && d < sp.dist[tv] * 0.7 && sp.dist[tv] - d > 40 && (!alt || d < alt.d)) alt = { id: c.id, name: c.name, d };
    }
    res.alt = alt;
    // 和下水前一样：体内还背着减压义务就先在岸上休息到可以下水
    const T0 = Float64Array.from(game.diver.T), cns0 = game.diver.cns;
    for (let m = 0; m < 48 * 60 && Deco.ceilGF(T0, GF_LO) > 0.01; m += 5) Deco.step(T0, 0, 5);
    try {
      const ev = evaluate(route, T0, cns0);
      const support = supportPlan(route, ev, T0, cns0);
      return Object.assign(res, { route, ev, support });
    } catch (e) {                     // 算不出来也保留目的地列表，能换一个再试
      console.error(e);
      return Object.assign(res, { err: '规划计算出错：' + e.message });
    }
  }

  // ---------- 界面 ----------
  const gasCol = (g) => GASES[g].color, gasShort = (g) => GASES[g].short;
  const mm = (min) => Math.round(min) + '′';
  const realM = (min) => (min / TS).toFixed(min / TS < 10 ? 1 : 0);
  const L = (v) => Math.round(v).toLocaleString('zh-CN') + ' L';
  function verdict(r) {
    const { ev, support } = r, sim = ev.sim, bad = [], warn = [];
    const cns = Math.round(sim.cnsMax);
    if (sim.cnsMax >= 100) bad.push(`CNS 预计达 ${cns}%，有抽搐溺亡风险。缩短深处停留时间。`);
    else if (sim.cnsMax >= 75) warn.push(`CNS 预计达 ${cns}%，氧暴露余量有限。`);
    if (sim.hpnsMax >= 0.95) bad.push('高压神经综合征可能致命。减慢深处下降速度，延长适应停留。');
    else if (sim.hpnsMax >= 0.45) warn.push(`高压神经综合征峰值约 ${Math.round(sim.hpnsMax * 100)}%，可能手抖或抽动。建议减慢下降速度。`);
    if (sim.cnsMax >= 75 && !ev.p.ccr) warn.push('可尝试开启 CCR，将氧分压限制在 1.28，减缓 CNS 累积。');
    if (support && !isFinite(support.dives)) bad.push('无法携带足够的气瓶到达备气点，请先选择较浅的目的地。');
    if (support?.overLimit) warn.unshift(`还要预存 ${ev.preTotal} 瓶，洞内最多存 10 瓶，目前只剩 ${support.free} 个空位。请调整路线或装备后重算。`);
    if (ev.batsNeed > ev.bats) warn.push(`电池可能不足。预计需 ${ev.batsNeed} 块备用电池，最多携带 ${ev.bats} 块。建议缩短路线或分段推进。`);
    const cls = bad.length ? 'bad' : (ev.preTotal || warn.length) ? 'warn' : 'ok';
    const head = bad.length ? '有致命风险，请调整计划' : support?.overLimit ? '存瓶位不足，需调整计划' : ev.preTotal ? `需先备气 ${support.dives} 次` : warn.length ? '出发前请检查风险' : '可以直接出发';
    return { cls, head, items: bad.concat(warn) };
  }
  const gasKey = g => `<i style="background:${gasCol(g)}"></i>${gasShort(g)}`;
  function gasTable(ev) {
    const gases = GAS_ORDER.filter(g => ev.rows[g].total > 1 || ev.rows[g].caveL > 0);
    const headers = ['气体', '预计消耗', '含储备', '随身携带', '沿途已存', '余缺'];
    const rows = gases.map(g => {
      const r = ev.rows[g], short = r.carryL - r.backL - ev.carry[g] * STAGE_LITERS;
      const tanks = [g === 'air' && '背瓶', ev.carry[g] && `${ev.carry[g]} 瓶`].filter(Boolean).join(' + ');
      const cells = [`${gasKey(g)}<small>${GASES[g].range}</small>`, L(r.total), `<b>${L(r.need)}</b>`,
        tanks || '—', r.caveL ? L(r.caveL) : '—', short > 1 ? '缺 ' + L(short) : '充足'];
      return `<tr class="${short > 1 ? 'short' : 'fine'}">${cells.map((cell,i) =>
        `<td data-label="${headers[i]}">${cell}</td>`).join('')}</tr>`;
    }).join('');
    const split = gases.map(g => {
      const u = ev.rows[g].use;
      return `<tr><td>${gasKey(g)}</td><td>${L(u.in + u.bottom)}</td>${ev.sim.through ? '' : `<td>${L(u.out)}</td>`}<td>${L(u.deco)}</td></tr>`;
    }).join('');
    return `<h3>气量核算 <small>预留 ${ev.p.reserve > .4 ? '1/2' : '1/3'}</small></h3>
      <div class="plScroll"><table class="plGas plBudget"><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
      <details><summary>分段用气与气瓶容量</summary>
        <table class="plGas"><thead><tr><th>气体</th>${ev.sim.through ? '<th>单程穿越</th>' : '<th>去程与停留</th><th>返程</th>'}<th>减压</th></tr></thead><tbody>${split}</tbody></table>
        <p>主背瓶 ${L(BACK_LITERS)}　·　每个侧挂瓶 ${STAGE_L} L × ${STAGE_BAR} bar ≈ ${L(STAGE_LITERS)}</p>
      </details>`;
  }

  function loadoutLine(carry, p, bats) {
    const parts = [];
    for (const g of GAS_ORDER) if (carry[g]) parts.push(`${carry[g]} 瓶${gasShort(g)}`);
    if (p.dpv) parts.push('推进器');
    if (p.ccr) parts.push('CCR');
    parts.push(`${bats} 块备用电池`);
    return parts.join('、');
  }
  function campaignHTML(r) {
    const { support } = r;
    if (!support) return '';
    const steps = support.steps.map((k, i) => {
      const own = k.own, sim = own.sim, possible = isFinite(k.dives);
      return `<li><div>
        <strong>${i + 1}.　${placeName(k.at)} · 存放 ${k.n} 瓶${gasShort(k.g)}</strong>
        <p>深度 ${Math.round(k.at.depth)} m　·　沿绳 ${Math.round(k.at.s)} m${possible ? `　·　分 ${k.dives} 次，每次最多 ${Math.min(k.n, k.perDive)} 瓶` : ''}</p>
        ${possible ? `<details><summary>单次行程与自用装备</summary>
          <p>潜水 ${mm(sim.t)}，现实约 ${realM(sim.t)} 分钟，${sim.decoMin >= 1 ? '减压 ' + mm(sim.decoMin) : '无需减压'}。</p>
          <p>${loadoutLine(k.ownCarry, own.p, own.bats)}${k.g !== 'air' ? '。浅水段所需气体从前面的备气点取用' : ''}。</p></details>`
          : '<p class="short">没有空位携带备气瓶，请尝试推进器、CCR 或较浅的目的地。</p>'}
        </div>${possible ? `<button class="sm" data-pl-act="support:${k.g}">按此步配装</button>` : ''}</li>`;
    }).join('');
    return `<section class="plCamp"><h3>分批备气 <small>${support.overLimit ? '超出洞内存瓶上限' : isFinite(support.dives) ? '共 ' + support.dives + ' 次' : '部分地点无法到达'}</small></h3>
      <ol>${steps}</ol>
      <details><summary>如何存放和取用气瓶</summary>
        <p>背包 ${PACK_CAP} 格，最多侧挂 ${STAGE_MAX} 瓶。减压用的空气可存在入口浅水处。返程时将空瓶系在绳上，腾出位置取用存气。</p>
        <p>路线 5 m 内的气瓶自动计入沿途存气，存够后对应步骤会消失。</p>
      </details></section>`;
  }

  function placeName(pt) {
    const w = game.world;
    let best = null, bd = 30;
    for (const id of game.discovered) {
      const n = w.nodes[id];
      if (!n || !n.name) continue;
      const d = Math.hypot(n.x - pt.x, n.y - pt.y, n.z - pt.z);
      if (d < bd) { bd = d; best = n; }
    }
    return best ? `「${best.name}」附近` : '引导绳上';
  }
  function runtimeTable(sim) {
    return `<table class="plRun"><thead><tr><th>运行时间</th><th>深度</th><th>事件</th><th>气体</th></tr></thead><tbody>
      ${sim.wps.map(w => `<tr class="${w.target ? 'target' : ''}"><td>${mm(w.t)}<small>现实 ${realM(w.t)}′</small></td><td>${Math.round(w.depth)} m</td><td>${w.text}</td>
        <td><i style="background:${gasCol(w.gas)}"></i>${gasShort(w.gas)}</td></tr>`).join('')}</tbody></table>`;
  }
  const PW = 760, PH = 230, PL = 46, PR = 14, PT = 12, PB = 28;
  function profileSVG(sim) {
    const T = Math.max(1, sim.t), D = Math.max(10, Math.ceil(sim.maxDepth / 10) * 10 + 4);
    const x = t => PL + (PW - PL - PR) * t / T, y = d => PT + (PH - PT - PB) * d / D;
    let g = '';
    const ds = D > 160 ? 50 : D > 80 ? 20 : D > 35 ? 10 : 5;
    for (let v = 0; v <= D; v += ds) g += `<line x1="${PL}" x2="${PW - PR}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${PL - 6}" y="${y(v) + 4}" class="ax" text-anchor="end">${v} m</text>`;
    // 长时间减压也只显示约 6–9 个主刻度。
    const scale = 10 ** Math.floor(Math.log10(T / 9));
    const ts = Math.max(1, [1, 2, 5, 10].find(n => n * scale >= T / 9) * scale);
    for (let v = 0; v <= T; v += ts) g += `<text x="${x(v)}" y="${PH - 9}" class="ax" text-anchor="middle">${v}′</text>`;
    if (sim.prof.some(p => p[2] > 0.05)) g += `<path class="ceil" d="M${x(0)} ${y(0)}${sim.prof.map(p => `L${x(p[0]).toFixed(1)} ${y(p[2]).toFixed(1)}`).join('')}L${x(T)} ${y(0)}Z"/>`;
    for (let i = 1; i < sim.prof.length; i++) {
      const a = sim.prof[i - 1], b = sim.prof[i];
      g += `<line x1="${x(a[0]).toFixed(1)}" y1="${y(a[1]).toFixed(1)}" x2="${x(b[0]).toFixed(1)}" y2="${y(b[1]).toFixed(1)}" stroke="${gasCol(b[3] || bandGas((a[1] + b[1]) / 2))}" class="depth"/>`;
    }
    return `<svg class="plProfile" viewBox="0 0 ${PW} ${PH}" aria-label="计划剖面">${g}
      <line class="plCursor" y1="${PT}" y2="${PH-PB}" visibility="hidden"/></svg>`;
  }
  function readProfile(e) {
    const svg = e.target.closest('.plProfile');
    if (!svg) return;
    const sim = last.r.ev.sim;
    const box = svg.getBoundingClientRect();
    const t = clamp(((e.clientX - box.left) / box.width * PW - PL) / (PW - PL - PR), 0, 1) * sim.t;
    // 长时间减压可能有上千个采样点。
    let lo = 0, hi = sim.prof.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sim.prof[mid][0] < t) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && t - sim.prof[lo - 1][0] < sim.prof[lo][0] - t) lo--;
    const [min, depth, ceiling, gas] = sim.prof[lo];
    const cursor = svg.querySelector('.plCursor'), x = PL + (PW - PL - PR) * min / Math.max(1,sim.t);
    cursor.setAttribute('x1', x);
    cursor.setAttribute('x2', x);
    cursor.setAttribute('visibility', 'visible');
    svg.closest('.plDetail').querySelector('.plReading').textContent =
      `${mm(min)}　·　${depth.toFixed(1)} m　·　${gasShort(gas)}${ceiling > .05 ? '　·　减压天花板 ' + ceiling.toFixed(1) + ' m' : ''}`;
  }
  // 俯视草图：到过的引导绳（白）、自己布的线（橙）、路线按气体着色、存放的气瓶、天坑
  const MW = 560, MH = 380;
  function mapSVG(r) {
    const g = r.g, V = g.V;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const run of g.runs) for (const i of run.ids) { const p = V[i]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    for (const c of discoveredCenotes()) { x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); z0 = Math.min(z0, c.z); z1 = Math.max(z1, c.z); }
    if (!isFinite(x0)) { x0 = -50; x1 = 50; z0 = -50; z1 = 50; }
    const pad = 40, sc = Math.min((MW - pad * 2) / Math.max(20, x1 - x0), (MH - pad * 2) / Math.max(20, z1 - z0));
    const ox = (MW - (x1 - x0) * sc) / 2 - x0 * sc, oz = (MH - (z1 - z0) * sc) / 2 - z0 * sc;
    const X = (v) => (v * sc + ox).toFixed(1), Z = (v) => (v * sc + oz).toFixed(1);
    last = Object.assign(last || {}, { map: { sc, ox, oz } });
    const origin = discoveredCenotes().find(c => c.id === r.cenId);
    let s = origin ? [30, 66, 108, 154].map(rad =>
      `<circle class="rangeRing" cx="${X(origin.x)}" cy="${Z(origin.z)}" r="${rad}"/>`).join('') : '';
    for (const run of g.runs) s += `<polyline class="${run.laid ? 'laid' : 'perm'}" points="${run.ids.map(i => X(V[i].x) + ',' + Z(V[i].z)).join(' ')}"/>`;
    if (r.route) for (let i = 1; i < r.route.length; i++) {
      const a = r.route[i - 1], b = r.route[i];
      s += `<line class="route" x1="${X(a.x)}" y1="${Z(a.z)}" x2="${X(b.x)}" y2="${Z(b.z)}" stroke="${gasCol(bandGas((a.depth + b.depth) / 2))}"/>`;
    }
    for (const st of game.staged) s += `<circle class="stg" cx="${X(st.np.x)}" cy="${Z(st.np.z)}" r="4.5" fill="${gasCol(st.gas || 'air')}"><title>存放的${gasShort(st.gas || 'air')}瓶 · ${Math.round(-st.np.y)} m · ${Math.round(st.bar)} bar</title></circle>`;
    if (r.support) for (const d of r.support.steps) s += `<circle class="drop" cx="${X(d.at.x)}" cy="${Z(d.at.z)}" r="8" stroke="${gasCol(d.g)}"><title>备气点：${d.n} 瓶${gasShort(d.g)}</title></circle>`;
    for (const c of discoveredCenotes()) s += `<g data-pl-cen="${c.id}"><circle class="cen ${c.id === r.cenId ? 'on' : ''}" cx="${X(c.x)}" cy="${Z(c.z)}" r="6"/><text class="cenTx" x="${X(c.x)}" y="${(c.z * sc + oz - 17).toFixed(1)}" text-anchor="middle">${c.name}</text></g>`;
    if (r.tv >= 0) { const p = V[r.tv]; s += `<circle class="tgt" cx="${X(p.x)}" cy="${Z(p.z)}" r="9"/><circle class="tgtDot" cx="${X(p.x)}" cy="${Z(p.z)}" r="3"/>`; }
    const meters = [1, 2, 5, 10, 20, 50, 100, 200, 500].filter(n => n * sc <= 95).at(-1);
    if (meters && g.runs.length) s += `<path class="scale" d="M17 348v6h${meters * sc}v-6"/><text class="cenTx" x="17" y="341">${meters} m</text>`;
    return `<svg class="plMap" viewBox="0 0 ${MW} ${MH}" data-pl-map="1" aria-label="俯视草图：点引导绳设为目的地">${s}</svg>`;
  }
  function targets(r) {
    const key = S.target?.key;
    const opts = r.cands.map(c => `<option value="${c.key}" ${c.key === key ? 'selected' : ''}>${c.label}</option>`);
    if (r.tv >= 0 && !r.cands.some(c => c.key === key)) {
      opts.push(`<option value="pick" selected>草图选点（${Math.round(-r.g.V[r.tv].y)} m）</option>`);
    }
    return '<option value="">选择目的地</option>' + opts.join('');
  }
  function rates(p) {
    const reading = (label, val, unit) => `<div><dt>${label}</dt><dd>${val} <small>${unit}</small></dd></div>`;
    return `<div class="plRateTitle">估算基准 <span>${p.statN ? '参考最近 ' + p.statN + ' 潜' : '默认值'}</span></div>
      <dl>${reading('游动耗气', p.sac.toFixed(1), 'L/min')}${reading('停留耗气', p.sacRest.toFixed(1), 'L/min')}${reading('游速', p.vh.toFixed(1), 'm/min')}</dl>`;
  }
  function formHTML(r) {
    const cenOpts = discoveredCenotes().map(c => `<option value="${c.id}" ${c.id === r.cenId ? 'selected' : ''}>${cenoteOptionLabel(c)}</option>`).join('');
    const toggle = (k, label) => `<label class="plToggle">${packItemSVG(k)}<span>${label}</span><input type="checkbox" data-pl="${k}" ${S[k] ? 'checked' : ''}></label>`;
    return `<div class="plForm">
      <label><span>入水天坑</span><select data-pl="cen">${cenOpts}</select></label>
      <label><span>目的地</span><select data-pl="target">${targets(r)}</select></label>
      <label><span>目的地停留</span><select data-pl="bottom" ${r.through ? 'disabled' : ''}>${[0, 2, 5, 10, 20, 30].map(v => `<option value="${v}" ${v === (r.through ? 0 : S.bottom) ? 'selected' : ''}>${v ? v + ' 分钟' : '不作停留'}</option>`).join('')}</select></label>
      <div class="plTools">${toggle('dpv', '水下推进器')}${toggle('ccr', 'CCR 循环呼吸')}</div>
      <div class="plRates">${rates(r.ev?.p || params())}</div>
    </div>`;
  }
  function advancedHTML(p) {
    const num = (key, label, unit, min, max, step, ph) => `<label>${label}
      <span class="plInput"><input type="number" data-pl="${key}" value="${key === 'hold' ? S.hold ?? '' : S[key] || ''}" min="${min}" max="${max}" step="${step}" placeholder="${ph}"><span>${unit}</span></span></label>`;
    return `<details class="plAdv"><summary>高级参数 · 完全拟真</summary>
      <div>
        ${num('sac', '游动耗气', 'L/min', 8, 60, .5, p.sacAuto.toFixed(1))}
        ${num('sacRest', '停留与减压耗气', 'L/min', 6, 40, .5, p.restAuto.toFixed(1))}
        ${num('vh', '游速', 'm/min', 3, 40, 1, p.vAuto.toFixed(0))}
        ${num('descDeep', '深于 100 m 的下降速度', 'm/min', 3, 30, 1, 10)}
        ${num('hold', '每下潜 30 m 适应停留', '分钟', 0, 30, 1, 4)}
        ${num('asc', '上升速度', 'm/min', 3, 12, 1, 9)}
        <label>储备规则<select data-pl="reserve"><option value="third" ${S.reserve !== 'half' ? 'selected' : ''}>预留三分之一</option><option value="half" ${S.reserve === 'half' ? 'selected' : ''}>预留二分之一</option></select></label>
        <label>应急系数<select data-pl="stress">${[1, 1.25, 1.5].map(v => `<option value="${v}" ${v === (S.stress || 1) ? 'selected' : ''}>耗气 ×${v}</option>`).join('')}</select></label>
      </div><p>清空数字可恢复默认值。减压采用 GF ${Math.round(GF_LO * 100)}/${Math.round(GF_HI * 100)}，计入残余氮、氦与当前 CNS。</p>
    </details>`;
  }
  function mapHTML(r) {
    const empty = !r.g.runs.length;
    return `<div class="plChart">
        ${mapSVG(r)}
        <span class="plNorth" aria-hidden="true">N</span>
        ${empty ? '<span class="plUncharted">下水探路后，草图会显示走过的引导绳</span>' : ''}
      </div>
      <div class="plLegend"><span class="perm">已探索</span><span class="laid">自布线</span><span class="stg">存气瓶</span>
        ${r.g.surf.size>1 ? '<span>点其他天坑单程出水 · 点绳段原路折返</span>' : ''}
        ${r.support ? '<span class="drop">备气点</span>' : ''}${r.route ? '<span class="tgt">目的地</span>' : ''}
      </div>`;
  }
  function summaryHTML(r) {
    if (r.err) return `<p class="plEmpty" role="status">${r.err}</p>`;
    const sim = r.ev.sim, v = verdict(r);
    const stat = (label, val, unit = '') => `<div><dt>${label}</dt><dd>${val} <small>${unit}</small></dd></div>`;
    return `<dl class="plStats">
        ${stat(sim.through ? '单程穿越' : '往返总里程', Math.round(sim.dist*(sim.through ? 1 : 2)), 'm')}
        ${stat('最大深度', Math.round(sim.maxDepth), 'm')}
        ${stat('潜水时间', Math.round(sim.t), '分钟')}
        ${stat('减压停留', sim.decoMin >= 1 ? Math.round(sim.decoMin) : '无', sim.decoMin >= 1 ? '分钟' : '')}
        ${stat('CNS 峰值', Math.round(sim.cnsMax), '%')}
        ${stat('HPNS 峰值', sim.hpnsMax >= .05 ? Math.round(Math.min(.99, sim.hpnsMax) * 100) + '%' : '—')}
      </dl>
      <div class="plVerdict ${v.cls}" role="status">
        <div><strong>${v.head}</strong><span>现实约 ${realM(sim.t)} 分钟</span>
        ${v.items.map(i => `<p>${i}</p>`).join('')}</div>
        <button class="sm" data-pl-page="gas">查看用气与装备 →</button>
      </div>
      ${r.alt ? `<div class="plAlt">从${r.alt.name}出发，单程只需 ${Math.round(r.alt.d)} m。<button class="sm" data-pl-act="cen:${r.alt.id}">更换入水点</button></div>` : ''}`;
  }
  function gasHTML(r) {
    const { ev } = r, v = verdict(r);
    const turn = Math.round(START_BAR * (1 - (1 - ev.p.reserve) / 2));
    return `<div class="plVerdict ${v.cls}"><div><strong>${v.head}</strong>${v.items.map(i => `<p>${i}</p>`).join('')}</div>
      <button class="sm" data-pl-page="route">调整路线</button></div>
      ${gasTable(ev)}
      ${campaignHTML(r)}
      <section class="plKit"><div><h3>${ev.preTotal ? '完成备气后携带' : '建议装备'}</h3>
        <p>${loadoutLine(ev.carry, ev.p, ev.bats)}</p>
        <p>主背瓶 ${START_BAR} bar　·　${ev.sim.through ? `单程至${game.world.cenotes[r.g.V[r.tv].surface].name}出水` : `返程压力 <b>${turn} bar</b>`}</p></div>
        <button class="sm primary" data-pl-act="final">按计划配装</button></section>
      <details><summary>估算说明</summary><p>按游戏中的用气和减压模型估算。迷路、泥沙和紧张都会增加耗气，请留足余量。</p>
      <p>主灯每块电池可用约 ${PRIMARY_MIN} 分钟。${ev.p.dpv ? `推进器预计运行 ${Math.round(dpvMin(ev.sim, ev.p))} 分钟，每块电池约 ${DPV_MOTOR_MIN} 分钟。` : ''}CCR 可降低耗气，氧分压上限为 1.28。</p></details>`;
  }
  function timelineHTML(sim) {
    return `<h3>深度剖面 <small>潜水 ${mm(sim.t)}　·　现实约 ${realM(sim.t)} 分钟</small></h3>
      <div class="plScroll">${profileSVG(sim)}</div>
      <div class="plLegend"><span class="plReading">${IS_TOUCH ? '轻触' : '悬停'}查看读数</span>${GAS_ORDER.filter(g => sim.total[g] > 0).map(g => `<span>${gasKey(g)}</span>`).join('')}
      ${sim.prof.some(p => p[2] > .05) ? '<span class="ceiling">减压天花板</span>' : ''}</div>
      <h3>运行表</h3>${runtimeTable(sim)}`;
  }
  function calculate() {
    let r;
    try { r = compute(); } catch (e) {
      console.error(e);
      r = { err: '未能计算这条路线，请重新选择目的地。', cands: [], g: graph(), tv: -1, cenId: S.cen };
    }
    last = { r };
    return r;
  }
  function html(dockCen = null) {
    if (dockCen != null) {
      // 穿越后在出口重新打开电脑，不把脚下的井口当作下一潜的目的地。
      if (S.target?.key === 'exit:' + dockCen) S.target = null;
      S.cen = dockCen;
    }
    const r = calculate();
    return `<div class="planner">
      <header class="plHeader"><h2>潜水规划</h2>
        <nav aria-label="规划视图">${[['route','路线'],['gas','用气与装备'],['time','剖面与运行表']].map(([key, label]) =>
          `<button data-pl-page="${key}" aria-pressed="${key === 'route'}" ${key !== 'route' && r.err ? 'disabled' : ''}>${label}</button>`).join('')}</nav>
        ${dockCen == null ? '<button id="setClose" class="sm">返回</button>' : ''}
      </header>
      <div class="plBody">
        <div class="plRoute">
          <div class="plTop">${formHTML(r)}<div class="plMapWrap">${mapHTML(r)}</div></div>
          ${real() ? advancedHTML(r.ev?.p || params()) : ''}
          <div class="plResult">${summaryHTML(r)}</div>
        </div>
        <div class="plDetail hidden"></div>
      </div></div>`;
  }
  // 参数更新时保留表单节点，避免输入框失焦、下拉菜单跳动和折叠项关闭。
  function rerender(root) {
    const r = calculate();
    root.querySelector('[data-pl=cen]').value = r.cenId;
    root.querySelector('[data-pl=target]').innerHTML = targets(r);
    const stay = root.querySelector('[data-pl=bottom]');
    stay.disabled = r.through; stay.value = r.through ? '0' : String(S.bottom);
    const p = r.ev?.p || params();
    root.querySelector('.plRates').innerHTML = rates(p);
    const speed = root.querySelector('[data-pl=vh]');
    if (speed) speed.placeholder = p.vAuto.toFixed(0);
    root.querySelector('.plMapWrap').innerHTML = mapHTML(r);
    root.querySelector('.plResult').innerHTML = summaryHTML(r);
    for (const b of root.querySelectorAll('.plHeader [data-pl-page]')) b.disabled = b.dataset.plPage !== 'route' && !!r.err;
    writeSave();
  }
  function showPage(root, page) {
    const route = page === 'route', r = last.r;
    if (!route && !r.ev) return;
    for (const b of root.querySelectorAll('.plHeader [data-pl-page]')) b.setAttribute('aria-pressed', b.dataset.plPage === page);
    root.querySelector('.plRoute').classList.toggle('hidden', !route);
    const detail = root.querySelector('.plDetail');
    detail.classList.toggle('hidden', route);
    if (!route) {
      const routeName = ['cen', 'target'].map(k => root.querySelector(`[data-pl="${k}"]`).selectedOptions[0].textContent).join('　→　');
      detail.innerHTML = `<div class="plPath">${routeName}</div>` + (page === 'gas' ? gasHTML(r) : timelineHTML(r.ev.sim));
    }
    root.scrollTop = 0;
    root.querySelector('.plHeader [aria-pressed=true]').focus({preventScroll:true});
  }
  function onChange(e) {
    const el = e.target.closest('[data-pl]');
    if (!el) return false;
    const k = el.dataset.pl;
    if (k === 'target') {
      const c = last.r.cands.find(c => c.key === el.value);
      S.target = c ? { key: c.key, x: last.r.g.V[c.v].x, y: last.r.g.V[c.v].y, z: last.r.g.V[c.v].z } : (el.value === 'pick' ? S.target : null);
    } else if (k === 'cen') { S.cen = parseInt(el.value, 10) || 0; }
    else if (el.type === 'checkbox') S[k] = el.checked;
    else if (k === 'reserve') S[k] = el.value;
    else if (el.type === 'number' && el.value !== '') {
      S[k] = clamp(el.valueAsNumber, +el.min, +el.max);
      el.value = S[k];
    } else S[k] = el.value === '' ? (k === 'hold' ? null : 0) : parseFloat(el.value);
    rerender(e.currentTarget);
    return true;
  }
  function onClick(e) {
    const root = e.currentTarget;
    if (e.target.closest('.plProfile')) { readProfile(e); return true; }
    const page = e.target.closest('[data-pl-page]');
    if (page) { showPage(root, page.dataset.plPage); return true; }
    const act = e.target.closest('[data-pl-act]');
    if (act && act.dataset.plAct.startsWith('cen:')) { S.cen = +act.dataset.plAct.slice(4); rerender(root); return true; }
    if (act) {
      apply(act.dataset.plAct);
      writeSave();
      // 岸上 HUD 已隐藏，在操作处确认实际应用的是哪一步。
      for (const b of root.querySelectorAll('.plDetail [data-pl-act]')) {
        b.classList.toggle('applied', b === act);
        b.textContent = b === act ? '已配装 ✓' : b.dataset.plAct === 'final' ? '按计划配装' : '按此步配装';
      }
      return true;
    }
    const svg = e.target.closest('svg[data-pl-map]');
    if (!svg || !last?.map || !last.r.sp) return false;
    // 反算 SVG 坐标，兼容宽屏草图两侧留白与触屏缩放。
    const m = svg.getScreenCTM();
    if (!m) return false;
    const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const { sc, ox, oz } = last.map, wx = (x - ox) / sc, wz = (y - oz) / sc, g = last.r.g;
    // 在标记和名称上优先选井口，不能把它当成下面的绳段再折返。
    const marker = e.target.closest('[data-pl-cen]');
    const exit = discoveredCenotes().find(c => c.id !== last.r.cenId && (marker
      ? c.id === Number(marker.dataset.plCen) : Math.hypot(c.x-wx,c.z-wz)*sc*m.a < (IS_TOUCH ? 14 : 9)));
    if (exit) {
      S.target = { key:'exit:'+exit.id, x:exit.x, y:0, z:exit.z };
      rerender(root); return true;
    }
    let best = -1, bd = 16 / (m.a * sc);
    g.V.forEach((p, i) => {
      if (!isFinite(last.r.sp.dist[i]) || p.surface != null || !g.adj[i].length) return;
      const d = Math.hypot(p.x - wx, p.z - wz) - (-p.y) * 1e-4;
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0) { const p = g.V[best]; S.target = { key: 'pick', x: p.x, y: p.y, z: p.z }; rerender(root); }
    return true;
  }

  // 配装备：按计划设定下一潜的背包（装不下时先减荧光棒、再减线轴）
  function apply(which) {
    const r = last && last.r;
    if (!r || !r.ev) return;
    const step = which.startsWith('support:') && r.support ? r.support.steps.find(k => k.g === which.slice(8)) : null;
    const ev = step ? step.own : r.ev;
    const carry = Object.assign({}, step ? step.ownCarry : ev.carry);
    if (step) carry[step.g] += Math.min(step.n, step.perDive);
    const lo = Object.assign({}, game.loadout);
    lo.stage = carry.air; lo.stageTx = carry.tx; lo.stageDeep = carry.deep;
    lo.dpv = ev.p.dpv ? 1 : 0; lo.ccr = ev.p.ccr ? 1 : 0; lo.bat = ev.bats; lo.reel = Math.max(1, lo.reel || 1);
    while (packUsed(lo) > PACK_CAP && lo.glow > 0) lo.glow--;
    while (packUsed(lo) > PACK_CAP && lo.reel > 1) lo.reel--;
    while (packUsed(lo) > PACK_CAP && lo.bat > 0) lo.bat--;
    const items = PackGrid.fromLoadout(lo, null);
    game.loadout = PackGrid.toLoadout(items); game.loadoutGrid = PackGrid.toLayout(items);
    game.lastCenote = r.cenId;
    active = { cen: r.cenId, label: step ? '备气潜水' : '计划', prof: DiveRecords.thin(ev.sim.prof, 160).map(p => [+p[0].toFixed(1), +p[1].toFixed(1)]) };
    if (game.state === 'shore') $('pcTitle').textContent = game.world.cenotes[r.cenId].name + '　/　已配装';
    if ($('nextCen')) $('nextCen').value = String(r.cenId);
  }
  function activeFor(cenId) {
    if (!active || active.cen !== cenId) return null;
    const a = active; active = null;      // 只给紧接着的这一潜用
    return { label: a.label, prof: a.prof };
  }
  function save() { return { S, active }; }
  function load(o) { S = Object.assign({}, DEF, o && o.S); active = o && o.active || null; G = null; }
  return { html, onChange, onClick, readProfile, activeFor, save, load };
})();

// 规划和日志只在岸站笔记本中使用，重绘内容后继续复用委托事件。
for (const root of [$('pcRoute'), $('logPage')]) {
  root.addEventListener('click', e => {
    if (e.target.closest('.divelog')) DiveRecords.onClick(e);
    else if (e.target.closest('.planner')) DivePlanner.onClick(e);
  });
  root.addEventListener('change', e => { if (e.target.closest('.planner')) DivePlanner.onChange(e); });
  root.addEventListener('pointermove', e => {
    if (e.target.closest('.divelog')) DiveRecords.onMove(e);
    else if (e.target.closest('.planner')) DivePlanner.readProfile(e);
  });
}
