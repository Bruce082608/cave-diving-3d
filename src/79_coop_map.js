// 建房时冻结房主的单机洞穴，潜水期间增量同步探索格和发现，结束一潜时补齐游动轨迹。
// 只有建房设备保存本地存档位。接任房主仅负责远征中的队伍管理。
const CoopMap = (() => {
  const BUDGET = 300 * 1024, PACKET = 96 * 1024;
  const r2 = v => Math.round(v * 100) / 100;
  const ints = (a, max) => Array.isArray(a) && a.length <= max && a.every(Number.isSafeInteger);
  // 点列按固定精度取整后逐点差分（轨迹 0.1 m，绳 0.01 m，与单机存档精度相同）
  function packPts(pts, scale) {
    const out = [];
    let px = 0, py = 0, pz = 0;
    for (const p of pts) {
      const x = Math.round(p[0] * scale), y = Math.round(p[1] * scale), z = Math.round(p[2] * scale);
      out.push(x - px, y - py, z - pz); px = x; py = y; pz = z;
    }
    return out;
  }
  function unpackPts(a, scale) {
    if (!ints(a, 60000) || a.length % 3 || a.length < 6) return null;
    const out = [];
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < a.length; i += 3) {
      x += a[i]; y += a[i + 1]; z += a[i + 2];
      if (Math.abs(x) > 2e6 || Math.abs(y) > 2e6 || Math.abs(z) > 2e6) return null;
      out.push(x / scale, y / scale, z / scale);
    }
    return out;
  }
  // 整数集合排序后差分
  function packInts(list) {
    const s = [...list].sort((a, b) => a - b);
    return s.map((v, i) => i ? v - s[i - 1] : v);
  }
  function unpackInts(a, max) {
    if (!ints(a, max)) return [];
    let v = 0;
    return a.map(d => v += d).filter(k => k>=-16777216 && k<33554432);
  }
  const flat = l => l.pts.map(p => [p.x, p.y, p.z]);

  // 建房时打包选定存档的地图。轨迹从最近的往前塞，超出上限就舍弃更早的；绳和探索格放不下则取消建房。
  function pack(slot) {
    if (!game.explore || !game.world) return null;
    const points = a => {
      const pts=[];
      for(let i=0;i+2<a.length;i+=3) pts.push([a[i],a[i+1],a[i+2]]);
      return pts;
    };
    const trails=slot?(slot.trails||[]).slice(-60).map(points):game.trails;
    const map = slot ? {
      v:1,cells:packInts(slot.cells||[]),disc:slot.discovered||[],sq:slot.discSq||[],
      laid:(slot.laid||[]).filter(a=>a.length>=6).map(a=>packPts(points(a),100)),signs:Signs.clean(slot.signs),trails:[],laidColors:cleanLaidColors(slot.laidColors),
    } : {
      v: 1, cells: packInts(game.explore.cells.keys()), disc: [...game.discovered], sq: [...game.discSq],
      laid: game.lines.filter(l => !l.permanent && l.pts.length > 1).map(l => packPts(flat(l), 100)), signs: Signs.save(), trails: [], laidColors: laidColors(),
    };
    let size = JSON.stringify(map).length;
    if (size > BUDGET || map.laid.length>600 || map.laid.some(a=>a.length>60000) || map.cells.length>400000) return null;
    for (let i = trails.length - 1; i >= Math.max(0, trails.length - 60); i--) {
      const t = trails[i];
      if (t.length < 2) continue;
      const enc = packPts(t, 10), add = JSON.stringify(enc).length + 1;
      if (size + add > BUDGET) break;
      map.trails.unshift(enc); size += add;
    }
    return map;
  }
  // 载入时把出发配置里的地图换成存档恢复代码认识的格式
  function boot(trip) {
    const save = { seed: trip.seed, difficulty: trip.difficulty, setup: trip.setup };
    const m = trip.gen && trip.map;
    if (!m || m.v !== 1) return save;
    const disc = ints(m.disc, 4096) ? m.disc.filter(i => i >= 0) : [];
    Object.assign(save, {
      cells: unpackInts(m.cells, 400000),
      discSq: ints(m.sq, 4096) ? m.sq.filter(i => i >= 0) : [],
      laid: (Array.isArray(m.laid) ? m.laid.slice(0, 600) : []).map((a, i) => {
        // 全队用建房地图里的序号指认同一条旧绳
        const pts = unpackPts(a, 100);
        return pts && Object.assign(pts, { key: 'base:' + i });
      }).filter(Boolean),
      trails: (Array.isArray(m.trails) ? m.trails.slice(-60) : []).map(a => unpackPts(a, 10)).filter(Boolean),
      signs: Signs.clean(m.signs), laidColors: cleanLaidColors(m.laidColors),
    });
    // 地点编号要等洞穴生成后才能核对
    Object.defineProperty(save, 'discovered', { get: () => disc.filter(i => i < game.world.nodes.length) });
    return save;
  }

  // 已在全队地图里的内容。开局时就是房主的地图，之后加上每次汇总。
  let known = null, base = null;
  function baseline() {
    known = { cells: new Set(game.explore.cells.keys()), disc: new Set(game.discovered), sq: new Set(game.discSq) };
    for (const t of game.trails) { t.shared = true; t.fromHost = true; }
  }
  // 局域网归队时补发全队测绘和已完成的轨迹。
  function* shared() {
    if (!known) return;
    const cells=[...known.cells];
    for (let i=0;i<cells.length || i===0;i+=16000) {
      yield {type:'survey',cells:packInts(cells.slice(i,i+16000)),
        disc:i?[]:[...known.disc],sq:i?[]:[...known.sq]};
    }
    for (const t of game.trails.slice(-60)) if (t.shared && !t.fromHost && t.length>1)
      yield {type:'survey',trails:[packPts(t,10)]};
  }
  // 水下只发增量，避免把一条还在增长的轨迹过早标为已交。
  function collect(finish=false) {
    if (!known || !game.explore) return null;
    const cells = [];
    for (const k of game.explore.cells.keys()) if (!known.cells.has(k) && cells.length < 16000) cells.push(k);
    const disc = [...game.discovered].filter(i => !known.disc.has(i)), sq = [...game.discSq].filter(i => !known.sq.has(i));
    const m = { cells: packInts(cells), disc, sq, trails: [] };
    let size = JSON.stringify(m).length;
    const sent = [];
    if (finish) for (const t of game.trails) {
      if (t.shared || t.length < 2) continue;
      const enc = packPts(t, 10), add = JSON.stringify(enc).length + 1;
      if (size + add > PACKET && (cells.length || sent.length)) break;
      m.trails.push(enc); sent.push(t); size += add;
    }
    if (!cells.length && !disc.length && !sq.length && !sent.length) return null;
    for (const k of cells) known.cells.add(k);
    for (const i of disc) known.disc.add(i);
    for (const i of sq) known.sq.add(i);
    for (const t of sent) t.shared = true;
    m.more = cells.length >= 16000 || finish && game.trails.some(t => !t.shared && t.length > 1);
    return m;
  }
  const asTrail = a => {
    const t=[];
    for (let i=0;i<a.length;i+=3) t.push(a.slice(i,i+3));
    return t;
  };
  const validPlace=(w,id)=>Number.isInteger(id) && id>=0 && id<w.nodes.length;
  const validSq=(w,id)=>w.squeezes.some(s=>s.id===id);
  function merge(m) {
    if (!known || !m || typeof m !== 'object') return null;
    const w=game.world, ex=game.explore;
    let cells=0, places=0, changed=false;
    for (const k of unpackInts(m.cells,400000)) {
      known.cells.add(k);
      if (!ex.cells.has(k)) { ex.addCell(k); cells++; }
    }
    if (ints(m.disc,4096)) for (const i of m.disc) if (validPlace(w,i)) {
      known.disc.add(i);
      if (!game.discovered.has(i)) {
        game.discovered.add(i); changed=true;
        if (w.nodes[i].name) places++;
      }
    }
    if (ints(m.sq,4096)) for (const i of m.sq) if (validSq(w,i)) {
      known.sq.add(i);
      if (!game.discSq.has(i)) { game.discSq.add(i); places++; }
    }
    if (Array.isArray(m.trails) && m.trails.length) {
      const seen=new Set(game.trails.map(t=>packPts(t,10).join()));
      for (const a of m.trails.slice(-60)) {
        const f=unpackPts(a,10);
        if (!f || seen.has(a.join())) continue;
        seen.add(a.join());
        const t=asTrail(f);
        t.shared=true;
        game.trails.push(t); changed=true;
        if (game.coop?.trip.shared && game.trails.length>60) {
          const old=game.trails.findIndex(trail=>trail.shared && trail!==game.curTrail);
          if (old>=0) game.trails.splice(old,1);
        }
      }
    }
    return changed || cells || places ? {cells,places} : null;
  }
  function stats(s,w,ex) {
    s.exploreFrac=Math.max(s.exploreFrac||0,+ex.frac.toFixed(4));
    s.namedTotal=w.nodes.filter(n=>n.name).length;
    s.discoveredNamed=s.discovered.filter(i=>w.nodes[i]?.name).length;
    s.updatedAt=Date.now();
  }
  // 领取房间解散时的增量。可能已在单机继续探索，合并时保留本地新增内容。
  function settle(owner,m) {
    const slots=loadAllSlots(), s=slots[owner.slot];
    if (!s || s.seed!==owner.seed || game.coop) return false;
    // 同一个种子也可能已经由别的标签页另存过。补交的测绘可以并入磁盘上的新档，
    // 但不能让旧页面因此重新获得整份存档的写入权。
    const onScreen=owner.slot===game.slot && game.world.seed===s.seed;
    const live=onScreen && slotRevision(s)===openRevision;
    const w=live?game.world:generateWorld(s.seed,WORLD_CODE(),s.gen||false);
    const ex=live?game.explore:new Explore();
    if (!live) ex.initSamples(w);
    const cells=new Set(s.cells||[]), disc=new Set(s.discovered||[]), sq=new Set(s.discSq||[]);
    const trails=s.trails||[], laid=s.laid||[];
    let changed=false, lines=false;
    for (const k of unpackInts(m.cells,400000)) if (!cells.has(k)) { cells.add(k); changed=true; }
    for (const i of m.disc) if (validPlace(w,i) && !disc.has(i)) { disc.add(i); changed=true; }
    for (const i of m.sq) if (validSq(w,i) && !sq.has(i)) { sq.add(i); changed=true; }
    const seen=new Set(trails.map(a=>a.join()));
    for (const a of m.trails) {
      const f=unpackPts(a,10);
      if (!f || seen.has(f.join())) continue;
      seen.add(f.join()); trails.push(f); changed=true;
      if (live) game.trails.push(asTrail(f));
    }
    // 早退时一根绳可能只保存了一截。沿相同起点和走向续接，避免叠两条绳。
    const prefix=(a,b)=>a.length<=b.length && a.every((v,i)=>v===b[i]);
    // 远征途中收回的绳，存档里提前写入的部分也要拿掉。
    for (const [,pts] of Array.isArray(m.cut)?m.cut:[]) {
      if (!Array.isArray(pts) || pts.length<2 || !pts.every(CoopRules.vector)) continue;
      const f=pts.flat(), index=laid.findIndex(a=>a.length>=6 && (prefix(a,f) || prefix(f,a)));
      if (index<0) continue;
      laid.splice(index,1);
      changed=true;
      const line=live && game.lines.find(l=>!l.permanent && l.pts.length>=2 && (prefix(flat(l).flat().map(r2),f) || prefix(f,flat(l).flat().map(r2))));
      if (line) LineRetrieve.drop(line);
    }
    const tints=cleanLaidColors(s.laidColors);
    for (const [key,pts] of m.ropes) {
      if (pts.length<2 || !pts.every(CoopRules.vector)) continue;
      const f=pts.flat();
      if (laid.some(a=>prefix(f,a))) continue;
      const index=laid.findIndex(a=>a.length>=6 && prefix(a,f));
      if (index<0) laid.push(f); else laid[index]=f;
      const color=netColor(key,ROPE_COLORS);
      if (color) tints[ropeTag(f)]=color;
      changed=lines=true;
      if (live) {
        let line=game.lines.find(l=>!l.permanent && l.pts.length>=2 && prefix(flat(l).flat().map(r2),f));
        if (!line) { line={pts:[],exitAtStart:true,permanent:false,color}; game.lines.push(line); }
        for (const p of pts.slice(line.pts.length)) {
          line.pts.push(new THREE.Vector3(...p));
          if (line.pts.length>1) LineIndex.addSeg(line,line.pts.length-2);
        }
      }
    }
    // 告示牌按位置和文字核对。提前离开的建房人据此补上队友立的牌，去掉已拆的牌。
    const signs=Signs.clean(s.signs), same=(a,b)=>a[7]===b[7] && Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<.05;
    for (const [,a] of Array.isArray(m.unposted)?m.unposted:[]) for (const b of Signs.clean([a])) {
      const i=signs.findIndex(x=>same(x,b));
      if (i<0) continue;
      signs.splice(i,1); changed=true;
      if (live) { const old=Signs.list.find(x=>same(Signs.pack(x),b)); if (old) Signs.remove(old); }
    }
    for (const [,a] of Array.isArray(m.signs)?m.signs:[]) for (const b of Signs.clean([a])) {
      if (signs.some(x=>same(x,b))) continue;
      signs.push(b); changed=true;
      if (live) Signs.restore([b]);
    }
    if (!changed) return false;
    for (const k of cells) ex.addCell(k);
    Object.assign(s,{cells:[...cells],discovered:[...disc],discSq:[...sq],trails:trails.slice(-60),laid,laidColors:tints,signs});
    stats(s,w,ex);
    if (live) {
      for (const i of disc) game.discovered.add(i);
      for (const i of sq) game.discSq.add(i);
      if (lines) rebuildLaidLines();
      game.hasSave=true;
      if (game.state==='menu') $('startLabel').textContent='继续探索';
      refreshMaps();
    }
    saveAllSlots(slots);
    if (live) openRevision = slotRevision(s);
    else if (onScreen) saveFailed(null,true);
    return true;
  }
  function refreshMaps() {
    if (game.mapOpen) UI.drawMap(game);
    HoloMap.refresh();
    DivePlanner.refreshMap();
  }

  // 房主把全队地图写回出发时的存档位，只改地图相关字段；出发后存档换过就不写。
  function save(owner) {
    if (!owner || !known || !game.explore || game.world?.seed !== owner.seed) return false;
    try {
      const slots = loadAllSlots(), s = slots[owner.slot];
      if (!s || s.seed !== owner.seed) return false;
      const trip=game.coop.trip;
      if (trip.ownerRevision!=null && trip.ownerRevision!==slotRevision(s)) return false;
      if (!base) base = { trails: Array.isArray(s.trails) ? s.trails : [] };
      const cells = new Set(s.cells || []);
      for (const k of game.explore.cells.keys()) cells.add(k);
      s.cells = [...cells];
      s.discovered = [...new Set([...(s.discovered || []), ...game.discovered])];
      s.discSq = [...new Set([...(s.discSq || []), ...game.discSq])];
      stats(s,game.world,game.explore);
      s.gen=game.coop.trip.gen;
      const fresh = game.trails.filter(t => !t.fromHost && t.length > 1).map(t => t.flat().map(v => Math.round(v * 10) / 10));
      s.trails = [...base.trails, ...fresh].slice(-60);
      s.laid = game.lines.filter(l => !l.permanent && l.pts.length > 1).map(l => l.pts.flatMap(p => [r2(p.x), r2(p.y), r2(p.z)]));
      s.laidColors = laidColors();
      s.signs = Signs.save();
      saveAllSlots(slots);
      trip.ownerRevision=slotRevision(s);
      return true;
    } catch (e) {
      console.warn('房主存档写入失败：', e);
      return false;
    }
  }
  return { pack, boot, baseline, shared, collect, merge, save, settle, refreshMaps, packPts, unpackPts };
})();
