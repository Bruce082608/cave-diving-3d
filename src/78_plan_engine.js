// Shared pure profile engine. UI and worker use exactly the same game simulation.
// 存瓶落在路线的哪一处：5 m 以内才算在路线上，返回沿程和深度。
function tankOnRoute(route, np) {
  let best = null, bd = 5;
  for (let i = 1; i < route.length; i++) {
    const a = route[i-1], b = route[i], dx = b.x-a.x, dy = b.y-a.y, dz = b.z-a.z;
    const f = clamp(((np.x-a.x)*dx + (np.y-a.y)*dy + (np.z-a.z)*dz) / (dx*dx+dy*dy+dz*dz || 1), 0, 1);
    const d = Math.hypot(a.x+f*dx-np.x, a.y+f*dy-np.y, a.z+f*dz-np.z);
    if (d < bd) { bd = d; best = {s:lerp(a.s,b.s,f), depth:lerp(a.depth,b.depth,f)}; }
  }
  return best;
}
// 规划能用的自配气：带着的，加上存在这条路线上的。只能作稀释气的不算。
const planMixes = (game, route) => [...new Set([...(game.loadout?.mixes || []), ...(game.staged || []).filter(t => route && tankOnRoute(route, t.np)).map(t => t.gas)])]
  .filter(id => GASES[id]?.custom && GASES[id].range !== DILUENT_ONLY);
const gasLabel = g => GASES[g].custom ? GASES[g].mix : GASES[g].short;
function createPlanEngine(S, game, st) {
  const STAGE_LITERS = STAGE_L * STAGE_BAR, BACK_LITERS = TANK_L * START_BAR;
  const BANDS = ['air', 'tx', 'deep'];
  let MIXES, GAS_ORDER;
  const useRoute = route => { MIXES = S.mix ? planMixes(game, route) : []; GAS_ORDER = [...BANDS, ...MIXES, 'ean', 'o2']; };
  useRoute(null);
  const L = v => Math.round(v).toLocaleString('zh-CN') + ' L';
  const byGas = fn => Object.fromEntries(GAS_ORDER.map(g => [g, fn(g)]));
  const bandGas = (depth) => depth < 30 ? 'air' : depth < 100 ? 'tx' : 'deep';
  // ---------- 参数 ----------
  const real = () => DIFF().id === 'real';
  function params(carryStages = 0, plain = false) {
    const adv = real();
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
      mixes: MIXES.filter(g => !GASES[g].deco || (!casualDive() && !plain)),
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
    let anchor = initial.anchor, cns = cns0, cnsMax = cns0, ox = bailout?.ox||0, oxMax = ox, airL = 0, t = 0, depth = bailout?.depth||0, ceil = initial.c, gas = loop?'ccr':bandGas(depth), decoMin = 0;
    let ticks = 0, violation = Math.max(0,ceil-depth);
    const hs = { hpns: 0, hpnsAcute: 0, hpnsDepth: 0 };
    let hpnsMax = 0, peakDensity=0, loopFault='', highO2=0;
    const use = {}, inPos = {};
    for (const g of GAS_ORDER) { use[g] = { in: 0, bottom: 0, out: 0, deco: 0 }; inPos[g] = []; }
    // 自配气适用时优先于同深度的标准气：去程用最贴合当前深度的一种，用上了就尽量不换；上升和减压用含氧最高的。
    // 空气够用的深度只换含氧更高的自配气，免得白白多带瓶。高氧自配气和减压专气一样只在上升时用。
    const pickGas = (nd, phase) => {
      const mid = (depth + nd) / 2, rising = phase === 'out' || phase === 'deco' || (through && nd < depth);
      let g = bandGas(mid);
      if (BANDS.includes(gas)) {
        if (BANDS.indexOf(g) < BANDS.indexOf(gas) && !rising && bandGas(mid + 3) === gas) g = gas;
        if (BANDS.indexOf(g) > BANDS.indexOf(gas) && rising && bandGas(mid - 3) === gas) g = gas;
      }
      const up = phase === 'deco' || (rising && nd < depth), fits = k => gasSuits(k, depth) && gasSuits(k, nd);
      const mixes = (p.mixes || []).filter(k => fits(k) && (g !== 'air' || GASES[k].fO2 > .21) && (up || !GASES[k].deco));
      if (!up && mixes.includes(gas)) g = gas;
      else if (mixes.length) g = mixes.reduce((a, b) => (up ? GASES[b].fO2 > GASES[a].fO2 : GASES[b].max < GASES[a].max) ? b : a);
      if (up) for (const k of ['o2', 'ean']) if (p[k] && fits(k) && GASES[k].fO2 > GASES[g].fO2) return k;
      return g;
    };
    if (!loop) gas = pickGas(depth, 'in');
    const prof = [[0, depth, ceil, gas]], wps = [{ t: 0, depth, text: '入水', gas }];
    // 采样各段位置、最深处和目标停留结束。保留当时的组织、GF 锚点和氧暴露。
    const checkpoint=s=>checks.push({T:T.slice(),s,depth,anchor,cns,ox,t,motor,loop:loop && CCR.copy(loop),
      prefix:loop?null:byGas(g=>inPos[g].length)});
    let nextSample=0;
    const deepest=sampling ? route.reduce((a,b)=>b.depth>a.depth?b:a) : null;
    if (sampling && through) checkpoint(0);
    let stop = null;
    // 仅在返程 / 穿越的上升段和减压等待用专气。两端都在范围内才换，重新下沉时回到原深度分段。
    const selectGas = (nd, phase) => {
      if (loop) return;
      const g = pickGas(nd, phase);
      if (g !== gas) {
        if (prof.at(-1)[0] < t) prof.push([t, depth, ceil, gas]);
        gas = g; stop = null;
        wps.push({ t, depth, text: GASES[g].custom ? '换 '+GASES[g].mix : `换${GASES[g].short}（${GASES[g].mix}）`, gas });
      }
    };
    const back = phase => phase === 'out' || phase === 'deco';
    // 穿越没有返程段：从全程最后一次升到换气深度以浅算起，途中的浅段不换。
    let airFrom = Infinity;
    if (through && p.airAt) {
      const i = route.findLastIndex(r => r.depth > p.airAt), a = route[i], b = route[i+1];
      airFrom = !a ? 0 : b ? lerp(a.s, b.s, (a.depth-p.airAt)/(a.depth-b.depth)) : Infinity;
    }
    const step = (dt, nd, phase, s, rest = phase === 'bottom' || phase === 'deco') => {
      if (++ticks > 20000 || decoMin >= 2000) throw new Error('行程或减压等待超出模拟上限，请缩短路线。');
      if (!rest && p.dpv) motor+=dt;
      selectGas(nd, phase);
      const mid = (depth + nd) / 2, P = ambP(mid), g = gas, airRest = p.airAt && (through ? s>=airFrom-1e-6 : back(phase)) && Math.max(depth,nd) <= p.airAt + .01;
      if (loop) CCR.adapt(loop,cns,mid);
      const exposure=(gd,at,min)=>{
        Deco.step(T,at,min,gd);
        if(gd.loop && !loopFault) {
          // 推进器快速下潜时氧分压会短暂冲高，控制器很快压回。只有持续偏高才算计划故障，CNS 仍照常累计。
          // 每次冲高单独计时，恢复正常就清零；其他故障不受这段宽限影响。
          highO2=gd.po2>1.6?highO2+min:0;
          loopFault=CCR.predictionFault(loop,gd,gd.po2<=1.8 && highO2<=.5);
        }
        peakDensity=Math.max(peakDensity,densityAt(gd,at));
        const po2=gd.loop?gd.po2:gd.fO2*ambP(at), exposureMin=min*(gd.loop?gd.delivery:1);
        cns=cnsStep(cns,po2,exposureMin); cnsMax=Math.max(cnsMax,cns);
        ox=oxRiskStep(ox,cns,po2,exposureMin); oxMax=Math.max(oxMax,ox);
        if(typeof hpnsTick==='function') {
          hpnsTick(hs,at,Math.max(0,(nd-depth)/dt),ambP(at)*gd.fN2*(gd.loop?gd.delivery:1),min*60/TS);
          hpnsMax=Math.max(hpnsMax,hs.hpns);
        }
      };
      // airRest：试算“这个深度以浅改吸空气”，只用于给出 CNS 建议，不进入配气。
      if (airRest) {
        exposure(GASES.air,mid,dt);
        airL += (rest?p.sacRest:p.sac)*p.stress*P*dt;
      } else if (loop) {
        const used=CCR.consume(loop,nd,dt,clamp((rest ? .7 : p.dpv ? .85 : 1.1)*p.stress,.7,2.2),exposure);
        for (const k in used) resources[k]+=used[k];
      } else {
        exposure(GASES[g],mid,dt);
        const L=(rest?p.sacRest:p.sac)*p.stress*P*dt;
        use[g][phase]+=L;
        const at=bailout ? (bailout.forward?s:bailout.length-s) :
          phase==='out' || (!through && phase==='deco') ? 2*end.s-s : s;
        inPos[g].push([at,L]);
      }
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
    return { motor, checks, loop, loopFault, resources, exits, through, t, T, cns, cns0, low, violation, cnsMax, oxMax, airL, hpnsMax, peakDensity, decoMin, use, total, inPos, prof, wps, dist: end.s, maxDepth: Math.max(...route.map(r => r.depth)) };
  }

  // ---------- 气量核算与备气计划 ----------
  // 洞里存放在路线附近（5 m 内）的气瓶按所在位置计入
  function caveSupply(route) {
    const out = byGas(() => []);
    for (const st of game.staged) {
      const best = tankOnRoute(route, st.np);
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
  // 背包：推进器 4 格，每块电池 / 每卷线轴 1 格；侧挂瓶不占格，身上最多挂 STAGE_MAX 个
  const dpvMin = sim => sim.motor / TS;
  function batteriesFor(sim, p, raw = false) {
    const realMin = sim.t / TS;
    let n = Math.ceil(realMin / torchMinutes()) - 1;
    if (p.dpv && casualDive()) n += Math.max(0,Math.ceil(dpvMin(sim,p) * .6 / DPV_MOTOR_MIN)-1);
    return raw ? Math.max(0, n + 1) : clamp(n + 1, 0, PACK_ITEMS.bat.max);   // 再多带一块备用
  }
  function maxTanks(p, bats) {
    const fixed = (p.dpv ? PACK_ITEMS.dpv.cost : 0) + bats + 1 + (p.ccr ? PACK_ITEMS.ccr.cost : 0);
    return fixed > PACK_CAP ? 0 : STAGE_MAX;
  }
  // 把气存在首次使用前的绳段上。穿越时也从入水端往返，不把出水口当作备气目的地。
  function dropRoute(route, g) {
    const own = GASES[g].custom && GASES[g];
    const depth = own ? (own.deco ? Math.floor(own.max) : own.fO2 > .21 ? 6 : Math.max(29, own.min)) : ({air: 6, tx: 29, deep: 99, ean: 21, o2: 6})[g];
    const i = route.findIndex(r => r.depth >= depth);
    // 水面到井底是虚拟连接，井段上未必有绳；浅层存瓶改在井底绳端。
    if (i <= 1) return route.slice(0, 2);
    const a = route[i-1], b = route[i], f = (depth-a.depth) / (b.depth-a.depth);
    const at = {depth};
    for (const k of ['x','y','z','s']) at[k] = lerp(a[k], b[k], f);
    return [...route.slice(0,i), at];
  }
  const maxFor = g => PACK_ITEMS[tankItemOf(g)].max;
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
      for (const g of ['deep','tx',...MIXES,'air','ean','o2']) {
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
    for (const g of GAS_ORDER) if (rows[g].stages > ev.carry[g]) return `到达${gasLabel(g)}补给点前气量不足。`;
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
      for (const g of ['air','o2','ean',...MIXES,'tx','deep']) {
        while (sent[g] < ev.pre[g]) {
          const k = delivery(route, g, ev.pre[g] - sent[g], body, plain);
          if (!k || k.n <= 0) { error = `运送${gasLabel(g)}时装不下自用气和备气瓶。`; break; }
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

  function solve(route) {
    try {
      useRoute(route);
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
      const result=Object.assign({}, now, {route, estimates, oxygen:oxygenPlan(route, now.ev)});
      if (now.ev.p.dpv || now.ev.p.ccr) {
        try { result.scenarios=assess(result); }
        catch (e) { result.assessError=e.message; }
      }
      return result;
    } catch (e) {                     // 算不出来也保留目的地列表，能换一个再试
      console.error(e);
      return { err: '规划计算出错：' + e.message };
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
      tips.push((ev.sim.through?'最后上升到 ':'返程到 ')+best.at+' m 以浅改吸开放式空气：'+peak(best.s)+'，需空气约 '+L(best.s.airL)+'（'+Math.ceil(best.s.airL/STAGE_LITERS)+' 个侧挂瓶）。');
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
        const fault=x.loopFault || CCR.failure(x.loop);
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
          if (lack>.01) { short+=lack; failures.push(gasLabel(g)+'缺 '+Math.ceil(lack)+' L'); }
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
  function verdict(r) {
    const bad = r.error ? [r.error] : [], warn = [];
    r.runs.forEach((ev,i) => {
      const sim = ev.sim, name = ev === r.ev ? '目标潜' : `备气 ${i+1}`;
      const issues = [], caution = [];
      if (sim.loop) {
        if (sim.maxDepth>CCR.presets[sim.loop.gas].max) issues.push('超出稀释气深度范围');
        const u=sim.resources;
        if(sim.loopFault) issues.push(sim.loopFault);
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
    if (n || Object.keys(r.ev.rows).some(g => r.ev.rows[g].stages < Math.ceil((r.ev.rows[g].need-r.ev.rows[g].backL)/STAGE_LITERS))) {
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
  return {params,simulate,solve,verdict};
}

// 岸站定深估算也由后台运行，滑块变化不会同步积分整个剖面。
function computeQuickEstimate({game,depth,minutes,mix}) {
  const lo=game.loadout,gas=mix==='ccr'
    ?CCR.mix(CCR.create(lo.ccr?lo.diluent:CCR.recommend(depth),lo.setpoint,depth,game.diver.cns),depth)
    :GASES[mix];
  const T=Float64Array.from(game.diver.T);
  let fault='',usage=null,cns=game.diver.cns||0;
  const casual=casualDive(),ndl=casual?null:Deco.ndl(T,depth,gas,cns);
  if(gas.loop)usage=CCR.consume(gas.loop,depth,minutes,.7,(g,d,dt)=>{
    fault=CCR.predictionFault(gas.loop,g);
    if(fault)return false;
    if(!casual){Deco.step(T,d,dt,g);cns=CCR.track(gas.loop,cns,g,d,dt);}
  });
  else if(!casual)Deco.step(T,depth,minutes,gas);
  const sample=gas.loop&&!casual?CCR.mix(gas.loop,depth):gas;
  const plan=casual?null:fault?{invalid:fault}:Deco.plan(T,depth,0,sample,cns);
  const packed=gas.loop?lo.ccr:(!lo.ccr&&gas.id==='air')||Object.keys(TANK_ITEM_GAS).some(k=>TANK_ITEM_GAS[k]===gas.id&&k!=='stageMix'&&lo[k])||!!lo.mixes?.includes(gas.id);
  return {casual,ccr:!!gas.loop,ndl,plan,fault,usage,
    liters:gas.loop?null:13*ambP(depth)*minutes,density:densityAt(sample,depth),packed,
    outside:depth>gas.max||depth<gas.min};
}
