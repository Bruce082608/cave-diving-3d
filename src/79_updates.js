// 每期的源文件保存在 updates/，由 build.js 全量打包，按期号从新到旧排列。
function mountUpdates(issues=UPDATE_ARCHIVE) {
  const pageSize=5;
  const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const key='cave.updates.read', latest=issues[0].id;
  const stamp=issue=>`<time datetime="${issue.at}">${issue.at.slice(0,10).replaceAll('-','.')}　${issue.at.slice(11,16)}</time>`;
  const dialog=document.createElement('dialog');
  dialog.id='updateLog'; dialog.setAttribute('aria-label','更新日志');
  dialog.innerHTML=`<section class="notesIndex">
      <div class="notesCode">CAVE DIVING　 /　 FIELD NOTES</div>
      <div class="indexHeading"><h2>更新日志</h2><button id="notesReturn">返回正文 ›</button></div>
      <figure aria-hidden="true">${expeditionSketch()}</figure>
      <div class="notesFind"><input type="search" id="notesSearch" aria-label="搜索更新日志" placeholder="搜索标题、正文或日期" autocomplete="off">
        <button id="notesLatest">回到最新</button></div>
      <nav aria-label="更新目录"></nav>
      <div class="indexPager"><button id="indexPrev" aria-label="上一页目录">‹</button>
        <span id="indexCount" role="status"></span><select id="indexJump" aria-label="跳转目录页"></select>
        <button id="indexNext" aria-label="下一页目录">›</button></div>
    </section>
    <section class="notesPage">
      <header><button id="notesBrowse">‹ 目录</button><span class="notesCode"></span><button id="notesClose" autofocus>合上手记 <span aria-hidden="true">×</span></button></header>
      <article aria-live="polite" aria-atomic="true" tabindex="0"></article>
      <footer><button id="notesPrev">‹ 上一期</button><output></output><button id="notesNext">下一期 ›</button></footer>
    </section>`;
  document.body.append(dialog);
  const article=dialog.querySelector('article'), nav=dialog.querySelector('nav');
  const search=$('notesSearch'), jump=$('indexJump'), mobile=matchMedia('(max-width:700px),(max-height:540px)');
  const all=issues.map((_,i)=>i);
  const normalize=s=>s.toLowerCase().replace(/(\d)[年/月.]/g,'$1-').replace(/(\d)日/g,'$1');
  const searchable=issues.map(i=>normalize([i.id,i.title,i.at.slice(0,16).replace('T',' '),...i.items.flat()].join(' ')));
  let matches=all, page=0;
  const prev=$('notesPrev'), next=$('notesNext'), close=$('notesClose');
  let current=0, touchStart=null, turning;
  // 目录分页和阅读位置独立。目录只创建当前页的按钮，原始档案不裁剪。
  function directory(wanted) {
    const count=Math.ceil(matches.length/pageSize);
    page=Math.max(0,Math.min(wanted,count-1));
    const start=page*pageSize;
    nav.innerHTML=matches.slice(start,start+pageSize).map(i=>{
      const issue=issues[i];
      return `<button data-issue="${i}" aria-current="${i===current?'page':'false'}"><b>${issue.id}</b>
        <span>${escape(issue.title)}${stamp(issue)}</span><i aria-hidden="true">›</i></button>`;
    }).join('') || '<p>没有匹配的记录，请换个关键词。</p>';
    nav.scrollTop=0;
    $('indexCount').textContent=matches===all?`共 ${issues.length} 期`:`找到 ${matches.length} / ${issues.length} 期`;
    $('indexPrev').disabled=page===0;
    $('indexNext').disabled=page+1>=count;
    if (jump.options.length!==count) {
      jump.replaceChildren(...Array.from({length:count},(_,i)=>new Option(`第 ${i+1} / ${count} 页`,i)));
    }
    jump.hidden=count<2;
    jump.selectedIndex=page;
    nav.querySelector('[aria-current=page]')?.scrollIntoView({block:'nearest'});
  }
  function browse(on) {
    dialog.classList.toggle('browsing',on);
    if (mobile.matches && dialog.open) (on?$('notesReturn'):$('notesBrowse')).focus({preventScroll:true});
  }
  function turnIndex(direction) { directory(page+direction); }
  $('indexPrev').onclick=()=>turnIndex(-1);
  $('indexNext').onclick=()=>turnIndex(1);
  jump.onchange=()=>directory(jump.selectedIndex);
  search.oninput=()=>{
    const query=normalize(search.value.trim());
    matches=query?all.filter(i=>searchable[i].includes(query)):all;
    directory(0);
  };
  $('notesBrowse').onclick=()=>{ browse(true); directory(page); };
  $('notesReturn').onclick=()=>browse(false);
  $('notesLatest').onclick=()=>{ search.value=''; matches=all; directory(0); browse(false); show(0); article.scrollTop=0; };
  function show(index,animate=true) {
    if (!issues[index] || (animate && current===index)) return;
    const issue=issues[index];
    turning?.remove(); turning=null;
    if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches && article.animate) {
      // 以装订环为轴，只翻动纸页；不复制带焦点的控件。
      const leaf=document.createElement('div');
      leaf.className='turningSheet'; leaf.setAttribute('aria-hidden','true');
      const forward=index>current;
      if (forward) leaf.innerHTML=article.innerHTML;
      dialog.append(leaf); turning=leaf;
      const anim=leaf.animate([
        {transform:'perspective(1200px) rotateY(0deg)',opacity:1,filter:'brightness(1)'},
        {transform:'perspective(1200px) rotateY(-75deg)',opacity:1,filter:'brightness(.82)',offset:.48},
        {transform:'perspective(1200px) rotateY(-158deg)',opacity:0,filter:'brightness(1.08)'}
      ],{duration:420,easing:'ease-in-out',direction:forward?'normal':'reverse'});
      anim.onfinish=()=>leaf.remove();
    }
    current=index;
    dialog.querySelector('.notesPage .notesCode').textContent=`第 ${issue.id} 期`;
    article.innerHTML=`<h2>${escape(issue.title)}</h2><div class="notesDate">${stamp(issue)}　北京时间</div>
      ${issue.items.map(([title,text])=>`<section><h3>${escape(title)}</h3><p>${escape(text)}</p></section>`).join('')}`;
    if (turning && !turning.hasChildNodes()) turning.innerHTML=article.innerHTML;
    article.scrollTop=0;
    const row=matches.indexOf(index);
    if (row<0) { search.value=''; matches=all; }
    directory(Math.floor((row<0?index:row)/pageSize));
    dialog.querySelector('output').textContent=`${index+1} / ${issues.length}`;
    const focused=document.activeElement;
    prev.disabled=index===0; next.disabled=index===issues.length-1;
    if (focused===prev && prev.disabled) next.focus();
    if (focused===next && next.disabled) prev.focus();
  }
  nav.onclick=e=>{
    const button=e.target.closest('[data-issue]');
    if (!button) return;
    browse(false); show(Number(button.dataset.issue));
    if (!mobile.matches) nav.querySelector('[aria-current=page]')?.focus({preventScroll:true});
  };
  prev.onclick=()=>show(current-1); next.onclick=()=>show(current+1);
  close.onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
    if (e.target!==dialog) return;
    const r=dialog.getBoundingClientRect();
    if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close();
  });
  dialog.addEventListener('keydown',e=>{
    e.stopPropagation();
    if (e.target===search || e.target===jump) return;
    if (mobile.matches && dialog.classList.contains('browsing')) {
      if (e.key==='ArrowLeft' || e.key==='ArrowRight') turnIndex(e.key==='ArrowRight'?1:-1);
      return;
    }
    if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
      e.preventDefault(); show(current+(e.key==='ArrowRight'?1:-1));
    }
  });
  dialog.addEventListener('touchstart',e=>{
    touchStart=e.touches.length===1 && !e.target.closest('input,select,button') ? e.touches[0] : null;
  },{passive:true});
  dialog.addEventListener('touchend',e=>{
    if (!touchStart) return;
    const dx=e.changedTouches[0].clientX-touchStart.clientX, dy=e.changedTouches[0].clientY-touchStart.clientY;
    touchStart=null;
    if (Math.abs(dx)<=45 || Math.abs(dx)<=Math.abs(dy)*1.6) return;
    const step=dx<0?1:-1;
    if (e.target.closest('.notesIndex')) turnIndex(step); else show(current+step);
  },{passive:true});
  const button=$('btnUpdates');
  function checkLayout() {
    if (!dialog.open) return;
    const index=mobile.matches && dialog.classList.contains('browsing');
    const exit=index ? $('notesReturn') : close;
    const r=exit.getBoundingClientRect();
    if (r.width>0 && r.height>0 && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight &&
        (index?nav:article).clientHeight>=32 && exit.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))) return;
    if (dialog.classList.contains('simple')) { dialog.close('unavailable'); return; }
    browse(false);
    dialog.classList.add('simple');
    requestAnimationFrame(checkLayout);
  }
  addEventListener('resize',()=>{ if (dialog.open) requestAnimationFrame(checkLayout); });
  dialog.onclose=()=>{
    turning?.remove(); touchStart=null;
    if (dialog.returnValue==='unavailable') return;
    button.classList.remove('unread');
    try { localStorage.setItem(key,latest); } catch {}
  };
  function open() {
    dialog.returnValue='';
    dialog.classList.remove('simple');
    browse(false); search.value=''; matches=all; show(0,false); dialog.showModal();
    requestAnimationFrame(checkLayout);
  }
  button.onclick=open;
  let read=false;
  try { read=localStorage.getItem(key)===latest; } catch {}
  if (!read && !game.coop) {
    if (document.body.classList.contains('touch') || matchMedia('(pointer:coarse)').matches) button.classList.add('unread');
    else if (!document.querySelector('dialog[open]')) open();
  }
}

// 手记扉页上的单色洞潜速写，线条随纸面缩放。
function expeditionSketch() {
  return `<svg viewBox="0 0 440 166" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs><pattern id="rockHatch" width="5" height="7" patternTransform="rotate(34)" patternUnits="userSpaceOnUse"><path d="M1 0v7" stroke="#163f40" stroke-width="1.5"/></pattern>
      <linearGradient id="waterInk" x2=".1" y2="1"><stop stop-color="#c2d7ba"/><stop offset="1" stop-color="#4e8884"/></linearGradient>
      <linearGradient id="torchInk"><stop stop-color="#ffefa4"/><stop offset="1" stop-color="#f9ecc0" stop-opacity=".08"/></linearGradient></defs>
    <path fill="url(#waterInk)" d="M0 0h440v166H0z"/>
    <path fill="#e9e6ba" opacity=".6" d="M83 0l-68 100L125 0zm53 0L58 132 177 0zm51 0L78 152 220 0z"/>
    <path fill="#397272" d="M0 0h53L22 31l-6 35L0 76zm195 0h245v99l-25-28-20-8-8 14-5-26-23-5-13 9-27-24-29 3-8 27-11-27-33-4-19-16zM0 130l33 6 32-20 31 13 41-8 63 19 55-20 20 6 28-16 22-1 9-35 10 35 36-12 15 10 45-41v100H0z"/>
    <path id="notesRock" fill="#193e40" d="M0 0h38l-19 24L0 54zm230 0h210v81l-18-18-9-30-12-4-7 14-2-20-40-5-13 21-6-15-64-7zM0 85l21 12 15 38 31 6 9-28 6 25 20 9 47-3 22 11 40-3 32-14 41-2 41-18 48-2 20-23 11 6 20-34 16-7v108H0z"/>
    <use href="#notesRock" fill="url(#rockHatch)" opacity=".5" transform="translate(-4 -4)"/>
    <path d="M7 152Q126 115 192 127T350 111L427 83" stroke="#f6d38b" stroke-width="1.6"/>
    <g transform="translate(198 82) rotate(-7)" fill="#102f33" stroke="#102f33" stroke-linejoin="round">
      <path d="M31-4l148-16 4 44L31 0z" fill="url(#torchInk)" stroke="none"/>
      <rect x="-32" y="-15" rx="5" width="41" height="11"/><path d="M-34-9L9-7l6 6-6 8-41 1-15 8-19-7-20 4 18-9 18 3zM-28 2l-23-2-15-17-24-5 21-1 23 13 23-3zM4 4l10 6 19-9-1-4-18 6z"/>
      <circle cx="17" cy="-7" r="9"/><path d="M20-12h7v6h-5z" fill="#e0ce94"/><path d="M-23-13h22M-14-7v12" stroke="#bcab76"/>
      <path d="M-4-14Q20-32 18-1" fill="none" stroke-width="2"/>
      <g fill="none" stroke="#e2edd5"><circle cx="26" cy="-18" r="2"/><circle cx="20" cy="-27" r="3"/><circle cx="24" cy="-39" r="4"/><circle cx="16" cy="-48" r="2"/></g>
    </g>
    <path d="M10 12h420M10 154h420" stroke="#e5dcb5" opacity=".42"/>
  </svg>`;
}
