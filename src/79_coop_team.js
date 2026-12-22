// 远征中的队伍面板：在队人数，每人只显示在水下、在岸上还是遇难，再加网络状态。
// 深度、余气、位置这些故意不共享，洞里的事要靠沟通和眼睛。
// 电脑上贴在左上角，手机上是罗盘下方的一排小标签。队友遇难、断线时提示全队。
const CoopTeam = (() => {
  const COLORS=['#ffb83e','#46e0cd','#ff7150','#89aaff'];
  const PLACE={diving:'水下',entering:'水下',shore:'岸上',exiting:'岸上',surface:'岸上',dying:'遇难',dead:'遇难'};
  const SHOWN=['shore','entering','diving','exiting'];
  const prev=new Map(), flashing=new Map();
  let api, root, last='', drawn=0;
  const esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);

  function mount(session) {
    if (root) return;
    api=session;
    const style=document.createElement('style');
    style.textContent=`
    #coopTeam{position:fixed;left:max(24px,env(safe-area-inset-left));top:66px;z-index:36;width:252px;box-sizing:border-box;pointer-events:none;
      padding:7px 12px 7px;border-radius:4px;background:linear-gradient(90deg,#03141ad0 0%,#03141aa8 70%,#03141a00);
      color:var(--line);font-size:13px;line-height:1.35;text-shadow:0 1px 3px #000c}
    #coopTeam[hidden]{display:none}
    #coopTeam header{display:flex;justify-content:space-between;align-items:baseline;gap:8px;padding-bottom:5px;margin-bottom:2px;
      border-bottom:1px solid #ece6d222;font-size:11.5px;letter-spacing:.16em;color:var(--silt)}
    #coopTeam header b{font:400 13px var(--f-num);letter-spacing:.04em;color:var(--line)}
    #coopTeam header b.off{color:#ff8a6a}
    #coopTeam .rescueLine{margin:3px 0 1px;color:#ffc79f;font-size:12px}
    #coopTeam .tm{display:grid;grid-template-columns:7px minmax(0,1fr) auto 62px;column-gap:7px;align-items:center;padding:4px 0}
    #coopTeam .tm>i{flex:none;width:7px;height:7px;border-radius:50%;background:var(--c)}
    #coopTeam .nm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #coopTeam .nm em{font-style:normal;font-size:11px;letter-spacing:.06em;color:var(--silt);margin-left:5px}
    #coopTeam .nm em.host{color:var(--beam)}
    #coopTeam .nm .tiny{display:none}
    #coopTeam .st{white-space:nowrap;font-size:12.5px;color:#aff2ce}
    #coopTeam .tm.shore .st{color:#e9dcb4}
    #coopTeam .tm.dead .st{color:#ff7a62;font-weight:600}
    #coopTeam .tm.dead .nm{text-decoration:line-through;text-decoration-color:#ff7a6299}
    #coopTeam .tm.off{opacity:.55}
    #coopTeam .tm.off .st{color:var(--silt)}
    #coopTeam .tm.flash{background:linear-gradient(90deg,#ff6a4a40,#ff6a4a00);border-radius:3px}
    #coopTeam .net{display:inline-flex;align-items:center;gap:5px;justify-self:end;white-space:nowrap}
    #coopTeam .sig{display:inline-flex;align-items:flex-end;gap:1.5px;height:10px}
    #coopTeam .sig b{width:3px;border-radius:1px;background:#ece6d233}
    #coopTeam .sig b:nth-child(1){height:4px}#coopTeam .sig b:nth-child(2){height:7px}#coopTeam .sig b:nth-child(3){height:10px}
    #coopTeam .sig.good b{background:#7fe0a6}
    #coopTeam .sig.ok b:not(:nth-child(3)){background:#f4cf7a}
    #coopTeam .sig:is(.poor,.weak) b:nth-child(1){background:#ff8a6a}
    #coopTeam .ms{min-width:3.2em;text-align:right;font:11.5px var(--f-num);color:var(--silt)}
    #coopTeam .net.lost .ms{color:#ff8a6a}
    body:has(:is(#packOverlay,#panel,#mapView,#laptop,#pause,#surface,#death):not(.hidden)) #coopTeam,body.wrist-mode #coopTeam{visibility:hidden}
    body.coopTeam:not(.touch) #achievementNotices{top:calc(var(--teamB,72px) + 10px)}
    /* 顶部提示条居中，收窄一些免得压到左上角的面板 */
    body.coopTeam:not(.touch,.guide-open) #signals{width:min(750px,65vw,calc(100vw - 600px))}
    /* 首潜引导占着左上角，按键速查此时隐藏，面板挪到右上角 */
    body.guide-open:not(.touch) #coopTeam{left:auto;right:max(24px,env(safe-area-inset-right));top:clamp(64px,14vh,116px);
      background:linear-gradient(270deg,#03141ad0 0%,#03141aa8 70%,#03141a00)}
    body.touch.coopTeam:not(.guide-open) #signals{top:calc(var(--teamB,60px) + 4px)}
    body.touch.guide-open #coopTeam{display:none}
    /* 手机：只列队友，罗盘下方一排小标签 */
    body.touch #coopTeam{left:50%;transform:translateX(-50%);top:var(--teamT,36px);width:auto;max-width:min(62vw,520px);padding:0;background:none;
      display:flex;gap:5px;font-size:12px}
    body.touch #coopTeam[hidden]{display:none}
    body.touch #coopTeam :is(header,.tm.me,.ms){display:none}
    body.touch #coopTeam .tm{display:flex;align-items:center;gap:5px;min-width:0;padding:2px 8px 2px 6px;border-radius:999px;
      background:#041b23d9;border:1px solid #ece6d22a}
    body.touch #coopTeam .nm{max-width:5em}
    body.touch #coopTeam .nm :is(em,.full){display:none}
    body.touch #coopTeam .nm .tiny{display:inline}
    body.touch #coopTeam .tm.dead{border-color:#ff7a6277}`;
    document.head.append(style);
    root=document.createElement('section');
    root.id='coopTeam'; root.hidden=true;
    root.setAttribute('aria-label','队伍状态');
    document.body.append(root);
    addEventListener('resize',()=>{ last=''; });
  }

  // 一名队员当前该怎么显示：水下、岸上或遇难，外加网络。离队的人保留是否遇难。
  function describe(id,time=performance.now(),index) {
    const room=api.room, trip=api.trip, me=id===room.me;
    const order=trip?trip.ids:room.members.map(m=>m.id), slot=index??order.indexOf(id);
    const present=room.shared && !api.detached ? slot>=0 : room.members.some(m=>m.id===id), p=api.peers.get(id), g=api.gone.get(id);
    const o={id,name:api.nameOf(id),me,present,host:present && id===room.host,color:COLORS[slot%COLORS.length]||'#8e9a90',
      tone:'',label:'',short:'',signal:'',rtt:0};
    if (room.shared && !me && (!p || time-p.at>=2000)) {
      o.remote=true; o.label=o.short='未在附近显示';
      return o;
    }
    if (!present) {
      const dead=PLACE[g?.state]==='遇难';
      o.tone=dead?'dead':'off';
      o.label=api.detached && !me ? '失去联系' : dead ? '遇难 · 已离队' : g?.why==='left' ? '已离队' : '断线 · 已离队';
      o.short=dead?'遇难':api.detached?'失联':g?.why==='left'?'离队':'断线';
      return o;
    }
    const place=PLACE[me?game.state:p?.state];
    o.label=o.short=place||'同步中';
    o.tone=place==='遇难'?'dead':place==='岸上'?'shore':place?'water':'';
    if (me) return o;
    if (api.detached) { o.tone='off'; o.label=o.short='失去联系'; return o; }
    const age=p?time-p.at:Infinity, link=api.links.get(id);
    if (!p) o.signal='wait';
    else if (age>6000) o.signal='lost';
    else if (age>2000) o.signal='weak';
    else if (!link) o.signal='wait';
    else o.signal=link.rtt<120?'good':link.rtt<300?'ok':'poor';
    o.rtt=link?Math.round(link.rtt):0;
    // 断线时保留最后知道的位置，整行变暗
    if (o.signal==='lost' && o.tone!=='dead') { o.tone='off'; o.short='断线'; }
    return o;
  }
  // 手机标签放不下「潜水员 6523」这种默认名，只留能区分的编号
  const tiny=n=>n.replace(/^潜水员\s*/,'') || n;
  const netText=o=>o.signal==='lost'?'信号中断':o.signal==='weak'?'卡顿':o.signal==='wait'?'测速中':o.rtt?`${o.rtt}ms`:'';

  function row(o,lit) {
    const cert=api.titleOf(o.id,true);
    const tags=(cert?`<em class="cert" title="${esc(api.titleOf(o.id))}">${esc(cert)}</em>`:'')+(api.decorated(o.id)?'<em class="host" title="无光带的见证者">✦</em>':'')+(o.me?'<em>你</em>':'')+(o.host?'<em class="host">房主</em>':'');
    const net=!o.me && o.signal && (o.tone!=='off' || o.signal==='lost')
      ? `<span class="net ${o.signal}"><i class="sig ${o.signal}"><b></b><b></b><b></b></i><span class="ms">${netText(o)}</span></span>` : '<span></span>';
    return `<div class="tm ${o.tone}${o.me?' me':''}${lit?' flash':''}" data-id="${esc(o.id)}" style="--c:${o.color}"><i></i>`
      +`<span class="nm"><span class="full">${esc(o.name)}</span><span class="tiny">${esc(tiny(o.name))}</span>${tags}</span>`
      +`<span class="st">${esc(IS_TOUCH?o.short:o.label)}</span>${net}</div>`;
  }

  // 只在状态翻转时提示一次。首次看到某人只记录，不提示。
  function events(list) {
    for (const o of list) {
      if (o.me) continue;
      const cur={dead:o.tone==='dead',lost:o.signal==='lost'}, before=prev.get(o.id);
      prev.set(o.id,cur);
      if (!before || api.detached) continue;
      if (cur.dead && !before.dead) {
        UI.toast(`队友 ${o.name} 遇难`,'warn',6000);
        CoopChat.system(`${o.name} 遇难`);
        audio.beep?.(880,3,.05);
        flashing.set(o.id,performance.now()+3300); last='';
      }
      if (cur.lost && !before.lost) CoopChat.system(`${o.name} 信号中断`);
      if (!cur.lost && before.lost && o.tone!=='off') CoopChat.system(`${o.name} 恢复连接`);
    }
  }

  function list(time=performance.now()) {
    if (!api?.room) return [];
    const ids=api.trip?api.trip.ids:api.room.members.map(m=>m.id);
    return ids.map((id,i)=>describe(id,time,i));
  }
  function update() {
    if (!root || !api?.room || !api.trip) return;
    const time=performance.now(), rows=list(time);
    if (api.started && !api.room.shared) events(rows);
    const show=api.started && !!game.coop && SHOWN.includes(game.state);
    if (root.hidden===show) { root.hidden=!show; document.body.classList.toggle('coopTeam',show); last=''; }
    if (!show || time-drawn<240) return;
    drawn=time;
    const present=rows.filter(o=>o.present).length;
    const head=api.detached?'<b class="off">已离线 · 独自返程</b>':api.room.shared?`<b>${present} 人</b>`:`<b>${present} / ${api.room.capacity||4} 人</b>`;
    for (const [id,until] of flashing) if (until<time) flashing.delete(id);
    const nearby=api.room.shared?rows.filter(o=>!o.remote).sort((a,b)=>Number(b.me)-Number(a.me)).slice(0,4):rows;
    const html=`<header><span>${api.room.shared?'全服共探':'远征队伍'}</span>${head}</header>`+(api.room.shared && !IS_TOUCH && Rescue.line()?`<p class="rescueLine">${Rescue.line()}</p>`:'')+nearby.map(o=>row(o,flashing.has(o.id))).join('');
    if (html===last) return;
    last=html; root.innerHTML=html;
    if (IS_TOUCH) {
      const c=$('compass')?.getBoundingClientRect();
      root.style.setProperty('--teamT',((c?.bottom||30)+5)+'px');
    }
    const b=root.getBoundingClientRect().bottom;
    if (b>0) document.body.style.setProperty('--teamB',b+'px');
  }
  return {mount,update,describe,list,netText};
})();
