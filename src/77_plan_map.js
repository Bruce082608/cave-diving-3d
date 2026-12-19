// 岸站：沿已知水路计算距离。绘制、拾取和寻路共用同一组分段，不能跨过未测绘的空白。
function buildPlanGraph() {
  const w = game.world, ex = game.explore;
  const V = [], adj = [], runs = [], nodeV = new Map(), surf = new Map();
  const add = (p, extra) => {
    adj.push([]);
    return V.push({x:p.x, y:p.y, z:p.z, ...extra}) - 1;
  };
  const distance = (a,b) => Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z);
  const link = (i,j,d = distance(V[i],V[j])) => { adj[i].push([j,d]); adj[j].push([i,d]); };
  const addPath = (pts, kind, known) => {
    let ids = null;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i-1], b = pts[i];
      if (!known(a,b)) { ids = null; continue; }
      if (!ids) { ids = [add(a)]; runs.push({kind,ids}); }
      const v = add(b);
      link(ids.at(-1),v);
      ids.push(v);
    }
  };
  const seen = (a,b) => ex.has((a.x+b.x)/2, (a.y+b.y)/2, (a.z+b.z)/2);
  for (const l of game.lines) addPath(l.pts, l.permanent ? 'perm' : 'laid', (a,b) =>
    !l.permanent || seen(a,b) || (ex.has(a.x,a.y,a.z) && ex.has(b.x,b.y,b.z)));
  for (const paths of [w.tunnels,w.bypasses,w.spurs]) for (const path of paths || []) addPath(path.pts || path, 'tube', seen);
  for (const n of w.nodes) if (n.shaftPts) addPath(n.shaftPts, 'tube', seen);
  for (const t of game.trails) addPath(t.map(([x,y,z]) => ({x,y,z})), 'trail', (a,b) => a.y < 0 && b.y < 0);

  // 与休闲导航一样，只在 4.5 m 内且视线畅通时跨线。每个采样点只接之前的路线。
  const index = Nav.spatialIndex();
  for (const {ids} of runs) {
    for (const i of ids) {
      const p = V[i];
      index.forNear(p.x,p.y,p.z, j => {
        const d = distance(p,V[j]);
        if (d <= 4.5 && Nav.clearLine(p,V[j])) link(i,j,d);
      });
    }
    for (const i of ids) index.insert(V[i].x,V[i].y,V[i].z,i);
  }
  // 将已发现地点接到所在空间内可见的水路，保留水面和井底两个不同的目标。
  const end = V.length;
  for (const id of game.discovered) {
    const n = w.nodes[id];
    if (!n || (!n.name && !n.cen)) continue;
    const p = n.mouth || n, v = add(p,{node:id});
    nodeV.set(id,v);
    const radius = Math.max(6, n.cen?.R || 0, n.rx || 0, n.ry || 0, n.rz || 0) + 4;
    for (let j = 0; j < end; j++) {
      const d = distance(p,V[j]);
      if (d <= radius && Nav.clearLine(p,V[j],.12)) link(v,j,d);
    }
    if (n.cen) {
      const s = add({x:n.cen.x,y:0,z:n.cen.z}, {surface:n.cen.id});
      link(s,v);
      surf.set(n.cen.id,s);
    }
  }
  return { V, adj, runs, nodeV, surf, paths:new Map() };
}

// 存档只记坐标。用三维距离重新定位线段，比较从两端抵达的总路程；不修改缓存的最短路树。
function planPoint(g, sp, p) {
  let best = null, limit = .2;
  for (const {ids} of g.runs) {
    if (!Number.isFinite(sp.dist[ids[0]])) continue;
    for (let i = 1; i < ids.length; i++) {
      const a = ids[i-1], b = ids[i], A = g.V[a], B = g.V[b];
      const dx = B.x-A.x, dy = B.y-A.y, dz = B.z-A.z, len = Math.hypot(dx,dy,dz);
      const t = clamp(((p.x-A.x)*dx+(p.y-A.y)*dy+(p.z-A.z)*dz)/(len*len || 1),0,1);
      const x = A.x+dx*t, y = A.y+dy*t, z = A.z+dz*t;
      const error = Math.hypot(p.x-x,p.y-y,p.z-z);
      if (error > limit) continue;
      const da = sp.dist[a]+t*len, db = sp.dist[b]+(1-t)*len, s = Math.min(da,db);
      if (error === limit && best && s >= best.end.s) continue;
      best = {v:da <= db ? a : b, end:{x,y,z,depth:Math.max(0,-y),s}};
      limit = error;
    }
  }
  return best;
}

function createPlanMap(fig, result, select) {
  const tip = fig.querySelector('.plTip'), drop = fig.parentNode.querySelector('.drop');
  const plan = {result, labels:[], draw, pick};
  const holo = createHoloMap(fig,plan);
  const resize = new ResizeObserver(() => holo.resize());
  resize.observe(fig);
  let projected = [], marks = [];
  function draw(ctx, project, labels) {
    const {g,route,support,cenId} = plan.result;
    projected = g.V.map(project);
    marks = []; plan.labels.length = 0;
    const circle = (q,r,fill,stroke) => {
      ctx.beginPath(); ctx.arc(q.x,q.y,r,0,Math.PI*2);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke();
    };
    ctx.save();
    if (route) {
      ctx.beginPath(); let pen = false;
      for (const p of route) {
        const q = project(p);
        if (q) pen ? ctx.lineTo(q.x,q.y) : ctx.moveTo(q.x,q.y);
        pen = !!q;
      }
      ctx.strokeStyle = '#400e19'; ctx.lineWidth = 6; ctx.stroke();
      ctx.strokeStyle = '#ff4854'; ctx.lineWidth = 3.5; ctx.stroke();
    }
    for (const [id,v] of g.surf) {
      const q = projected[v];
      if (!q) continue;
      circle(q,5,'#08242b',id === cenId ? '#ffda80' : '#abffef');
      marks.push({q,key:'exit:'+id,v});
    }
    for (const [id,v] of g.nodeV) {
      const q = projected[v], n = game.world.nodes[id];
      if (!q) continue;
      if (!n.cen) marks.push({q,key:'n'+id,v});
      else if (!g.runs.length) {
        circle(q,4,'#92e4de','#09252a'); marks.push({q,key:'deep',v});
        labels.push({key:'deep',text:'井内绳端',x:q.x,y:q.y+19,pri:6,font:'12px '+HUDF.cjk,color:'#cbf7fb'});
      }
    }
    game.staged.forEach((st,i) => {
      const q = project(st.pos), key = 's'+i;
      if (q) marks.push({q,key,v:plan.result.cands.find(c => c.key === key)?.v});
    });
    ctx.setLineDash([3,3]);
    for (const step of support?.steps || []) {
      const q = project(step.at);
      if (q) circle(q,8,null,'#ffda80');
    }
    ctx.setLineDash([]);
    if (route) {
      const end = route.at(-1), q = project(end);
      if (q) {
        circle(q,8,'#38171a','#ffda80'); circle(q,2,'#ffda80','#ffda80');
        labels.push({text:`目的地 · ${Math.round(end.depth)} m 深`,x:q.x,y:q.y+24,pri:10,font:'600 12px '+HUDF.cjk,color:'#ffda80'});
      }
    }
    ctx.restore();
  }
  function pick(x,y) {
    const {g,sp,cenId,cands} = plan.result;
    if (!sp) return;
    const label = plan.labels.find(l => x >= l.left && x <= l.right && y >= l.y-13 && y <= l.y+3);
    let key = label?.key, limit = IS_TOUCH ? 14 : 9;
    if (!key) for (const {q,key:k} of marks) {
      const d = Math.hypot(x-q.x,y-q.y);
      if (d < limit) { key = k; limit = d; }
    }
    if (key) {
      if (key === 'exit:'+cenId) { tip.textContent = '这里是入水点，请选其他地点或路线'; return; }
      const c = cands.find(c => c.key === key);
      if (!c) { tip.textContent = '从当前入水点还没有探通这里'; return; }
      const p = g.V[c.v];
      select({key,x:p.x,y:p.y,z:p.z}); return;
    }
    let hit = null;
    for (const {ids} of g.runs) for (let i=1; i<ids.length; i++) {
      const a = projected[ids[i-1]], b = projected[ids[i]];
      if (!a || !b) continue;
      const dx=b.x-a.x, dy=b.y-a.y;
      const u=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy || 1),0,1);
      const d=Math.hypot(a.x+dx*u-x,a.y+dy*u-y);
      if (d >= limit) continue;
      const t=u*a.k/((1-u)*b.k+u*a.k), p=g.V[ids[i-1]], q=g.V[ids[i]];
      hit = {v:ids[i],target:{key:'point',x:lerp(p.x,q.x,t),y:lerp(p.y,q.y,t),z:lerp(p.z,q.z,t)}};
      limit=d;
    }
    if (!hit) tip.textContent = '请点选已知路线、地点或名称';
    else if (!Number.isFinite(sp.dist[hit.v])) tip.textContent = '从当前入水点还没有探通这里';
    else select(hit.target);
  }
  function update(r) {
    const changed=plan.result?.g!==r.g;
    plan.result = r;
    tip.textContent = r.g.runs.length ? '点选路线或地点 · 拖动旋转 · '+(IS_TOUCH ? '双指缩放 / 平移' : '滚轮缩放 · 右键平移') : '点选井内绳端试算 · 下潜后解锁更多路线';
    drop.hidden = !r.support;
    if (changed) holo.refresh(true); else holo.resize();
  }
  update(result);
  holo.show(game);
  return {update, redraw:holo.resize, dispose:() => resize.disconnect()};
}
