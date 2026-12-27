// 握住布设的绳，按住收回键，按绳长收 1.5–6 秒；松开绳时，同一个键逐个收回身边的荧光棒和告示牌。
// 联机时谁布的都能收，永久主绳不能动。
const LineRetrieve = (() => {
  let t=0, line=null, stick=null, mode='', told=0;
  const REACH=1.8, PICK=.5;
  const length=l=>l.pts.reduce((s,p,i)=>i?s+p.distanceTo(l.pts[i-1]):0,0);
  function held(d) {
    const l=d.onLine && !d.reel.laying && d.lineInfo?.seg.line;
    return l && !l.permanent ? l : null;
  }
  // 返回不能收的原因；空串表示可以收
  function blocked(l) {
    const reason=game.coop?.cutBlock?.(l);
    if (reason || !l) return reason||'';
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
  function nearGlow(d) {
    if (d.onLine || game.observer) return null;
    let best=null, dist=REACH*REACH;
    for (const g of game.glowsticks) {
      const q=g.pos.distanceToSquared(d.pos);
      if (q<dist) { best=g; dist=q; }
    }
    return best;
  }
  // 荧光棒和告示牌按距离取最近的一个。
  function loose(d) {
    const g=nearGlow(d), s=Signs.near(d);
    return g && s ? (g.pos.distanceTo(d.pos)<=s.pos.distanceTo(d.pos)?g:s) : g||s;
  }
  function pocket(d) {
    let it=d.inv.find(i=>i.type==='glow' && (i.sticks??GLOW_PACK)<GLOW_PACK);
    if (!it) {
      let slot=PackGrid.findSlot(d.inv,1,1);
      if (!slot && PackGrid.compact(d.inv)) slot=PackGrid.findSlot(d.inv,1,1);
      if (!slot) return false;
      it=PackGrid.makeItem('glow',slot.x,slot.y);
      it.sticks=0;
      d.inv.push(it);
    }
    it.sticks++; d.glows++;
    return true;
  }
  // 从世界里拿掉一条绳，自己收绳和收到队友收绳时共用。成批删除由调用者最后重画一次。
  function drop(l,redraw=true) {
    const i=game.lines.indexOf(l);
    if (i<0) return false;
    game.lines.splice(i,1);
    LineIndex.removeLine(l);
    const d=game.diver;
    if (d.lineInfo?.seg.line===l) { d.onLine=false; d.lineInfo=null; }
    if (redraw) {
      rebuildLaidLines();
      if (game.mapOpen) UI.drawMap(game);
    }
    return true;
  }
  function finish(l) {
    const meters=length(l);
    if (game.coop?.collect?.('unrope',l,()=>keepLine(meters))) return;
    game.coop?.cutLine(l);
    if (drop(l)) keepLine(meters);
  }
  function keepLine(meters) {
    const back=stow(game.diver,meters);
    audio.click(.16);
    UI.toast('已收回 '+Math.round(meters)+' m 引导绳'+(meters-back>1?'，线轴只装得下 '+Math.round(back)+' m':''),'',4500);
    if (game.packOpen) renderDivePack();
    if (!game.coop) writeSave();
  }
  function pick(g) {
    if (g.text) return Signs.take(g);
    if (game.coop?.collect?.('unglow',g,keepGlow)) return;
    game.coop?.takeGlow(g);
    removeGlow(g);
    keepGlow();
  }
  function keepGlow() {
    const d=game.diver;
    const kept=pocket(d);
    audio.click(.08);
    UI.toast(kept?'已收回荧光棒，共 '+d.glows+' 支':'荧光棒已收走，背包放不下');
    if (game.packOpen) renderDivePack();
    else if (game.mapOpen) UI.drawMap(game);
  }
  function update(dt) {
    const d=game.diver;
    if (!game.keys.retrieve || game.observer) { t=0; line=stick=null; mode=''; return; }
    // 一次按住只做一件事。收完荧光棒接着收下一根，中途抓到绳不会顺手把绳也收掉。
    const l=mode!=='glow' && held(d), g=!l && mode!=='line' && loose(d), target=l||g||null;
    if (target!==(line||stick)) { t=0; line=stick=null; }
    if (!target) return;
    if (!line && !stick) {
      const reason=blocked(l||null);
      if (reason) {
        if (game.t>told) { told=game.t+2.5; UI.toast(reason,'warn',3500); }
        return;
      }
      if (l) { line=l; mode='line'; audio.click(.1); }
      else { stick=g; mode='glow'; }
    }
    t+=dt;
    if (line ? t<duration(line) : t<PICK) return;
    t=0; line=stick=null;
    if (l) finish(l); else pick(g);
  }
  const duration=l=>clamp(1.2+length(l)/25,1.5,6);
  return {
    update,drop,length,
    get ready() { return !!held(game.diver); },
    // 身边能收回的东西叫什么，没有则为空
    get loose() { const g=loose(game.diver); return g?g.text?'告示牌':'荧光棒':''; },
    get glow() { return !!nearGlow(game.diver); },
    get picking() { return stick?stick.text?'告示牌':'荧光棒':''; },
    get progress() { return line?clamp(t/duration(line),0,1):0; },
  };
})();
