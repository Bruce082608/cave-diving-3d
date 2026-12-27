// 生涯档案只在本人设备写入。刷新重建洞穴时，桌面端保留连接，网页端凭一次性票据归队。
const Coop = (() => {
  const net = window.caveNet || (/^https?:$/.test(location.protocol) && browserRooms());
  const R = CoopRules, key='coop.departure.v1', noticeKey='coop.notice.v1', protocol=1;
  const peers=new Map(), ready=new Set(), loaded=new Set(), lines=new Map();
  // 队伍面板只用到网络和去留：最近收到的各人姿态时间（回传测延迟）、往返延迟、离队记录和名字
  const recv=new Map(), links=new Map(), gone=new Map(), names=new Map();
  let room=null, trip=null, status={}, online=false, started=false, detached=false, leaving=false;
  let terrain, reconnecting=false, chartOn=false;
  const chart=new Map();
  function fingerprint(world) {
    let hash=world.seed|0;
    for (const value of world.prims) hash=Math.imul(hash ^ Math.round(value*1000),16777619);
    // 帕劳的碰撞只用距离场，各人画质不同也是同一张图
    if (world.sea) return `sea-v1:${world.prims.length}:${hash>>>0}`;
    return `contact-v2:${world.voxel}:${world.prims.length}:${hash>>>0}`;
  }
  let book=R.empty(), pending=null, seq=0, serial=0, sent=0, lastSync=0;
  const now=()=>performance.now();
  const roomsReady=()=>status.roomsReady===true;
  const host=()=>room && room.host===room.me;
  const ids=()=>room?.members.map(m=>m.id).filter(id=>!trip || trip.ids.includes(id)) || [];
  const send=(to,m)=>{ if (roomsReady() && room && to!==room.me && !detached) net.send(to,{...m,v:protocol,run:trip?.run||''}); };
  // 网页版由服务器分发，四人队只上传一次姿态、测绘和装备账本。
  function broadcast(m) {
    if (!room || reconnecting || detached || leaving) return;
    if (net.multicast) send('*',m); else ids().forEach(id=>send(id,m));
  }
  const toast=text=>UI.toast(text,'warn',3200);
  function changed() { if (online) CoopUI.refresh(); }
  const nameOf=(r,id)=>r?.members.find(m=>m.id===id)?.name || names.get(id) || '队友';
  // 成员进出和房主变更写进聊天记录
  function announce(prior,next) {
    if (!prior) return CoopChat.system(`已进入房间「${next.name||next.id}」`);
    const before=new Set(prior.members.map(m=>m.id)), after=new Set(next.members.map(m=>m.id));
    for (const m of next.members) if (!before.has(m.id)) {
      CoopChat.system(gone.has(m.id)?`${m.name} 已重新归队`:`${m.name} 加入了房间`);
      // 局域网没有服务器存聊天记录，由房主补发给新队员
      if (!net.web && next.host===next.me && m.id!==next.me) {
        const list=CoopChat.recent(20).map(l=>({id:l.id,from:l.from,name:l.name,text:l.text}));
        if (list.length) send(m.id,{type:'chatlog',list});
      }
    }
    for (const m of prior.members) if (!after.has(m.id)) {
      if (!trip) { CoopChat.system(`${m.name} 离开了房间`); continue; }
      // 正常离开会先发一帧告别姿态；没有告别就是断线
      const p=peers.get(m.id), why=p?.bye?'left':'lost';
      if (next.shared) { names.delete(m.id); notices.delete(m.id); }
      else gone.set(m.id,{why,state:p?.state||''});
      CoopChat.system(why==='left'?`${m.name} 离开了远征`:`${m.name} 断开连接`);
    }
    if (prior.host!==next.host && after.has(prior.host)===false) CoopChat.system(`${nameOf(next,next.host)} 接任房主`);
  }
  const SEATS=['#ffb83e','#46e0cd','#ff7150','#89aaff'];   // 与潜水服色带一致
  // 仅公布称号标记，不发送图鉴、勋章清单或统计。
  const witnesses=new Set();
  const decorated=id=>id===room?.me ? DiveProfile.witness() :
    witnesses.has(id)||room?.members.some(m=>m.id===id&&m.witness);
  // 潜水证书头衔。网页版进房时随身份一起交给服务器，局域网直接告诉队友。
  const titles=new Map();
  const titleOf=(id,short)=>SchoolRecord.name(id===room?.me ? SchoolRecord.title() :
    titles.get(id)||room?.members.find(m=>m.id===id)?.title,short);
  // 名字后面的头衔，直接接在名字文本后
  const honours=id=>{const t=titleOf(id); return (t?' · '+t:'')+(decorated(id)?' · ✦ 无光带的见证者':'');};
  function publishTitle(){
    const title=SchoolRecord.title(), witness=DiveProfile.witness();
    if(!room || !online || !(witness || (title && !net.web))) return;
    if(net.web){if(!room.members.find(m=>m.id===room.me)?.witness) net.witness();}
    else {
      if(witness) broadcast({type:'witness'});
      if(title) broadcast({type:'title',title});
    }
    changed();
  }
  function setRoom(next) {
    if (!next || leaving || detached) return;
    const prior=room;
    room=next;
    if (!trip && room.plan?.creator!==room.me) selected=null;
    if (trip && next.slots) trip.ids=next.slots;
    if (online) CoopVoice.sync();
    if (!prior || prior.id!==next.id || prior.host!==next.host || prior.members.map(m=>m.id).join()!==next.members.map(m=>m.id).join()) announce(prior,next);
    for (const m of next.members) { names.set(m.id,m.name); gone.delete(m.id); }
    if (net.web) {
      ready.clear();
      for (const id of room.ready) ready.add(id);
    }
    const members=new Set(ids());
    for(const id of witnesses) if(!members.has(id)) witnesses.delete(id);
    for(const id of titles.keys()) if(!members.has(id)) titles.delete(id);
    if(online && !net.web && (!prior || next.members.some(m=>!prior.members.some(p=>p.id===m.id)))) publishTitle();
    for (const id of chart.keys()) if (!members.has(id)) chart.delete(id);
    for (const id of [...ready,...peers.keys(),...loaded]) if (!members.has(id)) {
      ready.delete(id); peers.delete(id); loaded.delete(id); recv.delete(id); links.delete(id);
    }
    if (!room.shared && trip && prior && (prior.host!==room.host || prior.members.length!==room.members.length || prior.members.some(m=>!members.has(m.id)))) {
      lastSync=0;
      toast(prior.host!==room.host?'房主已变更，继续远征':'队伍人数变化');
      if (host()) {
        // 补位后清理被替换者的随身物品和交接记录，保留已放在绳上的气瓶。
        const keep=id=>trip.ids.includes(id);
        const tanks=book.tanks.filter(t=>t.owner===null || keep(t.owner));
        const moves=book.moves.filter(m=>keep(m.id)), receipts=book.receipts.filter(r=>keep(r.id));
        if (tanks.length!==book.tanks.length || moves.length!==book.moves.length || receipts.length!==book.receipts.length)
          book={rev:book.rev+1,tanks,moves,receipts};
        broadcast({type:'book',book});
        if (started) net.started?.();
      }
    }
    changed();
  }
  // 预览版也会暴露桥接方法，只有主进程明确声明支持时才调用房间接口。
  function unavailable() {
    status.roomsReady=false;
    if (!trip) { room=null; ready.clear(); }
    if (online) CoopUI.open();
  }
  async function roomCall(method,...args) {
    if (!roomsReady()) return;
    if (typeof net[method]!=='function') return unavailable();
    try { return await net[method](...args); }
    catch(e) {
      if (/no handler|EPIPE/i.test(e?.message||e)) return unavailable();
      throw e;
    }
  }
  async function connect(code) {
    if (!roomsReady() || room || leaving) return;
    ready.clear();
    let r;
    if (code===undefined) {
      const plan=choice(), {world,revision}=hostMap(plan);
      selected={...plan,revision};
      const meta=CoopUI.roomMeta();
      r=await roomCall('create',{...meta,world});
      if (r && r.capacity!==meta.capacity) {
        await roomCall('leave');
        throw Error('房间服务尚未支持人数上限，请更新后重试');
      }
      if (r && !r.plan?.locked) {
        await roomCall('leave');
        throw Error('房间服务尚未更新，无法锁定存档地图，请更新后重试');
      }
    } else {
      selected=null;
      r=await roomCall('join',code.trim(),CoopUI.nick());
    }
    if (!roomsReady()) return;
    setRoom(r); CoopUI.open();
  }
  function toggleReady() {
    if (!room || trip) return;
    if (net.web) return net.ready(!ready.has(room.me));
    if (ready.has(room.me)) ready.delete(room.me); else ready.add(room.me);
    broadcast({type:'ready',yes:ready.has(room.me)}); changed();
  }
  // 存档位只留在房主页面。队友仅接收种子、规则及出发时的测绘数据。
  let selected=null;
  function choice() {
    return selected || {slot:game.slot,seed:game.world.seed,difficulty:game.difficulty,
      setup:diveSetup(game.difficulty,game.diveSetup||SETTINGS)};
  }
  function selectMap(plan) {
    if (room || trip || reconnecting) return;
    selected=plan;
    changed();
  }
  function hostMap(plan) {
    const {slot,seed,difficulty,setup}=plan, current=slot===game.slot;
    const s=loadAllSlots()[slot];
    if (s?.seed!==seed || (current && game.world.seed!==seed)) throw Error('该存档已更换，请重新选择地图');
    if (current && slotRevision(s)!==openRevision) {
      saveFailed(null,true);
      throw Error(bi('其他页面已更改此存档，请先导出本页进度，再重新载入。','Save changed in another tab. Export this session and reload before hosting.'));
    }
    const gen=current?game.world.gen:s.gen||generateWorld(seed,WORLD_CODE()).gen;
    const map=CoopMap.pack(current?null:s);
    if (!gen || !map) throw Error('存档地图过大或不完整，未创建房间，原存档已保留');
    // 版本号只留在建房设备，接任的房主不负责写回这个存档。
    return {revision:slotRevision(s),world:{seed,difficulty,setup,gen,map,markers:$('coopMarkers').checked}};
  }
  // 凭证与本地存档位留在建房设备，接任房主和补位队员都不持有。
  // 分开存放，避免仍开着的旧版标签页把新房的凭证交给旧进程并误删。
  const receiptKey='coop.results.v3';
  const legacyReceipts=[['28','coop.results.v1'],['36','coop.results.v2']];
  function receipts(storage=receiptKey) {
    try { return JSON.parse(localStorage.getItem(storage)||'{}')||{}; } catch { return {}; }
  }
  function remember(e) {
    if (!selected || selected.keep===false || !net.web) return;
    const {seed,slot}=selected, list=receipts();
    list[e.key]={seed,slot,code:e.code};
    try { localStorage.setItem(receiptKey,JSON.stringify(list)); }
    catch { toast('无法保存领取凭证，请留在房间内直到测绘完成'); }
  }
  function checkResults() {
    if (trip || reloadingForSlots) return;
    for (const [key,item] of Object.entries(receipts())) net.result(key,item.code);
    for (const [version,storage] of legacyReceipts)
      net.legacyResults(version,Object.entries(receipts(storage)),e=>receiveResult(e,storage));
  }
  function receiveResult(e,storage=receiptKey) {
    if (trip || reloadingForSlots || !net.web) return;
    const list=receipts(storage), item=list[e.key];
    if (!item) return;
    try {
      if (e.map && e.seed===item.seed && CoopMap.settle(item,e.map))
        UI.showToast('远征测绘已保存到存档 0'+(item.slot+1),'',4500);
      delete list[e.key];
      localStorage.setItem(storage,JSON.stringify(list));
      if (storage===receiptKey) net.result(e.key,item.code,true);
      return true;
    } catch (err) { console.warn('远征结算失败',err); warnSave(); }
  }
  // 向所有在线玩家发组队邀请，冷却由服务器把关
  function invite() {
    if (net.web && room && !trip && !leaving) net.invite();
  }
  function launch() {
    if (!host() || trip || ids().length<2 || !ids().every(id=>ready.has(id))) return;
    const plan=room.plan;
    if (!plan?.locked) return CoopUI.error('本房间未锁定地图，请使用新版重新建房');
    if (net.web) return net.launch();
    net.meta({run:true});
    const {seed,gen,map,markers,setup}=plan;
    const config={run:crypto.randomUUID(),seed,difficulty:room.diff,ids:ids(),room:room.id,gen,map,markers,setup};
    broadcast({type:'launch',config}); depart(config);
  }
  function depart(config,ticket,reconnect) {
    if (trip || !room || !config || !Array.isArray(config.ids) || (!room.shared && config.ids.length>(room.capacity||4)) || !config.ids.includes(room.me) ||
        (!room.shared && !config.ids.includes(room.host)) || !Number.isInteger(config.seed) || !Object.hasOwn(DIFFICULTIES,config.difficulty) || typeof config.run!=='string') return;
    // 局域网每个节点都保留建房快照，即使房主在载入期间更换也以它为准。
    if (!net.web && room.plan?.locked) {
      const {seed,gen,map,markers,setup}=room.plan;
      config={...config,seed,gen,map,markers,setup,difficulty:room.diff};
    }
    const me=room.me;
    // 等下载名额期间仍可退队。不要提前留下票据，否则失败或取消后刷新又会被送进原房间。
    const current=()=>room?.me===me && !leaving && !trip && !reloadingForSlots;
    const cancel=async text=>{
      if (!current()) return;
      await leave();
      CoopUI.error(text);
    };
    // 房主记下出发时的存档位，远征中把全队地图写回这里
    const plan=choice();
    const owner=room.plan?.creator===room.me && selected && selected.keep!==false && config.gen && config.map && config.seed===plan.seed ? {slot:plan.slot,seed:plan.seed} : null;
    const travel=async to=>{
      if (!current()) return;
      const saved=flushSave();
      const ownerRevision=owner ? (owner.slot===game.slot ? openRevision : plan.revision) : undefined;
      if (owner && slotRevision(loadAllSlots()[owner.slot])!==ownerRevision)
        return cancel(bi('建房时选用的存档已变化，请重新载入后再建房。','The selected save changed. Reload before hosting again.'));
      if (saved===false && !await confirmUnsavedReload())
        return cancel(bi('已取消出发，可以回主菜单导出本页进度。','Departure cancelled. You can export progress from the main menu.'));
      if (!current()) return;
      try {
        sessionStorage.setItem(key,JSON.stringify({...config,ticket,reconnect,relayVersion:net.relayVersion,room:room.id,me,loadout:game.loadout,loadoutGrid:game.loadoutGrid,chat:CoopChat.dump(),owner,ownerRevision}));
      } catch {
        return cancel(bi('浏览器无法保存出发信息，请检查存储权限和剩余空间', 'Could not save the departure. Check browser storage permissions and free space.'));
      }
      reloadingForSlots=true;
      CoopVoice.close();
      CareerVault.reload(to);
    };
    if (!config.region) return travel();
    PalauDoor.enter().then(travel,e=>cancel(e.message));
  }
  // 好友房用的是洞穴的存档。在帕劳里想建房，回洞穴那边打开大厅
  const lobbyKey='cave.coop.lobby';
  async function toCave() {
    if (writeSave()===false && !await confirmUnsavedReload()) return;
    try { localStorage.removeItem(REGION_KEY); sessionStorage.setItem(lobbyKey,'1'); }
    catch { return CoopUI.error(bi('无法切换到洞穴，请检查浏览器存储权限','Could not switch to the cave. Check browser storage permissions.')); }
    reloadingForSlots=true;
    CareerVault.reload();
  }
  const notice=text=>{ try { sessionStorage.setItem(noticeKey,text); } catch {} };
  // 从洞穴那边的大厅来，却没能归队：带上原因回首页，不再往下载入帕劳。
  function goHome(text) { notice(text); CareerVault.reload(); return new Promise(()=>{}); }
  async function prepare() {
    if (!net) return;
    let asked=false;
    try {
      const raw=sessionStorage.getItem(key); sessionStorage.removeItem(key);
      let cfg=raw && JSON.parse(raw), error=sessionStorage.getItem(noticeKey);
      sessionStorage.removeItem(noticeKey);
      asked=!!cfg?.region;
      // 服务没开时网站把人送回首页，这里没有那张图，不能拿票据去占位。
      if (asked && !SEA) { cfg=null; error||=bi('帕劳暂时进不去，请稍后再试','Palau is unavailable right now. Please try again later'); }
      status={...await net.status(cfg),...(error?{error}:{})};
      if (!roomsReady()) return;
      net.onEvent(event);
      if (cfg && status.room) {
        delete cfg.ticket; delete cfg.reconnect;
        // 局域网接任时加入码中的地址会变，主进程生成的本机成员 ID 在同一房间内不变。
        if (cfg.me===status.room.me && (cfg.room===status.room.id || (!net.web && cfg.seed===status.room.plan?.seed))) {
          CoopChat.load(cfg.chat); delete cfg.chat;
          trip=cfg; room=status.room; game.coop=api;
          if (Array.isArray(cfg.loadout?.mixes)) cfg.loadout.mixes=cfg.loadout.mixes.map(coopMix);
          if (Array.isArray(cfg.loadoutGrid)) for (const it of cfg.loadoutGrid) if (it?.gas) it.gas=coopMix(it.gas);
          game.loadout=cfg.loadout; game.loadoutGrid=cfg.loadoutGrid; game.difficulty=cfg.difficulty;
        }
      }
      if (asked && !trip && SEA_EDITION==='web' && nextRegion()==='cave') return goHome(status.error||bi('没能进入共探，请回到大厅重试','Could not join the shared dive. Please try again from the lobby'));
    } catch(e) {
      if (asked && SEA_EDITION==='web' && nextRegion()==='cave') return goHome(e.message);
      if (!net.web) { status={}; return; }
      status={...await net.status(),error:e.message};
      net.onEvent(event);
    }
  }
  async function finishBoot() {
    if (!net) return;
    CoopUI.mount(api,status);
    if (!roomsReady()) return;
    CoopChat.mount(api);
    CoopVoice.mount(api,broadcast);
    CoopTeam.mount(api);
    // 网页版常驻在线：计入在线人数，接收全服邀请
    if (net.web) {
      CoopInvite.mount(api); net.presence();
      if (!trip && !SEA) { setTimeout(checkResults,800); setInterval(checkResults,8000); }      // 好友远征的测绘写进洞穴存档，在首页领
    }
    online=true;
    publishTitle();
    if (status.error) CoopUI.error(status.error);
    else if (!trip && net.web) CoopInvite.resume();
    if (!trip && !SEA) try { if (sessionStorage.getItem(lobbyKey)) { sessionStorage.removeItem(lobbyKey); CoopUI.open(); } } catch {}
    if (trip) {
      game.diffChosen=true;
      // 同一种子生成固定补给，首个操作前各端使用相同的初始账本。
      if (!book.rev) book.tanks = game.staged.filter(st=>st.supply).map(st=>({
        key:st.netKey, version:1, owner:null, np:st.np.toArray(), dir:st.dir.toArray(),
        bar:st.bar, L:st.L, gas:st.gas
      }));
      let current;
      try { current=await net.status(); } catch { return unavailable(); }
      if (current?.roomsReady!==true) return unavailable();
      if (current?.room) setRoom(current.room); else return disconnect('房间已关闭');
      terrain=fingerprint(game.world);
      CoopMap.baseline();
      loaded.add(room.me); changed();
      if (trip.shared) reloadWorld();
    }
    // 运动期间每 40 ms 采样一次。只在出发后使用高频时钟。
    setInterval(tick,trip && net.web?40:65);
  }
  function start() {
    if (started || !online || !trip) return;
    started=true; CoopUI.close(); Dock.enter(0,false);
    finishLoading();
    if (!trip.shared) {
      if (host()) net.started?.();
      else if (trip.refill) send(room.host,{type:'sync'});
      net.catchup?.();
    }
    CoopChat.sync();
    if (trip.region) toast(bi('全服共探 · 帕劳，地图自动保存，语音仅附近可听','Shared dive · Palau. The map saves itself; voice carries only to divers nearby'));
    else if (trip.shared) toast('全服共探 · 地图自动保存，语音仅附近可听');
    else toast(`合作远征 · 窄洞请排队，面对队友按 ${K('interact')} 交接装备`);
    CoopChat.system(IS_TOUCH ? '远征开始。点左侧「聊天」打字或开麦' : `远征开始。按 ${CoopChat.keyLabel} 打字或开麦，Esc 收起`);
  }
  async function leave() {
    if (leaving || !room) return;
    if (trip && started && !detached) {
      // 走之前把没交的测绘交给队友，房主写回存档
      survey(); flushSurvey();
      saveMap();
      broadcast({type:'pose',p:{...sample(),bye:true}});
    }
    leaving=true; CoopVoice.close();
    if (roomsReady()) {
      try { await roomCall('leave'); } catch { toast('离开房间失败，已在本地退出'); }
      if (!roomsReady()) { leaving=false; return; }
    }
    if (trip) { DiveProfile.save(); reloadingForSlots=true; CareerVault.reload(); return; }
    room=null; selected=null; ready.clear(); leaving=false; reconnecting=false; CoopChat.clear(); CoopUI.refresh();
  }
  function disconnect(reason) {
    if (leaving || detached) return;
    reconnecting=false;
    CoopVoice.close();
    if (trip && started) {
      detached=true; release(); peers.clear(); pending=null;
      room={...room,host:room.me,members:room.members.filter(m=>m.id===room.me)};
      toast(trip.region && reason?reason+'，可独自返程':trip.shared?'已离线 · 后续探索和放置不会保存，可独自返程':'连接中断 · 可在本地继续返程');
      CoopChat.system((reason||'连接中断')+'，可独自返程');
    } else if (trip) { leave(); }
    else { room=null; selected=null; ready.clear(); CoopChat.clear(); if (online) CoopUI.error(reason||'房间已关闭'); }
  }
  function sample() {
    const d=game.diver, dive=game.state==='diving';
    const kit=d.tanks.slice(1).map(t=>({key:t.netKey ||= room.me+':'+(++serial),gas:t.gas||'air',bar:t.bar,L:t.L}));
    return {state:game.state,p:d.pos.toArray(),f:d.forward(new THREE.Vector3()).toArray(),roll:d.roll||0,speed:d.speed||0,
      towTo:dive?d.tow?.id:null,towLead:!!d.tow?.lead,towActive:!!d.tow?.active,
      lampKind:dive?d.activeLightKind:'off',
      light:dive && d.activeLightKind!=='off'?clamp(flashlight.intensity/(d.activeLightKind==='dpv'?DPV_I:PRIMARY_I),0,1):0,dpv:dive && !!d.dpvHeld,stages:d.stages,kit,
      ccr:d.hasCCR, loopOn:d.ccrOn, leak:d.ccrOn && d.loop.leak,
      ...RemoteDivers.motion(d,cine),
      ack:acks(),
      seen:book.rev,space:dive?CoopTrade.capacity(d):undefined,breathing:d.supply.netKey,
      diluting:d.ccrOn?d.loop.offDil?.netKey:undefined,
      busy:!!(game.packOpen || game.corpseOpen || game.stagePickerOpen || game.paused || decoFF.on || pending),
      stop:0,est:0, // 兼容仍在检查这两个数值的旧客户端。
      n:++sent,at:now()};
  }
  // 把收到的每人最新姿态时间连同在本机停留的时长回传，对方据此算往返延迟，不依赖双方时钟一致
  function acks() {
    const out={}, time=now();
    for (const [id,r] of recv) if (time-r.t<3000) out[id]=[Math.round(r.at),Math.round(time-r.t)];
    // 帕劳：被我招惹的鲨鱼跟着姿态一起发，服务器和旧版客户端会原样略过
    const wild=SEA && SEA.tell(); if (wild) out['~sea']=wild;
    return out;
  }
  function validKit(k) {
    return k && typeof k.key==='string' && isGas(k.gas) && Number.isFinite(k.bar) && k.bar>=0 && k.bar<=500 && k.L===STAGE_L;
  }
  function acceptPose(from,p) {
    if (!p || !R.vector(p.p) || !R.vector(p.f) || !Array.isArray(p.kit) || p.kit.length>STAGE_MAX || !p.kit.every(validKit) ||
      ![p.n,p.roll,p.speed,p.light].every(Number.isFinite) || p.n<=(peers.get(from)?.n||0)) return;
    if (p.towTo===room.me && p.towLead && peers.get(from)?.towTo!==room.me && !game.diver.tow)
      UI.showToast('队友邀请拖带，面对面打开交接即可接受','',5000);
    const time=now();
    if (Number.isFinite(p.at)) recv.set(from,{at:p.at,t:time});
    const echo=p.ack && typeof p.ack==='object' ? p.ack[room.me] : null;
    if (SEA && p.ack) SEA.hear(from,p.ack['~sea']);
    if (Array.isArray(echo) && echo.length===2 && echo.every(Number.isFinite)) {
      const rtt=time-echo[0]-echo[1], link=links.get(from);
      if (rtt>=0 && rtt<20000) links.set(from,{rtt:link?link.rtt*.75+rtt*.25:rtt,at:time});
    }
    const velocity=CoopMotion.velocity(peers.get(from),p);
    peers.set(from,{...p,id:from,slot:trip.ids.indexOf(from),at:time,sentAt:p.at,
      velocity,rtt:links.get(from)?.rtt||0});
    if (p.state==='diving' && Array.isArray(p.mud)) DiverWash.receive(p);
  }
  function applyBook(next) {
    if (!next || !Number.isSafeInteger(next.rev) || next.rev<=book.rev || !Array.isArray(next.receipts) || !Array.isArray(next.tanks) ||
      !next.tanks.every(t=>validKit(t) && (t.owner!==null || (R.vector(t.np) && R.vector(t.dir)))) ||
      !Array.isArray(next.moves) || (!trip.shared && next.moves.length>4) || !next.moves.every(m=>m && (m.id===m.from || m.id===m.to) &&
        Number.isSafeInteger(m.rev) && m.rev<=next.rev && CoopTrade.valid(m.item))) return;
    const move=R.lastMove(next,room.me), previous=book.rev;
    book=next;
    if (move && move.rev>previous) CoopTrade.apply(move);
    const receipt=R.receipt(book,room.me), d=game.diver;
    if (pending && receipt?.seq===pending.seq) {
      if (receipt.error && pending.peer) CoopTrade.notify(receipt.error,true);
      else if (receipt.error) toast(receipt.error);
      else if (pending.kind==='put') {
        const idx=d.tanks.findIndex(t=>t.netKey===pending.key);
        let far='';
        if (idx>0) {
          if (d.detachTank(idx)) tankSwitchToast(d.tanks[d.active]);
          const st=book.tanks.find(t=>t.key===pending.key && t.owner===null && t.version===pending.version+1);
          if(st) { const np=new THREE.Vector3(...st.np); CareerDive.network(st.key,st.version,np,st.bar); far=CareerDive.cacheHint(np,st.bar); }
        }
        UI.toast('气瓶已系上引导绳'+far); audio.gear('tank-off');
      } else if(pending.kind==='take'){
        const st=book.tanks.find(t=>t.key===pending.key && t.owner===room.me && t.version===pending.version+1);
        if(st) CareerDive.take(st.key,pending.version,st.bar);
      }
      pending=null;
    }
    const byKey=new Map(book.tanks.map(t=>[t.key,t]));
    for (const st of [...game.staged]) {
      const t=byKey.get(st.netKey);
      if (t?.owner===room.me && !d.tanks.some(k=>k.netKey===t.key)) pickStaged(st,true);
      else if (!t || t.owner!==null || t.version!==st.version) {
        worldGroup.remove(st.mesh,st.tether); game.staged.splice(game.staged.indexOf(st),1);
      }
    }
    const stagedKeys=new Set(game.staged.map(s=>s.netKey));
    for (const t of book.tanks) if (t.owner===null && !stagedKeys.has(t.key)) {
      const np=new THREE.Vector3(...t.np), st=addStaged(np,t.bar,t.L,new THREE.Vector3(...t.dir),t.gas);
      Object.assign(st,{netKey:t.key,version:t.version,line:LineIndex.nearest(np,.1,new THREE.Vector3())?.seg.line});
    }
    if (game.packOpen) renderDivePack();
  }
  function decide(id,op,p) {
    if (!host()) return;
    const peer=op?.peer===room.me ? sample() : peers.get(op?.peer);
    const next=R.decide(book,id,op,p,now(),STAGE_MAX,a=>{
      const np=new THREE.Vector3(...a);
      return !!LineIndex.nearest(np,.12,new THREE.Vector3()) && stageClear(np,stageCenter(np));
    },{peer,clear:CoopTrade.clear,valid:CoopTrade.valid,fits:CoopTrade.fits});
    applyBook(next); broadcast({type:'book',book});
  }
  function request(kind,tank,hook) {
    if (trip.shared && detached) return toast('已离线，无法更改常驻地图的气瓶');
    if (reconnecting) return toast('正在重连，请稍后再操作气瓶');
    if (pending) return toast('正在确认上一次装备操作');
    sample();
    const key=tank.netKey;
    pending={kind,key,version:book.tanks.find(t=>t.key===key)?.version||0,seq:++seq,np:hook?.np.toArray(),dir:hook?.dir.toArray()};
    submit();
  }
  function exchange(kind,peer,key) {
    if (pending || !started || detached || reconnecting || !CoopTrade.target(peer) || !['give','grab'].includes(kind)) return;
    pending={kind,peer,key,version:book.tanks.find(t=>t.key===key)?.version||0,seq:++seq};
    submit();
  }
  function submit() {
    const p=sample();
    if (pending.peer) {
      p.busy=game.paused || game.packOpen || !!game.corpseOpen || game.stagePickerOpen || decoFF.on;
      if (pending.kind==='give') p.offer=CoopTrade.offer(game.diver,pending.key);
    }
    if (host()) decide(room.me,pending,p); else send(trip.shared?'*':room.host,{type:'request',op:pending,p});
  }
  function lineUpdate(line) {
    if (!trip || !started) return;
    // 系上起点后原地收线不算布线，不向常驻存档写入孤立的绳结。
    if (trip.shared && line.pts.length<2) return;
    line.netId ||= (line.color||0)*NET_COLOR_STEP + ++serial;
    if (reconnecting) return;
    const index=line.published||0, pts=line.pts.slice(index).map(p=>p.toArray());
    for (let i=0;i<pts.length;i+=64) broadcast({type:'rope',id:line.netId,index:index+i,pts:pts.slice(i,i+64)});
    line.published=line.pts.length;
  }
  // 谁布的绳和荧光棒都能收，包括建房存档带来的旧绳。先通知队友和服务器，再从本机移除。
  const cutKeys=new Set(), takenGlows=new Set();
  const lineKey=l=>l.netKey || (l.netId?room.me+':'+l.netId:'');
  function cutBlock(line) {
    if (!trip || detached) return '';
    if (reconnecting) return '网络中断，重新连接后再收';
    if (picking) return bi('正在确认收回','Confirming pickup');
    return line && now()-line.grew<8000 ? '队友正在布这条绳，稍后再收' : '';
  }
  // 全服共探在服务器确认后才增加背包数量。好友房和旧服务器沿用逐条通知。
  // 一个请求只带一件物品，未收到回执时沿用序号重发，避免收两次。
  let picking=null, pickupSeq=0;
  function collect(type,target,putAway) {
    if (!started || !trip?.shared || room?.pickupAck!==1 || detached) return false;
    const key=type==='unrope' ? lineKey(target) : target.id;
    if (!key || key.startsWith('own:')) return false;
    if (picking || reconnecting || leaving) return true;
    const msg={type,pickup:++pickupSeq,...(type==='unrope'?{key}:{id:key})};
    picking={key,msg,putAway,dive:game.dives,sent:now(),tries:1};
    // 刚入水或刚刚恢复帧率时，服务器可能还只知道上一处坐标。
    broadcast({type:'pose',p:sample()});
    broadcast(msg);
    return true;
  }
  function finishPickup(e) {
    if (!picking || picking.msg.pickup!==e.seq) return;
    const {key,msg,putAway,dive}=picking;
    picking=null;
    if (e.result==='far') return toast(bi('还没收回，请靠近后再试','Move closer and try again'));
    if (e.result!=='ok' && e.result!=='gone') return;
    if (msg.type==='unrope') heardCut(key,true);
    else if (msg.type==='unglow') heardTake(key);
    else heardUnsign(key);
    if (e.result==='gone') return toast(bi('已经被收走了','Already picked up'));
    if (game.state==='diving' && game.dives===dive && !game.diver.dead) putAway();
  }
  function cutLine(line) {
    const key=trip && started && !detached && lineKey(line);
    if (!key) return;
    cutKeys.add(key); lines.delete(key);
    broadcast({type:'unrope',id:line.netId,key});
    scheduleMapUpdate();
  }
  function heardCut(key,picked=false) {
    if (typeof key!=='string' || !/^(?:base|[a-f0-9]{12}):\d{1,12}$/.test(key)) return;
    cutKeys.add(key);
    const line=lines.get(key)||game.lines.find(l=>lineKey(l)===key), d=game.diver;
    lines.delete(key);
    if (!line) return;
    const laying=d.reel.laying && d.reel.line===line, held=d.onLine && d.lineInfo?.seg.line===line;
    if (laying) { d.reel.laying=false; d.reel.line=null; reelLineMesh.visible=false; }
    LineRetrieve.drop(line,false);
    rebuildSoon(); scheduleMapUpdate();
    if (laying) UI.toast('正在布的绳被队友收走了，请重新系线','warn',5000);
    else if (held && !picked) UI.toast('手中的引导绳被队友收走了','warn',5000);
  }
  function takeGlow(g) {
    if (!trip || !started || detached || !g.id) return;
    takenGlows.add(g.id);
    broadcast({type:'unglow',id:g.id});
  }
  function heardTake(id) {
    if (typeof id!=='string') return;
    takenGlows.add(id);
    const g=game.glowsticks.find(g=>g.id===id);
    if (g) removeGlow(g);
  }
  // 房主补发已有的引导绳，归队者补发自己断线期间的布线。分批发送以免堵住姿态消息。
  const sharedGlows=new Set();
  let glowSeq=0;
  function glow(p,f,color=0) {
    const id=room.me+':'+(color*NET_COLOR_STEP+ ++glowSeq);
    if (trip.shared) sharedGlows.add(id);
    broadcast({type:'glow',id,p:p.toArray(),f:f.toArray()});
    return id;
  }
  function receiveGlow(from,m) {
    if (!R.vector(m.p) || (m.f!=null && !R.vector(m.f))) return;
    const age=trip.shared?0:m.age??0;
    if (!Number.isFinite(age) || age<0 || age>=GLOW_LIFETIME) return;
    if (m.id!=null && (typeof m.id!=='string' || !/^[a-f0-9]{12}:\d{1,12}$/.test(m.id) ||
        (from!==room.host && !m.id.startsWith(from+':')) || (trip.shared?sharedGlows.has(m.id):game.glowsticks.some(g=>g.id===m.id)))) return;
    if (takenGlows.has(m.id)) return;
    if (trip.shared) sharedGlows.add(m.id);
    spawnGlow(new THREE.Vector3(...m.p), m.f ? new THREE.Vector3(...m.f) : null, Date.now()-age, m.id);
  }
  // 告示牌和荧光棒一样，谁都能收。编号带上作者，重发不会立出第二块。
  const takenSigns=new Set();
  let signSeq=0;
  const signPacket=s=>({type:'sign',id:s.id,p:s.pos.toArray(),f:s.facing.toArray(),wall:s.wall,text:s.text,by:s.by});
  function sign(s) {
    if (!trip || !started || detached) return null;
    const id=room.me+':'+(++signSeq), by=nameOf(room,room.me);
    if (trip.shared) broadcast({type:'pose',p:sample()});
    broadcast(signPacket({...s,id,by}));
    s.sent=!reconnecting;
    return {id,by};
  }
  function receiveSign(from,m) {
    const text=Signs.cleanText(m.text);
    if (!text || !R.vector(m.p) || !R.vector(m.f) || !(Math.hypot(...m.f)>.5) || typeof m.id!=='string' || !/^[a-f0-9]{12}:\d{1,12}$/.test(m.id) ||
        (from!==room.host && !m.id.startsWith(from+':')) || takenSigns.has(m.id)) return;
    const by=CoopChat.clean(names.get(m.id.split(':')[0])||m.by||'',16);
    Signs.add({id:m.id,pos:new THREE.Vector3(...m.p),facing:new THREE.Vector3(...m.f).normalize(),wall:m.wall===true,text,by,sent:true,mine:m.id.startsWith(room.me+':')});
    scheduleMapUpdate();
  }
  function takeSign(s) {
    if (!trip || !started || detached || !s.id) return;
    takenSigns.add(s.id);
    broadcast({type:'unsign',id:s.id});
    scheduleMapUpdate();
  }
  function heardUnsign(id) {
    if (typeof id!=='string') return;
    takenSigns.add(id);
    const s=Signs.list.find(s=>s.id===id);
    if (s) { Signs.remove(s); scheduleMapUpdate(); }
  }
  // 遗体回收的上报、拖带和送达，只发给全服共探的服务器。
  const body=m=>{ if (trip?.shared) broadcast({type:'body',...m}); };
  const catchups=new Map();
  function* replay(to,all) {
    function* chunks(line,id,author) {
      for (let index=0;index<line.pts.length;index+=64)
        yield {type:'rope',author,id,index,pts:line.pts.slice(index,index+64).map(p=>p.toArray())};
    }
    // 局域网没有服务器留存收回记录，由归队者和房主补发。
    if (!net.web) {
      for (const key of cutKeys) yield {type:'unrope',key};
      for (const id of takenGlows) yield {type:'unglow',id};
      for (const id of takenSigns) yield {type:'unsign',id};
    }
    for (const line of game.lines) if (line.netId) yield* chunks(line,line.netId);
    // 传递已燃时长，避免队友设备之间的时钟偏差。重发不重新点亮。
    for (const g of [...game.glowsticks]) {
      if (!g.id || (!all && !g.id.startsWith(room.me+':'))) continue;
      const age=Math.max(0,Date.now()-g.litAt);
      if (trip.shared || age<GLOW_LIFETIME) yield {type:'glow',id:g.id,p:g.pos.toArray(),age};
    }
    for (const s of [...Signs.list]) {
      if (s.id.startsWith('base:') || (!all && !s.id.startsWith(room.me+':'))) continue;
      s.sent=true;
      yield signPacket(s);
    }
    if (!all) return;
    for (const [key,line] of lines) {
      const [author,n]=key.split(':');
      if (author!==to) yield* chunks(line,Number(n),author);
    }
    if (!net.web) yield* CoopMap.shared();
  }
  function queueLines(to,all) { catchups.set(to,replay(to,all)); }
  let replayAt=0;
  function pumpReplay(time) {
    if (!catchups.size || time<replayAt) return;
    const [to,it]=catchups.entries().next().value;
    const {done,value}=it.next();
    catchups.delete(to);
    if (done || (to!=='*' && !ids().includes(to))) return;
    send(to,value); catchups.set(to,it);
    replayAt=time+(value.type==='survey'?500:65);
  }
  function appendLine(from,m) {
    if (!Number.isSafeInteger(m.id) || !Array.isArray(m.pts) || m.pts.length>64 || !m.pts.every(R.vector)) return;
    if (m.author && from===room.host && /^[a-f0-9]{12}$/.test(m.author)) from=m.author;
    if (from===room.me) return;
    const id=from+':'+m.id;
    if (cutKeys.has(id)) return;
    if (!lines.has(id) && m.index===0 && (trip.shared || lines.size<2048)) {
      const line={pts:[],exitAtStart:true,permanent:false,netKey:id,color:netColor(id,ROPE_COLORS)}; lines.set(id,line); game.lines.push(line);
    }
    const l=lines.get(id);
    if (!l || !Number.isSafeInteger(m.index) || m.index<0 || m.index>l.pts.length || m.index>8192 || m.index+m.pts.length<=l.pts.length) return;
    for (const pt of m.pts.slice(l.pts.length-m.index)) {
      l.pts.push(new THREE.Vector3(...pt));
      if (l.pts.length>1) LineIndex.addSeg(l,l.pts.length-2);
    }
    l.grew=now();
    rebuildSoon();
    scheduleMapUpdate();
  }
  let rebuildTimer=0, initialTanks=[], listed=null;
  function rebuildSoon() {
    if (!trip.shared) return rebuildLaidLines();
    if (!rebuildTimer) rebuildTimer=setTimeout(()=>{ rebuildTimer=0; rebuildLaidLines(); },150);
  }
  // 归队后对照服务器的完整清单，拿掉断线期间被别人收走的绳和荧光棒。自己布的由服务器单独通知。
  function reloadWorld() { listed=new Set(); net.catchup(terrain); }
  function reconcile() {
    if (!listed) return;
    for (const key of [...lines.keys()]) if (!listed.has(key)) heardCut(key);
    for (const g of [...game.glowsticks]) if (g.id && !g.id.startsWith(room.me+':') && !listed.has(g.id)) heardTake(g.id);
    listed=null;
  }
  function worldUpdate(e) {
    const m=e.map;
    if (m) {
      if (m.cells || m.trails) heardSurvey(e.from,m);
      for (const [key,pts,offset=0] of m.ropes||[]) {
        const [from,id]=key.split(':');
        listed?.add(key);
        for (let i=0;i<pts.length;i+=64) appendLine(from,{id:Number(id),index:offset+i,pts:pts.slice(i,i+64)});
      }
      for (const key of m.unrope||[]) heardCut(key);
      for (const g of m.glows||[]) { listed?.add(g.id); receiveGlow(g.id.split(':')[0],g); }
      for (const id of m.unglow||[]) heardTake(id);
      if (Array.isArray(m.allSigns)) {
        const now=new Set(m.allSigns.map(s=>s?.id));
        for (const s of [...Signs.list]) if (s.sent!==false && !now.has(s.id)) Signs.remove(s);
      }
      for (const s of [...m.allSigns||[],...m.signs||[]]) if (typeof s?.id==='string') receiveSign(s.id.split(':')[0],s);
      for (const id of m.unsign||[]) heardUnsign(id);
      Rescue.heard(m);
    }
    if (e.clearOwner) book.tanks=book.tanks.filter(t=>t.owner!==e.clearOwner);
    if (e.reset) initialTanks=[];
    if (e.tanks) initialTanks.push(...e.tanks);
    if (e.book) {
      let tanks=e.done?initialTanks:book.tanks;
      if (e.tank) tanks=[...tanks.filter(t=>t.key!==e.tank.key),e.tank];
      applyBook({...e.book,tanks});
      if (e.done) initialTanks=[];
    }
    if (e.done) {
      reconcile();
      if (rebuildTimer) { clearTimeout(rebuildTimer); rebuildTimer=0; rebuildLaidLines(); }
      start();
    }
  }
  function event(e) {
    if (!roomsReady() || leaving || detached) return;
    if (e.type==='reconnecting') {
      reconnecting=true; chartOn=false; chart.clear(); CoopVoice.sync(); release(); changed();
      return;
    }
    if (e.type==='reconnected') {
      reconnecting=false; lastSync=0;
      setRoom(e.room);
      if (trip?.shared && terrain) reloadWorld();
      if (started) {
        if (!trip.shared) net.catchup?.();
        if (host()) net.started?.();
        else if (!trip.shared) send(room.host,{type:'sync'});
        for (const line of game.lines) if (line.netId) line.published=line.pts.length;
        if (net.web) queueLines('*',false);
        else for (const id of ids()) if (id!==room.me) queueLines(id,false);
        packetAt=0;
      }
      CoopChat.system('已重新连接到房间');
      return;
    }
    if (e.type==='chart' && trip?.shared && trip.run===e.run && chartOn) {
      chart.clear();
      const at=now();
      for (const [id,x,y,z] of e.points) {
        if (id!==room.me && names.has(id) && [x,y,z].every(Number.isSafeInteger))
          chart.set(id,{p:[x/10,y/10,z/10],at});
      }
      if (game.mapOpen) UI.drawMap(game);
      else if (Dock.computer) {
        if (!$('planPage').classList.contains('hidden')) HoloMap.resize();
        else DivePlanner.redraw();
      }
      return;
    }
    if (e.type==='world' && trip?.shared && trip.run===e.run) return worldUpdate(e);
    if (e.type==='pickupAck' && trip?.shared && trip.run===e.run) return finishPickup(e);
    if (e.type==='surveyAck' && trip?.run===e.run) {
      if (outbox[0]?.seq===e.seq) outbox.shift();
      return;
    }
    if (e.type==='receipt') return remember(e);
    if (e.type==='result') return receiveResult(e);
    if (e.type==='catchup' && started && trip.run===e.run) {
      heardSurvey(null,e.map);
      for (const [key] of e.map.cut||[]) heardCut(key);
      for (const id of e.map.taken||[]) heardTake(id);
      for (const [id] of e.map.unposted||[]) heardUnsign(id);
      for (const [id,a] of e.map.signs||[]) receiveSign(id.split(':')[0],{id,p:a.slice(0,3),f:a.slice(3,6),wall:!!a[6],text:a[7]});
      for (const [key,pts] of e.map.ropes) {
        const [from,id]=key.split(':');
        for (let index=0;index<pts.length;index+=64) appendLine(from,{id:Number(id),index,pts:pts.slice(index,index+64)});
      }
      return;
    }
    if (e.type==='lobby') return CoopUI.lobby(e);
    if (e.type==='invite') return CoopInvite.receive(e);
    if (e.type==='invited') return CoopUI.invited(e);
    if (e.type==='closed') return disconnect(e.reason);
    if (e.type==='error') return CoopUI.error(e.message);
    if (e.type==='room') return setRoom(e.room);
    if (e.type==='chat') return webLine(e.msg);
    if (e.type==='chatlog') return Array.isArray(e.list) && e.list.slice(-40).forEach(webLine);
    if (net.web && e.type==='launch') return depart(e.config,e.ticket,e.reconnect);
    if (!room || e.type!=='packet' || !e.data || e.from===room.me || !room.members.some(m=>m.id===e.from)) return;
    const {from,data:m}=e, owner=from===room.host;
    if (m.v!==protocol) return;
    if(!net.web && m.type==='witness'){witnesses.add(from);changed();return;}
    if(!net.web && m.type==='title'){if(typeof m.title==='string'){titles.set(from,m.title);changed();}return;}
    if (m.type==='voice') {
      if (!online || reconnecting || m.run!==(trip?.run||'')) return;
      return CoopVoice.receive(from,m);
    }
    if (m.type==='chat' && typeof m.text==='string') return CoopChat.hear(from,nameOf(room,from),m);
    if (m.type==='chatlog' && owner && !net.web && Array.isArray(m.list)) {
      for (const l of m.list.slice(-20)) if (l && typeof l.id==='string' && room.members.some(x=>x.id===l.from)) CoopChat.add({...l,sys:false,at:Date.now()});
      return;
    }
    if (!trip) {
      if (owner && m.type==='launch') depart(m.config);
      if (owner && m.type==='busy') { leave().then(()=>CoopUI.error('远征已开始，请等待下一局')); }
      if (m.type==='ready') { if (m.yes) ready.add(from); else ready.delete(from); changed(); }
      return;
    }
    if (m.type==='ready' && host()) {
      // 局域网补位沿用房间内锁定的地图，只向新队员发送本次远征的编号与座位。
      if (!net.web && trip.ids.includes(from)) {
        const {run,seed,difficulty,ids}=trip;
        send(from,{type:'launch',config:{run,seed,difficulty,ids,refill:started}});
      }
      else send(from,{type:'busy'});
      return;
    }
    if (m.run!==trip.run || (!trip.shared && !ids().includes(from))) return;
    if (m.type==='loaded' || (owner && m.type==='go')) {
      // 载入较快的一端会重发 loaded；只在本端地图就绪后确认。
      if (!terrain) return;
      if (m.terrain!==terrain) {
        loaded.delete(from);
        if (!started) CoopUI.error('队伍的洞穴地图不一致，请全员退出并更新到同一版本后重试。');
        return;
      }
      if (m.type==='go') return start();
      if (!loaded.has(from)) { loaded.add(from); changed(); }
      if (started && host()) send(from,{type:'go',terrain});
      return;
    }
    if (!online) return;
    if (!started) return;
    switch(m.type) {
      case 'sync': if (host()) { send(from,{type:'book',book}); queueLines(from,true); } break;
      case 'pose': acceptPose(from,CoopMotion.unpack(m.p)); break;
      case 'request': if (host()) { acceptPose(from,m.p); decide(from,m.op,peers.get(from)); } break;
      case 'book': if (owner) applyBook(m.book); break;
      case 'rope': appendLine(from,m); break;
      case 'unrope': heardCut(m.key ?? from+':'+m.id); break;
      case 'unglow': heardTake(m.id); break;
      case 'glow': receiveGlow(from,m); break;
      case 'sign': receiveSign(from,m); break;
      case 'unsign': heardUnsign(m.id); break;
      case 'survey': heardSurvey(from,m); break;
    }
  }
  function release() {
    if (trip && decoFF.on) stopDecoSkip(game.diver,'已停止减压快进');
  }
  let lastPanel=0;
  function tick() {
    if (!roomsReady() || !room || leaving) return;
    const time=now();
    if (started) CoopTrade.refresh();
    if (reconnecting) {
      if (started) CoopUI.hud(false);
      return;
    }
    if (!trip) {
      if (!net.web && time-lastSync>650) { lastSync=time; broadcast({type:'ready',yes:ready.has(room.me)}); }
      return;
    }
    if (!started) {
      if (trip.shared) return;
      if (time-lastSync>400) {
        lastSync=time; broadcast({type:'loaded',terrain});
        if (host() && ids().every(id=>loaded.has(id))) { broadcast({type:'go',terrain}); start(); }
      }
      return;
    }
    const p=sample();
    if (p.state==='diving' && !game.paused) {
      const flow=siltFlowCtx();
      p.flow=[...flow.v.toArray(),flow.kick,flow.dpv,flow.tight].map(v=>Math.round(v*100)/100);
    }
    const mud=DiverWash.flush();
    if (mud.length && p.state==='diving') p.mud=mud;
    peers.set(room.me,p); broadcast({type:'pose',p});
    if (trip.shared && !detached) {
      if (picking && time-picking.sent>2000) {
        if (picking.tries>=4) {
          picking=null;
          toast(bi('未收到收回确认，请稍后重试','Pickup unconfirmed. Try again later.'));
        } else {
          picking.sent=time; picking.tries++;
          broadcast(picking.msg);
        }
      }
      const on=UI.showPlayers && (game.mapOpen || Dock.computer);
      if (on!==chartOn) {
        chartOn=on;
        if (!on) chart.clear();
        broadcast({type:'chart',on});
      }
    }
    // 大块数据排在本帧的动作之后。
    pumpReplay(time);
    if (time-surveyAt>=2000) {
      surveyAt=time;
      survey(false);
    }
    if (outbox.length && time-packetAt>=(awaiting===outbox[0]?3000:500)) {
      packetAt=time;
      // 连接刚断时发出的测绘可能没到服务器。收到确认才移出队列，重发按序号去重。
      awaiting=outbox[0];
      broadcast(awaiting);
      if (!net.web) outbox.shift();
    }
    if (time-lastSync>1000) {
      lastSync=time;
      if (pending) submit();
      if (host() && book.rev) {
        // 下一潜配装生成新瓶号。只清理已经归岸的随身瓶，保留绳上的存瓶。
        const tanks=book.tanks.filter(t=>{
          if (t.owner===null) return true;
          const p=peers.get(t.owner);
          return !p || p.seen<book.rev || (p.state!=='shore' && p.state!=='entering');
        });
        if (tanks.length!==book.tanks.length) applyBook({...book,tanks,rev:book.rev+1});
        broadcast({type:'book',book});
      }
    }
    if (time-lastPanel>=110) {
      lastPanel=time;
      CoopUI.hud(detached);
      CoopTeam.update();
    }
  }
  function render(dt) {
    if (!started) return;
    RemoteDivers.advance(game.diver,dt);
    const time=now(), list=[];
    // 短时网络抖动只延缓显示更新，不放宽气瓶交易的时效。
    for (const [id,p] of peers) if (id!==room.me && RemoteDivers.visibleState(p.state) && time-p.at<2000) list.push(p);
    if (trip.shared) {
      const pos=game.diver.pos;
      const d=p=>(p.p[0]-pos.x)**2+(p.p[1]-pos.y)**2+(p.p[2]-pos.z)**2;
      list.sort((a,b)=>d(a)-d(b));
      if (list.length>8) list.length=8;
    }
    RemoteDivers.update(dt,list);
    NamePlates.update(dt,list.map(p=>({pos:RemoteDivers.at(p.id),name:names.get(p.id)||nameOf(room,p.id),title:titleOf(p.id),color:SEATS[p.slot%4],lamp:p.light>0})).filter(o=>o.pos));
  }
  const outbox=[], notices=new Map();
  let surveyAt=0, packetAt=0, mapTimer=0, warned=false, surveySeq=0, awaiting=null;
  function warnSave() {
    if (warned) return;
    warned=true;
    UI.showToast('远征进度未能写回，请检查原存档和本机存储空间','bad',8000);
  }
  function saveMap() {
    if (!trip?.owner || !started) return false;
    if (CoopMap.save(trip.owner)) return true;
    warnSave(); return false;
  }
  function scheduleMapUpdate() {
    if (!mapTimer) mapTimer=setTimeout(()=>{
      mapTimer=0;
      CoopMap.refreshMaps();
      saveMap();
    },300);
  }
  function survey(finish=true) {
    if (!trip || !started || detached) return;
    let m;
    do {
      m=CoopMap.collect(finish);
      if (m) outbox.push({type:'survey',seq:++surveySeq,...m});
    } while (m?.more);
    if (m && trip.owner) saveMap();
  }
  function flushSurvey() {
    if (reconnecting || detached) return;
    for (const m of outbox) broadcast(m);
    if (!net.web) outbox.length=0;
  }
  addEventListener('pagehide',()=>{ if (started && !leaving) { survey(); flushSurvey(); } });
  function heardSurvey(from,m) {
    const got=CoopMap.merge(m);
    if (!got) return;
    scheduleMapUpdate();
    // 同一名队友连续开图时只提示一次，有新地点仍立即通知。
    if (!from || (!got.places && now()-(notices.get(from)??-Infinity)<60000)) return;
    notices.set(from,now());
    CoopChat.system(nameOf(room,from)+' 的测绘并入了地图'+(got.places?'，新增 '+got.places+' 处地点':''));
  }
  function webLine(msg) {
    if (!msg || !Number.isSafeInteger(msg.id) || typeof msg.from!=='string') return;
    CoopChat.add({id:'r'+msg.id,from:msg.from,name:msg.name,text:msg.text,at:msg.at});
  }
  // 网页走服务器转发并保存最近记录；局域网本地先显示，再发给每位队员。
  // 局域网消息号从当前毫秒起算，出发刷新后不会和带过来的旧消息撞号。
  let chatSerial=Date.now();
  function chat(text) {
    if (!roomsReady() || !room || leaving || detached || reconnecting) return false;
    if (net.web) return net.chat(text);
    const id=++chatSerial;
    CoopChat.add({id:room.me+':'+id,from:room.me,name:nameOf(room,room.me),text,at:Date.now()});
    for (const m of room.members) send(m.id,{type:'chat',id,text});
    return true;
  }
  let browsing=false;
  function browse(on) {
    on=!!on && roomsReady() && typeof net.browse==='function';
    if (on===browsing) return;
    browsing=on;
    try { net.browse(on)?.catch?.(e=>CoopUI.lobby({type:'lobby',rooms:[],error:e?.message||'无法搜索房间'})); } catch {}
  }
  const palau=()=>net?.web ? PalauDoor.state().catch(()=>null) : Promise.resolve(null);
  const api={palau,toCave,decorated,titleOf,honours,publishTitle,prepare,finishBoot,choice,selectMap,connect,leave,toggleReady,launch,invite,request,exchange,render,lineUpdate,cutLine,cutBlock,takeGlow,sign,takeSign,body,release,chat,browse,survey,saveMap,
    get owner(){return trip?.owner||null;},get web(){return !!net.web;},
    get browsing(){return browsing;},
    get reconnecting(){return reconnecting;},
    get latency(){return net.latency||0;},
    glow,collect,
    nameOf:id=>names.get(id)||nameOf(room,id),get links(){return links;},get gone(){return gone;},
    get room(){return room;},get trip(){return trip;},get ready(){return ready;},get loaded(){return loaded;},
    get started(){return started;},get waiting(){return !!trip && !started;},get detached(){return detached;},
    get pending(){return pending;},get peers(){return peers;},get chart(){return chart;},get book(){return book;}};
  return api;
})();
