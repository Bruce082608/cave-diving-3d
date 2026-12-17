// 锁定视角时，浏览器把鼠标事件都发给游戏画布，clientX/Y 也不再移动。
// 背包和地图共用一个相对光标，沿用面板原有的点击、拖动、提示及缩放逻辑。
const PanelCursor = (() => {
  const cursor=$('panelCursor');
  let panel=null, hover=null, pressed=null, lastClick=null, x=0, y=0;

  function hit() {
    const el=document.elementFromPoint(x,y);
    if (!panel?.contains(el)) return null;
    return el.closest('button,.packItem,.quickSlot,.hook,[data-tip]') || el;
  }
  function send(el,type,e={}) {
    const enterLeave=type==='pointerenter' || type==='pointerleave';
    const EventType=type.startsWith('pointer') ? PointerEvent : MouseEvent;
    el.dispatchEvent(new EventType(type,{
      bubbles:!enterLeave, cancelable:true, view:window, clientX:x, clientY:y,
      pointerType:'mouse', pointerId:e.pointerId, isPrimary:true, button:e.button, buttons:e.buttons,
      shiftKey:e.shiftKey, ctrlKey:e.ctrlKey, altKey:e.altKey, metaKey:e.metaKey,
      detail:type==='dblclick' ? 2 : type==='click' ? 1 : 0
    }));
  }
  function highlight(el) {
    if (hover===el) return;
    if (hover) {
      hover.classList.remove('panelHover');
      send(hover,'pointerleave');
    }
    hover=el;
    if (hover) {
      hover.classList.add('panelHover');
      send(hover,'pointerenter');
    }
  }
  function move(dx,dy) {
    x=clamp(x+dx,0,innerWidth-1);
    y=clamp(y+dy,0,innerHeight-1);
    cursor.style.transform=`translate3d(${x}px,${y}px,0)`;
    highlight(hit());
  }
  function cancel() {
    if (pressed) send(pressed.el,'pointercancel',pressed);
    pressed=lastClick=null;
    highlight(null);
  }
  function sync() {
    const locked=!IS_TOUCH && document.pointerLockElement===canvas;
    const next=locked && game.packOpen ? $('packOverlay') : locked && game.mapOpen ? $('mapView') : null;
    if (next===panel) return;
    cancel();
    panel=next;
    cursor.hidden=!panel;
    if (panel) {
      resetDesktopLook();
      x=innerWidth/2; y=innerHeight/2;
      cursor.style.transform=`translate3d(${x}px,${y}px,0)`;
    }
  }

  // 保留按下时的目标，拖出格子或画布也能收尾。原始坐标不能再传给全局拖拽处理器。
  canvas.addEventListener('pointermove',e=>{
    if (!panel) return;
    e.stopPropagation();
    move(e.movementX,e.movementY);
    if (pressed) {
      if (Math.hypot(x-pressed.x,y-pressed.y)>=5) pressed.dragged=true;
      send(pressed.el,'pointermove',e);
    }
  });
  canvas.addEventListener('pointerdown',e=>{
    if (!panel) return;
    e.stopPropagation();
    const el=hit();
    if (!el || el.disabled || (e.button!==0 && el!==$('mapCanvas'))) return;
    pressed={el,x,y,pointerId:e.pointerId,button:e.button};
    send(el,'pointerdown',e);
  });
  canvas.addEventListener('pointerup',e=>{
    if (!panel) return;
    e.stopPropagation();
    if (!pressed) return;
    const {el,button,dragged}=pressed;
    pressed=null;
    send(el,'pointerup',e);
    if (dragged || button!==0 || el!==hit() || el.disabled) { lastClick=null; return; }
    const now=performance.now();
    const twice=lastClick?.el===el && now-lastClick.time<420 && Math.hypot(x-lastClick.x,y-lastClick.y)<6;
    lastClick=twice ? null : {el,time:now,x,y};
    send(el,'click',e);
    if (twice && el.isConnected && panel?.contains(el)) send(el,'dblclick',e);
  });
  canvas.addEventListener('contextmenu',e=>{ if (panel) e.preventDefault(); });
  canvas.addEventListener('pointercancel',cancel);
  canvas.addEventListener('wheel',e=>{
    if (!panel) return;
    e.preventDefault();
    e.stopPropagation();
    if (game.mapOpen) {
      if (e.deltaY) zoomMapAt(e.deltaY>0 ? .85 : 1.18,x,y);
    }
    else {
      const body=panel.querySelector('.packBody');
      const unit=e.deltaMode===1 ? 16 : e.deltaMode===2 ? body.clientHeight : 1;
      body.scrollBy(e.deltaX*unit,e.deltaY*unit);
      highlight(hit());
    }
  },{passive:false});
  addEventListener('blur',cancel);
  addEventListener('resize',()=>{ if (panel) move(0,0); });
  document.addEventListener('pointerlockchange',sync);
  return {sync};
})();
