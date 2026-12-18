// 网页和 Windows 共用组队界面，离线 HTML 保持单机菜单。
const CoopUI = (() => {
  let api, status, modal, busy=false;
  const roomsReady=()=>status?.roomsReady===true;
  const launchHint='当前窗口不支持联机。请关闭当前窗口，解压完整 Windows 版，再从 win-x64 文件夹内启动 CaveDive.exe。';
  function mount(session,info) {
    api=session; status=info;
    const style=document.createElement('style');
    style.textContent=`
    /* 联机入口多一个绳标，给绳尾和底部署名留出空间。 */
    @media(min-width:701px){
      #menu:has(#btnCoop){--step:clamp(32px,5.23dvh,63px)}
      #menu:has(#btnCoop) .sub{margin-bottom:2dvh}
    }
    @media(max-height:620px) and (min-width:701px){
      #menu:has(#btnCoop){--step:clamp(24px,6.2dvh,34px)}
      #menu:has(#btnCoop) .warnline{display:none}
      #menu:has(#btnCoop) .mbtns button{font-size:14px;padding-block:1px}
      #menu:has(#btnCoop) .mbtns #btnContinue{font-size:17px}
    }
    @media(max-height:420px) and (min-width:701px){
      #menu:has(#btnCoop) .mbtns::after{width:19px}
    }
    #coopDialog{--edge:var(--hair3);--rule:var(--hair2);margin:auto;color:var(--line);border:0;
      width:min(820px,98vw);height:min(660px,96vh);height:min(660px,96dvh);max-width:none;max-height:none;padding:0;
      box-sizing:border-box;background:var(--prop-console) center/100% 100% no-repeat;
      filter:drop-shadow(0 20px 28px #000a);user-select:text;overflow-wrap:anywhere}
    #coopDialog::backdrop{background:linear-gradient(#04141955,#02090ecc),var(--prop-desk) center/cover}
    #coopFace{position:absolute;inset:9% 10.1%;padding:2.7% 4%;overflow:auto;scrollbar-width:thin;scrollbar-color:#74ad9d66 transparent;
      background:linear-gradient(#001617bc,#031317a6),repeating-linear-gradient(0deg,#0003 0 1px,transparent 1px 4px)}
    #coopDialog .bookHead{display:flex;align-items:center;justify-content:space-between;gap:12px;
      padding-bottom:12px;border-bottom:1px solid var(--rule)}
    #coopHome{margin:5% 0}
    #coopHome .deck{margin:20px 0}
    #coopHome button{min-height:48px}
    #coopNotes{border-top:1px solid var(--rule);margin-top:12px}
    #coopDialog .bookHead small{color:var(--beam);letter-spacing:.15em}
    #coopDialog h2{font:600 25px/1.3 var(--f-serif);letter-spacing:.08em;margin:0}
    #coopDialog p{font-size:13px;color:var(--silt);line-height:1.75;margin:12px 0}
    #coopDialog small{color:var(--silt);font:15px var(--f-num);letter-spacing:.04em}
    #coopDialog .deck{display:flex;align-items:stretch;gap:8px;margin:12px 0;flex-wrap:wrap}
    #coopDialog button{margin:0;min-height:40px;padding:8px 12px;flex:1 1 auto;font-size:14px;border-radius:4px}
    #coopDialog button:active{filter:brightness(.86)}
    #coopDialog button:disabled{opacity:.48;cursor:default}
    #coopDialog input{min-width:0;flex:1 1 140px;user-select:text;color:var(--line);background:#07161a;border:1px solid var(--edge);border-radius:4px;padding:10px;font:15px var(--f-num)}
    #coopSeats>div{padding:8px 0;border-top:1px solid var(--rule);display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:14px}
    #coopSeats b{white-space:nowrap;font-weight:400;color:#a3cec5} #coopSeats span{min-width:0;overflow-wrap:anywhere}
    #coopDialog #coopError{color:#ffbb90;overflow-wrap:anywhere}
    #coopHud{position:fixed;left:50%;transform:translateX(-50%);top:6vh;z-index:38;pointer-events:none;font-size:14px;letter-spacing:.04em;color:#aff2ce;background:#041b23de;border:1px solid #659d93;border-radius:5px;padding:7px 15px}
    #coopDialog #coopBack{background:none;border:0;padding:6px 0;color:var(--line)}
    #coopDialog #coopBack::before{content:'←';margin-right:6px}
    #coopDialog #coopBack:hover{color:var(--beam)}
    #coopDialog #coopError:empty{display:none}
    #coopLeave{margin:auto;width:min(410px,92vw);color:var(--line);padding:24px}
    #coopLeave::backdrop{background:#000b}
    #coopLeave h2{margin:0 0 12px}
    #coopLeave p{margin:0}
    #pause .teamMenu{width:min(400px,94vw);min-width:0;overflow:auto}
    #teamRoster{border-top:1px solid var(--hair);margin-top:12px;padding-top:8px;color:var(--silt);font-size:13px}
    #teamRoster div{display:flex;justify-content:space-between;gap:12px;line-height:1.8}
    #teamRoster span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #teamRoster b{flex:none;color:#aff2ce;font-weight:400}
    @media(min-width:640px) and (max-height:540px), (min-width:681px) and (max-width:1000px){
      #surface #surfaceCard.teamReport{width:min(930px,94vw);width:min(930px,calc(96vw - env(safe-area-inset-left) - env(safe-area-inset-right)))}
      .teamReport .surfLeft{grid-template-columns:minmax(0,1fr) clamp(230px,32vw,300px)}
      .teamReport .slateLog{grid-template-columns:repeat(auto-fit,minmax(235px,1fr))}
      .teamReport .surfActions .btnRow button{min-height:44px}
    }
    @media(max-width:639px) and (max-height:540px){
      .teamReport .surfLeft,.teamReport .slateLog{grid-template-columns:1fr}
      .teamReport .surfActions{grid-row:1}
    }
    @media(max-height:510px) and (min-width:570px){
      #pause .teamMenu{width:min(600px,94vw);display:grid;grid-template-columns:1fr 1fr;gap:0 20px;padding:14px 24px}
      #pause .teamMenu h2{grid-column:1/-1;margin-bottom:10px;font-size:20px}
      #pause .teamMenu button{padding-block:6px;font-size:15px}
      #pause #teamRoster{margin-top:0}
    }
    @media(max-height:720px){
      #coopHome{margin:0}
      #coopDialog .deck{margin:8px 0}
      #coopDialog p{margin:6px 0;line-height:1.5}
      #coopSeats>div{padding:6px 0}
    }
    #teamTrade{box-sizing:border-box;margin:auto;width:min(780px,96vw);max-width:none;max-height:93dvh;padding:clamp(12px,2.5vw,26px);background:linear-gradient(135deg,#123537f7,#05181cf7);color:#ecf5ee;border:1px solid #83b4aa92;border-radius:9px;box-shadow:0 22px 80px #0009;overflow:hidden;font:15px/1.45 var(--f-sans)}
    #teamTrade[open]{display:flex;flex-direction:column;gap:12px}
    #teamTrade::backdrop{background:#010a1044}
    #teamTrade header,#teamTrade .tradeCols button{display:flex;justify-content:space-between;align-items:center;gap:10px}
    #teamTrade h2,#teamTrade p{margin:0}#teamTrade h2{font:600 21px/1.5 var(--f-serif);overflow-wrap:anywhere}
    #teamTrade small,#teamTrade p{letter-spacing:.05em;color:#b1cfc9;font-size:13px}
    #teamTrade .tradeCols{display:grid;grid-template-columns:1fr 1fr;gap:16px;min-height:0;overflow:auto;overscroll-behavior:contain}
    #teamTrade h3{margin:0 0 6px;font-size:15px;color:#8ee5cd;border-bottom:1px solid #b0d3ce50;padding-bottom:7px}
    #teamTrade .tradeCols section+section :is(h3,b){color:#ffae87}
    #teamTrade .tradeCols button{font-size:14px;width:100%;min-height:50px;margin:4px 0;padding:4px 10px;text-align:left}
    #teamTrade .tradeCols svg{flex:none;width:39px;height:40px}#teamTrade .tradeCols span{flex:1}
    #teamTrade .tradeCols b{white-space:nowrap;color:#8ee5cd}#tradeClose{padding:8px 12px;white-space:nowrap}
    #teamTrade p{margin-top:12px}#tradeNotice{color:#ffcf80;font-size:14px;min-height:1.5em}
    @media(max-width:580px){#teamTrade .tradeCols{display:block}#teamTrade .tradeCols section+section{margin-top:16px}#teamTrade .tradeCols>section>div{max-height:30dvh;overflow:auto}}
    @media(max-height:500px){#teamTrade[open]{gap:5px;padding:10px 14px}#teamTrade small{display:none}}
    #coopDialog [hidden],#coopHud:empty{display:none!important}`;
    document.head.append(style);
    $('btnContinue').insertAdjacentHTML('afterend',`<button id="btnCoop" type="button" aria-haspopup="dialog">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 4a4 4 0 0 1 0 8m2 2a5 5 0 0 1 4 5v2"/></svg>
      好友远征<small>2–4 人</small></button>`);
    document.body.insertAdjacentHTML('beforeend',`<div id="coopHud"></div><dialog id="coopDialog" aria-labelledby="coopTitle"><div id="coopFace">
      <header class="bookHead"><h2 id="coopTitle">好友远征</h2><small>2–4 人</small></header>
      <div id="coopHome"><div class="deck"><button id="coopLan" class="primary">创建局域网房</button></div>
      <p id="coopHint">请连接同一局域网。房主建房后复制加入码，队友在下方粘贴即可加入。</p>
      <form class="deck" id="coopJoinForm"><input id="coopCode" aria-label="局域网加入码" autocomplete="off" maxlength="128" required placeholder="粘贴完整加入码"><button id="coopJoin">加入</button></form></div>
      <div id="coopRoom"><div class="deck"><input id="coopId" aria-label="我的加入码" readonly><button id="coopCopy">复制加入码</button></div>
      <div id="coopSeats"></div><p id="coopInfo"></p><div class="deck"><button id="coopReady">准备</button><button id="coopGo" class="primary">出发</button></div></div>
      <div id="coopNotes"><p>使用房主的洞穴与难度。可各自出水、补给后再次下潜。合作进度仅保留到本局结束，不覆盖个人存档。</p><p>窄洞请排队。水下面对面靠近，按交互键赠送装备或抢取队友的侧挂瓶。</p><p>休闲无需减压。其他难度先完成可陪等。水下全员按住${IS_TOUCH ? '减压卡' : ' ' + K('deco') + ' '}快进，松开即停。岸上队员无需参与。</p></div>
      <p id="coopError" role="alert"></p><button id="coopBack">返回主菜单</button></div></dialog>`);
    modal=$('coopDialog');
    if (info.web) {
      $('coopLan').textContent='创建在线房间';
      $('coopHint').textContent='把 8 位加入码发给好友。队友打开同一试玩网址，输入加入码即可组队。';
      $('coopCode').placeholder='输入 8 位加入码';
      $('coopCode').setAttribute('aria-label','网页房间加入码');
      $('coopCode').autocapitalize='characters';
      $('coopCode').spellcheck=false;
    }
    modal.addEventListener('keydown', e => e.stopPropagation());
    $('btnCoop').onclick=open;
    $('coopLan').onclick=()=>run(()=>api.connect());
    $('coopJoinForm').onsubmit=e=>{ e.preventDefault(); run(()=>api.connect($('coopCode').value)); };
    $('coopCopy').onclick=async()=>{
      $('coopId').focus(); $('coopId').select();
      try {
        if (navigator.clipboard) await navigator.clipboard.writeText($('coopId').value);
        else if (!document.execCommand('copy')) throw Error();
        $('coopCopy').textContent='已复制';
      } catch { $('coopError').textContent='加入码已选中，请手动复制。'; }
    };
    $('coopReady').onclick=api.toggleReady; $('coopGo').onclick=api.launch;
    $('coopBack').onclick=()=>api.room?api.leave():close();
    modal.oncancel=e=>{ if (api.room || busy) e.preventDefault(); };
    if (api.trip) {
      $('dockExit').setAttribute('aria-label','个人菜单');
      $('surfaceCard').classList.add('teamReport');
      $('pause').querySelector('.pauseCard').classList.add('teamMenu');
      $('pause').querySelector('h2').textContent='个人菜单';
      document.body.insertAdjacentHTML('beforeend',`<dialog id="coopLeave" class="card" aria-labelledby="leaveTitle">
        <h2 id="leaveTitle">离开本次远征？</h2><p id="leaveNote"></p>
        <div class="btnRow"><button id="leaveCancel" class="primary" autofocus>继续远征</button>
        <button id="leaveConfirm" class="danger">确认离开</button></div></dialog>`);
      $('leaveCancel').onclick=()=>$('coopLeave').close();
      $('leaveConfirm').onclick=()=>api.leave();
      $('coopLeave').onkeydown=e=>e.stopPropagation();
    }
  }
  function confirmLeave() {
    const dialog=$('coopLeave'), room=api.room;
    if (!room || dialog.open) return;
    const handoff=room.host===room.me && room.members.length>1;
    $('leaveNote').textContent='离开后无法重新加入本局。'+(handoff?'队友将接任房主，继续远征。':
      room.members.length>1?'队友可继续远征。':'本局合作进度将结束。');
    dialog.showModal();
  }
  // 个人菜单和出水报告共用一份名单。只在显示状态发生变化时更新节点。
  const states={shore:'岸上休整',entering:'正在入水',exiting:'正在出水',surface:'已出水',dying:'遇难',dead:'遇难'};
  let list, lastRoster='';
  function roster(parent) {
    if (!list) { list=document.createElement('section'); list.id='teamRoster'; }
    parent.append(list);
    parent.scrollTop=0;
    refreshRoster();
  }
  function refreshRoster() {
    if (!list || !api.room || (!game.paused && game.state!=='surface')) return;
    const room=api.room, now=performance.now();
    const rows=room.members.map(m=>{
      const me=m.id===room.me, pose=api.peers.get(m.id);
      const state=me?game.state:pose && now-pose.at<2000?pose.state:'';
      const label=state==='diving' ? (pose?.still?'水下 · 菜单':pose?.atStop?'减压停留':'水下探索') : states[state] || '同步中…';
      return [m.name+(me?'（你）':'')+(m.id===room.host?' · 房主':''),label];
    });
    const title=api.detached?'已离线 · 独自返程':`远征队伍 · ${rows.length}/4`;
    const key=title+JSON.stringify(rows);
    if (lastRoster===key) return;
    lastRoster=key;
    list.replaceChildren(title,...rows.map(([name,status])=>{
      const row=document.createElement('div'), who=document.createElement('span'), what=document.createElement('b');
      who.textContent=name; what.textContent=status; row.append(who,what); return row;
    }));
  }
  async function run(fn) {
    if (busy || !roomsReady()) return;
    busy=true; $('coopError').textContent=''; refresh();
    try { await fn(); } catch(e) { error(e?.message||'连接失败，请检查加入码'); }
    finally { busy=false; refresh(); }
  }
  function refresh() {
    if (!modal || !modal.open) return;
    if (!roomsReady()) {
      $('coopHome').hidden=$('coopRoom').hidden=$('coopNotes').hidden=true;
      for (const id of ['coopLan','coopCode','coopJoin','coopReady','coopGo']) $(id).disabled=true;
      $('coopTitle').textContent='好友远征';
      $('coopError').textContent=launchHint;
      $('coopBack').textContent='返回主菜单'; $('coopBack').disabled=false;
      return;
    }
    const r=api.room;
    $('coopHome').hidden=!!r; $('coopRoom').hidden=!r;
    $('coopBack').textContent=r?'离开房间':'返回主菜单';
    for (const id of ['coopLan','coopJoin','coopCode','coopBack']) $(id).disabled=busy;
    if (!r) return;
    const waiting=api.waiting, owner=r.me===r.host, members=r.members;
    if ($('coopId').value!==r.id) { $('coopId').value=r.id; $('coopCopy').textContent='复制加入码'; }
    $('coopTitle').textContent=waiting?'集结中 · 等待载入':`好友远征 · ${members.length}/4`;
    $('coopSeats').replaceChildren(...Array.from({length:4},(_,i)=>{
      const m=members[i], row=document.createElement('div'), name=document.createElement('span'), label=document.createElement('b');
      name.textContent=`0${i+1}　`+(m?m.name+(m.id===r.me?'（你）':'')+(m.id===r.host?' · 房主':''):'等待队友');
      label.textContent=!m?'—':waiting?(api.loaded.has(m.id)?'已载入':'生成洞穴…'):(api.ready.has(m.id)?'已准备':'未准备');
      row.append(name,label); return row;
    }));
    $('coopReady').hidden=waiting; $('coopGo').hidden=waiting||!owner;
    $('coopReady').textContent=api.ready.has(r.me)?'取消准备':'准备';
    $('coopGo').disabled=members.length<2 || !members.every(m=>api.ready.has(m.id));
    $('coopInfo').textContent=waiting?`洞穴 #${api.trip.seed} · 载入完成后自动前往岸站`:owner?`洞穴 #${game.world.seed} · ${DIFF().name} · 至少两人且全员准备后出发`:'准备完成后，等待房主出发。';
  }
  function open() {
    if (!modal.open) { modal.showModal(); $('coopError').textContent=''; $('coopTitle').textContent='好友远征'; $('coopCopy').textContent='复制加入码'; }
    refresh();
  }
  function close() { modal.close(); }
  function error(text) {
    open();
    $('coopError').textContent=!roomsReady() || /no handler|EPIPE/i.test(text)?launchHint:text;
  }
  function hud(p,size,votes,offline) {
    refreshRoster();
    const text=offline?'已离线 · 独自返程':p.state==='diving' && (p.vote || votes || decoFF.on)?
      (decoFF.on?`减压快进 · 松开 ${K('deco')} 停止`:`减压快进 ${votes}/${size} · 可异层陪等 · 按住 ${K('deco')}`):'';
    if ($('coopHud').textContent!==text) $('coopHud').textContent=text;
  }
  return {mount,open,close,error,refresh,hud,confirmLeave,roster};
})();
