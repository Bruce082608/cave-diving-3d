// =====================================================================
//  潜水规划：沿已知水路找最短路，用游戏里同一套减压、用气、CNS 与
//  高压神经综合征模型推算整条剖面，算出每种气体要用多少、随身能带多少、
//  缺的要提前分几次存放到哪里。所有难度可用，高级参数只在完全拟真里开放。
// =====================================================================
const DivePlanner = (() => {
  const STAGE_LITERS = STAGE_L * STAGE_BAR, BACK_LITERS = TANK_L * START_BAR;
  const STD = ['air', 'tx', 'deep', 'ean', 'o2'];
  const bandGas = (depth) => depth < 30 ? 'air' : depth < 100 ? 'tx' : 'deep';
  const DEF = { cen: 0, target: null, bottom: 5, dual: false, dpv: false, ccr: false, ean: false, o2: false, mix: true, sac: 0, sacRest: 0, vh: 0, descDeep: 10, hold: 4, asc: 9, reserve: 'third', stress: 1 };
  let S = Object.assign({}, DEF);   // 规划参数，存进存档
  let active = null;                // 按计划配好装备的那一潜：下潜后日志里叠加计划剖面
  let entryPin = null;              // 日志会先取走计划，导航稍后才读取这一潜的备气点
  let G = null, gKey = '';          // 路线网缓存
  let last = null, chart = null;
  let jobs=null;
  function plannerJobs() {
    if(!jobs)jobs=createPlannerJobs(createPlannerWorker);
    return jobs;
  }
  // 只传结构化数据，不复制洞穴网格、渲染对象或实际气瓶。
  function planInput(r) {
    return {S:{...S,target:S.target&&{...S.target}},route:r.route.map(p=>({...p})),stats:{...DiveRecords.stats()},
      game:{difficulty:game.difficulty,restMinutes:game.restMinutes,
        loadout:{setpoint:game.loadout.setpoint,mixes:[...(game.loadout.mixes || [])]},
        diver:{T:Array.from(game.diver.T),cns:game.diver.cns},
        staged:game.staged.map(t=>({gas:t.gas,L:t.L,bar:t.bar,np:{x:t.np.x,y:t.np.y,z:t.np.z}})),
        world:{cenotes:game.world.cenotes.map(c=>({id:c.id,name:c.name}))}}};
  }
  function prepareDisplay() {
    try {const r=prepare();return r.err?r:{...r,pending:true};}
    catch(error){console.error(error);return {err:'未能计算这条路线，请重新选择目的地。',cands:[],g:graph(),tv:-1,cenId:S.cen};}
  }
  function paintRates(root,p) {
    root.querySelector('.plRates').innerHTML=rates(p);
    const speed=root.querySelector('[data-pl=vh]');
    if(speed)speed.placeholder=p.vAuto.toFixed(0);
  }
  function paintResult(root,r) {
    chart?.update(r);
    if(r.ev)paintRates(root,r.ev.p);
    root.querySelector('.plResult').innerHTML=summaryHTML(r);
    for(const b of root.querySelectorAll('.plHeader [data-pl-page]'))b.disabled=b.dataset.plPage!=='route'&&!r.ev;
    // 当前显示的详细页如果因协同更新失效，禁止继续使用旧配装结果。
    const page=root.querySelector('.plHeader [aria-pressed=true]')?.dataset.plPage;
    if(page&&page!=='route')showPage(root,r.ev?page:'route');
  }
  function requestPlan(root,r) {
    if(!r.pending||root.classList.contains('hidden')){jobs?.cancel();return;}
    const input=planInput(r);
    const finish=result=>{
      if(last?.r!==r||!root.querySelector('.planner'))return;
      last={r:{...r,...result,pending:false}};
      paintResult(root,last.r);
    };
    plannerJobs().request(input,finish,error=>{
      if(last?.r!==r)return;
      console.warn('Planner worker:',error);
      finish({err:'后台规划暂不可用。',manual:true});
    });
  }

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

  // ---------- 共用模拟入口 ----------
  const real = () => DIFF().id === 'real';
  const engine = () => createPlanEngine(S,game,DiveRecords.stats());
  const params = (...args) => engine().params(...args);
  const simulate = (...args) => engine().simulate(...args);
  const verdict = r => engine().verdict(r);
  const dpvMin = sim => sim.motor / TS;
  // ---------- 计算入口 ----------
  function prepare() {
    const g = graph();
    const cenId = discoveredCenotes().some(c => c.id === S.cen) ? S.cen : discoveredCenotes()[0].id;
    const src = g.surf.get(cenId);
    if (src == null) return { g, cenId, cands: [], tv: -1, err: game.sea ? '这个潜点还没有下去过。' : '这个天坑还没有下去过。' };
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
    if (tv < 0 && targetKey?.startsWith('exit:')) return Object.assign(res, {err:game.sea?'请选择不同的出水潜点，并先探通两处之间的路线。':'请选择不同的出水天坑，并先探通两座天坑之间的路线。'});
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
    return {...res,route};
  }
  // 同步入口仅供回归、显式手动计算等非动画场景。
  function compute() {
    const res=prepare();
    return res.err?res:{...res,...engine().solve(res.route)};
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
  // 几种自配气同时出现时各用一种颜色，剖面图上才分得开。
  const MIX_COLORS = ['#c5a5ff','#f3a5d4','#9db6ff','#d9b38c','#b5d48a'];
  const gasCol = g => g==='ccr' ? '#82e1bc' : GASES[g].custom ? MIX_COLORS[Math.max(0,(last?.r.ev?.p.mixes || []).indexOf(g)) % MIX_COLORS.length] : GASES[g].color;
  const gasShort = g => g==='ccr' ? 'CCR' : gasLabel(g);
  const mm = (min) => Math.round(min) + '′';
  const realM = (min) => (min / TS).toFixed(min / TS < 10 ? 1 : 0);
  const L = (v) => Math.round(v).toLocaleString('zh-CN') + ' L';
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
    const gases = Object.keys(ev.rows).filter(g => ev.rows[g].total > 0 || ev.rows[g].caveL > 0);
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
    for (const g of ['air','tx','deep',...p.mixes,'ean','o2']) if (carry[g]) parts.push(`${carry[g]} 瓶${gasShort(g)}`);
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
      <p>最多侧挂 ${STAGE_MAX} 瓶，气瓶不占背包格。路线 5 m 内存气计入目标潜，取瓶需要空着的侧挂位。</p></section>`;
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
    requestPlan(root,last.r);
  }
  function suspend() {jobs?.close();}
  function resume(root) {if(chart && last?.r.pending)requestPlan(root,last.r);}
  function unmount() { suspend();chart?.dispose(); chart = null; }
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
  const toggle = (k, label) => `<label class="plToggle">${packItemSVG(k === 'mix' ? 'stageMix' : GAS_TANK_ITEM[k] || k)}<span>${label}</span><input type="checkbox" data-pl="${k}" ${S[k] ? 'checked' : ''}></label>`;
  // 列出这条路线用得上的自配气，换目的地后跟着变；没有就不显示。
  function mixToggle(r) {
    const mixes = planMixes(game, r.route);
    return mixes.length ? toggle('mix', '自配气 · '+mixes.map(gasLabel).join('、')) : '';
  }
  function formHTML(r) {
    const cenOpts = discoveredCenotes().map(c => `<option value="${c.id}" ${c.id === r.cenId ? 'selected' : ''}>${cenoteOptionLabel(c)}</option>`).join('');
    return `<div class="plForm">
      <label><span>${game.sea ? '入水潜点' : '入水天坑'}</span><select data-pl="cen">${cenOpts}</select></label>
      <label><span>目的地</span><select data-pl="target">${targets(r)}</select></label>
      <label><span>目的地停留</span><select data-pl="bottom" ${r.through ? 'disabled' : ''}>${[0, 2, 5, 10, 20, 30].map(v => `<option value="${v}" ${v === (r.through ? 0 : S.bottom) ? 'selected' : ''}>${v ? v + ' 分钟' : '不作停留'}</option>`).join('')}</select></label>
      <div class="plTools">${toggle('dpv', '水下推进器')}${toggle('ccr', 'CCR 循环呼吸')}</div>
      ${!casualDive()&&!real()?`<label class="plToggle"><span>同时携带时推演双故障</span><input type="checkbox" data-pl="dual" ${S.dual?'checked':''}></label>`:''}
      ${casualDive()?'<p class="plCasual">休闲 · 无需减压停留。按路线备气，水下自行换瓶。</p>':`<div class="plTools">${toggle('ean', '高氧减压 · 21 m')}${toggle('o2', '纯氧减压 · 6 m')}</div>`}
      <div class="plMix">${mixToggle(r)}</div>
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
        <div class="plViews">${game.coop?.trip.markers?'<button type="button" id="btnPlanPlayers"></button>':''}<button type="button" id="btnPlanLabels"></button><button data-holo="top">俯视</button><button data-holo="side">侧视</button><button data-holo="reset">复位</button></div>
        <span class="plTip" role="status"></span>
      </div>
      <div class="plLegend"><span class="perm">已探索</span><span class="laid">自布线</span><span class="stg">存气瓶</span>
        <span class="drop" hidden>备气点</span><span class="optimal">最短路线</span><span class="tgt">目的地</span>
      </div>`;
  }
  function summaryHTML(r) {
    if(r.pending)return '<p class="plEmpty" role="status" aria-live="polite">后台计算路线、用气和撤离情景…</p>';
    if (r.err) return `<p class="plEmpty" role="status">${r.err}</p>${r.manual?'<button class="sm" data-pl-act="manual">手动计算（可能短暂停顿）</button>':''}`;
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
      <div class="plLegend"><span class="plReading">${IS_TOUCH ? '轻触' : '悬停'}查看读数</span>${(sim.loop?['ccr']:Object.keys(sim.total).filter(g => sim.total[g] > 0)).map(g => `<span>${gasKey(g)}</span>`).join('')}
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
    const r = prepareDisplay();last={r};
    return `<div class="planner">
      <header class="plHeader"><h2>潜水规划</h2>
        <nav aria-label="规划视图">${[['route','路线'],['gas','用气与装备'],['time','剖面与运行表']].map(([key, label]) =>
          `<button data-pl-page="${key}" aria-pressed="${key === 'route'}" ${key !== 'route' && !r.ev ? 'disabled' : ''}>${label}</button>`).join('')}</nav>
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
    const r = prepareDisplay();last={r};
    root.querySelector('[data-pl=cen]').value = r.cenId;
    root.querySelector('[data-pl=target]').innerHTML = targets(r);
    const stay = root.querySelector('[data-pl=bottom]');
    stay.disabled = r.through; stay.value = r.through ? '0' : String(S.bottom);
    const mix = root.querySelector('.plMix'), names = mixToggle(r);
    if (mix.textContent !== names.replace(/<[^>]*>/g, '')) mix.innerHTML = names;
    paintRates(root,r.ev?.p || params());
    paintResult(root,r);
    if (persist) writeSave();
    requestPlan(root,r);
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
    if(act?.dataset.plAct==='manual' && last?.r.manual){jobs?.cancel();paintResult(root,calculate());return true;}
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
    for (const g of STD) lo[GAS_TANK_ITEM[g]] = carry[g];
    lo.mixes = ev.p.mixes.flatMap(g => Array(carry[g] || 0).fill(g));
    lo.stageMix = lo.mixes.length;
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
  function restore(o, siteCount) {
    const s = {}, from = o && o.S;
    const place = t => t && typeof t.key === 'string' && /^[\w:.,-]{1,60}$/.test(t.key) && [t.x, t.y, t.z].every(Number.isFinite) ? { key: t.key, x: t.x, y: t.y, z: t.z } : null;
    if (from && typeof from === 'object') for (const k of Object.keys(DEF))
      if (k === 'target') s.target = place(from.target);
      else if (typeof from[k] === typeof DEF[k] && (typeof DEF[k] !== 'number' || (from[k] >= 0 && from[k] < 1000)) && (typeof DEF[k] !== 'string' || from[k] === 'half')) s[k] = from[k];
    if (!(Number.isInteger(s.cen) && s.cen < siteCount)) { s.cen = 0; s.target = null; }
    return { S: s, active: null };
  }
  function load(o) { jobs?.close(true); S = Object.assign({}, DEF, o && o.S); active = o && o.active || null; G = last = entryPin = null; }
  // 下水时冻结本潜目标，不依赖是否按计划配装，也不启用实时导航。
  function markerFor(cenId) {
    if (entryPin?.cen === cenId) { const pin = entryPin.at; entryPin = null; return {...pin}; }
    if (active?.cen === cenId && active.at) return {...active.at};
    if (!S.target || S.cen !== cenId) return null;
    const r = prepare();
    const p = r.route?.at(-1);
    return p ? {x:p.x,y:p.y,z:p.z} : null;
  }
  // 本潜的计划路线：去目标的整条路；备气潜水只到挂瓶点。
  function routeFor(cenId) {
    const at = entryPin?.cen === cenId ? entryPin.at : active?.cen === cenId ? active.at : null;
    if (!S.target || S.cen !== cenId) return null;
    const r = last?.r.g === graph() && last.r.cenId === cenId ? last.r : prepareDisplay();
    let route = r.route;
    if (!route || route.length < 2) return null;
    if (at) {
      let end = 0, best = Infinity;
      route.forEach((p, i) => { const d = Math.hypot(p.x-at.x, p.y-at.y, p.z-at.z); if (d < best) { best = d; end = i; } });
      route = [...route.slice(0, end + 1), at];
    }
    return route.map(({x, y, z}) => ({x, y, z}));
  }
  return { html, onChange, start, refreshMap, redraw:()=>chart?.redraw(), onClick, readProfile, activeFor, save, load, restore, mount, unmount, suspend, resume, markerFor, routeFor };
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
