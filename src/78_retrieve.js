// 收回自己布的引导绳：握住绳，按住收绳键，按绳长收 1.5–6 秒。永久主绳和队友布的绳不能动。
const LineRetrieve = (() => {
  let t=0, line=null, told=0;
  const length=l=>l.pts.reduce((s,p,i)=>i?s+p.distanceTo(l.pts[i-1]):0,0);
  function held(d) {
    const l=d.onLine && !d.reel.laying && d.lineInfo?.seg.line;
    return l && !l.permanent ? l : null;
  }
  // 返回不能收的原因；空串表示可以收
  function blocked(l) {
    const reason=game.coop?.cutBlock?.(l);
    if (reason) return reason;
    const at=new THREE.Vector3();
    // 气瓶还挂在这条绳上，且旁边没有别的绳能接住它。
    const tied=game.staged.some(st=>LineIndex.nearest(st.np,.35,at)?.seg.line===l && !LineIndex.nearest(st.np,.35,at,l));
    return tied?'绳上还系着气瓶，先取下再收绳':'';
  }
  // 先补满手上的线轴，再用背包空格装整卷，返回实际收回的米数
  function stow(d,meters) {
    let room=d.inv.filter(it=>it.type==='reel').length*REEL_UNIT-d.reel.left;
    while (room<meters-.05) {
      let slot=PackGrid.findSlot(d.inv,1,1);
      if (!slot && PackGrid.compact(d.inv)) slot=PackGrid.findSlot(d.inv,1,1);
      if (!slot) break;
      d.inv.push(PackGrid.makeItem('reel',slot.x,slot.y));
      room+=REEL_UNIT;
    }
    const take=Math.max(0,Math.min(meters,room));
    d.reel.left+=take;
    d.syncReelInv();
    return take;
  }
  // 从世界里拿掉一条绳，自己收绳和收到队友收绳时共用
  function drop(l) {
    const i=game.lines.indexOf(l);
    if (i<0) return false;
    game.lines.splice(i,1);
    LineIndex.removeLine(l);
    const d=game.diver;
    if (d.lineInfo?.seg.line===l) { d.onLine=false; d.lineInfo=null; }
    rebuildLaidLines();
    if (game.mapOpen) UI.drawMap(game);
    return true;
  }
  function finish(l) {
    const d=game.diver, meters=length(l);
    game.coop?.cutLine(l);
    drop(l);
    const back=stow(d,meters);
    audio.click(.16);
    UI.toast('已收回 '+Math.round(meters)+' m 引导绳'+(meters-back>1?'，线轴只装得下 '+Math.round(back)+' m':''),'',4500);
    if (game.packOpen) renderDivePack();
    if (!game.coop) writeSave();
  }
  function update(dt) {
    const d=game.diver, l=game.observer?null:held(d);
    if (!l || !game.keys.retrieve || l!==(line||l)) { t=0; line=null; return; }
    if (!line) {
      const reason=blocked(l);
      if (reason) {
        if (game.t>told) { told=game.t+2.5; UI.toast(reason,'warn',3500); }
        return;
      }
      line=l;
      audio.click(.1);
    }
    t+=dt;
    if (t>=duration(l)) { t=0; line=null; finish(l); }
  }
  const duration=l=>clamp(1.2+length(l)/25,1.5,6);
  return {
    update,drop,length,
    get ready() { return !!held(game.diver); },
    get progress() { return line?clamp(t/duration(line),0,1):0; },
  };
})();
