// 水下交接：发送方只提交物品标识，双方收到同一版房主账本后才改背包。
const CoopTrade=(()=>{
  const origin=new THREE.Vector3(), ray=new THREE.Vector3();
  const types=['bat','glow','reel','dpv'];
  let modal, selected, signature='', message='', noticeUntil=0;
  function clear(a,b) {
    origin.fromArray(a); ray.fromArray(b).sub(origin);
    const r=ray.length();
    return traceField(origin,ray.normalize(),r)>=r;
  }
  function target(only) {
    if (!game.coop?.started || Coop.detached || game.state!=='diving' || game.paused || game.mapOpen || game.packOpen || game.corpseOpen || game.stagePickerOpen) return;
    const d=game.diver, now=performance.now();
    const me={state:'diving',at:now,p:d.pos.toArray(),f:d.forward(ray).toArray()};
    let best,score=-Infinity;
    for (const [id,p] of Coop.peers) {
      if (id===Coop.room.me || (only && only!==id) || !CoopRules.facing(me,p,now,clear)) continue;
      const v=ray.fromArray(p.p).sub(d.pos), distance=v.length();
      const s=v.normalize().dot(origin.fromArray(me.f))-.08*distance;
      if (s>score) { best=p; score=s; }
    }
    return best;
  }
  function capacity(d) {
    // 先排大件再排小件，4×4 网格里 2×2、1×1 可无缝紧排。侧挂瓶不占格。
    return {free:PACK_CAP-d.inv.reduce((n,it)=>n+it.w*it.h,0),dpv:d.hasDpv,ccr:d.hasCCR,
      reel:d.inv.filter(it=>it.type==='reel').length*REEL_UNIT-d.reel.left};
  }
  function fits(p,item) {
    const c=p.space;
    if (!c || !Number.isInteger(c.free) || c.free<0 || c.free>PACK_CAP) return false;
    if ((item.type==='dpv' || item.type==='ccr') && c[item.type]) return false;
    return c.free>=PACK_ITEMS[item.type].cost || (item.type==='reel' && c.reel>=item.amount);
  }
  const keyOf=it=>it.tankRef ? it.tankRef.netKey : 'gear:'+it.id;
  function offer(d,key) {
    const it=d.inv.find(i=>keyOf(i)===key);
    if (it?.type==='dpv' && (d.dpvFault || d.tow)) return;
    if (!it || !types.includes(it.type) || (it.type==='reel' && d.reel.laying)) return;
    const amount=it.type==='dpv'?d.dpvBat:it.type==='glow'?it.sticks:it.type==='reel'?d.reelMeters(it):1;
    return {key,type:it.type,amount,...(it.type==='dpv' && d.dpvStrikes ? {dented:true} : {})};
  }
  function valid(item) {
    if (!item || typeof item.key!=='string' || item.key.length>96) return false;
    if (item.type==='tank') return isGas(item.gas) && item.L===STAGE_L && Number.isFinite(item.bar) && item.bar>=0 && item.bar<=500;
    const n=item.amount;
    if (!types.includes(item.type) || !/^gear:\d+$/.test(item.key) || !Number.isFinite(n)) return false;
    if (item.type==='reel') return n>0 && n<=REEL_UNIT;
    if (item.type==='glow') return Number.isInteger(n) && n>=1 && n<=GLOW_PACK;
    return item.type==='dpv' ? n>=0 && n<=100 : n===1;
  }
  function giveUp(d,item) {
    if (item.type==='tank') {
      const i=d.tanks.findIndex(t=>t.netKey===item.key);
      if (i>0 && d.detachTank(i)) tankSwitchToast(d.tanks[d.active]);
      return;
    }
    const idx=d.inv.findIndex(it=>keyOf(it)===item.key && it.type===item.type);
    if (idx<0 || item.type==='ccr') return;
    d.inv.splice(idx,1);
    switch (item.type) {
      case 'bat': d.spareBat--; break;
      case 'glow': d.glows-=item.amount; break;
      case 'reel': d.reel.left=Math.max(0,d.reel.left-item.amount); d.syncReelInv(); break;
      case 'dpv':
        d.hasDpv=d.dpvHeld=d.dpvOn=d.dpvAutoStowed=false;
        d.dpvThrust=d.dpvBat=0; break;
    }
  }
  function receive(d,item) {
    if (item.type==='ccr') return;
    if (item.type==='tank') {
      const t={netKey:item.key,gas:item.gas,L:item.L,bar:item.bar};
      d.wear(t);
      if (d.outOfGas && t.bar>3 && gasSuits(t.gas,d.depth)) d.switchToTank(d.tanks.length-1);
      return;
    }
    const type=item.type;
    if (type==='reel' && capacity(d).reel>=item.amount) { d.reel.left+=item.amount; return; }
    const {w,h}=PACK_ITEMS[type];
    let slot=PackGrid.findSlot(d.inv,w,h);
    if (!slot) {
      const trial=PackGrid.makeItem(type,0,0);
      if (PackGrid.compact([...d.inv,trial])) slot=trial;
    }
    const it=PackGrid.makeItem(type,slot?.x,slot?.y);
    d.inv.push(it);
    switch (type) {
      case 'bat': d.spareBat++; break;
      case 'glow': it.sticks=item.amount; d.glows+=it.sticks; break;
      case 'reel': d.reel.left+=item.amount; d.syncReelInv(); break;
      case 'dpv':
        d.dpvFault=''; d.dpvStrikes=item.dented?1:0; d.dpvSnag=0;
        d.hasDpv=true; d.dpvBat=item.amount;
        d.dpvOn=d.dpvHeld=d.dpvBatWarned=d.dpvAutoStowed=d.dpvAutoStowNotified=false; break;
    }
  }
  function describe(item) {
    const type=item.type==='tank'?tankItemOf(item.gas):item.type;
    const extra=item.type==='tank'?`${GASES[item.gas].custom?GASES[item.gas].mix+' · ':''}${Math.round(item.bar)} bar`:type==='glow'?`${item.amount} 支`:
      type==='reel'?`${+item.amount.toFixed(1)} m`:type==='dpv'?`${Math.round(item.amount)}%${item.dented?" · 受损":""}`:'';
    return PACK_ITEMS[type].name+(extra?' · '+extra:'');
  }
  function notify(text,warn=false) {
    message=text; noticeUntil=performance.now()+3200;
    if (modal?.open) $('tradeNotice').textContent=text;
    else UI.toast(text,warn?'warn':'',3200);
  }
  function apply(move) {
    const mine=move.from===Coop.room.me, d=game.diver;
    if (mine) giveUp(d,move.item); else receive(d,move.item);
    d.planTimer=hudTimer=0;
    if (game.stagePickerOpen) closeStagePicker();
    audio.gear('place');
    notify((mine?(move.grab?'队友抢走了':'已送出'):(move.grab?'已抢到':'收到队友送来的'))+describe(move.item),mine && move.grab);
  }
  const powered=d=>d.hasDpv && d.dpvBat>0 && !d.dpvFault;
  function releaseTow() {
    game.diver.tow=null;
    UI.toast('拖带已解除');
  }
  function invited(p) {
    return p.towTo===Coop.room.me && p.towLead && !p.towActive;
  }
  function attach() {
    const d=game.diver,p=target(selected);
    if (!p || d.tow || Coop.pending || p.busy || d.onLine) return;
    const lead=!invited(p);
    if (lead && (!powered(d) || p.towTo)) return;
    if (lead) d.dpvOn=true;
    d.tow={id:selected,lead,active:false,until:performance.now()+15000};
    modal.close();
    UI.toast(lead?'已邀请拖带，保持面对面等待接受':'已接受拖带，按交互键松开');
  }
  // 双方都在快照中点名对方才牵引。只对本地速度施力，仍由正常碰撞求解位置。
  function pull(dt) {
    const d=game.diver,t=d.tow,p=Coop.peers.get(t.id),now=performance.now();
    if (!Coop.started || Coop.detached || p?.state!=='diving' || d.dead || d.onLine ||
        (t.lead && (!powered(d) || !d.dpvOn)) || (!t.active && now>t.until)) return releaseTow();
    // 短暂停顿时保留已发出的邀请或连接，但不沿旧坐标牵引，也不凭它确认拖带。
    // 恢复后仍须重新检查岩壁、距离和双方意愿。交接物品的时限保持不变。
    if (!CoopRules.fresh(p,now)) {
      if (now-p.at<1500) return;
      return releaseTow();
    }
    if (!clear(d.pos.toArray(),p.p)) return releaseTow();
    const delta=ray.fromArray(p.p).sub(d.pos),dist=delta.length();
    if (dist>(t.active?5:2.5)) return releaseTow();
    if (p.towTo!==Coop.room.me || !!p.towLead===t.lead) {
      if (t.active || p.towTo) releaseTow();
      return;
    }
    if (!t.active) {
      t.active=true;
      UI.toast(t.lead?'拖带中 · 动力消耗增加 40%':'跟随中 · 可自主调整方向');
    }
    if (t.lead || !p.jet || !p.dpv || dist<2.35) return;
    delta.normalize();
    const desired=Math.min(2.9,(dist-2.35)*4);
    d.vel.addScaledVector(delta,clamp((desired-d.vel.dot(delta))*7,0,10)*dt);
  }
  function open(peer) {
    if (!modal) {
      modal=document.createElement('dialog'); modal.id='teamTrade'; modal.setAttribute('aria-labelledby','tradeTitle');
      modal.innerHTML=`<header><div><small>好友远征　/　装备交接</small><h2 id="tradeTitle"></h2></div><button id="tradeClose" autofocus>收起 ×</button></header>
        <button class="sm" id="teamTow" hidden>邀请拖带</button>
        <div class="tradeCols"><section><h3>我的背包 · 送给队友</h3><div id="tradeOwn"></div></section>
        <section><h3>队友的侧挂瓶 · 可抢取</h3><div id="tradeKit"></div><p>主背瓶和 CCR 主机固定在身上。取走供气中的侧挂瓶可能让队友断气。</p></section></div>
        <footer id="tradeNotice" role="status"></footer>`;
      document.body.append(modal);
      $('teamTow').onclick=attach;
      $('tradeClose').onclick=()=>modal.close();
      modal.addEventListener('keydown',e=>{
        e.stopPropagation();
        if (Keys.is(e,'interact') && !e.repeat) { e.preventDefault(); modal.close(); }
      });
      modal.onclose=()=>{
        selected=null; signature=''; game.keys={};
        if (game.state==='diving' && !game.paused) lockPointer();
        updateClickHint();
      };
    }
    selected=peer.id; game.keys={}; if (IS_TOUCH) resetTouch();
    Coop.release(); modal.showModal();
    if (document.pointerLockElement) document.exitPointerLock();
    updateClickHint(); refresh();
  }
  function refresh() {
    if (!modal?.open) return;
    const peer=target(selected);
    if (!peer) { modal.close(); UI.toast('交接结束 · 靠近并面向同伴再试','warn'); return; }
    const d=game.diver, name=Coop.room.members.find(m=>m.id===selected)?.name||'队友';
    const tow=$('teamTow');
    tow.hidden=!!d.tow || (!invited(peer) && (!powered(d) || !!peer.towTo));
    tow.disabled=!!Coop.pending || peer.busy || d.onLine;
    tow.textContent=invited(peer)?'接受拖带 · 由队友牵引':'邀请拖带 · 用我的推进器牵引';
    $('tradeTitle').textContent=name+' · '+d.pos.distanceTo(origin.fromArray(peer.p)).toFixed(1)+' m';
    $('tradeNotice').textContent=Coop.pending?'正在确认交接…':performance.now()<noticeUntil?message:'保持面对面 · 交接时游戏不会暂停';
    const own=[...d.inv,...d.worn].filter(it=>it.type!=='ccr').map(it=>{
      const key=keyOf(it), t=it.tankRef;
      if (t) return {key,type:'tank',bar:t.bar,gas:t.gas,active:d.feeding(t)};
      return offer(d,key) || {type:it.type,key,amount:d.reelMeters(it),blocked:true};
    });
    const kit=peer.kit.map(t=>({...t,type:'tank',active:t.key===peer.breathing || t.key===peer.diluting}));
    const sig=JSON.stringify([!!Coop.pending,...own.concat(kit).map(i=>[i.key,i.type,i.gas,i.blocked]),own.length]);
    const label=item=>describe(item)+(item.active?' · 供气中':'');
    function list(el,items,kind) {
      // 读数变化时保留原按钮，避免按下和松开之间重建节点导致点击丢失。
      if (sig===signature) {
        items.forEach((item,i)=>{
          const span=el.children[i].querySelector('.tradeLabel'), text=label(item);
          if (span.textContent!==text) span.textContent=text;
        });
        return;
      }
      const grab=kind==='grab';
      const top=el.scrollTop;
      el.replaceChildren(...items.map(item=>{
        const b=document.createElement('button');
        const type=item.type==='tank'?tankItemOf(item.gas):item.type;
        b.dataset.type=type; b.disabled=!!Coop.pending || !item.key || !!item.blocked;
        b.innerHTML=packItemSVG(type)+`<span class="tradeLabel">${label(item)}</span><b>${item.blocked?'先收线':grab?'抢取':'送出'}</b>`;
        b.onclick=()=>{ if (target(selected) && !Coop.pending) Coop.exchange(kind,selected,item.key); refresh(); };
        return b;
      }));
      if (!items.length) el.textContent=grab?'没有可抢取的侧挂瓶':'背包为空';
      el.scrollTop=top;
    }
    list($('tradeOwn'),own,'give'); list($('tradeKit'),kit,'grab');
    signature=sig;
  }
  return {pull,releaseTow,clear,target,capacity,offer,valid,fits,apply,notify,open,refresh,get active(){return !!modal?.open;}};
})();
