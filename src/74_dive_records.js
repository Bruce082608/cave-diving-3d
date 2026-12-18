// =====================================================================
//  潜水日志：每一潜的深度剖面、减压天花板、换气、每个气瓶的用量与去向，
//  存进存档，岸上随时可以翻出来复盘。实测的耗气率和游速也给潜水规划用。
// =====================================================================
const DiveRecords = (() => {
  const KEEP = 80;          // 存档里最多保留多少潜
  const FULL = 30;          // 最近这么多潜保留完整剖面，更早的压缩
  const PTS = 300, PTS_OLD = 100;
  let list = [];            // 已结束的下潜，旧的在前
  let cur = null;           // 正在进行的下潜
  let raw = [], tankRec = new Map(), barRaw = new Map(), lastT = 0, lastDist = 0, lastActive = null, lastGas = '';
  let view = -1;            // 回顾界面里正在看的那一潜（list 下标）

  // ---------- 记录 ----------
  function begin() {
    const d = game.diver;
    tankRec = new Map(); barRaw = new Map(); raw = [[0, 0, 0]]; lastT = 0; lastDist = d.dist || 0; lastActive = null; lastGas = '';
    if (game.observer) { cur = null; return; }
    const cen = game.world.cenotes[game.lastCenote] || game.world.cenotes[0];
    cur = {
      n: game.dives, at: Date.now(), mode: game.difficulty, cen: cen.name,
      time: 0, max: 0, sumD: 0, dist: 0, disc: 0, tanks: [], ev: [],
      // 各游法分别累计里程、分钟、用气和压力时间，避免推进器与脚蹼混用一个耗气率。
      pInt: 0, ccr: false, movFin: [0, 0, 0, 0], movDpv: [0, 0, 0, 0], lMove: 0, pMove: 0, lRest: 0, pRest: 0,
      cns0: Math.round(d.cns), cns1: 0, peakAsc: 0, peakViol: 0, hpnsMax: 0, narcMax: 0, decoT: 0,
      plan: typeof DivePlanner !== 'undefined' ? DivePlanner.activeFor(cen.id) : null,
    };
    d.tanks.forEach(t => track(t, t.back ? 'back' : 'pack', 0, 0));
  }
  function track(t, from, time, depth) {
    const r = { name: t.name, gas: t.loop?'o2':t.gas || 'air', L: t.L, s: +t.bar.toFixed(1), e: +t.bar.toFixed(1), from, fate: 'kept' };
    if (from === 'cave') { r.tp = Math.round(time); r.at = +depth.toFixed(1); }
    tankRec.set(t, r); cur.tanks.push(r);
    return r;
  }
  // 每帧调用：气瓶增减、换气、剖面采样、耗气积分
  function tick(d) {
    if (!cur) return;
    const time = d.diveTime, dtMin = Math.max(0, time - lastT) / 60, depth = d.depth;
    lastT = time;
    // 气瓶：新出现的是从洞里取的，消失的是系在了绳上
    const seen = new Set();
    let dL = 0;
    for (const t of d.tanks) {
      const r = tankRec.get(t) || track(t, 'cave', time, depth);
      const pb = barRaw.get(t);       // 用没取整的压力算每帧耗气，取整会反复多算
      if (!d.ccrOn && !t.loop && pb != null) dL += Math.max(0, pb - t.bar) * r.L;
      barRaw.set(t, t.bar);
      r.e = +t.bar.toFixed(1); r.name = t.name; seen.add(t);
      if (r.from === 'cave' && !r.evd) { r.evd = 1; cur.ev.push([Math.round(time), 'pick', +depth.toFixed(1), r.name, r.gas, Math.round(t.bar)]); }
    }
    for (const [t, r] of tankRec) if (!seen.has(t) && r.fate === 'kept') {
      r.fate = 'staged'; r.td = Math.round(time); r.dat = +depth.toFixed(1);
      cur.ev.push([Math.round(time), 'drop', +depth.toFixed(1), r.name, r.gas, Math.round(r.e)]);
    }
    if (d.loop) {
      cur.loop={gas:d.loop.gas,bar:+d.loop.dilBar.toFixed(1),scrub:Math.floor(d.loop.scrub),minutes:Math.round(d.loop.minutes),
        external:Math.round(d.loop.external)};
    }
    const act = d.tanks[d.active], breath=d.ccrOn?'ccr':act?.gas;
    if (act && (act !== lastActive || breath !== lastGas)) {
      if (lastActive) cur.ev.push([Math.round(time), 'gas', +depth.toFixed(1), act.name || '主背瓶', breath, Math.round(act.bar)]);
      else cur.gas0 = breath;
      lastActive = act; lastGas = breath;
    }
    // 仅开放式采样进入后续 SAC 估算。CCR 另记两瓶及吸收剂。
    const pdt=d.outOfGas || d.ccrOn ? 0 : ambP(depth)*dtMin;
    cur.pInt += pdt;
    if (d.speed > 0.35) { cur.lMove += dL; cur.pMove += pdt; } else { cur.lRest += dL; cur.pRest += pdt; }
    if (d.ccrOn) cur.ccr = true;
    cur.sumD += depth * dtMin; cur.max = Math.max(cur.max, depth);
    const moved = Math.max(0, d.dist - lastDist); lastDist = d.dist;
    if (d.speed > 0.35) {
      const m = d.dpvThrust > 0.5 ? cur.movDpv : cur.movFin;
      m[0] += moved; m[1] += dtMin; m[2] += dL; m[3] += pdt;
    }
    if (d.ceil > 0.05) cur.decoT += dtMin;
    cur.peakAsc = Math.max(cur.peakAsc, d.ascRate); cur.peakViol = Math.max(cur.peakViol, d.violation);
    cur.hpnsMax = Math.max(cur.hpnsMax, d.hpns || 0); cur.narcMax = Math.max(cur.narcMax, d.narc || 0);
    if (time - raw.at(-1)[0] >= 6) raw.push([Math.round(time), +depth.toFixed(1), +Math.max(0, d.ceil).toFixed(1)]);
  }
  // kind: surface / dcs（带着轻度减压病出水）/ death；title：死因或出水地点
  function end(kind, title) {
    if (!cur) return;
    const d = game.diver;
    tick(d);
    raw.push([Math.round(d.diveTime), +d.depth.toFixed(1), +Math.max(0, d.ceil).toFixed(1)]);
    cur.end = { kind, title };
    cur.time = Math.round(d.diveTime); cur.dist = Math.round(d.dist); cur.disc = game.diveDisc || 0;
    cur.cns1 = Math.round(d.cns);
    list.push(seal(cur, raw));
    while (list.length > KEEP) list.shift();
    cur = null;
  }
  function seal(r, pts) {
    const out = Object.assign({}, r);
    out.avg = r.time > 0 ? +(r.sumD / (r.time / 60)).toFixed(1) : 0;
    out.max = +r.max.toFixed(1);
    if (r.loop) r={...r,tanks:r.tanks.concat({name:'CCR 稀释气',gas:r.loop.gas,L:CCR.volume,s:CCR.pressure,e:r.loop.bar,from:'back',fate:'kept'})};
    out.liters = Math.round(r.tanks.reduce((s, t) => s + Math.max(0, t.s - t.e) * t.L, 0));
    out.sac = r.pInt > 2 ? +((r.lMove+r.lRest) / r.pInt).toFixed(1) : 0;
    out.sacMove = r.pMove > 2 ? +(r.lMove / r.pMove).toFixed(1) : 0;
    out.sacFin = r.movFin[3] > 2 ? +(r.movFin[2] / r.movFin[3]).toFixed(1) : 0;
    out.sacDpv = r.movDpv[3] > 2 ? +(r.movDpv[2] / r.movDpv[3]).toFixed(1) : 0;
    out.sacRest = r.pRest > 2 ? +(r.lRest / r.pRest).toFixed(1) : 0;
    out.vFin = r.movFin[1] > 1 ? +(r.movFin[0] / r.movFin[1]).toFixed(1) : 0;
    out.vDpv = r.movDpv[1] > 1 ? +(r.movDpv[0] / r.movDpv[1]).toFixed(1) : 0;
    out.decoT = Math.round(r.decoT);
    out.peakAsc = +r.peakAsc.toFixed(1); out.peakViol = +r.peakViol.toFixed(1);
    out.hpnsMax = +r.hpnsMax.toFixed(2); out.narcMax = +r.narcMax.toFixed(2);
    out.tanks = r.tanks.map(t => { const c = Object.assign({}, t); delete c.evd; return c; });
    out.ev = r.ev.slice();
    delete out.sumD; delete out.movFin; delete out.movDpv; delete out.lMove; delete out.pMove; delete out.lRest; delete out.pRest;
    out.p = pack(thin(pts, PTS));
    return out;
  }
  // 保留每段的最浅和最深点，压缩后剖面形状不变
  function thin(a, max) {   // 也给规划器用来压缩计划剖面
    if (a.length <= max) return a;
    const out = [a[0]], n = Math.floor((max - 2) / 2), step = (a.length - 2) / n;
    for (let b = 0; b < n; b++) {
      const i0 = 1 + Math.floor(b * step), i1 = Math.max(i0 + 1, Math.min(a.length - 1, 1 + Math.floor((b + 1) * step)));
      let lo = i0, hi = i0;
      for (let i = i0; i < i1; i++) { if (a[i][1] < a[lo][1]) lo = i; if (a[i][1] > a[hi][1]) hi = i; }
      if (lo === hi) out.push(a[lo]); else out.push(a[Math.min(lo, hi)], a[Math.max(lo, hi)]);
    }
    out.push(a.at(-1));
    return out;
  }
  const pack = (a) => a.flatMap(([t, dd, c]) => [t, Math.round(dd * 10), Math.round(c * 10)]);
  const unpack = (f) => { const a = []; for (let i = 0; i + 2 < f.length; i += 3) a.push([f[i], f[i + 1] / 10, f[i + 2] / 10]); return a; };

  // ---------- 存档 ----------
  function save() {
    const n = list.length;
    const keep = list.map((r, i) => {
      if (i >= n - FULL) return r;
      const o = r.p.length > PTS_OLD * 3 ? Object.assign({}, r, { p: pack(thin(unpack(r.p), PTS_OLD)) }) : r;
      return o.plan && o.plan.prof.length > 60 ? Object.assign({}, o, { plan: Object.assign({}, o.plan, { prof: thin(o.plan.prof, 60) }) }) : o;
    });
    list = keep;
    const out = { v: 1, list: keep };
    // 下潜途中存档：先按「页面关闭，未结束」存一份，下次读档时能看到
    if (cur) out.open = seal(Object.assign({}, cur, {
      time: Math.round(game.diver.diveTime), dist: Math.round(game.diver.dist), cns1: Math.round(game.diver.cns),
      end: { kind: 'open', title: '页面关闭，这一潜没有记录到结束' },
    }), raw.concat([[Math.round(game.diver.diveTime), +game.diver.depth.toFixed(1), 0]]));
    return out;
  }
  function load(obj) {
    list = obj && Array.isArray(obj.list) ? obj.list.filter(r => r && Array.isArray(r.p)) : [];
    if (obj && obj.open && Array.isArray(obj.open.p)) list.push(obj.open);
    while (list.length > KEEP) list.shift();
    cur = null; view = -1;
  }

  // ---------- 给规划用的实测数据 ----------
  const median = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
  function stats() {
    const recent = list.filter(r => (!r.ccr || r.loop) && r.end && r.end.kind !== 'open' && r.time > 240).slice(-6);
    // 旧日志只有合计值；仅当有一种游速样本时才归给对应游法。
    const movingRate = (key, speed, other) => median(recent.map(r =>
      r[key] ?? (r[speed] && !r[other] ? r.sacMove : 0)).filter(v => v > 4));
    return {
      n: recent.length,
      sac: median(recent.filter(r => r.sac > 4).map(r => r.sac)),
      sacFin: movingRate('sacFin','vFin','vDpv'),
      sacDpv: movingRate('sacDpv','vDpv','vFin'),
      sacRest: median(recent.filter(r => r.sacRest > 4).map(r => r.sacRest)),
      vFin: median(recent.filter(r => r.vFin > 2).map(r => r.vFin)),
      vDpv: median(recent.filter(r => r.vDpv > 4).map(r => r.vDpv)),
    };
  }

  // ---------- 回顾界面 ----------
  const gasName = (g) => g==='ccr'?'CCR':(GASES[g] || GASES.air).short;
  const gasCol = (g) => g==='ccr'?'#82e1bc':(GASES[g] || GASES.air).color;
  const mm = (sec) => Math.round(sec / 60) + '′';
  const realMin = (sec) => (sec / TS / 60).toFixed(sec / TS < 600 ? 1 : 0);
  const when = (at) => { const t = new Date(at); return `${t.getMonth() + 1}月${t.getDate()}日 ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`; };
  const outcome = (r) => {
    const k = r.end ? r.end.kind : 'open';
    if (k === 'surface') return ['ok', '安全出水'];
    if (k === 'dcs') return ['warn', '轻度减压病'];
    if (k === 'death') return ['bad', r.end.title || '遇难'];
    return ['dim', '未结束'];
  };
  const tanksUsed = (r) => r.tanks.filter(t => t.s - t.e > 2).length;
  function spark(r) {
    const pts = unpack(r.p), T = Math.max(1, pts.at(-1)[0]), D = Math.max(5, r.max);
    const d = pts.map(([t, dd], i) => (i ? 'L' : 'M') + (t / T * 96).toFixed(1) + ' ' + (2 + dd / D * 22).toFixed(1)).join('');
    return `<svg class="lgSpark" viewBox="0 0 96 26" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" vector-effect="non-scaling-stroke"/></svg>`;
  }
  function listHTML() {
    if (!list.length) return `<p class="lgEmpty">还没有下潜记录。每一潜结束后（出水或遇难），这里会留下深度剖面、换气和每个气瓶的用量。</p>`;
    const done = list.filter(r => r.end && r.end.kind !== 'open');
    const st = stats();
    const totalH = done.reduce((s, r) => s + r.time, 0) / 3600;
    const rows = list.map((r, i) => {
      const [cls, txt] = outcome(r);
      return `<button class="lgRow" data-log-dive="${i}">
        <span class="lgNum">#${r.n}</span>
        <span class="lgWhen">${when(r.at)}<small>${r.cen}</small></span>
        ${spark(r)}
        <span class="lgVal">${r.max.toFixed(1)}<small> m</small></span>
        <span class="lgVal">${mm(r.time)}<small> 潜水</small></span>
        <span class="lgVal">${tanksUsed(r)}<small> 瓶 · ${r.liters} L</small></span>
        <span class="lgEnd ${cls}">${txt}</span>
      </button>`;
    }).reverse().join('');
    return `<div class="lgSum">
        <div><b>${done.length}</b><span>次下潜</span></div>
        <div><b>${totalH.toFixed(1)}</b><span>小时水下（潜水时间）</span></div>
        <div><b>${Math.max(0, ...list.map(r => r.max)).toFixed(1)}</b><span>m 最深</span></div>
        <div><b>${st.sac ? st.sac.toFixed(1) : '—'}</b><span>L/min 近期耗气率</span></div>
      </div>
      <div class="lgList">${rows}</div>`;
  }

  // 剖面图：横轴潜水时间，纵轴深度；线色是当时吸的气体，橙色阴影是减压天花板
  const PW = 760, PH = 270, PL = 46, PR = 14, PT = 14, PB = 30;
  function niceStep(span, target) {
    const raw = span / target, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const m of [1, 2, 2.5, 5, 10]) if (raw <= m * mag) return m * mag;
    return 10 * mag;
  }
  // 横轴取实际和计划里更长的那个，计划比实际长也能画全
  const axisT = (r, pts) => Math.max(60, pts.at(-1)[0], r.plan && r.plan.prof.length ? r.plan.prof.at(-1)[0] * 60 : 0);
  function profileSVG(r) {
    const pts = unpack(r.p), T = axisT(r, pts);
    const D = Math.max(10, Math.ceil(Math.max(r.max, ...(r.plan ? r.plan.prof.map(p => p[1]) : [0])) / 5) * 5 + 2);
    const x = t => PL + (PW - PL - PR) * t / T, y = dd => PT + (PH - PT - PB) * dd / D;
    let g = '';
    const ds = niceStep(D, 5);
    for (let v = 0; v <= D; v += ds) g += `<line x1="${PL}" x2="${PW - PR}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${PL - 6}" y="${y(v) + 4}" class="ax" text-anchor="end">${v} m</text>`;
    const ts = niceStep(T / 60, 6) * 60;
    for (let v = 0; v <= T; v += ts) g += `<text x="${x(v)}" y="${PH - 10}" class="ax" text-anchor="middle">${Math.round(v / 60)}′</text>`;
    // 同一深度可适用多种气体；只标出本潜携带气体的上限，深潜时错开相邻标签。
    const limits = [...new Set(r.tanks.filter(t=>!t.name?.startsWith('CCR')).map(t => t.gas))].map(id => GASES[id])
      .filter(gas => gas && gas.max < D && gas.max < 999).sort((a,b) => a.max - b.max);
    let lastY = -Infinity, offset = 0;
    for (const gas of limits) {
      const yy = y(gas.max);
      offset = yy - lastY < 16 ? offset + 108 : 0;
      lastY = yy;
      g += `<line x1="${PL}" x2="${PW - PR}" y1="${yy}" y2="${yy}" class="band"/><text x="${PW - PR - 4 - offset}" y="${yy - 4}" class="bandTx" text-anchor="end" style="fill:${gas.color}">${gas.short} ≤ ${gas.max} m</text>`;
    }
    // 减压天花板
    if (pts.some(p => p[2] > 0.05)) g += `<path class="ceil" d="M${x(0)} ${y(0)}${pts.map(p => `L${x(p[0]).toFixed(1)} ${y(p[2]).toFixed(1)}`).join('')}L${x(T)} ${y(0)}Z"/>`;
    // 计划剖面（按计划配装备后下潜才有）
    if (r.plan) g += `<path class="planLine" d="${r.plan.prof.map((p, i) => (i ? 'L' : 'M') + x(p[0] * 60).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join('')}"/>`;
    // 深度线按气体分段着色
    // 以实际换气点为相邻两段的公共端点，避免压缩采样后漏掉短暂用气。
    const sw = [[0, r.gas0 || 'air', 0]].concat(r.ev.filter(e => e[1] === 'gas').map(e => [e[0], e[4], e[2]]));
    for (let k = 0; k < sw.length; k++) {
      const [t0, , d0] = sw[k], next = sw[k + 1];
      const seg = pts.filter(p => p[0] > t0 && (!next || p[0] < next[0]));
      seg.unshift([t0, d0]);
      if (next) seg.push([next[0], next[2]]);
      if (seg.length > 1) g += `<path class="depth" stroke="${gasCol(sw[k][1])}" d="${seg.map((p, i) => (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join('')}"/>`;
    }
    // 事件标记
    for (const e of r.ev) {
      const [t, kind, dd, name, gas, bar] = e, cx = x(t), cy = y(dd);
      if (kind === 'gas') g += `<circle cx="${cx}" cy="${cy}" r="3.6" fill="${gasCol(gas)}" class="mk"><title>${mm(t)} 在 ${dd} m 换到 ${name}（${gasName(gas)}，${bar} bar）</title></circle>`;
      else g += `<path d="${kind === 'drop' ? `M${cx - 5} ${cy - 9}h10l-5 8z` : `M${cx - 5} ${cy + 9}h10l-5 -8z`}" fill="${gasCol(gas)}" class="mk"><title>${mm(t)} 在 ${dd} m ${kind === 'drop' ? '存放' : '取回'} ${name}（${bar} bar）</title></path>`;
    }
    const last = pts.at(-1), [cls] = outcome(r);
    g += `<circle cx="${x(last[0])}" cy="${y(last[1])}" r="5" class="endMk ${cls}"/>`;
    return `<svg class="lgProfile" viewBox="0 0 ${PW} ${PH}" data-log-prof="${list.indexOf(r)}">
      ${g}<line class="cursor" x1="0" x2="0" y1="${PT}" y2="${PH - PB}" visibility="hidden"/>
      <rect class="hit" x="${PL}" y="${PT}" width="${PW - PL - PR}" height="${PH - PT - PB}"/></svg>
      <div class="lgReadout" aria-live="polite">${IS_TOUCH ? '点剖面' : '移动鼠标'}查看每个时刻的深度与气体</div>`;
  }
  function tanksHTML(r) {
    const fate = (t) => t.fate === 'staged' ? `存放在 ${t.dat} m` : r.end && r.end.kind === 'death' ? '留在遗体上' : '带回水面';
    const from = (t) => t.from === 'back' ? '背上' : t.from === 'pack' ? '岸上带下' : `${t.at} m 处取的`;
    return `<table class="lgTanks"><thead><tr><th>气瓶</th><th>气体</th><th>来源</th><th>瓶压</th><th>用掉</th><th>去向</th></tr></thead><tbody>
      ${r.tanks.map(t => `<tr class="${t.s - t.e > 2 ? '' : 'idle'}"><td>${t.name}</td><td><i style="background:${gasCol(t.gas)}"></i>${gasName(t.gas)}</td>
        <td>${from(t)}</td><td>${Math.round(t.s)} → ${Math.round(Math.max(0, t.e))} bar</td><td>${Math.round(Math.max(0, t.s - t.e) * t.L)} L</td><td>${fate(t)}</td></tr>`).join('')}
      </tbody></table>`;
  }
  function detailHTML(i) {
    const r = list[i];
    if (!r) return listHTML();
    const [cls, txt] = outcome(r);
    const cell = (k, v, sub = '') => `<div><dt>${k}</dt><dd>${v}${sub ? `<small>${sub}</small>` : ''}</dd></div>`;
    const byGas = {};
    for (const t of r.tanks) byGas[t.gas] = (byGas[t.gas] || 0) + Math.max(0, t.s - t.e) * t.L;
    const gasLine = Object.entries(byGas).filter(([, v]) => v > 5).map(([g, v]) => `<span><i style="background:${gasCol(g)}"></i>${gasName(g)} ${Math.round(v)} L</span>`).join('');
    const gases = new Set([r.gas0 || 'air', ...r.ev.filter(e => e[1] === 'gas').map(e => e[4])]);
    const legend = [...gases].map(id => `<span><i class="ln" style="background:${gasCol(id)}"></i>${gasName(id)}</span>`).join('');
    const notes = [];
    if (r.peakViol > 0.4) notes.push(`上浮时一度比减压天花板浅 ${r.peakViol} m`);
    if (r.peakAsc > 12) notes.push(`最快上升 ${r.peakAsc} m/min（超过 12）`);
    if (r.hpnsMax >= 0.25) notes.push(`高压神经综合征最高 ${Math.round(Math.min(0.99, r.hpnsMax) * 100)}%`);
    if (r.narcMax >= 0.6) notes.push(`氮醉最高 ${Math.round(r.narcMax * 100)}%`);
    if (r.cns1 >= 50) notes.push(`CNS 升到 ${r.cns1}%`);
    return `<div class="lgDetail">
      <div class="lgNav"><button class="sm" data-log-dive="-1">← 全部记录</button>
        <span>第 ${r.n} 潜 · ${when(r.at)} · ${r.cen} 下水 · ${(DIFFICULTIES[r.mode] || DIFFICULTIES.normal).name}</span>
        <span class="lgEnd ${cls}">${txt}</span></div>
      ${profileSVG(r)}
      <div class="lgLegend"><span>深度线 · 呼吸气体</span>${legend}<span><i class="ceilSw"></i>减压天花板</span><span>▼ 存放气瓶　▲ 取回气瓶　● 换气</span>${r.plan ? '<span><i class="planSw"></i>出发前的计划</span>' : ''}</div>
      <dl class="lgStats">
        ${cell('潜水时间', mm(r.time), `现实 ${realMin(r.time)} 分钟`)}
        ${cell('最深 / 平均', r.max.toFixed(1) + ' m', `平均 ${r.avg} m`)}
        ${cell('游动距离', r.dist + ' m')}
        ${cell('用气', `${tanksUsed(r)} 瓶 · ${r.liters} L`)}
        ${cell('耗气率', r.sac ? r.sac + ' L/min' : '—', r.sacMove && r.sacRest ? `游动 ${r.sacMove} · 停留 ${r.sacRest}` : '折算到水面')}
        ${cell('有减压义务', r.decoT ? r.decoT + '′' : '无减压')}
        ${cell('CNS 氧毒性', `${r.cns0}% → ${r.cns1}%`)}
        ${cell('新发现', r.disc + ' 处')}
      </dl>
      ${gasLine ? `<p class="lgGas">${gasLine}</p>` : ''}
      ${r.loop?`<p>CCR · 机内${CCR.presets[r.loop.gas]?.label}稀释 · 循环 ${r.loop.minutes}′ · 吸收剂余 ${r.loop.scrub}′${r.loop.external?' · 外接用气 '+r.loop.external+' L':''}</p>`:''}
      <h3>气瓶</h3>${tanksHTML(r)}
      ${notes.length ? `<ul class="lgNotes">${notes.map(n => `<li>${n}</li>`).join('')}</ul>` : ''}
    </div>`;
  }
  function html(i = -1) {
    view = i;
    return `<div class="divelog"><h2>潜水日志</h2>
      <p class="lgIntro">每一潜的深度剖面、换气点和每个气瓶的用量。复盘耗气和减压，规划下一潜要备多少气。</p>
      <div class="lgBody">${i >= 0 ? detailHTML(i) : listHTML()}</div></div>`;
  }
  // 面板里的点击与剖面读数（委托在面板上，重绘内容不用重新绑定）
  function onClick(e) {
    if (e.target.closest('svg[data-log-prof]')) { onMove(e); return true; }   // 触屏：点一下看读数
    const b = e.target.closest('[data-log-dive]');
    if (!b) return false;
    const i = parseInt(b.dataset.logDive, 10);
    const body = e.currentTarget.querySelector('.lgBody');
    if (body) { view = i; body.innerHTML = i >= 0 ? detailHTML(i) : listHTML(); e.currentTarget.scrollTop = 0; }
    return true;
  }
  function onMove(e) {
    const svg = e.target.closest('svg[data-log-prof]');
    if (!svg) return;
    const r = list[+svg.dataset.logProf];
    if (!r) return;
    const box = svg.getBoundingClientRect(), vx = (e.clientX - box.left) / box.width * PW;
    const pts = unpack(r.p), T = axisT(r, pts);
    const t = clamp((vx - PL) / (PW - PL - PR), 0, 1) * T;
    let best = pts[0];
    for (const p of pts) if (Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p;
    for (const e of r.ev) if (e[1] === 'gas' && Math.abs(e[0] - t) < Math.abs(best[0] - t)) {
      best = [e[0], e[2], best[2]];
    }
    const sw = r.ev.filter(ev => ev[1] === 'gas' && ev[0] <= best[0]).at(-1);
    const gas = sw ? sw[4] : r.gas0 || 'air';
    const cur = svg.querySelector('.cursor'), cx = PL + (PW - PL - PR) * best[0] / T;
    cur.setAttribute('x1', cx); cur.setAttribute('x2', cx); cur.setAttribute('visibility', 'visible');
    const out = svg.nextElementSibling;
    if (out) out.textContent = `${mm(best[0])}（现实 ${realMin(best[0])} 分钟） · 深度 ${best[1].toFixed(1)} m · ${gasName(gas)}${best[2] > 0.05 ? ` · 减压天花板 ${best[2].toFixed(1)} m` : ''}`;
  }
  return { begin, tick, end, save, load, stats, html, onClick, onMove, thin, get count() { return list.length; } };
})();
