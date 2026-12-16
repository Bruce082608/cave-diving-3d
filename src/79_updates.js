// 发布新一期时在最前面添加条目，已读标记不随存档切换。
function mountUpdates() {
  const issues=[{
    id:'01', title:'跟着队友的水流进洞',
    items:[
      ['洞口对齐','不同画质下的队友现在共用同一套洞壁。出发前会核对地图，避免你游进洞口，队友却看见你钻进岩壁。'],
      ['水下尾流','踢蹼会留下两道交替散开的水波。启动推进器后，身后的喷流更长。'],
      ['共享扬沙','贴底游动扬起的泥沙也会挡住后方队友的视线。在窄洞里，给前面的潜水员多留一点距离。']
    ]
  }];
  const key='cave.updates.read', latest=issues[0].id;
  const dialog=document.createElement('dialog');
  dialog.id='updateLog'; dialog.setAttribute('aria-labelledby','updateTitle');
  dialog.innerHTML=`<header id="updateTitle">更新日志 <span>好友远征</span></header>
    ${issues.map(issue=>`<article><h2><small>№ ${issue.id}</small>${issue.title}</h2>
      ${issue.items.map(([title,text])=>`<p><strong>${title}</strong>${text}</p>`).join('')}</article>`).join('')}
    <form method="dialog"><button autofocus>我知道了</button></form>`;
  document.body.append(dialog);
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  dialog.onclose=()=>{ try { localStorage.setItem(key,latest); } catch {} };
  $('btnUpdates').onclick=()=>dialog.showModal();
  let read=false;
  try { read=localStorage.getItem(key)===latest; } catch {}
  if (!read && !game.coop && !document.querySelector('dialog[open]')) dialog.showModal();
}
