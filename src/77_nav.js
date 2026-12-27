// =====================================================================
//  休闲模式只走已探索的轨迹和绳路。自由观察独立使用完整洞道或直线导航。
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
  planPin: null,         // 正常模式的只读规划点，不参与自动导航
  planRoute: null,       // 岸上规划的整条路线，下水时冻结，只画在地图上
  divePins: { pins: [], pinId: 0 },
  get pinStore() { return game.observer || this.divePins; },
  resetSession() {
    this.divePins = { pins: [], pinId: 0 };
    this.returnTimer=0; this.returnJob=null; this.returnState=null; this.autoShown=false;
    this.eta=''; this.g=null;
    $('returnGuide')?.classList.add('hidden');
    this.planRoute = game.state === 'entering' && DIFF().map ? DivePlanner.routeFor(game.lastCenote) : null;
    this.planPin = game.state === 'entering' && DIFF().id === 'normal' ? DivePlanner.markerFor(game.lastCenote) : null;
    this.clear();
  },

  enabled() { return !!game.observer || DIFF().nav; },
  direct() { return !!game.observer && SETTINGS.observeNoclip; },
  clear() { this.dest = null; this.path = null; this.prog = 0; this.hideMark(); this.syncMapBar(); },

  // ---------- 路线图 ----------
  // 休闲导航与岸站规划共用空间索引，近邻只在相邻的 5 m 网格中查找。
  spatialIndex() {
    const C = 5, H = new Map();
    const cell = v => Math.floor(v / C);
    const hk = (ix, iy, iz) => (ix + 600) + (iy + 600) * 1200 + (iz + 600) * 1440000;
    const insert = (x, y, z, i) => {
      const k = hk(cell(x), cell(y), cell(z));
      if (!H.has(k)) H.set(k, []);
      H.get(k).push(i);
    };
    const forNear = (x, y, z, cb) => {
      const ix = cell(x), iy = cell(y), iz = cell(z);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const arr = H.get(hk(ix + a, iy + b, iz + c));
        if (arr) for (const i of arr) cb(i);
      }
    };
    return { insert, forNear };
  },
  graph() {
    const ob = game.observer;
    if (ob?.navGraph) return ob.navGraph;
    let n = 0; for (const t of game.trails) n += t.length;
    const key = n + ':' + game.trails.length + ':' + game.lines.length + ':' + game.lines.reduce((s, l) => s + (l.permanent ? 0 : l.pts.length), 0) + ':' + game.explore.cells.size;
    if (!ob && this.g && this.gKey === key) return this.g;
    const P = [], E = [], { insert, forNear } = this.spatialIndex();
    // 1.5 m 内已有节点就复用：同一条路多次游过会自然合并成一条
    const add = (x, y, z) => {
      let best = -1, bd = 2.25;
      forNear(x, y, z, (i) => { const q = P[i], d2 = (q.x - x) ** 2 + (q.y - y) ** 2 + (q.z - z) ** 2; if (d2 < bd) { bd = d2; best = i; } });
      if (best >= 0 && WF.field((P[best].x + x) / 2, (P[best].y + y) / 2, (P[best].z + z) / 2) > 0.1) return best;
      const i = P.push(new THREE.Vector3(x, y, z)) - 1; E.push([]);
      insert(x, y, z, i);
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
    // 观察模式使用独立的完整水网，既不读取也不写入潜水探索记录。
    if (ob) {
      for (const pts of this.waterways()) poly(pts.map(p => [p.x,p.y,p.z]));
      // 窄洞折线在喇叭口结束。补齐入口到竖井底、出口到密室中心的水路。
      const join = (a,b) => {
        if (a && b && this.clearLine(new THREE.Vector3().copy(a),new THREE.Vector3().copy(b),.15)) {
          poly([[a.x,a.y,a.z],[b.x,b.y,b.z]]);
        }
      };
      for (const sq of game.world.squeezes) {
        const end = game.world.nodes[sq.to];
        if (end && !end.mouth) join(sq.pts.at(-1),end);
        const start = sq.pts[0];
        if (sq.kind === 'needle') join(game.world.nodes.find(n=>n.shaftPts)?.shaftPts.at(-1),start);
        if (sq.kind === 'hiddenAbyss') join(game.world.nodes.find(n=>n.earthHall),start);
        if (sq.kind === 'fissure') {
          for (const n of game.world.nodes) {
            if (Math.hypot(n.x-start.x,n.y-start.y,n.z-start.z) < 12) join(n,start);
          }
        }
      }
      for (const node of game.world.nodes) {
        if (node.cen) {
          const e = this.exitPoint(node.cen);
          poly([[node.x,node.y,node.z],[node.x,e.y,node.z],[e.x,e.y,e.z]]);
        } else if (node.mouth) {
          poly([[node.mouth.x,node.mouth.y,node.mouth.z],[node.x,node.y,node.z],[node.x,node.floorY+2,node.z]]);
        }
      }
      ob.navGraph = { P, E, forNear, los:new Map() };
      return ob.navGraph;
    }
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
    const L = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), m = Math.max(1, Math.ceil(L / 0.7));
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
    if (game.observer && needLos) {
      // 洞厅中心可能远离最近的通道，不能隔墙接到另一层。
      let best = -1, limit = 120 ** 2;
      for (let i=0;i<P.length;i++) {
        const d2 = P[i].distanceToSquared(p);
        if (d2 < limit && this.clearLine(p,P[i],.12)) { best=i; limit=d2; }
      }
      return best;
    }
    return needLos ? -1 : cand[0].i;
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
    const end = new THREE.Vector3(dest.x, dest.y, dest.z);
    if (this.direct() || (game.observer && this.clearLine(from,end,.25))) {
      return { pts:[from.clone(),end], cost:from.distanceTo(end) };
    }
    const g = this.graph();
    if (!g.P.length) return null;
    const s = this.attach(g, from), t = this.attach(g, end, !!game.observer || !!dest.exit);
    if (s < 0 || t < 0) return null;
    const r = s === t ? { ids: [s], cost: 0 } : this.astar(g, s, t);
    if (!r) return null;
    const pts = [from.clone(), ...r.ids.map(i => g.P[i].clone())];
    if (game.observer || this.clearLine(pts[pts.length - 1], end, .15)) pts.push(end);
    const path = this.smooth(pts);
    const cost = path.reduce((sum,p,i) => i ? sum+p.distanceTo(path[i-1]) : 0, 0);
    return { pts:path, cost };
  },
  plan(from) {
    this.straight = this.direct();
    // 刚入水时可能还没有第二个轨迹点，仍可标记脚下并在地图上选中它。
    if (this.dest.id && from.distanceToSquared(this.dest) < 1) {
      this.path = [from.clone(), new THREE.Vector3().copy(this.dest)];
      this.prog = 0;
      return true;
    }
    const r = this.route(from, this.dest);
    this.replanT = 1.5;
    if (!r) { this.path = null; return false; }
    this.path = r.pts; this.prog = 0;
    return true;
  },
  setDest(dest, quiet = false) {
    this.dest = dest;
    const ok = this.plan(game.diver.pos);
    if (!ok) {
      if (!game.observer) {
        UI.toast('找不到通往那里的已知路线 —— 只能沿你游过的地方导航', 'warn', 4000);
        if (!dest.id) this.dest = null;
      }
      this.syncMapBar();
      if (game.mapOpen) UI.drawMap(game);
      return false;
    }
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
  nearestExit() {
    const from = game.diver.pos;
    let best = null;
    for (const c of game.world.cenotes) {
      if (!game.observer && !game.discovered.has(c.id)) continue;
      const e = {...this.exitPoint(c),exit:true};
      const r = this.route(from, e);
      if (r && !game.observer && r.pts.at(-1).distanceToSquared(e)>1) continue;
      if (r && (!best || r.cost < best.cost)) best = { pts:r.pts, cost: r.cost, dest: { ...e, name: c.name + '（出口）' } };
    }
    return best;
  },
  toNearestExit() {
    const best=this.nearestExit();
    if (!best) { UI.toast(game.observer ? '暂时找不到可达出口，开启穿墙可直达' : '找不到通往出口的已知路线', 'warn', 3500); return; }
    this.setDest(best.dest,true); // 水下箭头已显示出口名和距离。
  },
  // 只对已知可达的水路估时。按携带气瓶的适用深度分段记账，
  // 不计地上的瓶、队友资源或推测中的捷径，也不改变实际呼吸气源。
  returnSnapshot(d) {
    return {dist:d.dist,realTime:d.realTime,stages:d.stages,driveGear:{speed:d.driveGear?.speed},
      dpvHeld:d.dpvHeld,motorMinutes:d.motorMinutes,ccrOn:d.ccrOn,loop:d.ccrOn?CCR.copy(d.loop):null,cns:d.cns,
      tanks:d.tanks.filter(b=>!b.loop).map(b=>({...b})),depth:d.depth,stress:d.stress,sac:d.sac};
  },
  returnEstimate(d,pts,finsOnly=false) {
    return Deco.run(this.returnEstimateSteps(this.returnSnapshot(d),pts,finsOnly));
  },
  // 每个子步骤与同步模型使用相同的时间划分；长线段不能成为一个不受预算控制的任务。
  *returnEstimateSteps(d,pts,finsOnly=false) {
    const speed=clamp(d.dist/Math.max(1,d.realTime),.85,1.7);
    const fin=11*(1-.06*d.stages), motor=(d.driveGear?.speed || 24)*(1-.04*d.stages);
    let ride=d.dpvHeld && !finsOnly ? d.motorMinutes || 0 : 0;
    const rate=Math.max(fin*.8,Math.min(fin,speed*60/TS));
    const loop=d.ccrOn ? CCR.copy(d.loop) : null;
    const bottles=d.tanks.filter(b=>!b.loop && b.bar>0);
    let time=0, margin=Infinity,loopFault=false,maxDepth=d.depth,cns=d.cns ?? null;
    const legs=[];
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],n=Math.max(1,Math.ceil(Math.abs(a.y-b.y)/2));
      const len=a.distanceTo(b)/n;
      for(let k=1;k<=n;k++){
        const depth=Math.max(0,-lerp(a.y,b.y,k/n)), driven=Math.min(ride,len/motor);
        maxDepth=Math.max(maxDepth,depth);
        const swim=Math.max(0,len-driven*motor)/rate;
        ride-=driven; time+=swim+driven;
        if(loop) {
          if(!loopFault) {
            const min=swim+driven,work=1.1+.4*d.stress,start=loop.depth;
            if(min<=0) CCR.consume(loop,depth,0,work);
            else {
              const n=Math.ceil(min/CCR.maxStep),dt=min/n,delta=depth-start;
              for(let j=1;j<=n;j++){
                const at=start+delta*j/n;
                CCR.tick(loop,at,dt,work);
                const g=CCR.mix(loop,at);
                if(CCR.predictionFault(loop,g)){loopFault=true;break;}
                cns=CCR.track(loop,cns,g,at,dt);
                if(j%8===0)yield;
              }
            }
          }
        }
        else {
          const mid=Math.max(0,-lerp(a.y,b.y,(k-.5)/n));
          const need=ambP(mid)*(Math.max(21,d.sac||0)*swim+Math.max(13,d.sac||0)*driven);
          const options=bottles.filter(b=>gasSuits(b.gas,mid));
          legs.push({need,options});
        }
        yield;
      }
    }
    if(loop){
      const ratio=(start,end)=>start===end ? Infinity : start/Math.max(.001,start-end);
      const supplyRatio=(port)=> {
        const start=CCR.stock(d.loop,port,maxDepth);
        const used=loop.account[port==='offO2'?'oxygen':'diluent']-d.loop.account[port==='offO2'?'oxygen':'diluent'];
        return used<=1e-8?Infinity:start/used;
      };
      margin=Math.min(supplyRatio('offO2'),supplyRatio('offDil'),ratio(d.loop.scrub,loop.scrub));
      if(loopFault||CCR.predictionFault(loop)) margin=0;
    } else {
      // 单独检查每段的储备。浅水空气再多，也无法抵消深段缺少的三混气。
      legs.sort((a,b)=>a.options.length-b.options.length);
      const enough=function*(factor){
        const stock=new Map(bottles.map(b=>[b,b.bar*b.L]));
        for(const {need,options} of legs){
          let left=need*factor;
          for(const b of options){
            const used=Math.min(left,stock.get(b));
            stock.set(b,stock.get(b)-used); left-=used;
            if(left<.001) break;
          }
          if(left>.001) return false;
          yield;
        }
        return true;
      };
      margin=(yield*enough(1.55))?1.55:(yield*enough(1.2))?1.2:0;
    }
    const sec=Math.ceil(time*60/TS);
    return {margin,eta:Math.floor(sec/60)+'分'+String(sec%60).padStart(2,'0')+'秒'};
  },
  *returnPair(snapshot,pts) {
    const est=yield*this.returnEstimateSteps(snapshot,pts);
    const fins=snapshot.dpvHeld&&snapshot.motorMinutes>0?yield*this.returnEstimateSteps(snapshot,pts,true):null;
    return {est,fins};
  },
  returnSignature(d) {
    const l=d.loop;
    return [d,game.lines?.length,game.discovered?.size,d.ccrOn,d.active,d.outOfGas,d.dpvHeld,d.dpvGear,d.dpvFault,d.dpvBat<=12,d.dpvBat<=25,
      l?.offO2,l?.offDil,l?.sp,l?.leak,l?.flood,l?.injectionFault,l?.solenoidFault,l?.sensor,l?.sensorQuorum,
      l?.sensorFaults?.join(','),d.ccrOn?CCR.predictionFault(l):'',...d.tanks];
  },
  checkReturn(dt,d) {
    const el=$('returnGuide');
    const visible=game.hud && !game.mapOpen && !game.packOpen && !game.paused && !d.dead && d.depth>2 && !game.corpseOpen;
    el.classList.toggle('hidden',!visible);
    if(!visible){this.returnJob=null;this.returnState=null;this.returnTimer=0;return;}
    const signature=this.returnSignature(d),state=this.returnState;
    const changed=state&&(signature.length!==state.signature.length||signature.some((v,i)=>v!==state.signature[i])||
      d.pos.distanceToSquared(state.pos)>100);
    if(changed){this.returnJob=null;this.returnState=null;this.returnTimer=0;}
    this.returnTimer-=dt;
    if(!this.returnJob && this.returnTimer<=0) {
      const best=this.nearestExit();
      this.returnTimer=3;
      this.returnState={signature,pos:d.pos.clone()};
      if(!best){this.publishReturn(el,null,null,null);return;}
      this.returnJob={best,work:this.returnPair(this.returnSnapshot(d),best.pts.map(p=>p.clone()))};
      this.eta='';
      el.dataset.level='0';
      el.textContent=IS_TOUCH?'评估中':K('homeNav')+'  返程评估中';
    }
    const job=this.returnJob;if(!job)return;
    const now=()=>typeof performance!=='undefined'?performance.now():Date.now(),deadline=now()+1.5;
    for(let i=0;i<64;i++){
      const r=job.work.next();
      if(r.done){
        this.returnJob=null;this.returnTimer=3;
        this.publishReturn(el,job.best,r.value.est,r.value.fins);return;
      }
      if(now()>=deadline)break;
    }
  },
  publishReturn(el,best,est,fins) {
    this.eta=est?.eta || '';
    const level=!est ? 0 : est.margin<1.2 ? 2 : est.margin<1.55 || fins?.margin<1.2 ? 1 : 0;
    if(level===0) this.autoShown=false;
    if(level===2 && !this.autoShown && best.cost>5){
      this.autoShown=true;
      if(!this.dest?.exit) this.setDest(best.dest,true);
      UI.toast('返程余气可能不足 · 请核对沿途气瓶并手动换气','warn',5000);
    }
    el.dataset.level=String(level);
    const label=!best?'暂无已知出口路线':level===2?'余气紧张':fins?.margin<1.2?'踢蹼余气紧张':level===1?'建议返程':'返回出口';
    el.textContent=IS_TOUCH ? (est ? (level===2?'余气紧张':level===1?'建议返程':'返航')+'\n'+est.eta : '返航')
      : K('homeNav')+'  '+label+(est?' · 约 '+est.eta:'');
  },
  *waterways() {
    const w = game.world;
    for (const list of [w.tunnels,w.bypasses,w.spurs,w.squeezes]) for (const path of list) yield path.pts;
    for (const n of w.nodes) if (n.shaftPts) yield [n,...n.shaftPts];
  },
  // 以显示像素为命中半径。选中深层地点不受当前深度限制。
  pickObserver(mx,my,scale) {
    const proj = UI.mapProj, radius = (IS_TOUCH ? 13 : 9)*scale;
    const dist = p => {
      const q = proj(p.x,p.y,p.z);
      return q ? Math.hypot(q.x-mx,q.y-my) : Infinity;
    };
    let best = null, limit = radius;
    for (const n of game.world.nodes) {
      if (!n.name) continue;
      const mark = n.mouth ? {x:n.x, y:n.floorY, z:n.z} : n;
      const d = n.cen ? Math.min(dist(n),dist({x:n.x,y:0,z:n.z})) : dist(mark);
      if (d >= limit) continue;
      const p = n.cen ? this.exitPoint(n.cen) : n;
      best = {x:p.x, y:n.mouth ? n.floorY+2 : p.y, z:p.z, name:n.name+(n.cen?'（出口）':''), exit:!!n.cen};
      limit = d;
    }
    if (best) return best;
    // 按线段投影选点，3D 下用透视比例还原插值，放大后也能点中两节点之间的位置。
    for (const pts of this.waterways()) {
      let a = proj(pts[0].x,pts[0].y,pts[0].z);
      for (let i=1;i<pts.length;i++) {
        const p = pts[i-1], q = pts[i], b = proj(q.x,q.y,q.z);
        if (a && b) {
          const dx=b.x-a.x, dy=b.y-a.y;
          const u=clamp(((mx-a.x)*dx+(my-a.y)*dy)/(dx*dx+dy*dy || 1),0,1);
          const d=Math.hypot(a.x+dx*u-mx,a.y+dy*u-my);
          if (d < limit) {
            const t = a.k ? u*a.k / ((1-u)*b.k+u*a.k) : u;
            const y = lerp(p.y,q.y,t);
            best = {x:lerp(p.x,q.x,t),y,z:lerp(p.z,q.z,t),name:`洞道 · ${Math.round(-y)} m 深`};
            limit=d;
          }
        }
        a=b;
      }
    }
    return best;
  },
  togglePin() {
    if (!this.enabled() || !game.mapOpen || game.state !== 'diving') return;
    const store = this.pinStore;
    const here = game.diver.pos;
    const pin = this.dest;
    if (pin?.id) {
      store.pins.splice(store.pins.indexOf(pin),1);
      this.clear();
    } else {
      const point = pin || {x:here.x,y:here.y,z:here.z,name:`${Math.round(-here.y)} m 深`};
      let saved = store.pins.find(p => Math.hypot(p.x-point.x,p.y-point.y,p.z-point.z) < 1);
      if (!saved) {
        const id = ++store.pinId;
        saved = {...point,id,name:`#${id} ${point.name}`};
        store.pins.push(saved);
      }
      this.dest = saved;
      this.plan(here); this.measure(here);
      this.syncMapBar();
    }
    audio.click(.1);
    UI.drawMap(game);
  },
  drawMapRoute(g) {
    const cv = g.canvas;
    if (game.state !== 'diving' || cv.id !== 'mapCanvas' || !cv.clientWidth) return;
    const nav = this.enabled(), goal = nav ? this.dest : DIFF().id === 'normal' && this.planPin;
    const scale = cv.width/cv.clientWidth;
    const trace = pts => {
      g.lineJoin='round'; g.lineCap='round'; g.beginPath();
      let pen=false;
      for (const p of pts) {
        const q=UI.mapProj(p.x,p.y,p.z);
        if (!q) { pen=false; continue; }
        if (pen) g.lineTo(q.x,q.y); else g.moveTo(q.x,q.y);
        pen=true;
      }
    };
    // 计划路线画在导航线下面，去程和返程走同一条线。
    if (this.planRoute) {
      const dark = UI.mapMode==='3d';
      g.save(); trace(this.planRoute);
      g.strokeStyle=dark?'#04161ccc':'#f4f1e4d9'; g.lineWidth=5*scale; g.stroke();
      g.strokeStyle=dark?'#6ff0dc':'#007e86'; g.lineWidth=2.6*scale; g.setLineDash([9*scale,6*scale]); g.stroke();
      g.restore();
    }
    if (!nav && !goal) return;
    if (nav && this.path) {
      g.save(); trace(this.path);
      g.strokeStyle='#351819cc'; g.lineWidth=4*scale; g.stroke();
      g.strokeStyle='#ff8059'; g.lineWidth=2.4*scale; g.setLineDash([6*scale,4*scale]); g.stroke();
      g.restore();
    }
    const pins = nav ? this.pinStore.pins.filter(pin => pin !== goal) : [];
    if (goal) pins.push(goal);
    for (const pin of pins) {
      const q=UI.mapProj(pin.x,pin.y,pin.z);
      if (!q) continue;
      g.save(); g.translate(q.x,q.y); g.scale(scale,scale);
      g.fillStyle = goal===pin ? '#ba3825' : '#006b71';
      g.lineWidth=1.5; g.strokeStyle='#fff5d9';
      g.beginPath(); g.moveTo(0,0); g.lineTo(-7,-9); g.arc(0,-14,9,2.55,Math.PI*2+.59); g.closePath(); g.fill(); g.stroke();
      if (!nav) {
        g.font='bold 12px '+HUDF.cjk; g.textAlign='center'; g.textBaseline='bottom';
        g.lineJoin='round'; g.lineWidth=3; g.strokeStyle='#09212a'; g.fillStyle='#ffebaf';
        const label = `目的地 · ${Math.round(-pin.y)} m 深`;
        g.strokeText(label,0,-26); g.fillText(label,0,-26);
      }
      if (pin.id) {
        g.font='bold 11px sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillStyle='#fff'; g.fillText(pin.id,0,-14,15);
      } else {
        g.fillStyle='#fff'; g.beginPath(); g.arc(0,-14,3,0,Math.PI*2); g.fill();
      }
      g.restore();
    }
  },

  // 草图上点选：已发现的地点优先，其次是你游过的路线点
  pickAt(clientX, clientY) {
    if (!this.enabled() || !UI.mapProj) return;
    const cv = $('mapCanvas'), r = cv.getBoundingClientRect();
    if (r.width <= 0) return;
    const mx = (clientX - r.left) * cv.width / r.width, my = (clientY - r.top) * cv.height / r.height;
    // 编号标记的选取优先于下方洞道，命中范围跟随画布显示尺寸。
    const scale = cv.width / r.width;
    let selected = null, limit = (IS_TOUCH ? 13 : 9)*scale;
    for (const pin of this.pinStore.pins) {
      const q = UI.mapProj(pin.x,pin.y,pin.z);
      if (!q) continue;
      const d = Math.min(Math.hypot(q.x-mx,q.y-my), Math.hypot(q.x-mx,q.y-my-14*scale));
      if (d < limit) { selected=pin; limit=d; }
    }
    if (selected) { audio.click(.1); this.setDest(selected); return; }
    if (game.observer) {
      const dest = this.pickObserver(mx,my,scale);
      if (!dest) { $('mapNavInfo').textContent = '请点选洞道、地点或编号标记'; return; }
      audio.click(.1);
      this.setDest(dest);
      return;
    }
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
    if (!game.observer && !this.clearLine(p,this.tgt,.1)) {
      // 弯道处收短前视距离，先指向拐点。
      for(let k=i;k>bestI;k--) if(this.clearLine(p,pts[k],.1)){this.tgt.copy(pts[k]);break;}
    }
    return bestD;
  },
  update(dt, d) {
    if (!game.observer && casualDive()) this.checkReturn(dt,d);
    if (!this.dest) return;
    if (!this.enabled()) { this.hideMark(); return; }
    const p = d.pos;
    if (game.mapOpen) { this.hideMark(); return; }
    if (game.observer) {
      if (this.straight !== this.direct()) this.plan(p);
      if (this.straight && this.path) this.path[0].copy(p);
    }
    const end = this.path ? this.path[this.path.length - 1] : null;
    if (end && (p.distanceTo(end) < NAV_ARRIVE || Math.hypot(p.x - this.dest.x, p.y - this.dest.y, p.z - this.dest.z) < NAV_ARRIVE)) {
      UI.toast(this.dest.exit && !game.observer ? '已到出口 · ' + this.dest.name.replace('（出口）', '') + ' · 上浮至水面出水' : '已到达 · ' + this.dest.name, '', 4500);
      audio.beep(1500, 2, 0.04);
      this.clear();
      return;
    }
    this.replanT -= dt;
    const off = this.measure(p);
    if ((!this.path || off > (game.observer ? 4 : 9)) && this.replanT <= 0) { this.plan(p); this.measure(p); }
    this.drawMark(p);
  },
  hideMark() { if (this.shown) { $('navMark').classList.add('hidden'); this.shown = false; } },
  drawMark(p) {
    const el = $('navMark');
    if (!this.path || game.mapOpen || !game.hud) { this.hideMark(); return; }
    if (!this.shown) { el.classList.remove('hidden'); this.shown = true; }
    // 仅在提示区尺寸变化时测量，避免逐帧读取布局。
    if (!this.noticeObserver && typeof ResizeObserver !== 'undefined') {
      this.noticeObserver = new ResizeObserver(() => {
        this.noticeBounds = $('toasts').getBoundingClientRect();
      });
      this.noticeObserver.observe($('toasts'));
    }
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
    const notices = this.noticeBounds;
    let top = IS_TOUCH ? 46 : 58;   // 触屏顶部只有罗盘一行，按钮都在两侧和底部
    if (notices?.height && x > notices.left - 65 && x < notices.right + 65)
      top = Math.max(top, notices.bottom);
    if (y < top + (onScreen ? 39 : 20)) {
      if (onScreen) {
        rot = Math.atan2(x-W/2, H/2-y) * 180/Math.PI;
        onScreen = false;
      }
      y = Math.min(top + 20, H * .52);
    }
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    el.classList.toggle('on', onScreen);
    const arr = el.firstElementChild;
    arr.style.transform = `rotate(${Math.round(rot)}deg)`;
    const dy = (this.direct() ? this.dest.y : this.tgt.y) - p.y;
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
    $('mapView').classList.toggle('hasNav', on);
    if (!on) return;
    $('btnNavClear').classList.toggle('hidden', !this.dest);
    $('btnNavPin').textContent = this.dest?.id ? '删除标记' : this.dest ? '保存标记' : '标记当前位置';
    const mode = this.direct() ? '直线' : game.observer ? '沿洞道' : '沿已知路线';
    const hint = game.observer ? '点选洞道或地点导航' : '点选轨迹或已发现地点导航';
    const missing = game.observer ? '未找到通路，可开启穿墙' : '找不到已知路线';
    $('mapNavInfo').textContent = !this.dest ? hint : this.path
      ? `${this.dest.name} · ${mode} ${Math.round(this.remain)} m` : missing;
  },
};
