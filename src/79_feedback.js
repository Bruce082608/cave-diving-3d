// 留言只存于信箱服务。本地仅记录作者提醒偏好和已读版本，不保存密钥。
function mountFeedback() {
  const dialog=$('feedbackDialog'), feed=$('mailPosts'), scroll=$('mailScroll'), more=$('mailMore');
  const body=$('mailBody'), kind=$('mailKind'), result=$('mailResult'), state=$('mailState');
  const filter=$('mailFilter'), login=$('mailLogin'), auth=$('mailAuth'), notify=$('mailNotify');
  const entries=[$('btnFeedback'),$('btnPFeedback')];
  const external=location.protocol==='file:' || location.origin==='http://43.129.24.162:8080';
  const url=(external?'https://cavediving3d.com':'')+'/feedback';
  const canLogin=!external && window.isSecureContext;
  let author=false, busy=false, target=null, draft='', events, rev=-1, cursor, request=0;
  function pref(k,v) {
    try {
      if (v===undefined) return localStorage.getItem('cave.mail.'+k);
      localStorage.setItem('cave.mail.'+k,String(v));
    } catch {}
  }
  function badge(on) {
    for (const e of entries) e.classList.toggle('hasMail',on);
  }
  function identity(active) {
    author=active;
    auth.hidden=!canLogin;
    auth.textContent=author?'退出作者':'作者登录';
    notify.hidden=!author || !('Notification' in window);
    notify.textContent=pref('notify')==='1'?'关闭桌面提醒':'开启桌面提醒';
    if (canLogin) pref('author',author?1:0);
    if (author) login.hidden=true;
    else if (!dialog.open) disconnect();
  }
  async function api(path='',data) {
    let response, json;
    try {
      response=await fetch(url+path,{
        credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000),
        ...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
      });
      json=await response.json();
    } catch { throw Error('信箱暂时连不上，请联网后重试'); }
    if (!response.ok) {
      if (author && response.status===403) identity(false);
      throw Error(json.error || '操作失败，请重试');
    }
    return json;
  }
  // SSE 只通知版本号，正文始终通过带筛选和分页的接口读取。
  function disconnect() { events?.close(); events=null; }
  function connect() {
    if (events || !window.EventSource) return;
    events=new EventSource(url+'/events');
    events.onmessage=e=>{
      const next=Number(e.data);
      if (next<=rev || busy) return;
      if (dialog.open) refresh();
      else if (author) {
        rev=next;
        badge(true);
        if (pref('notify')==='1' && window.Notification?.permission==='granted') {
          try { new Notification('洞穴潜水 · 反馈信箱',{body:'有新动态，打开信箱查看。',tag:'cave-mail'}); } catch {}
        }
      }
    };
    events.onerror=()=>{ if (dialog.open) state.textContent='实时连接中断，可手动刷新'; };
    events.onopen=()=>{ if (dialog.open && state.textContent.startsWith('实时')) state.textContent=''; };
  }
  const stamp=t=>new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
  function node(tag,text) {
    const el=document.createElement(tag);
    el.textContent=text;
    return el;
  }
  function card(p) {
    const post=node('article',''), head=node('div','');
    head.className='mailTools';
    head.append(node('b',p.kind==='bug'?'游戏问题':'意见建议'),node('small','#'+p.id+' · '+stamp(p.created)));
    post.append(head,node('p',p.body));
    if (p.reply) {
      const answer=node('blockquote','');
      answer.append(node('b','作者回复　'),node('small',stamp(p.replied)),node('p',p.reply));
      post.append(answer);
    }
    if (author) {
      const reply=node('button',p.reply?'修改回复':'回复'), hide=node('button','隐藏');
      reply.onclick=()=>{ if (!busy) compose(p); };
      hide.onclick=async()=>{
        if (!busy && await stationConfirm('隐藏第 '+p.id+' 条留言？','这条留言和回复将对全服玩家隐藏。','确认隐藏') && !busy && dialog.open) write('/hide',{id:p.id,changed:p.changed},()=>{
          if (target?.id===p.id) compose(null);
          result.textContent='已隐藏这条留言';
        });
      };
      post.append(reply,hide);
    }
    return post;
  }
  async function refresh(append=false,top=false) {
    if (!dialog.open) return;
    const ticket=++request;
    state.textContent='正在收信…';
    more.disabled=true;
    try {
      const page=await api('?filter='+filter.value+(append?'&before='+cursor:''));
      if (ticket!==request) return;
      if (append && (page.rev!==rev || page.author!==author)) return refresh();
      identity(page.author);
      rev=page.rev;
      pref('seen',rev);
      badge(false);
      if (!append) feed.replaceChildren();
      for (const p of page.posts) feed.append(card(p));
      if (!feed.children.length) feed.append(node('p',filter.value==='all'?'还没有留言。来写第一封信吧。':'暂时没有符合条件的留言。'));
      if (top) scroll.scrollTop=0;
      cursor=page.posts.at(-1)?.changed;
      more.hidden=!page.more;
      state.textContent='';
      if (events?.readyState===2) disconnect();
      connect();
    } catch(e) { if (ticket===request) state.textContent=e.message; }
    finally { if (ticket===request) more.disabled=false; }
  }
  function compose(post) {
    if (!target) draft=body.value;
    target=post;
    kind.hidden=!!post;
    $('mailCancel').hidden=!post;
    $('mailLabel').textContent=post?'回复 #'+post.id:'写留言';
    $('mailSend').textContent=post?'公开回复':'公开留言';
    body.value=post?post.reply || '':draft;
    result.textContent='';
    body.oninput();
    kind.onchange();
    if (post) { showWriting(true); body.focus(); }
  }
  async function write(path,data,success) {
    if (busy) return;
    busy=true;
    ++request;
    state.textContent='';
    result.textContent='提交中…';
    const controls=[...dialog.querySelectorAll('aside input,aside select,aside textarea,aside button')];
    controls.forEach(el=>el.disabled=true);
    try {
      const response=await api(path,data);
      result.textContent='';
      success(response);
    } catch(e) { result.textContent=e.message; }
    finally {
      busy=false;
      controls.forEach(el=>el.disabled=false);
      await refresh(false,true);
    }
  }
  body.oninput=()=>{ $('mailCount').textContent=body.value.length+' / 600'; };
  kind.onchange=()=>{
    body.placeholder=target?'写给这位潜水员的公开回复':kind.value==='bug'?'遇到了什么问题？可以写下当时的操作和游戏模式。':'你希望游戏有哪些改进？';
  };
  $('mailCancel').onclick=()=>compose(null);
  $('mailForm').onsubmit=e=>{
    e.preventDefault();
    if (!body.value.trim()) { result.textContent='请先写点内容'; return; }
    const data=target?{id:target.id,changed:target.changed}:{kind:kind.value};
    write(target?'/reply':'',{...data,body:body.value},()=>{
      const replying=!!target;
      if (!replying) body.value='';
      compose(null);
      filter.value='all';
      result.textContent=replying?'回复已公开':'已投递，全服可见';
      showWriting(false);
    });
  };
  auth.onclick=()=>{
    if (author) write('/logout',{},()=>{ identity(false); compose(null); pref('notify',0); });
    else {
      login.hidden=!login.hidden;
      if (!login.hidden) $('mailKey').focus();
      else $('mailKey').value='';
    }
  };
  login.onsubmit=e=>{
    e.preventDefault();
    const key=$('mailKey').value.trim();
    $('mailKey').value='';
    write('/login',{key},()=>{ identity(true); result.textContent='已登录，可在留言下回复'; showWriting(false); });
  };
  notify.onclick=async()=>{
    if (pref('notify')==='1') pref('notify',0);
    else if (await Notification.requestPermission()==='granted') pref('notify',1);
    else { result.textContent='请在浏览器中允许桌面通知'; return; }
    result.textContent=pref('notify')==='1'?'游戏页面打开时会提醒你':'已关闭桌面提醒';
    identity(author);
  };
  function showWriting(on) {
    dialog.classList.toggle('writing',on);
    $('mailSwitch').textContent=on?'看留言':'写留言';
  }
  $('mailSwitch').onclick=()=>showWriting(!dialog.classList.contains('writing'));
  filter.onchange=$('mailRefresh').onclick=()=>refresh(false,true);
  more.onclick=()=>refresh(true);
  $('mailClose').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    ++request;
    login.hidden=true;
    $('mailKey').value='';
    if (!author) disconnect();
  };
  dialog.onkeydown=dialog.onkeyup=e=>e.stopPropagation();
  for (const el of entries) el.onclick=()=>{
    dialog.showModal();
    showWriting(!!target);
    refresh(false,true);
  };
  const remembered=canLogin && pref('author')==='1';
  auth.hidden=!canLogin;
  if (remembered) api().then(page=>{
    if (dialog.open) return;
    identity(page.author);
    if (!author) return;
    rev=page.rev;
    badge(rev>Number(pref('seen')));
    connect();
  }).catch(()=>{});
}
