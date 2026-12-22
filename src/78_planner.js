// =====================================================================
//  潜水规划：沿已知水路找最短路，用游戏里同一套减压、用气、CNS 与
//  高压神经综合征模型推算整条剖面，算出每种气体要用多少、随身能带多少、
//  缺的要提前分几次存放到哪里。所有难度可用，高级参数只在完全拟真里开放。
// =====================================================================
const DivePlanner = (() => {
  const STAGE_LITERS = STAGE_L * STAGE_BAR, BACK_LITERS = TANK_L * START_BAR;
  const BANDS = ['air', 'tx', 'deep'], GAS_ORDER = [...BANDS, 'ean', 'o2'];
  const byGas = fn => Object.fromEntries(GAS_ORDER.map(g => [g, fn(g)]));
  const bandGas = (depth) => depth < 30 ? 'air' : depth < 100 ? 'tx' : 'deep';
  const DEF = { cen: 0, target: null, bottom: 5, dual: false, dpv: false, ccr: false, ean: false, o2: false, sac: 0, sacRest: 0, vh: 0, descDeep: 10, hold: 4, asc: 9, reserve: 'third', stress: 1 };
  let S = Object.assign({}, DEF);   // 规划参数，存进存档
  let active = null;                // 按计划配好装备的那一潜：下潜后日志里叠加计划剖面
  let entryPin = null;              // 日志会先取走计划，导航稍后才读取这一潜的备气点
  let G = null, gKey = '';          // 路线网缓存
  let last = null, chart = null;

  // ---------- 路线网 ----------
  function graphKey() {
    return [game.lines.length, game.lines.reduce((s, l) => s + (l.permanent ? 0 : l.pts.length), 0),
      game.explore.cells.size, game.discovered.size, game.trails.length, game.trails.reduce((s,t) => s + t.length, 0)].join(':');
  }
  function graph() {
    const k = graphKey();
    if (!G || k !== gKey) { G = buildPlanGraph(); gKey = k; }
    return G;
  }
  function dijkstra(g, src) {
    if (g.paths.has(src)) return g.paths.get(src);
    const n = g.V.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
    const heap = [[0, src]]; dist[src] = 0;
    const push = (e) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], lastE = heap.pop(); if (heap.length) { heap[0] = lastE; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [d, u] = pop();
      if (d > dist[u]) continue;
      for (const [v, len] of g.adj[u]) { const nd = d + len; if (nd < dist[v]) { dist[v] = nd; prev[v] = u; push([nd, v]); } }
    }
    const result = { dist, prev };
    g.paths.set(src, result);
    return result;
  }

  // ---------- 目的地候选 ----------
  function candidates(g, sp, cenId) {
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
    const exits = discoveredCenotes().filter(c => c.id !== cenId && ok(g.surf.get(c.id)));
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
  function params(carryStages = 0, plain = false) {
    const st = DiveRecords.stats(), adv = real();
    const dpv = !!S.dpv;
    // 游法分开取样。无推进样本时按游戏的低负荷推进（12 + 22 × 0.04）取整。
    const sacAuto = clamp((dpv ? st.sacDpv : st.sacFin) || (dpv ? 13 : 21), 10, 45);
    const restAuto = st.sacRest ? clamp(st.sacRest, 8, 30) : 13;
    // 日志的 m/min 是负重后的实测值，手填游速也是实际游速。只给空载默认值扣一次阻力。
    const measured = dpv ? st.vDpv : st.vFin;
    const vAuto = measured ? (dpv ? clamp(measured,12,40) : clamp(measured,5,20))
      : (dpv ? 24 : 11) * (1 - (dpv ? .04 : .06) * carryStages);
    const p = {
      finSpeed: st.vFin ? clamp(st.vFin,5,20) : 11*(1-.06*carryStages),
      finSac: clamp(st.sacFin || 21,10,45),
      dpv, bottom: S.bottom, sp:game.loadout.setpoint,
      sac: adv && S.sac > 0 ? S.sac : sacAuto,
      sacRest: adv && S.sacRest > 0 ? S.sacRest : restAuto,
      vh: adv && S.vh > 0 ? S.vh : vAuto,
      descDeep: adv ? clamp(S.descDeep || 10, 3, 30) : 10,
      hold: casualDive()?0:adv ? clamp(S.hold ?? 4, 0, 30) : 4,
      asc: adv ? clamp(S.asc || 9, 3, 12) : 9,
      reserve: adv && S.reserve === 'half' ? 0.5 : 1 / 3,
      stress: adv ? (S.stress || 1) : 1,
      ccr: !!S.ccr, ean: !casualDive() && !plain && !!S.ean, o2: !casualDive() && !plain && !!S.o2,
      sacAuto, restAuto, vAuto, statN: st.n,
    };
    p.vdesc = Math.min(p.vh, dpv ? 24 : 14);
    return p;
  }

  // ---------- 剖面模拟 ----------
  // 终点为另一座天坑水面时单程穿越；其他目标和前置备气潜水均原路返航。
  function simulate(route, p, T0, cns0, bailout=null) {
    const end = route.at(-1), through = end.surface != null && end.surface !== route[0].surface;
    const loop=p.ccr ? (bailout ? CCR.copy(bailout.loop) : CCR.create(CCR.recommend(Math.max(...route.map(r=>r.depth))),p.sp)) : null;
    const sampling=!bailout && !p.airAt && (loop || p.dpv);
    let motor=0;
    const resources={oxygen:0,diluent:0,scrub:0}, checks=[];
    const T = Float64Array.from(T0);
    const casual=casualDive();
    const initial = casual ? {anchor:0,c:0} : Deco.ceiling(T, bailout?.anchor||0), low = casual ? 0 : Deco.ceilGF(T, GF_LO);
    let anchor = initial.anchor, cns = cns0, cnsMax = cns0, ox = 0, oxMax = 0, airL = 0, t = 0, depth = bailout?.depth||0, ceil = initial.c, gas = loop?'ccr':bandGas(depth), decoMin = 0;
    let ticks = 0, violation = Math.max(0,ceil-depth);
    const hs = { hpns: 0, hpnsAcute: 0, hpnsDepth: 0 };
    let hpnsMax = 0, peakDensity=0;
    const use = {}, inPos = {};
    for (const g of GAS_ORDER) { use[g] = { in: 0, bottom: 0, out: 0, deco: 0 }; inPos[g] = []; }
    const prof = [[0, depth, ceil, gas]], wps = [{ t: 0, depth, text: '入水', gas }];
    // 采样各段位置、最深处和目标停留结束。保留当时的组织、GF 锚点和氧暴露。
    const checkpoint=s=>checks.push({T:T.slice(),s,depth,anchor,cns,t,motor,loop:loop && CCR.copy(loop),
      prefix:loop?null:byGas(g=>inPos[g].length)});
    let nextSample=0;
    const deepest=sampling ? route.reduce((a,b)=>b.depth>a.depth?b:a) : null;
    if (sampling && through) checkpoint(0);
    let stop = null;
    // 仅在返程 / 穿越的上升段和减压等待用专气。两端都在范围内才换，重新下沉时回到原深度分段。
    const selectGas = (nd, phase) => {
      if (loop) return;
      const mid = (depth + nd) / 2, back = phase === 'out' || phase === 'deco' || (through && nd < depth);
      let g = bandGas(mid);
      if (BANDS.includes(gas)) {
        if (BANDS.indexOf(g) < BANDS.indexOf(gas) && !back && bandGas(mid + 3) === gas) g = gas;
        if (BANDS.indexOf(g) > BANDS.indexOf(gas) && back && bandGas(mid - 3) === gas) g = gas;
      }
      if (phase === 'deco' || (back && nd < depth)) {
        for (const k of ['o2', 'ean']) {
          if (p[k] && gasSuits(k, depth) && gasSuits(k, nd)) { g = k; break; }
        }
      }
      if (g !== gas) {
        if (prof.at(-1)[0] < t) prof.push([t, depth, ceil, gas]);
        gas = g; stop = null;
        wps.push({ t, depth, text: `换${GASES[g].short}（${GASES[g].mix}）`, gas });
      }
    };
    const back = phase => phase === 'out' || phase === 'deco';
    const step = (dt, nd, phase, s, rest = phase === 'bottom' || phase === 'deco') => {
      if (++ticks > 20000 || decoMin >= 2000) throw new Error('行程或减压等待超出模拟上限，请缩短路线。');
      if (!rest && p.dpv) motor+=dt;
      selectGas(nd, phase);
      const mid = (depth + nd) / 2, P = ambP(mid), g = gas, airRest = p.airAt && back(phase) && Math.max(depth,nd) <= p.airAt + .01;
      if (loop) CCR.adapt(loop,cns,mid);
      // airRest：试算“这个深度以浅改吸空气”，只用于给出 CNS 建议，不进入配气。
      const gd = airRest ? GASES.air : loop ? CCR.mix(loop,mid) : GASES[g];
      // 与实际下潜共用氮、氦双组分组织模型，不能再传旧版的等效惰性气体比例。
      Deco.step(T, mid, dt, gd);
      peakDensity=Math.max(peakDensity,densityAt(gd,mid));
      const po2 = gd.fO2 * P;
      cns = cnsStep(cns, po2, dt); cnsMax = Math.max(cnsMax, cns);
      ox = oxRiskStep(ox, cns, po2, dt); oxMax = Math.max(oxMax, ox);
      if (airRest) airL += (rest?p.sacRest:p.sac)*p.stress*P*dt;
      else if (loop) {
        const used=CCR.consume(loop,nd,dt,clamp((rest ? .7 : p.dpv ? .85 : 1.1)*p.stress,.7,2.2));
        for (const k in used) resources[k]+=used[k];
      } else {
        const L=(rest?p.sacRest:p.sac)*p.stress*P*dt;
        use[g][phase]+=L;
        const at=bailout ? (bailout.forward?s:bailout.length-s) :
          phase==='out' || (!through && phase==='deco') ? 2*end.s-s : s;
        inPos[g].push([at,L]);
      }
      if (typeof hpnsTick === 'function') { hpnsTick(hs, nd, Math.max(0, (nd - depth) / dt), P * gd.fN2, dt * 60 / TS); hpnsMax = Math.max(hpnsMax, hs.hpns); }
      t += dt; depth = nd;
      if (!casual) { const r = Deco.ceiling(T, anchor); anchor = r.anchor; ceil = r.c; }
      violation = Math.max(violation, ceil - depth);
      if (t - prof.at(-1)[0] >= 0.5 || g !== prof.at(-1)[3]) prof.push([t, depth, ceil, g]);
    };
    const hold = (min, phase, s, text) => {
      if (min <= 0) return;
      if (text) wps.push({ t, depth, text, gas });
      for (let left = min; left > 0; left -= 0.5) step(Math.min(0.5, left), depth, phase, s, true);
    };
    // 沿一段绳游过去；深处下降受速度上限约束，往上游时先等减压天花板
    let nextHold = 130;
    const move = (a, b, phase) => {
      const len = Math.hypot(b.x - a.x, b.z - a.z, b.y - a.y), dd = b.depth - a.depth;
      const n = Math.max(1, Math.ceil(len / 2), Math.ceil(Math.abs(dd)));
      for (let i = 1; i <= n; i++) {
        const nd = a.depth + dd * i / n, s = a.s + (b.s - a.s) * i / n, sub = nd - depth;
        if (sub < 0 && (through || phase === 'out')) {
          while (ceil > Math.max(nd, 0.3) + 0.05) {
            selectGas(depth, 'deco');
            if (!stop || Math.abs(stop.depth - depth) > 0.6) { stop = { t, depth, min: 0, gas }; wps.push(stop); }
            step(0.5, depth, 'deco', s - (b.s - a.s) / n); decoMin += 0.5; stop.min += 0.5;
          }
        }
        const speed = phase === 'out' && p.vOut ? p.vOut : p.vh;
        const desc = Math.min(speed, p.dpv ? 24 : 14);
        const rate = sub > 0 ? (depth > 100 ? Math.min(desc, p.descDeep) : desc) : p.asc;
        step(Math.max(len / n / speed, Math.abs(sub) / rate, 1e-3), nd, phase, s);
        if (sampling && phase==='in' && (s>=nextSample || (b===deepest && i===n))) {
          checkpoint(s); nextSample=s+Math.max(1,end.s/6);
        }
        if (phase === 'in' && p.hold > 0 && depth >= nextHold) { hold(p.hold, 'in', s, `适应停留 ${p.hold}′`); nextHold += 30; }
      }
    };
    for (let i = 1; i < route.length; i++) move(route[i - 1], route[i], bailout?'out':'in');
    if (!through && !bailout) {
      wps.push({ t, depth, text: '到达目的地', gas, target: true });
      hold(p.bottom, 'bottom', end.s, p.bottom ? `停留 ${p.bottom}′` : '');
      if (sampling) checkpoint(end.s);
      wps.push({ t, depth, text: '开始返程', gas });
      for (let i = route.length - 1; i > 0; i--) move(route[i], route[i - 1], 'out');
    }
    prof.push([t, 0, ceil, gas]);
    wps.push({ t, depth: 0, text: !bailout && through ? `${game.world.cenotes[end.surface].name}出水` : '出水', gas, target:through });
    const merged = [];
    for (const w of wps) {
      if (w.min == null) { merged.push(w); continue; }
      const bin = Math.min(loop?Infinity:GASES[w.gas].max, Math.max(3, Math.ceil((w.depth - 0.05) / 3) * 3)), prev = merged.at(-1);
      if (prev && prev.bin === bin && prev.gas === w.gas) prev.min += w.min;
      else merged.push(Object.assign(w, { bin, depth: bin }));
    }
    wps.length = 0; wps.push(...merged);
    for (const w of wps) if (w.min != null) w.text = `减压停留 ${w.min}′`;
    const total = {};
    for (const g of GAS_ORDER) { const u = use[g]; total[g] = u.in + u.bottom + u.out + u.deco; }
    // 各故障场景互斥，不能把它们相加。按气种分别取最坏需求。
    const exits=[];
    for (const c of checks) {
      const i=route.findIndex(v=>v.s>=c.s);
      if (i<0) continue;
      const b=route[i], a=route[Math.max(0,i-1)], f=(c.s-a.s)/(b.s-a.s||1);
      const point={s:c.s,depth:c.depth};
      for (const k of ['x','y','z']) point[k]=lerp(a[k],b[k],f);
      const path=through?route.filter(v=>v.s>c.s):route.filter(v=>v.s<c.s).reverse();
      if (!path.length) continue;
      Object.assign(c,{path:[point,...path],forward:through,length:end.s});
      if (!loop) continue;
      const oc=retreat(c,{...p,ccr:false});
      exits.push(oc);
      for (const g of GAS_ORDER) if (oc.total[g]>total[g]) {
        total[g]=oc.total[g]; use[g]=oc.use[g]; inPos[g]=oc.inPos[g];
      }
    }
    return { motor, checks, loop, resources, exits, through, t, T, cns, cns0, low, violation, cnsMax, oxMax, airL, hpnsMax, peakDensity, decoMin, use, total, inPos, prof, wps, dist: end.s, maxDepth: Math.max(...route.map(r => r.depth)) };
  }

  // ---------- 气量核算与备气计划 ----------
  // 洞里存放在路线附近（5 m 内）的气瓶按所在位置计入
  function caveSupply(route) {
    const out = byGas(() => []);
    for (const st of game.staged) {
      let best = null, bd = 5;
      for (let i = 1; i < route.length; i++) {
        const a = route[i-1], b = route[i], dx = b.x-a.x, dy = b.y-a.y, dz = b.z-a.z;
        const f = clamp(((st.np.x-a.x)*dx + (st.np.y-a.y)*dy + (st.np.z-a.z)*dz) / (dx*dx+dy*dy+dz*dz || 1), 0, 1);
        const d = Math.hypot(a.x+f*dx-st.np.x, a.y+f*dy-st.np.y, a.z+f*dz-st.np.z);
        if (d < bd) { bd = d; best = {s:lerp(a.s,b.s,f), depth:lerp(a.depth,b.depth,f)}; }
      }
      if (best && out[st.gas]) out[st.gas].push({ s: best.s, depth: best.depth, L: st.L * Math.max(0, st.bar) });
    }
    return out;
  }
  const mult = (p) => 1 / (1 - p.reserve);
  // 每种气体：含储备要多少、洞里能补多少、随身至少要带多少
  function exitSupply(exit,cave) {
    return byGas(g=>cave[g].filter(v=>exit.forward?v.s>=exit.start:v.s<=exit.start)
      .map(v=>({...v,s:exit.forward?v.s:exit.length-v.s})));
  }
  function budget(sim, cave, p) {
    if (sim.exits?.length) {
      const rows={};
      for (const exit of sim.exits) {
        // 撤离只计故障点与出口之间、实际经过的瓶，按行进方向排序。
        const available=exitSupply(exit,cave);
        const scenario=budget(exit,available,p);
        for (const g of GAS_ORDER) {
          const row=scenario[g], prev=rows[g];
          if (!prev || row.carryL>prev.carryL || (row.carryL===prev.carryL && row.need>prev.need)) rows[g]=row;
        }
      }
      return rows;
    }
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
      const backL = !p.ccr && g === 'air' ? BACK_LITERS : 0;
      const carryL = Math.max(need - caveL, before, 0);
      const stages = Math.max(0, Math.ceil((carryL - backL) / STAGE_LITERS - 1e-6));
      rows[g] = { need, caveL, carryL, backL, stages, use: sim.use[g], total: sim.total[g] };
    }
    return rows;
  }
  // 背包：推进器 4 格，每块电池 / 每卷线轴 1 格，每个气瓶 2 格；身上最多挂 STAGE_MAX 个侧挂瓶
  const dpvMin = sim => sim.motor / TS;
  function batteriesFor(sim, p, raw = false) {
    const realMin = sim.t / TS;
    let n = Math.ceil(realMin / torchMinutes()) - 1;
    if (p.dpv && casualDive()) n += Math.max(0,Math.ceil(dpvMin(sim,p) * .6 / DPV_MOTOR_MIN)-1);
    return raw ? Math.max(0, n + 1) : clamp(n + 1, 0, PACK_ITEMS.bat.max);   // 再多带一块备用
  }
  function maxTanks(p, bats) {
    const fixed = (p.dpv ? PACK_ITEMS.dpv.cost : 0) + bats + 1 + (p.ccr ? PACK_ITEMS.ccr.cost : 0);
    return Math.min(STAGE_MAX, Math.floor((PACK_CAP - fixed) / 2));
  }
  // 把气存在首次使用前的绳段上。穿越时也从入水端往返，不把出水口当作备气目的地。
  function dropRoute(route, g) {
    const depth = ({air: 6, tx: 29, deep: 99, ean: 21, o2: 6})[g];
    const i = route.findIndex(r => r.depth >= depth);
    // 水面到井底是虚拟连接，井段上未必有绳；浅层存瓶改在井底绳端。
    if (i <= 1) return route.slice(0, 2);
    const a = route[i-1], b = route[i], f = (depth-a.depth) / (b.depth-a.depth);
    const at = {depth};
    for (const k of ['x','y','z','s']) at[k] = lerp(a[k], b[k], f);
    return [...route.slice(0,i), at];
  }
  const maxFor = g => PACK_ITEMS[GAS_TANK_ITEM[g]].max;
  // 备气潜水自带往返用气，洞内余气及新送的满瓶只计给目标潜，避免多次抵扣同一瓶。
  function evaluate(route, body, cave, plain, cargo = 0, openDelivery=false) {
    const tried = new Set();
    let carried = cargo, result;
    while (!tried.has(carried)) {
      tried.add(carried);
      const p = params(carried, plain);
      if (openDelivery) p.ccr=false;
      if (cargo) { p.bottom = 2; p.vOut = params(carried - cargo, plain).vh; }
      const sim = simulate(route, p, body.T, body.cns), rows = budget(sim, cave, p);
      const batsNeed = batteriesFor(sim, p, true), bats = Math.min(batsNeed, PACK_ITEMS.bat.max), cap = maxTanks(p, bats);
      const carry = {}, pre = {};
      let free = cap, preTotal = 0;
      for (const g of ['deep','tx','air','ean','o2']) {
        carry[g] = Math.min(rows[g].stages, maxFor(g), free);
        free -= carry[g];
        pre[g] = rows[g].stages - carry[g]; preTotal += pre[g];
      }
      result = { p, sim, cave, rows, carry, pre, bats, batsNeed, cap, preTotal, start:body };
      carried = cap - free + cargo;
      if (carried > cap || params(carried, plain).vh === p.vh) return result;
    }
    result.unstable = true;
    return result;
  }
  // 每次实际能运多少取决于本潜的减压、负重和背包，最后一趟不按满载计算。
  function delivery(route, g, need, body, plain) {
    const trip = dropRoute(route, g), at = trip.at(-1);
    if (at.surface != null) return null;
    for (let n = Math.min(need, STAGE_MAX, maxFor(g)); n > 0; n--) {
      // 短途送瓶可改用双背瓶，省出主机和应急瓶的空间。
      const own = evaluate(trip, body, byGas(() => []), plain, n, S.ccr && at.depth<=30);
      const count = GAS_ORDER.reduce((s,k) => s + own.carry[k], 0);
      if (!own.unstable && !own.preTotal && n + count <= own.cap && own.carry[g] + n <= maxFor(g)) {
        return {g, at, n, own, ownCarry: own.carry, dives:1, perDive:n};
      }
    }
    return null;
  }
  // 除全程总量外，检查到达补给前是否断气、相邻补给点之间能否同时挂下所需气瓶。
  function supplyError(ev, steps) {
    const { sim, p } = ev, cave = byGas(g => ev.cave[g].slice());
    for (const k of steps) cave[k.g].push({s:k.at.s, L:k.n * STAGE_LITERS});
    const rows = budget(sim, cave, p);
    for (const g of GAS_ORDER) if (rows[g].stages > ev.carry[g]) return `到达${GASES[g].short}补给点前气量不足。`;
    if (sim.exits?.length) {
      for (const exit of sim.exits) {
        const error=segmentLimit(exit,exitSupply(exit,cave),p,rows,exit.length);
        if (error) return error;
      }
      return '';
    }
    return segmentLimit(sim,cave,p,rows);
  }
  function segmentLimit(sim,cave,p,rows,exitEnd=0) {
    const events = Object.values(cave).flat().filter(c => c.L > 0).map(c => c.s);
    if (!exitEnd && !sim.through) events.push(...events.map(s => 2 * sim.dist - s));
    events.sort((a,b) => a-b);
    let prev = 0;
    for (const end of [...events, exitEnd || sim.dist * (sim.through ? 1 : 2)]) {
      let tanks = 0;
      for (const g of GAS_ORDER) {
        let used = 0;
        for (const [s,l] of sim.inPos[g]) if (s > prev && s <= end) used += l;
        tanks += Math.max(0, Math.ceil((used * mult(p) - rows[g].backL) / STAGE_LITERS - 1e-6));
      }
      if (tanks > STAGE_MAX) return '两处补给之间所需侧挂瓶超过上限，需分段布置。';
      prev = end;
    }
    return '';
  }
  // 按实际顺序走完每一潜。只在相邻潜次间调用同一个水面休息模型，绝不等待 GF 自动清零。
  function sequence(route, body, cave, plain = false) {
    const interval = casualDive()?0:(game.restMinutes ?? 720);
    const steps = [], sent = byGas(() => 0);
    let ev = evaluate(route, body, cave, plain), error = '';
    // 每批后用继承的组织、CNS 复算目标潜，运送次数由实际缺口决定。
    while (GAS_ORDER.some(g => sent[g] < ev.pre[g])) {
      for (const g of ['air','o2','ean','tx','deep']) {
        while (sent[g] < ev.pre[g]) {
          const k = delivery(route, g, ev.pre[g] - sent[g], body, plain);
          if (!k || k.n <= 0) { error = `运送${GASES[g].short}时装不下自用气和备气瓶。`; break; }
          steps.push(k); sent[g] += k.n;
          body = restedBody(k.own.sim.T, k.own.sim.cns, interval);
        }
        if (error) break;
      }
      ev = evaluate(route, body, cave, plain);
      if (error) break;
    }
    const support = steps.length || ev.preTotal ? {steps, sent, dives:error ? Infinity : steps.length} : null;
    if (!error && (steps.length || game.staged.length)) error = supplyError(ev, steps);
    const runs = [...steps.map(k => k.own), ev];
    const minutes = runs.reduce((sum,x) => sum + x.sim.t, 0), rest = steps.length * interval;
    const total = byGas(g => runs.reduce((sum,x) => sum + x.sim.total[g], 0));
    return { ev, support, runs, interval, minutes, rest, total, error };
  }

  // ---------- 计算入口 ----------
  function compute() {
    const g = graph();
    const cenId = discoveredCenotes().some(c => c.id === S.cen) ? S.cen : discoveredCenotes()[0].id;
    const src = g.surf.get(cenId);
    if (src == null) return { g, cenId, cands: [], tv: -1, err: '这个天坑还没有下去过。' };
    const sp = dijkstra(g, src);
    const cands = candidates(g, sp, cenId);
    let tv = -1, point = null, targetKey = S.target?.key;
    if (S.target) {
      // 旧版平面选点可能指的是井口；三维选点必须保留实际深度。
      const t = S.target;
      const oldExit = t.key === 'pick' && discoveredCenotes().find(c => c.id !== cenId && Math.hypot(c.x-t.x,c.z-t.z)<.8);
      if (oldExit) targetKey = 'exit:'+oldExit.id;
      const c = cands.find(c => c.key === targetKey);
      if (c) tv = c.v;
      else if (!oldExit && t.key === 'pick') tv = nearestVertex(g,sp,t.x,t.y,t.z,8);
      else if (t.key === 'point') { point = planPoint(g,sp,t); tv = point?.v ?? -1; }
    }
    const res = { g, sp, cands, tv, cenId, targetKey, through:tv >= 0 && g.V[tv].surface != null };
    if (tv < 0 && targetKey?.startsWith('exit:')) return Object.assign(res, {err:'请选择不同的出水天坑，并先探通两座天坑之间的路线。'});
    if (tv < 0) return Object.assign(res, { err: S.target ? '从这里无法到达原目的地，请重新选点。' :
      !g.runs.length && cands.length ? '首次规划可选择井内绳端，预览下潜和返程。' :
      cands.length ? '选择目的地，或点选三维图上的已知路线和地点。' : '先下水探路，走过的路线会出现在这里。' });
    const route = routeTo(g, sp, tv);
    if (point && point.end.s > route.at(-1).s) route.push(point.end);
    // 换个天坑下水是不是近得多
    let alt = null;
    for (const c of res.through ? [] : discoveredCenotes()) {
      const v = c.id === cenId ? null : g.surf.get(c.id);
      if (v == null) continue;
      const other = dijkstra(g,v), dist = route.at(-1).s;
      const d = point ? planPoint(g,other,S.target)?.end.s : other.dist[tv];
      if (isFinite(d) && d < dist * 0.7 && dist - d > 40 && (!alt || d < alt.d)) alt = { id: c.id, name: c.name, d };
    }
    res.alt = alt;
    try {
      const body = {T:Float64Array.from(game.diver.T), cns:game.diver.cns}, cave = caveSupply(route);
      const now = sequence(route, body, cave);
      const compare = (extra, plain = false) => {
        try {
          const start = extra ? restedBody(body.T, body.cns, extra) : body;
          const plan = sequence(route, start, cave, plain);
          return estimate(plan, extra, plain);
        } catch (e) { return { extra, plain, err:e.message }; }
      };
      const estimates = casualDive()?[estimate(now,0)]:[estimate(now, 0), compare(360), compare(720)];
      if (!casualDive() && (S.ean || S.o2)) estimates.push(compare(0, true));
      const result=Object.assign(res, now, {route, estimates, oxygen:oxygenPlan(route, now.ev)});
      if (now.ev.p.dpv || now.ev.p.ccr) {
        try { result.scenarios=assess(result); }
        catch (e) { result.assessError=e.message; }
      }
      return result;
    } catch (e) {                     // 算不出来也保留目的地列表，能换一个再试
      console.error(e);
      return Object.assign(res, { err: '规划计算出错：' + e.message });
    }
  }

  // CNS 偏高时给出两种能照做的办法：调自动氧分压，或从哪一站开始改吸空气。
  function oxygenPlan(route, ev) {
    if (casualDive() || ev.sim.cnsMax<75) return [];
    const run=change=>simulate(route,{...ev.p,...change},ev.start.T,ev.start.cns), tips=[];
    const peak=s=>'CNS 峰值约 '+Math.round(s.cnsMax)+'%'+(s.oxMax>=1?'，仍会抽搐':'')+'，减压 '+Math.round(s.decoMin)+'′';
    if (ev.p.ccr && ev.p.sp!==CCR.AUTO) {
      const s=run({sp:CCR.AUTO});
      if (s.oxMax<ev.sim.oxMax || s.cnsMax<ev.sim.cnsMax-5) tips.push('把目标 SP 设为自动：'+peak(s)+'。');
    }
    let best=null;
    for (const at of [6,9,12,15,18]) {
      const s=run({airAt:at});
      if (!best || s.cnsMax<best.s.cnsMax-1) best={at,s};
      if (s.cnsMax<75) break;
    }
    if (best && best.s.cnsMax<ev.sim.cnsMax-5)
      tips.push('返程到 '+best.at+' m 以浅改吸开放式空气：'+peak(best.s)+'，需空气约 '+L(best.s.airL)+'（'+Math.ceil(best.s.airL/STAGE_LITERS)+' 个侧挂瓶）。');
    return tips;
  }
  function retreat(c,p) {
    const exit=simulate(c.path,p,c.T,c.cns,c);
    return Object.assign(exit,{start:c.s,fromDepth:c.depth,forward:c.forward,length:c.length,
      elapsed:c.t,priorMotor:c.motor});
  }

  // 按出事时的组织和供气状态分别续算，故障分支之间不累加资源。
  function assess(r) {
    const {ev}=r,{p,sim}=ev;
    const supply=byGas(g=>ev.cave[g].slice());
    for (const k of r.support?.steps||[]) supply[k.g].push({s:k.at.s,L:k.n*STAGE_LITERS});
    function inspect(x, speed, prefix=null) {
      const elapsed=x.elapsed||0, minutes=x.t+elapsed, failures=[];
      const motor=((x.priorMotor||0)+x.motor)*.6/TS/DPV_MOTOR_MIN;
      const spareMotor=casualDive()?Math.max(0,Math.ceil(motor)-1):0;
      const light=(1+ev.bats-spareMotor)*torchMinutes()*TS-minutes;
      if (light<0) failures.push('主灯不足');
      if (!casualDive() && motor>1) failures.push('动力不足');
      if (!casualDive() && x.oxMax>=1) failures.push('CNS 过高，会抽搐');
      else if (!casualDive() && x.cnsMax>=100) failures.push('CNS 超过 100%');
      if (x.violation>.4) failures.push('超出天花板');
      let litres=0,short=0;
      if (x.loop) {
        const fault=CCR.failure(x.loop);
        if (fault) failures.push(fault);
      } else {
        let run=x, available=x===sim?supply:exitSupply(x,supply);
        if (prefix) {
          // 本来就在开路呼吸。前段耗气与撤离耗气共用一套瓶，途经同一存瓶只能取一次。
          const inPos=byGas(g=>sim.inPos[g].slice(0,prefix[g]).concat(x.inPos[g].map(
            ([at,l])=>[x.forward?at:2*x.start-x.length+at,l])));
          run={inPos,total:byGas(g=>inPos[g].reduce((a,b)=>a+b[1],0)),use:x.use};
          available=byGas(g=>supply[g].filter(v=>x.forward || v.s<=x.start));
        }
        const rows=budget(run,available,p);
        for (const g of GAS_ORDER) {
          litres+=x.total[g];
          const lack=rows[g].carryL-rows[g].backL-ev.carry[g]*STAGE_LITERS;
          if (lack>.01) { short+=lack; failures.push(GASES[g].short+'缺 '+Math.ceil(lack)+' L'); }
        }
      }
      return {start:x.start,depth:x.fromDepth,speed,time:x.t,elapsed,light,motor,
        deco:x.decoMin,cns:x.cnsMax,oxygen:x.resources.oxygen,diluent:x.resources.diluent,
        scrub:x.loop?.scrub,loop:!!x.loop,litres,short,failures};
    }
    const rows=[];
    function add(name,cases) {
      if (!cases.length) return;
      cases.sort((a,b)=>b.failures.length-a.failures.length || b.short-a.short || b.time-a.time);
      rows.push({name,...cases[0],samples:cases.length});
    }
    add('原计划',[inspect(sim,p.vh)]);
    // 穿越的预配气仍按全程穿越兜底，故障推演则沿已知路线退往较近的一端。
    const checks=sim.checks.filter(c=>c.path && c.s>0).map(c=>{
      if (!sim.through || c.s*2>=sim.dist) return c;
      return {...c,forward:false,path:[c.path[0],...r.route.filter(v=>v.s<c.s).reverse()]};
    });
    if (p.ccr) add('回路失效 · 开路'+(p.dpv?'推进':'踢蹼'),
      checks.map(c=>inspect(retreat(c,{...p,ccr:false}),p.vh)));
    if (p.dpv) {
      const fins={...p,dpv:false,vh:p.finSpeed*(casualDive()?1:.8),vOut:0,sac:p.finSac};
      add('动力失效 · '+(p.ccr?'回路':'开路')+'踢蹼',checks.map(c=>inspect(retreat(c,fins),fins.vh,c.prefix)));
      if (p.ccr && !casualDive() && (real() || S.dual))
        add('双故障 · 开路踢蹼',checks.map(c=>inspect(retreat(c,{...fins,ccr:false}),fins.vh)));
    }
    return rows;
  }
  function riskHTML(r) {
    if (!r.scenarios) return '';
    return '<h3>撤离推演</h3><p>原计划列全程，故障列从采样点沿原路到较近的出口。优先显示风险项最多、缺气最多的情况，同等条件取撤离最久的一次。时间按游戏分钟，灯和动力余量包含已走路程。</p>'+
      r.scenarios.map(x=>`<div class="plVerdict ${x.failures.length?'warn':'ok'}"><div>
        <strong>${x.name}</strong> · ${x.start==null?'全程':'距起点 '+Math.round(x.start)+' m，深 '+Math.round(x.depth)+' m'}
        <p>${x.speed.toFixed(1)} m/min · 用时 ${Math.ceil(x.time)}′${casualDive()?'':' · 停留 '+x.deco+'′'} · 主灯余 ${Math.floor(x.light)}′${r.ev.p.dpv?' · 动力用 '+Math.ceil(x.motor*100)+'%':''}</p>
        <p>${x.loop?'氧气 '+L(x.oxygen)+' · 稀释气 '+L(x.diluent)+' · 吸收剂余 '+Math.floor(x.scrub)+'′':'开路用气 '+L(x.litres)}
        ${real()?' · CNS 峰值 '+Math.ceil(x.cns)+'% · '+x.samples+' 处采样':''}</p>
        ${x.failures.length?'<p>'+x.failures.join(' · ')+'</p>':''}</div></div>`).join('')+
        '<p>缺气按计划储备和可到达的存瓶点估算。动力按巡航，照明只计主灯和可用备用电池。未计队友支援、迷路或额外冲洗。</p>';
  }

  // ---------- 界面 ----------
  const gasCol = g=>g==='ccr'?'#82e1bc':GASES[g].color, gasShort = g=>g==='ccr'?'CCR':GASES[g].short;
  const mm = (min) => Math.round(min) + '′';
  const realM = (min) => (min / TS).toFixed(min / TS < 10 ? 1 : 0);
  const L = (v) => Math.round(v).toLocaleString('zh-CN') + ' L';
  function verdict(r) {
    const bad = r.error ? [r.error] : [], warn = [];
    r.runs.forEach((ev,i) => {
      const sim = ev.sim, name = ev === r.ev ? '目标潜' : `备气 ${i+1}`;
      const issues = [], caution = [];
      if (sim.loop) {
        if (sim.maxDepth>CCR.presets[sim.loop.gas].max) issues.push('超出稀释气深度范围');
        const u=sim.resources;
        if (u.oxygen>=CCR.volume*CCR.pressure || u.diluent>=CCR.volume*CCR.pressure || u.scrub>=CCR.lifetime)
          issues.push('CCR 氧气、稀释气或吸收剂续航不足');
        else if (sim.loop.scrub<27 || sim.loop.bar<30 || sim.loop.dilBar<30) caution.push('CCR 余量偏低');
        if (sim.exits.some(x=>x.oxMax>=1 || x.violation>.4)) (casualDive()?caution:issues).push(casualDive()?'应急撤离时氧暴露偏高':'应急撤离时氧暴露或减压违规');
      }
      if (sim.violation > .4) issues.push('超出游戏减压天花板');
      if (sim.peakDensity>5.2) caution.push('气体密度峰值 '+sim.peakDensity.toFixed(2)+' g/L，注意呼吸负荷');
      if (sim.low > .01) caution.push(`入水时仍有 GF 低值负荷 ${sim.low.toFixed(2)} m`);
      if (sim.cnsMax >= 75) (!casualDive() && sim.oxMax >= 1 ? issues : caution).push(`CNS 峰值 ${Math.round(sim.cnsMax)}%`+
        (casualDive() || sim.cnsMax < 100 ? '' : sim.oxMax >= 1 ? '，途中会抽搐' : '，超过 100% 后会累积抽搐风险'));
      if (sim.hpnsMax >= .45) (!casualDive() && sim.hpnsMax >= .95 ? issues : caution).push(`高压神经综合征峰值 ${Math.round(sim.hpnsMax*100)}%`);
      if (ev.batsNeed > ev.bats) issues.push(`备用电池需 ${ev.batsNeed} 块，最多带 ${ev.bats} 块`);
      if (ev.unstable) issues.push('负重和耗气估算未收敛');
      if (issues.length) bad.push(`${name}：${issues.join('，')}。`);
      if (caution.length) warn.push(`${name}：${caution.join('，')}。`);
    });
    if (r.assessError) warn.push('撤离推演未完成，建议缩短路线。');
    for (const x of r.scenarios||[]) if (x.failures.length) warn.push(x.name+' · '+x.failures.join('，'));
    if (r.oxygen?.length) warn.push(...r.oxygen.map(t=>'降低 CNS · '+t));
    const n = r.support?.steps.length || 0;
    if (n || GAS_ORDER.some(g => r.ev.rows[g].stages < Math.ceil((r.ev.rows[g].need-r.ev.rows[g].backL)/STAGE_LITERS))) {
      warn.push('依赖沿途存气，需确认绳上挂点和取瓶时的空位。');
    }
    const cls = bad.length ? 'bad' : warn.length ? 'warn' : 'ok';
    const head = bad.length ? '计划存在风险，需调整' : n ? `需先备气 ${n} 次` : warn.length ? '出发前请检查风险' : '无需额外备气';
    return { cls, head, items: bad.concat(warn) };
  }
  function estimate(plan, extra, plain = false) {
    const {ev, runs, minutes, total, rest} = plan, v = verdict(plan);
    return {extra, plain, minutes, rest, elapsed:extra+rest+minutes, count:runs.length,
      litres:runs.reduce((sum,{sim})=>sum+(sim.loop?sim.resources.oxygen+sim.resources.diluent:
        Object.values(sim.total).reduce((a,b)=>a+b,0)),0), deco:ev.sim.decoMin, target:ev.sim.t,
      cns:Math.max(...runs.map(x => x.sim.cnsMax)), cls:v.cls, head:v.head, error:plan.error};
  }
  const duration = m => `${Math.floor(m / 60)} 时 ${Math.floor(m % 60)} 分`;
  function comparisons(r) {
    if(casualDive()) return '';
    const lines = r.estimates.map(e => {
      const label = e.plain ? (S.ccr?'应急不用专气':'现在 · 不用专气') : e.extra ? `再休息 ${e.extra / 60} 小时` : '现在';
      if (e.err) return `<tr><td>${label}</td><td colspan="6">无法估算</td></tr>`;
      return `<tr class="${e.cls === 'bad' ? 'short' : ''}"><td>${label}<small>${e.error || e.head}</small></td>
        <td>${e.count} 潜</td><td>${mm(e.target)} / ${e.deco}′</td><td>${Math.round(e.cns)}%</td>
        <td>${L(e.litres)}</td><td>${mm(e.minutes)}</td><td>${duration(Math.round(e.elapsed))}</td></tr>`;
    }).join('');
    return `<details><summary>休息与用气对比 · ${r.runs.length} 潜，水下 ${mm(r.minutes)}，间隔合计 ${duration(r.rest)}</summary>
      <p>游戏估算。额外休息只加在第一潜之前；两潜间休息 ${duration(r.interval)}，继承组织和 CNS。这里不会推进时间。</p>
      <div class="plScroll"><table class="plGas"><thead><tr><th>出发</th><th>潜次</th><th>目标潜 / 减压</th><th>CNS 峰值</th><th>总耗气</th><th>水下合计</th><th>含休息总时长</th></tr></thead><tbody>${lines}</tbody></table></div></details>`;
  }
  const gasKey = g => `<i style="background:${gasCol(g)}"></i>${gasShort(g)}`;
  function gasTable(ev) {
    const gases = GAS_ORDER.filter(g => ev.rows[g].total > 0 || ev.rows[g].caveL > 0);
    const headers = ['气体', ev.p.ccr?'应急消耗':'预计消耗', '含储备', '随身携带', '沿途已存', '余缺'];
    const rows = gases.map(g => {
      const r = ev.rows[g], short = r.carryL - r.backL - ev.carry[g] * STAGE_LITERS;
      const tanks = [!ev.p.ccr && g === 'air' && '背瓶', ev.carry[g] && `${ev.carry[g]} 瓶`].filter(Boolean).join(' + ');
      const cells = [`${gasKey(g)}<small>${GASES[g].range}</small>`, L(r.total), `<b>${L(r.need)}</b>`,
        tanks || '—', r.caveL ? L(r.caveL) : '—', short > 1 ? '缺 ' + L(short) : '充足'];
      return `<tr class="${short > 1 ? 'short' : 'fine'}">${cells.map((cell,i) =>
        `<td data-label="${headers[i]}">${cell}</td>`).join('')}</tr>`;
    }).join('');
    const split = gases.map(g => {
      const u = ev.rows[g].use;
      return `<tr><td>${gasKey(g)}</td><td>${L(u.in + u.bottom)}</td>${ev.sim.through ? '' : `<td>${L(u.out)}</td>`}<td>${L(u.deco)}</td></tr>`;
    }).join('');
    const {loop,resources:u,exits}=ev.sim;
    const worst=exits?.reduce((a,b)=>!a || b.t>a.t?b:a,null);
    const info=loop?`<h3>CCR · ${CCR.presets[loop.gas].label}稀释 · 目标 PO₂ ${CCR.spText(loop.sp)}</h3>
      <p>氧气 ${L(u.oxygen)} / 600 L　·　稀释气 ${L(u.diluent)} / 600 L　·　吸收剂 ${mm(u.scrub)} / 180′</p>
      ${worst?`<p>模拟 ${exits.length} 个故障点，最长撤离从沿程 ${Math.round(worst.start)} m、深 ${Math.round(worst.fromDepth)} m 处开始，需 ${mm(worst.t)}，含减压 ${mm(worst.decoMin)}。各气种按最大随身需求备瓶。</p>`:''}`:'';
    return `${info}<h3>${loop?'开放式应急撤离':'气量核算'} <small>预留 ${ev.p.reserve > .4 ? '1/2' : '1/3'}</small></h3>
      <div class="plScroll"><table class="plGas plBudget"><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
      <details><summary>分段用气与气瓶容量</summary>
        <table class="plGas"><thead><tr><th>气体</th>${ev.sim.through ? '<th>单程穿越</th>' : '<th>去程与停留</th><th>返程</th>'}<th>减压</th></tr></thead><tbody>${split}</tbody></table>
        <p>${loop?'无开放式主背瓶':'主背瓶 '+L(BACK_LITERS)}　·　每个侧挂瓶 ${STAGE_L} L × ${STAGE_BAR} bar ≈ ${L(STAGE_LITERS)}</p>
      </details>`;
  }

  function loadoutLine(carry, p, bats) {
    const parts = [];
    for (const g of GAS_ORDER) if (carry[g]) parts.push(`${carry[g]} 瓶${gasShort(g)}`);
    if (p.dpv) parts.push('推进器');
    if (p.ccr) parts.push('CCR'); else parts.unshift('开放式双背瓶');
    parts.push(`${bats} 块备用电池`);
    return parts.join('、');
  }
  function campaignHTML(r) {
    const { support } = r;
    if (!support) return '';
    const steps = support.steps.map((k,i) => {
      const {own, at, g, n} = k, sim = own.sim;
      return `<li><div><strong>备气 ${i+1} · ${placeName(at)}存放 ${n} 瓶${gasShort(g)}</strong>
        <p>深度 ${Math.round(at.depth)} m · 沿程 ${Math.round(at.s)} m · 往返 ${mm(sim.t)}（现实 ${realM(sim.t)} 分钟） · 减压 ${sim.decoMin}′</p>
        <p>自用：${loadoutLine(own.carry, own.p, own.bats)}。另带 ${n} 瓶${gasShort(g)}存放。</p>
        <p>CNS 入水 ${sim.cns0.toFixed(1)}% → 峰值 ${sim.cnsMax.toFixed(1)}% → 出水 ${sim.cns.toFixed(1)}% · 之后休息 ${duration(r.interval)}</p>
        <details><summary>本潜自用气与运行表</summary>${gasTable(own)}${runtimeTable(sim)}</details></div>
        ${!i && verdict(r).cls !== 'bad' ? `<button class="sm" data-pl-act="support:${i}">按此步配装</button>` : ''}</li>`;
    }).join('');
    return `<section class="plCamp"><h3>分批备气 <small>${r.error ? '方案未通过核算' : '共 '+support.dives+' 次'}</small></h3>
      <ol>${steps}</ol><p>各次备气自带往返用气，预存满瓶留给目标潜。每次出水后按实际存瓶和休息重新规划。</p>
      <p>背包 ${PACK_CAP} 格，最多侧挂 ${STAGE_MAX} 瓶。路线 5 m 内存气计入目标潜，存瓶和取瓶需要空位。</p></section>`;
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
  function mount(root) {
    chart = createPlanMap(root.querySelector('.plChart'), last.r, target => {
      S.target = target;
      rerender(root);
    });
  }
  function unmount() { chart?.dispose(); chart = null; }
  function targets(r) {
    const key = r.targetKey;
    const opts = r.cands.map(c => `<option value="${c.key}" ${c.key === key ? 'selected' : ''}>${c.label}</option>`);
    if (r.tv >= 0 && !r.cands.some(c => c.key === key)) {
      opts.push(`<option value="pick" selected>三维选点（${Math.round(r.route?.at(-1).depth ?? -r.g.V[r.tv].y)} m）</option>`);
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
    const toggle = (k, label) => `<label class="plToggle">${packItemSVG(GAS_TANK_ITEM[k] || k)}<span>${label}</span><input type="checkbox" data-pl="${k}" ${S[k] ? 'checked' : ''}></label>`;
    return `<div class="plForm">
      <label><span>入水天坑</span><select data-pl="cen">${cenOpts}</select></label>
      <label><span>目的地</span><select data-pl="target">${targets(r)}</select></label>
      <label><span>目的地停留</span><select data-pl="bottom" ${r.through ? 'disabled' : ''}>${[0, 2, 5, 10, 20, 30].map(v => `<option value="${v}" ${v === (r.through ? 0 : S.bottom) ? 'selected' : ''}>${v ? v + ' 分钟' : '不作停留'}</option>`).join('')}</select></label>
      <div class="plTools">${toggle('dpv', '水下推进器')}${toggle('ccr', 'CCR 循环呼吸')}</div>
      ${!casualDive()&&!real()?`<label class="plToggle"><span>同时携带时推演双故障</span><input type="checkbox" data-pl="dual" ${S.dual?'checked':''}></label>`:''}
      ${casualDive()?'<p class="plCasual">休闲 · 无需减压停留。按路线备气，水下自行换瓶。</p>':`<div class="plTools">${toggle('ean', '高氧减压 · 21 m')}${toggle('o2', '纯氧减压 · 6 m')}</div>`}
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
  function mapHTML() {
    return `<div class="plChart">
        <canvas class="plMap" tabindex="0" aria-label="三维规划图：点选已知路线或地点设置目的地"></canvas>
        <div class="plViews">${game.coop?.trip.shared?'<button type="button" id="btnPlanPlayers"></button>':''}<button data-holo="top">俯视</button><button data-holo="side">侧视</button><button data-holo="reset">复位</button></div>
        <span class="plTip" role="status"></span>
      </div>
      <div class="plLegend"><span class="perm">已探索</span><span class="laid">自布线</span><span class="stg">存气瓶</span>
        <span class="drop" hidden>备气点</span><span class="optimal">最短路线</span><span class="tgt">目的地</span>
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
        ${casualDive() ? stat('实际用时约',realM(sim.t),'分钟')+
          stat(sim.loop?'预计耗氧':'预计耗气',L(sim.loop?sim.resources.oxygen:Object.values(sim.total).reduce((a,b)=>a+b,0)))+
          stat('备用电池',r.ev.bats,'块') : `${stat('减压停留', sim.decoMin || '无', sim.decoMin ? '分钟' : '')}
        ${stat('CNS 峰值', Math.round(sim.cnsMax), '%')}
        ${stat('HPNS 峰值', sim.hpnsMax >= .05 ? Math.round(Math.min(.99, sim.hpnsMax) * 100) + '%' : '—')}`}
      </dl>
      <div class="plVerdict ${v.cls}" role="status">
        <div><strong>${v.head}</strong><span>现实约 ${realM(sim.t)} 分钟</span>
        ${v.items.map(i => `<p>${i}</p>`).join('')}</div>
        <button class="sm" data-pl-page="gas">查看用气与装备 →</button>
      </div>
      ${comparisons(r)}
      ${r.alt ? `<div class="plAlt">从${r.alt.name}出发，单程只需 ${Math.round(r.alt.d)} m。<button class="sm" data-pl-act="cen:${r.alt.id}">更换入水点</button></div>` : ''}`;
  }
  function gasHTML(r) {
    const { ev } = r, v = verdict(r);
    const turn = Math.round(START_BAR * (1 - (1 - ev.p.reserve) / 2));
    return `<div class="plVerdict ${v.cls}"><div><strong>${v.head}</strong>${v.items.map(i => `<p>${i}</p>`).join('')}</div>
      <button class="sm" data-pl-page="route">调整路线</button></div>
      ${comparisons(r)}
      ${riskHTML(r)}
      ${campaignHTML(r)}
      <h3>目标潜 <small>${mm(ev.sim.t)} · 减压 ${ev.sim.decoMin}′ · CNS 入水 ${ev.sim.cns0.toFixed(1)}% → 出水 ${ev.sim.cns.toFixed(1)}%</small></h3>
      ${gasTable(ev)}
      <section class="plKit"><div><h3>${r.support ? '完成备气后携带' : '建议装备'}</h3>
        <p>${loadoutLine(ev.carry, ev.p, ev.bats)}</p>
        ${ev.p.ccr?'<p>规划预留侧挂瓶供撤离。外接回路会减少撤离余量。</p>':`<p>主背瓶 ${START_BAR} bar　·　${ev.sim.through ? `单程至${game.world.cenotes[r.g.V[r.tv].surface].name}出水` : `返程压力 <b>${turn} bar</b>`}</p>`}</div>
        <button class="sm primary" data-pl-act="final" ${r.support || v.cls === 'bad' ? 'disabled' : ''}>按计划配装</button></section>
      <details><summary>估算说明</summary><p>按游戏中的用气和减压模型估算。迷路、泥沙和紧张都会增加耗气，请留足余量。</p>
      <p>主灯每块电池可用约 ${torchMinutes()} 分钟。${ev.p.dpv ? `巡航预计耗电 ${Math.ceil(dpvMin(ev.sim, ev.p)*60/DPV_MOTOR_MIN)}%，满电巡航约 20 现实分钟。${casualDive()?"可换电。":"仅上岸充电。"}` : ''}CCR 按装备台目标氧分压和推荐稀释气估算，不含手动充气和漏气。勾选的减压瓶用于应急撤离。</p></details>`;
  }
  function timelineHTML(sim) {
    return `<h3>深度剖面 <small>潜水 ${mm(sim.t)}　·　现实约 ${realM(sim.t)} 分钟</small></h3>
      <div class="plScroll">${profileSVG(sim)}</div>
      <div class="plLegend"><span class="plReading">${IS_TOUCH ? '轻触' : '悬停'}查看读数</span>${(sim.loop?['ccr']:GAS_ORDER.filter(g => sim.total[g] > 0)).map(g => `<span>${gasKey(g)}</span>`).join('')}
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
  function setStart(id) {
    if (S.target?.key === 'exit:' + id) S.target = null;
    S.cen = id;
  }
  // 页头切换跳水点时，规划跟着从新的天坑起算。
  function start(id) {
    setStart(id);
    const root = $('pcRoute');
    if (!chart) return;
    rerender(root);
    if (root.querySelector('.plRoute').classList.contains('hidden')) showPage(root, 'route');
  }
  function html(dockCen = null) {
    if (dockCen != null) {
      // 穿越后在出口重新打开电脑，不把脚下的井口当作下一潜的目的地。
      setStart(dockCen);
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
          <div class="plTop">${formHTML(r)}<div class="plMapWrap">${mapHTML()}</div></div>
          ${real() ? advancedHTML(r.ev?.p || params()) : ''}
          <div class="plResult">${summaryHTML(r)}</div>
        </div>
        <div class="plDetail hidden"></div>
      </div></div>`;
  }
  // 参数更新时保留表单节点，避免输入框失焦、下拉菜单跳动和折叠项关闭。
  function rerender(root, persist=true) {
    const r = calculate();
    root.querySelector('[data-pl=cen]').value = r.cenId;
    root.querySelector('[data-pl=target]').innerHTML = targets(r);
    const stay = root.querySelector('[data-pl=bottom]');
    stay.disabled = r.through; stay.value = r.through ? '0' : String(S.bottom);
    const p = r.ev?.p || params();
    root.querySelector('.plRates').innerHTML = rates(p);
    const speed = root.querySelector('[data-pl=vh]');
    if (speed) speed.placeholder = p.vAuto.toFixed(0);
    chart?.update(r);
    root.querySelector('.plResult').innerHTML = summaryHTML(r);
    for (const b of root.querySelectorAll('.plHeader [data-pl-page]')) b.disabled = b.dataset.plPage !== 'route' && !!r.err;
    if (persist) writeSave();
  }
  function refreshMap() {
    Dock.sites();
    if (!chart) return;
    const root=$('pcRoute'), cen=root.querySelector('[data-pl=cen]');
    const options=discoveredCenotes();
    if (cen.options.length!==options.length) cen.replaceChildren(...options.map(c=>new Option(cenoteOptionLabel(c),c.id)));
    G=null;
    rerender(root,false);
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
    } else if (k === 'cen') { S.cen = parseInt(el.value, 10) || 0; Dock.moveTo(S.cen); }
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
    if (act && act.dataset.plAct.startsWith('cen:')) { S.cen = +act.dataset.plAct.slice(4); Dock.moveTo(S.cen); rerender(root); return true; }
    if (act) {
      if (!apply(act.dataset.plAct)) return true;
      writeSave();
      // 岸上 HUD 已隐藏，在操作处确认实际应用的是哪一步。
      for (const b of root.querySelectorAll('.plDetail [data-pl-act]')) {
        b.classList.toggle('applied', b === act);
        b.textContent = b === act ? '已配装 ✓' : b.dataset.plAct === 'final' ? '按计划配装' : '按此步配装';
      }
      return true;
    }
    return false;
  }

  // 配装备：按计划设定下一潜的背包（装不下时先减荧光棒、再减线轴）
  function apply(which) {
    const r = last && last.r;
    if (!r?.ev || verdict(r).cls === 'bad') return false;
    const step = which === 'support:0' && r.support?.steps[0];
    if (!step && (which !== 'final' || r.support)) return false;
    const ev = step ? step.own : r.ev;
    const carry = Object.assign({}, step ? step.ownCarry : ev.carry);
    if (step) carry[step.g] += Math.min(step.n, step.perDive);
    const lo = Object.assign({}, game.loadout);
    for (const g of GAS_ORDER) lo[GAS_TANK_ITEM[g]] = carry[g];
    lo.dpv = ev.p.dpv ? 1 : 0; lo.ccr = ev.p.ccr ? 1 : 0; lo.bat = ev.bats; lo.reel = Math.max(1, lo.reel || 1);
    while (packUsed(lo) > PACK_CAP && lo.glow > 0) lo.glow--;
    while (packUsed(lo) > PACK_CAP && lo.reel > 1) lo.reel--;
    if (packUsed(lo) > PACK_CAP) return false;
    const items = PackGrid.fromLoadout(lo, null);
    game.loadout = {...PackGrid.toLoadout(items),diluent:ev.sim.loop?.gas,setpoint:ev.sim.loop?.sp ?? game.loadout.setpoint}; game.loadoutGrid = PackGrid.toLayout(items);
    game.lastCenote = r.cenId;
    active = { cen: r.cenId, label: step ? '备气潜水' : '计划', prof: DiveRecords.thin(ev.sim.prof, 160).map(p => [+p[0].toFixed(1), +p[1].toFixed(1)]) };
    Dock.moveTo(r.cenId);
    if ($('nextCen')) $('nextCen').value = String(r.cenId);
    if (step) active.at = {x:step.at.x, y:step.at.y, z:step.at.z};
    return true;
  }
  function activeFor(cenId) {
    entryPin = active?.cen === cenId && active.at ? {cen:cenId, at:active.at} : null;
    if (!active || active.cen !== cenId) return null;
    const a = active; active = null;      // 只给紧接着的这一潜用
    return { label: a.label, prof: a.prof };
  }
  function save() { return { S, active }; }
  // 从存档文件读入的规划参数：类型与默认值一致才采用，目的地要有坐标。
  function restore(o, w) {
    const s = {}, from = o && o.S;
    const place = t => t && typeof t.key === 'string' && /^[\w:.,-]{1,60}$/.test(t.key) && [t.x, t.y, t.z].every(Number.isFinite) ? { key: t.key, x: t.x, y: t.y, z: t.z } : null;
    if (from && typeof from === 'object') for (const k of Object.keys(DEF))
      if (k === 'target') s.target = place(from.target);
      else if (typeof from[k] === typeof DEF[k] && (typeof DEF[k] !== 'number' || (from[k] >= 0 && from[k] < 1000)) && (typeof DEF[k] !== 'string' || from[k] === 'half')) s[k] = from[k];
    if (!(Number.isInteger(s.cen) && s.cen < w.cenotes.length)) { s.cen = 0; s.target = null; }
    return { S: s, active: null };
  }
  function load(o) { S = Object.assign({}, DEF, o && o.S); active = o && o.active || null; G = last = entryPin = null; }
  // 下水时冻结本潜目标，不依赖是否按计划配装，也不启用实时导航。
  function markerFor(cenId) {
    if (entryPin?.cen === cenId) { const pin = entryPin.at; entryPin = null; return {...pin}; }
    if (active?.cen === cenId && active.at) return {...active.at};
    if (!S.target || S.cen !== cenId) return null;
    const r = last?.r.g === graph() && last.r.cenId === cenId ? last.r : calculate();
    const p = r.route?.at(-1);
    return p ? {x:p.x,y:p.y,z:p.z} : null;
  }
  // 本潜的计划路线：去目标的整条路；备气潜水只到挂瓶点。
  function routeFor(cenId) {
    const at = entryPin?.cen === cenId ? entryPin.at : active?.cen === cenId ? active.at : null;
    if (!S.target || S.cen !== cenId) return null;
    const r = last?.r.g === graph() && last.r.cenId === cenId ? last.r : calculate();
    let route = r.route;
    if (!route || route.length < 2) return null;
    if (at) {
      let end = 0, best = Infinity;
      route.forEach((p, i) => { const d = Math.hypot(p.x-at.x, p.y-at.y, p.z-at.z); if (d < best) { best = d; end = i; } });
      route = [...route.slice(0, end + 1), at];
    }
    return route.map(({x, y, z}) => ({x, y, z}));
  }
  return { html, onChange, start, refreshMap, redraw:()=>chart?.redraw(), onClick, readProfile, activeFor, save, load, restore, mount, unmount, markerFor, routeFor };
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
