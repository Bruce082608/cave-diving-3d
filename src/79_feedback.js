// 留言只存于信箱服务。本地仅记录作者提醒偏好和已读版本，不保存密钥。
function mountFeedback() {
  const dialog=$('feedbackDialog'), feed=$('mailPosts'), scroll=$('mailScroll'), more=$('mailMore');
  const body=$('mailBody'), kind=$('mailKind'), result=$('mailResult'), state=$('mailState');
  const filter=$('mailFilter'), sort=$('mailSort'), login=$('mailLogin'), auth=$('mailAuth'), notify=$('mailNotify');
  const status=$('mailStatus'), note=$('mailLoginNote');
  const STATUS={accepted:'已采纳',done:'已上线',declined:'暂不做'};
  const entries=[$('btnFeedback'),$('btnPFeedback')];
  const external=location.protocol==='file:' || location.origin==='http://43.129.24.162:8080';
  const url=(external?'https://cavediving3d.com':'')+'/feedback';
  const canLogin=!external && window.isSecureContext;
  // target 是待回复的留言列表，单条回复和统一回复共用。picked 按编号记住勾选的留言。
  let author=false, busy=false, dropped=false, target=null, draft='', events, rev=-1, cursor, shown=0, request=0;
  const picked=new Map();
  const batchLimit=100;  // 与信箱服务的一次统一回复上限相同
  let voter=pref('voter'), voted;
  if (!/^[a-f0-9]{32}$/.test(voter||'')) {
    voter=[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('');
    pref('voter',voter);
  }
  try { voted=new Set(JSON.parse(pref('voted')||'[]')); } catch { voted=new Set(); }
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
    auth.textContent=author?'退出作者':'作者登录';
    dialog.classList.toggle('author',author);
    $('mailBatch').hidden=!author;
    if (author && !kind.querySelector('[value=notice]')) kind.add(new Option('作者公告 · 固定在顶部','notice'));
    if (!author) { kind.querySelector('[value=notice]')?.remove(); picked.clear(); }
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
    events.onerror=()=>{ if (dialog.open) { dropped=true; state.textContent='实时连接中断，可手动刷新'; } };
    events.onopen=()=>{ if (dialog.open && dropped) state.textContent=''; dropped=false; };
  }
  const stamp=t=>new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
  function node(tag,text) {
    const el=document.createElement(tag);
    el.textContent=text;
    return el;
  }
  function card(p) {
    const notice=p.kind==='notice', post=node('article',''), head=node('div','');
    head.className='mailTools';
    post.classList.toggle('mailNotice',notice);
    head.append(node('b',notice?'作者公告':p.kind==='bug'?'游戏问题':'意见建议'));
    if (p.status) {
      const tag=node('i',STATUS[p.status]||'');
      tag.dataset.status=p.status;
      head.append(tag);
    }
    head.append(node('small',(notice?'':'#'+p.id+' · ')+stamp(p.created)));
    post.append(head,node('p',p.body));
    if (p.reply) {
      const answer=node('blockquote','');
      answer.append(node('b','作者回复　'),node('small',stamp(p.replied)),node('p',p.reply));
      post.append(answer);
    }
    if (!notice) post.append(support(p));
    if (author) {
      const hide=node('button','隐藏');
      if (!notice) {
        const reply=node('button',p.reply?'修改回复':'回复'), choose=node('button','');
        const paint=()=>{ choose.textContent=picked.has(p.id)?'已选':'选中'; choose.setAttribute('aria-pressed',String(picked.has(p.id))); };
        reply.onclick=()=>{ if (!busy) compose([p]); };
        choose.className='mailPick';
        choose.onclick=()=>{ if (picked.has(p.id)) picked.delete(p.id); else pick(p); paint(); batch(); };
        // 别处已经改过这条留言，不要默默替旧勾选换成新版本。
        if (picked.has(p.id) && picked.get(p.id).changed!==p.changed) picked.delete(p.id);
        paint();
        post.append(reply,choose);
      }
      hide.onclick=async()=>{
        if (!busy && await stationConfirm(notice?'撤下这条公告？':'隐藏第 '+p.id+' 条留言？',notice?'公告将对全服玩家隐藏。':'这条留言和回复将对全服玩家隐藏。',notice?'确认撤下':'确认隐藏') && !busy && dialog.open) write('/hide',{id:p.id,changed:p.changed},()=>{
          if (target?.some(t=>t.id===p.id)) compose(null);
          picked.delete(p.id);
          result.textContent=notice?'已撤下公告':'已隐藏这条留言';
        });
      };
      post.append(hide);
    }
    return post;
  }
  // 点赞不占用投递状态，也不重新排列当前列表。
  function support(p) {
    const el=node('button','');
    let count=p.votes||0, waiting=false;
    const paint=()=>{
      const on=voted.has(p.id);
      el.textContent=(on?'已支持':'支持')+(count?' '+count:'');
      el.setAttribute('aria-pressed',String(on));
      el.title=on?'再点一次撤回':'我也遇到了，或者我也想要';
    };
    el.className='mailVote';
    el.onclick=async()=>{
      if (waiting) return;
      waiting=true;
      const on=!voted.has(p.id);
      try {
        const r=await api('/vote',{id:p.id,voter,on});
        count=p.votes=r.votes;
        if (on) voted.add(p.id); else voted.delete(p.id);
        pref('voted',JSON.stringify([...voted].slice(-500)));
      } catch(e) { state.textContent=e.message; }
      waiting=false;
      paint();
    };
    paint();
    return el;
  }
  function pick(p) {
    if (picked.has(p.id)) return true;
    if (picked.size>=batchLimit) {
      state.textContent=bi('一次最多选 100 条','Select up to 100 at a time');
      return false;
    }
    picked.set(p.id,p);
    return true;
  }
  function batch() {
    $('mailPicked').textContent=picked.size?'已选 '+picked.size+' 条':'';
    $('mailPicked').hidden=!picked.size;
    $('mailUnify').disabled=!picked.size;
  }
  let visible=new Map();
  async function refresh(append=false,top=false) {
    if (!dialog.open) return;
    const ticket=++request;
    state.textContent='正在收信…';
    more.disabled=true;
    try {
      const hot=sort.value==='hot';
      const page=await api('?filter='+filter.value+(hot?'&sort=hot':'')+(append?hot?'&skip='+shown:'&before='+cursor:''));
      if (ticket!==request) return;
      if (append && (page.rev!==rev || page.author!==author)) return refresh();
      identity(page.author);
      rev=page.rev;
      pref('seen',rev);
      badge(false);
      if (!append) {
        feed.replaceChildren();
        shown=0;
        visible=new Map();
        if (page.notice) feed.append(card(page.notice));
      }
      shown+=page.posts.length;
      for (const p of page.posts) if (!visible.has(p.id)) { visible.set(p.id,p); feed.append(card(p)); }
      if (author) batch();
      if (!visible.size) feed.append(node('p',filter.value==='all'?'还没有留言。来写第一封信吧。':'暂时没有符合条件的留言。'));
      if (top) scroll.scrollTop=0;
      cursor=page.posts.at(-1)?.changed;
      more.hidden=!page.more;
      state.textContent='';
      if (events?.readyState===2) disconnect();
      connect();
    } catch(e) { if (ticket===request) state.textContent=e.message; }
    finally { if (ticket===request) more.disabled=false; }
  }
  function compose(posts) {
    if (!target) draft=body.value;
    target=posts?.length?posts:null;
    const one=target?.length===1 && target[0];
    kind.hidden=!!target; kind.disabled=!!target;
    status.hidden=!target;
    status.value=one?one.status||'':target?'accepted':'';
    $('mailCancel').hidden=!target;
    $('mailLabel').textContent=one?'回复 #'+one.id:target?'统一回复 '+target.length+' 条':'写留言';
    $('mailSend').textContent=target?'公开回复':'公开留言';
    body.value=one?one.reply || '':target?'':draft;
    result.textContent='';
    body.oninput();
    kind.onchange();
    if (target) { showWriting(true); body.focus(); }
  }
  async function write(path,data,success) {
    if (busy) return;
    busy=true;
    ++request;
    state.textContent='';
    result.textContent='提交中…';
    const controls=[...dialog.querySelectorAll('aside select,aside textarea,aside button,#mailAuth,#mailBatch button,#mailLogin button')];
    controls.forEach(el=>el.disabled=true);
    try {
      const response=await api(path,data);
      result.textContent='';
      success(response);
    } catch(e) { result.textContent=e.message; }
    finally {
      busy=false;
      controls.forEach(el=>el.disabled=false);
      kind.disabled=!!target;
      await refresh(false,true);
    }
  }
  body.oninput=()=>{ $('mailCount').textContent=body.value.length+' / 600'; };
  kind.onchange=()=>{
    const notice=!target && kind.value==='notice';
    body.required=!target;
    body.placeholder=target?target.length>1?'这段回复会写在每条选中的留言下':'写给这位潜水员的公开回复。只改处理状态时可以留空。'
      :notice?'写给全服玩家的公告，会固定在信箱顶部':kind.value==='idea'?'你希望游戏有哪些改进？':'遇到了什么问题？可以写下当时的操作和游戏模式。';
    if (!target) $('mailSend').textContent=notice?'发布公告':'公开留言';
  };
  $('mailCancel').onclick=()=>compose(null);
  $('mailForm').onsubmit=e=>{
    e.preventDefault();
    const text=body.value.trim();
    if (!text && !(target && status.value)) { result.textContent=target?'请写下回复，或选择处理状态':'请先写点内容'; return; }
    if (!target && !kind.value) { result.textContent='请先选择留言类型'; return; }
    const notice=!target && kind.value==='notice';
    const data=target?{items:target.map(p=>({id:p.id,changed:p.changed})),status:status.value||null}:notice?{}:{kind:kind.value};
    write(target?'/reply':notice?'/notice':'',{...data,body:text},()=>{
      const count=target?.length||0;
      if (count) picked.clear(); else { body.value=''; kind.value=''; }
      compose(null);
      if (!count) { filter.value='all'; sort.value='new'; }
      result.textContent=count>1?'已回复 '+count+' 条留言':count?'回复已公开':notice?'公告已发布':'已投递，全服可见';
      showWriting(false);
    });
  };
  function repaintPicks() {
    const notice=feed.querySelector('.mailNotice');
    feed.replaceChildren(...(notice?[notice]:[]),...[...visible.values()].map(card));
    batch();
  }
  $('mailPicked').onclick=()=>{ picked.clear(); repaintPicks(); };
  $('mailAll').onclick=()=>{
    // 旧公告也会出现在时间线里，但公告不能回复，带上一条就会让整批提交失败。
    for (const p of visible.values()) if (p.kind!=='notice' && !p.reply && !p.status && !pick(p)) break;
    repaintPicks();
  };
  $('mailUnify').onclick=()=>{ if (!busy && picked.size) compose([...picked.values()]); };
  auth.onclick=()=>{
    if (author) write('/logout',{},()=>{ identity(false); compose(null); pref('notify',0); });
    else if (login.hidden) {
      login.hidden=false;
      note.textContent=canLogin?'':'请在 https://cavediving3d.com 打开信箱登录。这里只能读写公开留言。';
      $('mailKey').disabled=login.querySelector('.primary').disabled=!canLogin;
      if (canLogin) $('mailKey').focus(); else $('mailLoginBack').focus();
    } else closeLogin();
  };
  function closeLogin() {
    login.hidden=true;
    $('mailKey').value=note.textContent='';
  }
  $('mailLoginBack').onclick=closeLogin;
  login.onsubmit=async e=>{
    e.preventDefault();
    const key=$('mailKey').value.trim();
    if (!key || busy || !canLogin) return;
    note.textContent='正在登录…';
    let ok=false;
    await write('/login',{key},()=>{ ok=true; identity(true); closeLogin(); });
    if (ok) { result.textContent='已登录。可以逐条回复，或选中多条统一回复'; showWriting(false); }
    else { note.textContent=result.textContent; result.textContent=''; $('mailKey').select(); }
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
  filter.onchange=sort.onchange=$('mailRefresh').onclick=()=>refresh(false,true);
  more.onclick=()=>refresh(true);
  $('mailClose').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    ++request;
    closeLogin();
    if (!author) disconnect();
  };
  dialog.onkeydown=dialog.onkeyup=e=>e.stopPropagation();
  // 登录框打开时，Esc 先收起它。
  dialog.addEventListener('cancel',e=>{ if (!login.hidden) { e.preventDefault(); closeLogin(); } });
  for (const el of entries) el.onclick=()=>{
    dialog.showModal();
    showWriting(!!target);
    refresh(false,true);
  };
  const remembered=canLogin && pref('author')==='1';
  if (remembered) api().then(page=>{
    if (dialog.open) return;
    identity(page.author);
    if (!author) return;
    rev=page.rev;
    badge(rev>Number(pref('seen')));
    connect();
  }).catch(()=>{});
}
