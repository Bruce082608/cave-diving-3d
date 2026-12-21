// 远征地图选择。仅房主读取本地存档，选择另一张图时不切换主菜单的活动存档。
const CoopPlan=(()=>{
  let api, dialog, slots;
  const slotLabel=i=>'存档 0'+(i+1);
  const current=()=>Number($('routeSlot').value);
  const difficulty=s=>Object.hasOwn(DIFFICULTIES,s?.difficulty)?s.difficulty:'normal';
  // 难度只决定本次远征。比存档更容易时测绘不写回，避免用休闲远征替高难度存档探图。
  const rank=d=>Object.keys(DIFFICULTIES).indexOf(d);
  const keeps=(diff,s)=>!s || rank(diff)>=rank(difficulty(s));
  function mount(session) {
    api=session;
    const style=document.createElement('style');
    style.textContent=`
    #coopDialog #coopMarkerLabel{display:flex;align-items:center;gap:8px;font:14px var(--f-sans);cursor:pointer}
    #coopDialog #coopMarkers{flex:none;margin:0;width:18px;height:18px;accent-color:#6ce4b9}
    #coopSource,#coopMapBar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:#b9dbce;font-size:13px}
    #coopSource span,#coopMapBar span{flex:1;min-width:140px}
    #coopDialog #coopChoose{flex:0 0 auto;padding:6px 12px;min-height:34px;font-size:14px;color:#80e4c3}
    #routeDialog{width:min(490px,92vw);max-height:88dvh;box-sizing:border-box;border:1px solid #54857a;
      border-radius:12px;background:linear-gradient(145deg,#102e30,#05181b);color:#ecedda;padding:clamp(14px,3vw,24px);
      overflow:auto;overscroll-behavior:contain;font:15px/1.5 var(--f-sans)}
    #routeDialog::backdrop{background:#010b10bd}
    #routeDialog,#routeDialog *{touch-action:pan-y}
    #routeDialog h2{font:600 22px var(--f-sans);margin:0 0 16px}
    #routeDialog label{display:flex;align-items:center;gap:8px;justify-content:space-between;padding:9px 0;border-bottom:1px solid #93bfb82e}
    #routeDialog select{background:#062023;color:#c0efdb;padding:8px;border:1px solid #527871;border-radius:5px;min-width:0;font:inherit;max-width:78%}
    #routeDialog label:first-of-type{display:grid;grid-template-columns:minmax(0,1fr);border:0;padding:0 0 6px}
    #routeDialog #routeSlot{width:100%;max-width:none}
    #routeDialog input{width:20px;height:20px;accent-color:#6ce4b9}
    #routeDialog p{color:#b4c8be;margin:10px 0;font:14px/1.55 var(--f-sans)}
    #routeDialog #routeNote{color:#edce8b}
    #routeDialog footer{display:flex;gap:10px;justify-content:flex-end;margin-top:16px}
    #routeDialog button{min-height:40px;padding:6px 14px}
    #routeDialog select:disabled{opacity:.8}
    `;
    document.head.append(style);
    dialog=document.createElement('dialog');
    dialog.id='routeDialog'; dialog.setAttribute('aria-labelledby','routeTitle');
    dialog.innerHTML=`<h2 id="routeTitle">远征地图与初始设置</h2>
      <label>房主的本地存档<select id="routeSlot"></select></label>
      <label>本次难度<select id="routeDifficulty"><option value="casual">休闲</option><option value="normal">正常</option><option value="real">完全拟真</option></select></label>
      <p id="routeDesc"></p>
      <label>简化浮力<input id="routeBuoy" type="checkbox"></label>
      <label>水下自动回正<input id="routeLevel" type="checkbox"></label>
      <p id="routeNote" role="status"></p><footer><button id="routeBack">取消</button><button id="routeApply" class="primary"></button></footer>`;
    document.body.append(dialog);
    dialog.onkeydown=e=>e.stopPropagation();
    $('coopChoose').onclick=open;
    $('routeSlot').onchange=()=>sync(true);
    $('routeDifficulty').onchange=()=>sync(false);
    $('routeBack').onclick=()=>dialog.close();
    $('routeApply').onclick=apply;
  }
  function open() {
    const select=$('routeSlot');
    select.replaceChildren();
    slots=loadAllSlots();
    slots[game.slot]={...slots[game.slot],seed:game.world.seed,difficulty:game.difficulty,setup:game.diveSetup||SETTINGS,exploreFrac:game.explore.frac};
    slots.forEach((s,i)=>{
      const title=s?slotLabel(i)+(i===game.slot?' · 当前':'')+' · #'+s.seed+' · '+DIFFICULTIES[difficulty(s)].name+' · 已探索 '+((s.exploreFrac||0)*100).toFixed(1)+'%'
        :'＋ 新建随机地图 · '+slotLabel(i);
      select.add(new Option(title,i));
    });
    select.value=String(api.choice().slot);
    sync(true);
    dialog.showModal(); dialog.scrollTop=0;
  }
  function sync(reset) {
    const i=current(), s=slots[i], diff=$('routeDifficulty'), plan=api.choice();
    if (reset) diff.value=plan.slot===i && plan.seed===s?.seed?plan.difficulty:difficulty(s);
    const d=DIFFICULTIES[diff.value];
    const setup=diveSetup(d.id,s && plan.slot===i && s.seed===plan.seed?plan.setup:s?.setup);
    $('routeDesc').textContent=d.desc;
    $('routeBuoy').checked=setup.buoyancy==='easy'; $('routeBuoy').disabled=d.lockBuoy;
    $('routeLevel').checked=setup.autoLevel; $('routeLevel').disabled=d.id!=='normal';
    $('routeApply').textContent=s?'选用地图':'新建并选用';
    const own=s && DIFFICULTIES[difficulty(s)].name, same=s && difficulty(s)===d.id;
    $('routeNote').textContent=(!s?'将在空位新建随机地图，新存档的难度就是所选难度。':same?'':'只有这次远征按「'+d.name+'」进行，'+slotLabel(i)+'仍是「'+own+'」。')+
      '建房后地图和难度固定到房间解散。'+
      (keeps(d.id,s)?'全队测绘写回'+slotLabel(i)+'。':'这次比存档难度低，测绘和布线都不写回'+slotLabel(i)+'。')+
      (slots.every(Boolean)?'存档位已满，可在主菜单管理存档。':'');
  }
  function apply() {
    if (api.room || api.trip || api.reconnecting) return dialog.close();
    const slot=current(), existing=slots[slot], all=loadAllSlots();
    const diff=$('routeDifficulty').value;
    const setup=diveSetup(diff,{buoyancy:$('routeBuoy').checked?'easy':'real',autoLevel:$('routeLevel').checked});
    if (all[slot]?.seed!==existing?.seed) {
      $('routeNote').textContent='这个位置的存档已变化，请取消后重新选择。'; return;
    }
    const seed=existing?.seed ?? genUniqueSeed(slots);
    if (!existing) {
      all[slot]={seed,difficulty:diff,setup,updatedAt:Date.now()};
      try { saveAllSlots(all); }
      catch { $('routeNote').textContent='无法保存，请检查浏览器存储空间。'; return; }
    }
    api.selectMap({slot,seed,difficulty:diff,setup,keep:keeps(diff,existing)});
    dialog.close();
  }
  function refresh() {
    const r=api.room, plan=r?.plan;
    if (dialog.open && r) dialog.close();
    $('coopChoose').hidden=!!r;
    $('coopMapBar').hidden=!plan || !!api.trip;
    if (!r) {
      const s=api.choice();
      $('coopSourceLabel').textContent=slotLabel(s.slot)+(s.slot===game.slot?'（当前）':'')+' · '+DIFFICULTIES[s.difficulty].name+' · #'+s.seed+(s.keep===false?' · 测绘不写回':'');
      return;
    }
    if (!plan || api.trip) return;
    const d=DIFFICULTIES[r.diff]||DIFFICULTIES.normal;
    const setup=diveSetup(d.id,plan.setup);
    $('coopMapLabel').textContent='地图已锁定 · #'+plan.seed+' · '+d.name+' · '+
      (setup.buoyancy==='easy'?'简化浮力':'写实浮力')+' · '+(setup.autoLevel?'自动回正':'自由滚转')+' · 队友标记'+(plan.markers?'开启':'关闭');
  }
  return {mount,refresh};
})();
