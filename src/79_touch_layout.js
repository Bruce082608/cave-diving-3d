// 触屏按键布局：大小、不透明度、左右手互换和逐个拖动。位置存成相对默认位置的屏幕比例，换全屏或换手机后仍然贴合。
const TouchLayout = (() => {
  const NAMES={tStick:'摇杆',tAct:'交互',tUp:'上浮',tBoost:'冲刺',tDown:'下潜',tCtx:'换气等小键',
    tInf:'充气',tDef:'放气',tCalm:'稳呼吸',tDock:'底部托盘',tSys:'全屏和暂停'};
  const IDS=Object.keys(NAMES);
  let editing=false, drag=null, bar=null, restore=null;
  const scale=()=>clamp(Number(SETTINGS.touchScale)||1,.8,1.3);
  const alpha=()=>clamp(Number(SETTINGS.touchAlpha)||1,.35,1);
  const off=id=>{
    const p=SETTINGS.touchPos?.[id];
    return Array.isArray(p) && p.every(Number.isFinite)?p:[0,0];
  };
  // 摇杆固定在一侧下方，避开浮力键和底部的工具托盘
  function stick() {
    const k=scale(), r=60*k, [ox,oy]=off('tStick');
    const side=Math.max(140*k,innerWidth*.2);
    const x=(SETTINGS.touchFlip?innerWidth-side:side)+ox*innerWidth, y=innerHeight-Math.max(104*k,innerHeight*.29)+oy*innerHeight;
    return [clamp(x,r,Math.max(r,innerWidth-r)),clamp(y,r,Math.max(r,innerHeight-r))];
  }
  // 整个按键留在屏幕里。托盘只能放在下半屏，免得盖住仪表。
  function inside(el,x,y) {
    const r=el.getBoundingClientRect(), pad=4, top=el.id==='tDock'?innerHeight/2:pad;
    if (!r.width) return [x,y];
    return [x+clamp(0,pad-r.left,Math.max(pad-r.left,innerWidth-pad-r.right)),
      y+clamp(0,top-r.top,Math.max(top-r.top,innerHeight-pad-r.bottom))];
  }
  function move(id) {
    const el=$(id), [ox,oy]=off(id);
    if (!ox && !oy) { el.style.transform=''; if (id==='tDock') $('tStack')?.style.removeProperty('transform'); return; }
    let x=ox*innerWidth, y=oy*innerHeight;
    el.style.transform=`translate(${x}px,${y}px)`;
    [x,y]=inside(el,x,y);
    el.style.transform=`translate(${x}px,${y}px)`;
    // 提示叠一直排在托盘上方，跟着托盘走
    if (id==='tDock' && $('tStack')) $('tStack').style.transform=`translate(${x}px,${y}px)`;
  }
  function apply() {
    if (!IS_TOUCH) return;
    const b=document.body;
    b.style.setProperty('--tk',scale());
    b.style.setProperty('--ta',alpha());
    b.classList.toggle('tFlip',!!SETTINGS.touchFlip);
    b.classList.toggle('tNames',!!SETTINGS.touchNames);
    for (const id of IDS) if (id!=='tStick') move(id);
    if (touch.stickId==null) { const [x,y]=stick(); placeStick(x,y,0,0,false); }
  }
  // 左右互换时，自定义的位置跟着镜像
  function flip(on) {
    SETTINGS.touchFlip=!!on;
    for (const p of Object.values(SETTINGS.touchPos||{})) if (Array.isArray(p)) p[0]=-p[0];
    saveSettings(); apply();
  }
  const pick=e=>IDS.map(id=>$(id)).find(el=>el.id==='tStick'
    ?Math.hypot(e.clientX-parseFloat(el.style.left),e.clientY-parseFloat(el.style.top))<62*scale()
    :el.contains(e.target));
  // 圆形按键按圆算，其余按矩形算，返回两者是否压住
  function touching(a,b) {
    if (a.round && b.round) return Math.hypot(a.x-b.x,a.y-b.y)<a.r.width/2+b.r.width/2-3;
    if (b.round) [a,b]=[b,a];
    if (a.round) return Math.hypot(a.x-clamp(a.x,b.r.left,b.r.right),a.y-clamp(a.y,b.r.top,b.r.bottom))<a.r.width/2-3;
    return a.r.left<b.r.right-3 && b.r.left<a.r.right-3 && a.r.top<b.r.bottom-3 && b.r.top<a.r.bottom-3;
  }
  // 按键之间互相压住时描红，仍可保存
  function clash() {
    const list=IDS.map(id=>{
      const el=$(id), r=el.getBoundingClientRect();
      return {el,r,x:r.x+r.width/2,y:r.y+r.height/2,round:/^t(Stick|Act)$/.test(id)};
    }).filter(o=>o.r.width);
    let any=false;
    for (const a of list) {
      const hit=list.some(b=>b!==a && touching(a,b));
      a.el.classList.toggle('clash',hit); any=any||hit;
    }
    bar.querySelector('p').textContent=any?'红圈里的按键互相压住了，挪开会更好按':'按住任意按键拖到顺手的地方';
  }
  function down(e) {
    if (e.target.closest?.('#tEditBar')) return;
    e.preventDefault(); e.stopPropagation();
    const el=!drag && pick(e);
    if (!el) return;
    const [ox,oy]=off(el.id);
    drag={id:el.id,pid:e.pointerId,x:e.clientX,y:e.clientY,ox:ox*innerWidth,oy:oy*innerHeight};
    el.classList.add('moving');
  }
  function drift(e) {
    if (!drag || e.pointerId!==drag.pid) return;
    e.preventDefault(); e.stopPropagation();
    const id=drag.id, el=$(id);
    let x=drag.ox+e.clientX-drag.x, y=drag.oy+e.clientY-drag.y;
    if (id==='tStick') {
      const pos=SETTINGS.touchPos; pos[id]=[0,0];
      const [bx,by]=stick(), r=60*scale();
      x=clamp(bx+x,r,innerWidth-r)-bx; y=clamp(by+y,r,innerHeight-r)-by;
    } else { el.style.transform=`translate(${x}px,${y}px)`; [x,y]=inside(el,x,y); }
    SETTINGS.touchPos[id]=[x/innerWidth,y/innerHeight];
    if (id==='tStick') { const [a,b]=stick(); placeStick(a,b,0,0,false); } else move(id);
    clash();
  }
  function up(e) {
    if (!drag || e.pointerId!==drag.pid) return;
    e.stopPropagation();
    $(drag.id).classList.remove('moving');
    drag=null; saveSettings();
  }
  function edit() {
    if (!IS_TOUCH || editing) return;
    const ui=$('touchUI');
    resetTouch();
    SETTINGS.touchPos={...SETTINGS.touchPos};
    editing=true;
    const hidden=ui.classList.contains('hidden');
    restore=()=>ui.classList.toggle('hidden',hidden);
    ui.classList.remove('hidden');
    document.body.classList.add('tEdit');
    if (!bar) {
      bar=document.createElement('div'); bar.id='tEditBar';
      bar.innerHTML='<b>调整按键位置</b><p role="status"></p><div><button type="button" class="sm" id="tEditReset">恢复默认</button><button type="button" class="sm primary" id="tEditDone">完成</button></div>';
      ui.append(bar);
      const reset=()=>{ SETTINGS.touchPos={}; saveSettings(); apply(); clash(); };
      // 刚拖完就点时，部分浏览器不再合成 click，松手时直接执行。
      for (const [id,run] of [['tEditReset',reset],['tEditDone',done]]) {
        const b=bar.querySelector('#'+id);
        b.onclick=run;
        b.addEventListener('touchend',e=>{ if (e.cancelable) e.preventDefault(); run(); });
      }
    }
    bar.hidden=false;
    ui.addEventListener('pointerdown',down,true); ui.addEventListener('pointermove',drift,true);
    ui.addEventListener('pointerup',up,true); ui.addEventListener('pointercancel',up,true);
    apply(); clash();
  }
  function done() {
    if (!editing) return;
    const ui=$('touchUI');
    editing=false; drag=null; bar.hidden=true;
    for (const id of IDS) $(id).classList.remove('clash','moving');
    ui.removeEventListener('pointerdown',down,true); ui.removeEventListener('pointermove',drift,true);
    ui.removeEventListener('pointerup',up,true); ui.removeEventListener('pointercancel',up,true);
    document.body.classList.remove('tEdit');
    restore?.(); restore=null;
    saveSettings(); apply();
  }
  // 底部工具和系统键几秒不碰就变淡，碰一下恢复。入水后先显示一会儿按键名称。
  let quiet=0, intro=0;
  function wake() {
    document.body.classList.remove('tQuiet');
    clearTimeout(quiet); quiet=setTimeout(()=>document.body.classList.add('tQuiet'),5000);
  }
  function greet() {
    document.body.classList.add('tIntro'); wake();
    clearTimeout(intro); intro=setTimeout(()=>document.body.classList.remove('tIntro'),9000);
  }
  return {wake,greet,apply,flip,edit,done,stick,scale,get editing(){return editing;}};
})();
