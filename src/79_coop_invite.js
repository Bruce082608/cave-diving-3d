// 全服组队邀请弹窗（仅网页版）。一次只弹一张，最多再排两张，到时自动收起。
// 已在房间或远征里不弹；过场、载入、其他对话框打开时先压着，结束后再弹。
// 菜单里点「加入」直接进房；其他时候存档后刷新页面再进房，水下要先确认，按下潜中断处理。
const CoopInvite = (() => {
  const KEY='coop.invite.v1', SNOOZE=5*60000, CODE=/^[A-HJ-NP-Z2-9]{8}$/;
  let api, card, shown=null, confirming=false, queue=[];
  const snoozed=new Map();
  function mount(session) {
    api=session;
    const style=document.createElement('style');
    style.textContent=`
    #inviteCard{position:fixed;z-index:39;left:50%;top:calc(86px + env(safe-area-inset-top));transform:translateX(-50%);
      width:min(372px,calc(100vw - 32px));box-sizing:border-box;padding:14px 16px 12px;color:var(--line);
      background:linear-gradient(160deg,#0c2b2df5,#04161af7);border:1px solid #6fb9a98c;border-radius:7px;
      box-shadow:0 14px 44px #000b;font:14px/1.55 var(--f-sans);overflow:hidden;animation:inviteIn .28s ease-out}
    #inviteCard.inDialog{position:absolute;top:30%}
    /* 暂停、菜单、出水报告、遇难这些整屏界面中间有卡片，邀请靠右上角 */
    #inviteCard.corner:not(.inDialog){left:auto;right:calc(16px + env(safe-area-inset-right));top:calc(12px + env(safe-area-inset-top));transform:none}
    @keyframes inviteIn{from{opacity:0;translate:0 -10px}to{opacity:1;translate:0 0}}
    #inviteCard header{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:4px}
    #inviteCard header b{font:600 16px/1.4 var(--f-serif);letter-spacing:.12em;color:#8ee5cd}
    #inviteCard header span{font:13px var(--f-num);color:var(--silt)}
    #inviteCard p{margin:0;overflow-wrap:anywhere}
    #inviteCard .meta{font-size:12.5px;color:var(--silt);margin-top:2px}
    #inviteCard .warn{margin-top:8px;padding:7px 9px;background:#ffbb9014;color:#ffd5b8;font-size:12.5px}
    #inviteCard .hint{margin-top:6px;font-size:12.5px;color:#ffcf80}
    #inviteCard .acts{display:flex;gap:8px;margin-top:10px}
    #inviteCard .acts button{flex:1 1 0;margin:0;min-height:38px;padding:6px 10px;font-size:14px;border-radius:4px}
    #inviteCard i{position:absolute;left:0;bottom:0;height:2px;background:#46e0cd;transform-origin:left;animation:inviteLeft linear forwards}
    @keyframes inviteLeft{from{transform:scaleX(1)}to{transform:scaleX(0)}}
    #inviteCard [hidden]{display:none}
    @media(max-height:520px){#inviteCard{top:calc(10px + env(safe-area-inset-top));padding:10px 14px 9px}#inviteCard .acts{margin-top:7px}#inviteCard .acts button{min-height:34px}}`;
    document.head.append(style);
    card=document.createElement('section');
    card.id='inviteCard'; card.hidden=true;
    card.setAttribute('role','alertdialog'); card.setAttribute('aria-labelledby','inviteTitle'); card.setAttribute('aria-describedby','inviteText');
    card.innerHTML=`<header><b id="inviteTitle">组队邀请</b><span></span></header>
      <p id="inviteText"></p><p class="meta"></p><p class="warn" hidden></p><p class="hint" hidden>按 Esc 暂停后选择</p>
      <div class="acts"><button type="button" class="primary" data-act="join">加入</button><button type="button" data-act="skip">忽略</button></div><i></i>`;
    card.addEventListener('pointerdown',e=>e.stopPropagation());
    card.addEventListener('keydown',e=>e.stopPropagation());
    card.addEventListener('click',e=>{
      const act=e.target.closest('button')?.dataset.act;
      if (act==='join') join(); else if (act==='skip') skip();
    });
    setInterval(tick,500);
  }
  function receive(e) {
    if (!card || !e?.room || typeof e.room.id!=='string' || !CODE.test(e.room.id) || api.room || api.trip) return;
    const time=Date.now(), id=e.room.id;
    if ((snoozed.get(id)||0)>time) return;
    const ttl=Number.isFinite(e.ttl)?clamp(e.ttl,5000,60000):45000;
    const inv={id,ttl,until:time+ttl,name:CoopChat.clean(e.room.name,16)||'好友远征',host:CoopChat.clean(e.room.host,12),
      from:CoopChat.clean(e.from,12)||'潜水员',count:clamp(Math.round(+e.room.count)||1,1,4),
      capacity:[2,3,4].includes(e.room.capacity)?e.room.capacity:4,diff:DIFFICULTIES[e.room.diff]?.name||'正常'};
    // 同一房间的新邀请替换旧的
    queue=queue.filter(q=>q.id!==id);
    if (shown?.id===id) { shown=inv; confirming=false; render(); return; }
    queue.push(inv);
    if (queue.length>2) queue.shift();
    tick();
  }
  // 'drop'：已进房间或远征，清空；true：暂时压着
  function blocked() {
    if (api.room || api.trip) return 'drop';
    if (['loading','entering','exiting','dying'].includes(game.state) || cine) return true;
    for (const d of document.querySelectorAll('dialog[open]')) if (d.id!=='coopDialog') return true;
    return false;
  }
  function tick() {
    if (!card) return;
    const time=Date.now(), hold=blocked();
    if (hold==='drop') { queue=[]; shown=null; }
    if (shown && shown.until<=time) { shown=null; confirming=false; }
    queue=queue.filter(q=>q.until>time);
    if (!shown && !hold && queue.length) { shown=queue.shift(); confirming=false; render(); }
    const visible=!!shown && !hold;
    if (!visible) { if (!card.hidden) card.hidden=true; return; }
    // 联机面板打开时放进面板里，才能点到
    const dialog=$('coopDialog'), host=dialog?.open?dialog:document.body;
    if (card.parentNode!==host || card.hidden) { host.append(card); card.classList.toggle('inDialog',host!==document.body); card.hidden=false; }
    card.querySelector('header span').textContent=`${Math.ceil((shown.until-time)/1000)} 秒`;
    card.querySelector('.hint').hidden=!document.pointerLockElement;
    card.classList.toggle('corner',game.paused || !['diving','shore'].includes(game.state));
  }
  function render() {
    if (!shown) return;
    card.querySelector('#inviteText').textContent=`${shown.from} 邀请你加入「${shown.name}」`;
    card.querySelector('.meta').textContent=`房主 ${shown.host||shown.from} · ${shown.diff} · ${shown.count}/${shown.capacity} 人`;
    const warn=card.querySelector('.warn');
    warn.hidden=!confirming;
    warn.textContent='加入会中断当前潜水。'+(game.pendingSurvey?'未确认的测绘会丢失，已铺的绳索保留。':'探索和布线都会保存。');
    card.querySelector('[data-act=join]').textContent=confirming?'确认加入':'加入';
    const bar=card.querySelector('i');
    bar.style.animation='none'; void bar.offsetWidth;
    bar.style.animation=`inviteLeft ${Math.max(0,shown.until-Date.now())}ms linear forwards`;
    tick();
  }
  function skip() {
    if (!shown) return;
    snoozed.set(shown.id,Date.now()+SNOOZE);
    shown=null; confirming=false; tick();
  }
  function join() {
    if (!shown || blocked()) return;
    const id=shown.id;
    if (game.state==='diving' && !game.observer && !confirming) { confirming=true; render(); return; }
    const direct=game.state==='menu' && !game.observer;
    if (!direct && writeSave()===false) {
      const warn=card.querySelector('.warn');
      warn.hidden=false;
      warn.textContent=bi('未能保存本页进度，已取消跳转。请先回主菜单导出。','Could not save. Staying here so you can export progress from the menu.');
      return;
    }
    shown=null; queue=[]; confirming=false; card.hidden=true;
    if (direct) return CoopUI.join(id);
    // 水下的存档会记为下潜中断。
    try { sessionStorage.setItem(KEY,JSON.stringify({id,at:Date.now()})); }
    catch { UI.showToast(bi('无法保存邀请，请检查浏览器存储权限','Could not save the invitation. Check browser storage.'),'bad',5000); return; }
    if (document.pointerLockElement) document.exitPointerLock();
    CareerVault.reload();
  }
  // 刷新回到菜单后接着进房
  function resume() {
    let pending=null;
    try { pending=JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY); } catch {}
    if (pending && typeof pending.id==='string' && CODE.test(pending.id) && Date.now()-pending.at<120000) CoopUI.join(pending.id);
  }
  return {mount,receive,resume};
})();
