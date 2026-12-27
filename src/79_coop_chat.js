// 联机打字交流。组队时嵌在房间面板左栏；远征中贴在屏幕左侧，回车打字，Esc 收起。
// 名字颜色与队友潜水服上的色带一致。
const CoopChat = (() => {
  const COLORS=['#ffb83e','#46e0cd','#ff7150','#89aaff'];
  const lines=[], seen=new Set(), heard=new Map();
  let api, root, log, form, input, pill, hint, mode='', typing=false, unread=0, serial=0, said=[], placed='';
  function clean(text,max) {
    if (typeof text!=='string') return '';
    return [...text.normalize('NFC').replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu,' ').replace(/\s+/g,' ').trim()].slice(0,max).join('').trim();
  }
  const slotOf=id=>(api?.trip?.ids || api?.room?.members.map(m=>m.id) || []).indexOf(id);
  const chatKey=()=>Keys.action({code:'Enter',shiftKey:false}) ? 'Slash' : 'Enter';
  const keyLabel=()=>chatKey()==='Enter' ? '回车' : '/';
  function mount(session) {
    if (root) return;
    api=session;
    const style=document.createElement('style');
    style.textContent=`
    #coopChat{--chatW:clamp(230px,24vw,340px);display:none;flex-direction:column;gap:6px;box-sizing:border-box;color:var(--line);font-size:14px;line-height:1.5}
    #coopChat.room,#coopChat.game{display:flex}
    #chatLog{list-style:none;margin:0;padding:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#74ad9d66 transparent;
      display:flex;flex-direction:column;gap:2px;min-height:0;user-select:text;overflow-wrap:anywhere}
    #chatLog li{padding:1px 0;text-wrap:pretty}
    #chatLog li b{font-weight:600}
    #chatLog li b::after{content:'：';font-weight:400;color:var(--silt)}
    #chatLog li.sys{color:var(--silt);font-size:12.5px;letter-spacing:.04em}
    #chatLog li.sys::before{content:'— ';opacity:.6}
    #chatForm{display:flex;gap:6px;margin:0}
    #chatInput{flex:1 1 auto;min-width:0;user-select:text;color:var(--line);background:#07161ae6;border:1px solid var(--hair3);border-radius:4px;padding:8px 10px;font:14px var(--f-sans)}
    #chatInput:focus{outline:1px solid var(--beam);outline-offset:-1px}
    #chatForm button{flex:none;margin:0;min-height:0;padding:6px 12px;font-size:13px;border-radius:4px}
    #chatHint{font-size:12px;color:var(--silt);letter-spacing:.05em}
    #chatHint kbd{font-size:11px}
    /* 组队面板左栏 */
    #coopChat.room{height:100%}
    #coopChat.room #chatLog{flex:1 1 auto;contain:size;padding:8px 10px;background:#00100f80;border:1px solid var(--rule,var(--hair2));border-radius:4px}
    #coopChat.room #chatHint{display:none}
    /* 远征中：左侧悬浮，未打字时只显示最近的消息，几秒后淡出 */
    #coopChat.game{position:fixed;left:max(16px,env(safe-area-inset-left));bottom:var(--chatB,260px);width:var(--chatW);
      max-height:calc(100vh - var(--chatT,110px) - var(--chatB,260px));max-height:calc(100dvh - var(--chatT,110px) - var(--chatB,260px));
      z-index:40;justify-content:flex-end;pointer-events:none}
    #coopChat.game #chatLog{flex:0 1 auto;text-shadow:0 1px 2px #000,0 0 6px #000c}
    body:has(:is(#laptop,#mapView):not(.hidden)) #coopChat.game:not(.typing){visibility:hidden}
    #coopChat.game:not(.typing) #chatLog{overflow:hidden;-webkit-mask-image:linear-gradient(transparent,#000 2.5em);mask-image:linear-gradient(transparent,#000 2.5em)}
    /* 淡出用文字颜色，不用 opacity：外面有渐隐遮罩，里面一有透明度动画，浏览器就得把两者单独合成，头一次要现编译，画面能停一秒多 */
    #coopChat.game:not(.typing) #chatLog li.gone,#coopChat.game:not(.typing) #chatLog li.gone *{color:transparent!important;text-shadow:none;transition:color 1.6s,text-shadow 1.6s}
    #coopChat.game:not(.typing) #chatLog li.gone b::after,#coopChat.game:not(.typing) #chatLog li.gone::before{color:transparent;transition:color 1.6s}
    #coopChat.game:not(.typing) #chatLog li.old{display:none}
    #coopChat.game:not(.typing) :is(#chatForm,#chatClose){display:none}
    #coopChat.game.typing{pointer-events:auto;padding:10px;border-radius:8px;background:linear-gradient(#031317e8,#031317f5);border:1px solid var(--hair2);
      box-shadow:0 12px 40px #0008}
    #coopChat.game.typing{max-height:min(calc(100dvh - var(--chatT,110px) - var(--chatB,260px)),440px)}
    #coopChat.game.typing #chatLog{flex:1 1 auto;min-height:110px;text-shadow:none}
    #coopChat.game.typing #chatHint{display:none}
    #coopChat.game:not(.typing) #chatHint{opacity:0;transition:opacity .4s}
    #coopChat.game.recent:not(.typing) #chatHint{opacity:.85}
    #coopChat.game.covered:not(.typing){display:none}
    #chatHead{display:none;justify-content:space-between;align-items:center;font-size:12px;color:var(--silt);letter-spacing:.12em}
    #coopChat.game.typing #chatHead{display:flex}
    #chatClose{background:none;border:0;margin:0;padding:2px 4px;min-height:0;color:var(--silt);font-size:13px}
    #chatClose:hover{color:var(--beam)}
    #chatPill{position:fixed;left:max(14px,env(safe-area-inset-left));bottom:max(14px,env(safe-area-inset-bottom));z-index:40;display:none;align-items:center;gap:6px;
      margin:0;min-height:0;padding:6px 12px;border-radius:999px;font-size:13px;color:var(--line);background:#041b23e6;border:1px solid #659d93}
    #chatPill.show{display:flex}
    #chatPill b{min-width:1.4em;padding:0 5px;border-radius:999px;background:var(--beam);color:#1a1405;font:600 12px/1.5 var(--f-num)}
    #chatPill b:empty{display:none}
    body.touch #coopChat.game{top:auto;bottom:auto;--chatW:min(300px,40vw);font-size:13px}
    body.touch #coopChat.game:not(.typing){top:var(--chatT,120px);max-height:min(28vh,calc(100vh - var(--chatT,120px) - 6px));
      max-height:min(28dvh,calc(100dvh - var(--chatT,120px) - 6px));justify-content:flex-start;width:min(var(--chatW),var(--chatFit,100vw))}
    body.touch #coopChat.game.typing{top:max(8px,env(safe-area-inset-top));max-height:calc(100dvh - 16px);--chatW:min(420px,60vw)}
    body.touch #coopChat.game.typing #chatLog{max-height:30dvh}
    body.touch #chatPill{bottom:auto;top:var(--pillT,40%)}
    body.touch.tFlip :is(#chatPill,#coopChat.game){left:auto;right:max(14px,env(safe-area-inset-right))}`;
    document.head.append(style);
    document.body.insertAdjacentHTML('beforeend',`<aside id="coopChat" aria-label="队伍聊天">
      <div id="chatHead"><span>队伍聊天</span><button id="chatClose" type="button">收起 ×</button></div>
      <ol id="chatLog" aria-live="polite"></ol>
      <form id="chatForm" autocomplete="off"><input id="chatInput" maxlength="120" enterkeyhint="send" aria-label="聊天内容" placeholder="说点什么…"><button type="submit">发送</button></form>
      <div id="chatHint"></div></aside>
      <button id="chatPill" type="button" aria-label="打开队伍聊天">聊天<b></b></button>`);
    root=$('coopChat'); log=$('chatLog'); form=$('chatForm'); input=$('chatInput'); pill=$('chatPill'); hint=$('chatHint');
    form.onsubmit=e=>{ e.preventDefault(); submit(); };
    // 点语音按钮时保留输入光标，键盘 Tab 仍可正常切换按钮。
    root.addEventListener('mousedown',e=>{
      if (e.button===0 && document.activeElement===input && e.target.closest('#voiceBar button')) e.preventDefault();
    });
    input.addEventListener('keydown',e=>{
      e.stopPropagation();
      if (mode==='room' && e.key==='Escape' && !e.isComposing && e.keyCode!==229) {
        e.preventDefault(); input.blur();
      }
    });
    input.addEventListener('keyup',e=>e.stopPropagation());
    $('chatClose').onclick=()=>close();
    pill.onclick=()=>open();
    for (const line of lines) draw(line);
    for (const li of log.children) li.classList.add('gone');
    addEventListener('keydown',hotkey,true);
    // 打字时点到聊天框外面就收起
    addEventListener('pointerdown',e=>{ if (typing && mode==='game' && !root.contains(e.target)) close(); },true);
    addEventListener('resize',()=>{ placed=''; place(); });
    setInterval(sync,400);
  }
  function hotkey(e) {
    if (mode!=='game' || e.repeat || e.isComposing || e.keyCode===229) return;
    if (typing) {
      // 焦点可能已在语音按钮、发送按钮或页面空白处，Esc 只收起聊天。
      if (e.key==='Escape' && !document.querySelector('dialog[open]')) {
        e.preventDefault(); e.stopImmediatePropagation(); close();
      }
      return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const code=e.code==='NumpadEnter' ? 'Enter' : e.code;
    if (code!==chatKey() || cine || document.querySelector('dialog[open]')) return;
    const t=e.target;
    if (t && t!==document.body && t.closest?.('input,textarea,select,button,a,[contenteditable],dialog')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    open();
  }
  // 有草稿时 placeholder 完全看不见。直接在发送键上倒计时，保留输入，计时结束不代发。
  let sendTimer;
  function readyToSend() {
    clearTimeout(sendTimer);
    const button=form.querySelector('button');
    button.disabled=false; button.textContent=bi('发送','Send');
  }
  function waitToSend(ms, offline=false) {
    clearTimeout(sendTimer);
    const button=form.querySelector('button'), until=performance.now()+ms;
    const tick=()=>{
      const left=until-performance.now();
      if (left<=0) return readyToSend();
      button.disabled=true;
      button.textContent=offline ? bi('未连接','Offline') : Math.ceil(left/1000)+bi(' 秒',' s');
      sendTimer=setTimeout(tick,Math.min(500,left+1));
    };
    tick();
  }
  function submit() {
    const text=clean(input.value,120);
    if (!text) { if (mode==='game') close(); return; }
    const now=performance.now();
    said=said.filter(t=>now-t<5000);
    const retry=Math.max(said.length>=5 ? said[0]+5000 : 0,(said.at(-1)??-1e9)+400)-now;
    if (retry>0) return waitToSend(retry);
    if (!api.chat(text)) return waitToSend(1200,true);
    said.push(now);
    input.value='';
    if (mode==='game') close();
  }
  function draw(line) {
    if (!log) return;
    const li=document.createElement('li');
    li.dataset.t=Date.now();
    if (line.sys) { li.className='sys'; li.textContent=line.text; }
    else {
      const who=document.createElement('b'), slot=slotOf(line.from);
      who.textContent=line.name+(line.from===api?.room?.me?'（你）':'');
      who.style.color=slot>=0?COLORS[slot%COLORS.length]:'var(--silt)';
      li.append(who,line.text);
    }
    const stick=log.scrollHeight-log.scrollTop-log.clientHeight<40;
    log.append(li);
    while (log.children.length>80) log.firstElementChild.remove();
    // 远征中未打字时最多显示最近 6 条
    const kids=log.children;
    for (let i=0;i<kids.length;i++) kids[i].classList.toggle('old',i<kids.length-6);
    if (stick || line.from===api?.room?.me) log.scrollTop=log.scrollHeight;
  }
  function add(msg) {
    if (!msg || typeof msg!=='object') return;
    const id=String(msg.id ?? ''), text=clean(msg.text,120);
    if (!id || !text || seen.has(id)) return;
    const line={id,sys:!!msg.sys,from:typeof msg.from==='string'?msg.from:'',name:clean(msg.name,12)||'潜水员',text,at:Number(msg.at)||Date.now()};
    seen.add(id); lines.push(line);
    if (lines.length>80) seen.delete(lines.shift().id);
    if (!root) return;
    draw(line);
    if (line.sys || line.from===api?.room?.me) return;
    if (mode==='game' && !typing) {
      root.classList.add('recent');
      clearTimeout(add.timer); add.timer=setTimeout(()=>root.classList.remove('recent'),9000);
    }
    // 只有聊天被遮住或收成按钮时才计未读
    if (mode==='game' && !typing && (root.classList.contains('covered') || IS_TOUCH)) { unread++; badge(); }
    try { audio.click(.05); } catch {}
  }
  function system(text) { add({id:'sys'+Date.now().toString(36)+'.'+(++serial),sys:true,text}); }
  // 局域网没有服务器，按发送者限流，避免一端刷屏
  function hear(from,name,m) {
    const now=performance.now(), list=(heard.get(from)||[]).filter(t=>now-t<5000);
    if (list.length>=8 || !Number.isSafeInteger(m.id)) return;
    list.push(now); heard.set(from,list);
    add({id:from+':'+m.id,from,name,text:m.text,at:Date.now()});
  }
  function badge() { pill.querySelector('b').textContent=unread?String(Math.min(unread,99)):''; }
  function covered() {
    return game.paused || game.mapOpen || game.packOpen || !!game.corpseOpen || game.stagePickerOpen || RestClock.isOpen ||
      [$('surface'),$('death'),$('panel')].some(el=>el && !el.classList.contains('hidden'));
  }
  function open() {
    if (mode!=='game' || typing) return;
    typing=true; unread=0; badge();
    game.keys={}; Keys.clear(); api.release?.();
    if (IS_TOUCH) resetTouch();
    if (document.pointerLockElement) document.exitPointerLock();
    root.classList.add('typing'); root.classList.remove('recent');
    sync();
    log.scrollTop=log.scrollHeight;
    input.focus({preventScroll:true});
    updateClickHint();
  }
  function close() {
    if (!typing) return;
    typing=false;
    root.classList.remove('typing');
    input.blur();
    sync();
    if (mode==='game' && (game.state==='diving' || Dock.walking()) && !covered()) lockPointer();
    updateClickHint();
  }
  // 远征中避开左上角地点字幕和左下角潜水电脑
  function place() {
    if (mode!=='game' || !root) return;
    const H=innerHeight, comp=$('computer')?.getBoundingClientRect();
    // 上沿让开左上角的地点信息和队伍面板
    const above=['info','coopTeam'].map(id=>$(id)).filter(el=>el && !el.hidden && el.getClientRects().length).map(el=>el.getBoundingClientRect().bottom);
    let t=Math.max(90,...above.map(y=>y+16)), b=24;
    if (IS_TOUCH) {
      // 触屏：聊天按钮放在潜水电脑和充排气按钮下方，消息列在按钮下面
      const flip=document.body.classList.contains('tFlip');
      const bottoms=[flip?'spg':'computer','tLeft'].map(id=>$(id)).filter(el=>el?.getClientRects().length).map(el=>el.getBoundingClientRect().bottom);
      t=Math.max(56,...bottoms)+8;
      // 消息列不要压到底部物品栏上
      const dock=$('tDock'), dr=dock?.getClientRects().length ? dock.getBoundingClientRect() : null;
      const side=root.getBoundingClientRect();
      const fit=dr && dr.top<t+38+H*.28 ? Math.max(150,flip?side.right-dr.right-10:dr.left-side.left-10) : 0;
      const p=`${t}|${fit}`;
      if (placed===p) return;
      placed=p;
      pill.style.setProperty('--pillT',t+'px'); root.style.setProperty('--chatT',(t+38)+'px');
      root.style.setProperty('--chatFit',fit?fit+'px':'100vw');
      return;
    }
    if (comp?.height && comp.top>H*.35) b=H-comp.top+16;
    // 窄屏时状态条移到潜水电脑上方，聊天再往上让
    const st=$('status'), sr=st?.getClientRects().length ? st.getBoundingClientRect() : null;
    if (sr && sr.left<root.getBoundingClientRect().left+root.offsetWidth && sr.top>H*.35) b=Math.max(b,H-sr.top+12);
    const p=`${t}|${b}`;
    if (placed===p) return;
    placed=p;
    root.style.setProperty('--chatT',t+'px'); root.style.setProperty('--chatB',b+'px');
  }
  // 根据房间与远征状态决定聊天放在哪里
  function sync() {
    if (!root || !api) return;
    const dialog=$('coopDialog'), slot=$('coopChatSlot');
    const next=!api.room ? '' : api.started ? 'game' : api.waiting || (dialog?.open && !$('coopRoom').hidden) ? 'room' : '';
    if (next!==mode) {
      if (typing && next!=='game') { typing=false; root.classList.remove('typing'); }
      mode=next; placed='';
      root.classList.toggle('room',mode==='room'); root.classList.toggle('game',mode==='game');
      if (mode==='room') { slot.append(root); unread=0; badge(); }
      else if (root.parentElement!==document.body) document.body.append(root);
      log.scrollTop=log.scrollHeight;
    }
    const hide=mode==='game' && covered();
    root.classList.toggle('covered',hide);
    pill.classList.toggle('show',mode==='game' && !typing && (hide || IS_TOUCH));
    if (mode==='game') {
      place();
      // 未打字时，14 秒前的消息淡出
      const now=Date.now();
      for (const li of log.children) if (!li.classList.contains('gone') && now-li.dataset.t>14000) li.classList.add('gone');
      const text=IS_TOUCH?'':`<kbd>${keyLabel()}</kbd> 聊天与语音`;
      if (hint.innerHTML!==text) hint.innerHTML=text;
    }
  }
  return {
    mount,add,system,hear,sync,open,close,clean,
    clear() {
      lines.length=said.length=0; seen.clear(); heard.clear(); unread=0;
      if (input) { input.value=''; readyToSend(); }
      if (log) log.replaceChildren();
      if (pill) badge();
    },
    load(list) { if (Array.isArray(list)) list.slice(-80).forEach(add); },
    dump:()=>lines.slice(-40),
    recent:n=>lines.filter(l=>!l.sys).slice(-n),
    get typing(){ return typing; },
    get keyLabel(){ return keyLabel(); },
  };
})();
