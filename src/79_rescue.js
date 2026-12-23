// 遗体回收：只在全服共探开放。失联名单由服务器保管，任何人都能去找，把人带到天坑水面就算送回岸上。
// 名单和地图只给大致范围，不公布遇难玩家的深度、位置和死因。
const Rescue = (() => {
  const R=22, TOW=2.2, REACH=4.5, VISIBLE=60;
  const list=new Map(), ID=/^[nd][a-f0-9]{10}$/;
  const esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
  let board={total:0,recent:[],best:[]}, ready=false, haul=null, waiting=null, brought='', rope=null, drawn='';
  const mate=new THREE.Vector3(), dir=new THREE.Vector3(), at=new THREE.Vector3(), up=new THREE.Vector3(0,1,0), turn=new THREE.Quaternion();
  const online=()=>ready && Coop.started && !Coop.detached;

  // ---------- 名单 ----------
  function put(b,quiet=false) {
    if (!b || !ID.test(b.id) || !CoopRules.vector(b.p) || typeof b.name!=='string') return;
    let cp=list.get(b.id);
    const fresh=!cp, me=Coop.room?.me;
    if (fresh) {
      // 自己刚遇难时已在本机留下遗体，认领它，不再放第二具。
      cp=b.author===me && b.ref && game.corpses.find(c=>c.id===b.ref && !c.net) || addCorpseFromData({x:b.p[0],y:b.p[1],z:b.p[2],yaw:b.yaw,inspected:true,loot:{}});
      list.set(b.id,cp);
    }
    const before=cp.net;
    if (before?.by!==(b.by||null)) cp.path=null;
    cp.net={id:b.id,kind:b.kind==='post'?'post':'diver',name:CoopChat.clean(b.name,16)||'潜水员',note:typeof b.note==='string'?CoopChat.clean(b.note,60):'',
      own:b.author===me,by:b.by||null,p:b.p,at:Number.isFinite(b.at)?b.at:Date.now()};
    if (cp.net.by===me) { if (haul!==cp) begin(cp); }
    else {
      if (haul===cp) end();
      // 送达没有登记上，遗体还在原处
      if (brought===b.id && !cp.net.by) brought='';
      if (waiting?.id===b.id) { waiting=null; if (cp.net.by) UI.toast('有人先到一步，已经在带这位潜水员上岸','warn',4000); }
      if (!cp.net.by) seat(cp,b.p,before?cp.yaw:b.yaw);
    }
    if (fresh && !quiet && !cp.net.own) CoopChat.system(cp.net.kind==='post'
      ?`遗体回收 · 新的搜寻委托：${cp.net.name}，${area(cp)}`
      :`遗体回收 · ${cp.net.name} 遇难，${area(cp)}`);
    refresh();
  }
  function seat(cp,p,yaw) {
    cp.pos.set(...p);
    if (Number.isFinite(yaw)) cp.yaw=yaw;
    seatCorpse(cp);
  }
  function remove(id,why,by) {
    const cp=list.get(id);
    if (!cp) return;
    list.delete(id);
    if (haul===cp) end();
    if (waiting?.id===id) waiting=null;
    if (game.corpseOpen===cp) closeCorpseModal();
    const i=game.corpses.indexOf(cp);
    if (i>=0) game.corpses.splice(i,1);
    disposeCorpse(cp.mesh);
    if (why==='home') {
      const who=CoopChat.clean(by||'',16)||'一位潜水员';
      if (brought===id) { brought=''; DiveProfile.recovered(); UI.showToast(`已把「${cp.net.name}」带回岸上`,'',6000); audio.collection('fieldnote'); }
      else if (cp.net.own) UI.showToast(`你的遗体由「${who}」带回了岸上`,'',6000);
      CoopChat.system(`遗体回收 · ${who} 把 ${cp.net.name} 带回了岸上`);
    }
    refresh();
  }
  function heard(m) {
    if (Array.isArray(m.allBodies)) {
      ready=true;
      const now=new Set(m.allBodies.map(b=>b?.id));
      for (const id of [...list.keys()]) if (!now.has(id)) remove(id);
      for (const b of m.allBodies) put(b,true);
    }
    if (Array.isArray(m.bodies)) for (const b of m.bodies) put(b);
    if (Array.isArray(m.unbody)) for (const u of m.unbody) if (u) remove(u.id,u.why,u.by);
    if (m.rescued && Number.isSafeInteger(m.rescued.total)) {
      const rows=(a,ok)=>Array.isArray(a)?a.filter(r=>r && typeof r.by==='string' && ok(r)).slice(0,12):[];
      board={total:m.rescued.total,recent:rows(m.rescued.recent,r=>typeof r.name==='string'),best:rows(m.rescued.best,r=>Number.isSafeInteger(r.n))};
      refresh();
    }
  }
  // 遇难后把遗体的位置交给服务器。旧版服务器不认识这条消息，会直接忽略。
  function report(cp) {
    if (!cp || !online()) return;
    Coop.body({op:'lost',ref:cp.id,p:cp.pos.toArray(),yaw:cp.yaw});
  }

  // ---------- 大致范围 ----------
  // 搜寻圈按编号固定偏移，遗体一定在圈内，但不在圆心。
  function circle(cp) {
    const h=parseInt(cp.net.id.slice(1,9),16), a=h%628/100, r=5+h%997/997*10;
    return {x:cp.net.p[0]+Math.cos(a)*r,y:cp.net.p[1],z:cp.net.p[2]+Math.sin(a)*r};
  }
  const WAYS=['东','东南','南','西南','西','西北','北','东北'];
  function area(cp) {
    const c=circle(cp);
    let best=null, dist=Infinity;
    for (const n of game.world.nodes) {
      if (!n.name || !game.discovered.has(n.id)) continue;
      const q=Math.hypot(n.x-c.x,n.z-c.z);
      if (q<dist) { best=n; dist=q; }
    }
    if (!best) return '位置见地图上的搜寻圈';
    if (dist<18) return `在「${best.name}」附近`;
    return `在「${best.name}」${WAYS[Math.round(Math.atan2(c.z-best.z,c.x-best.x)/(Math.PI/4))+8&7]}侧约 ${Math.max(20,Math.round(dist/10)*10)} m`;
  }
  const depth=cp=>cp.net.kind==='post'?`深度约 ${Math.max(5,Math.round(-cp.net.p[1]/5)*5)} m`:'深度未知';
  function ago(t) {
    const m=Math.max(0,Math.floor((Date.now()-t)/60000));
    return m<1?'刚刚':m<60?m+' 分钟前':m<1440?Math.floor(m/60)+' 小时前':Math.floor(m/1440)+' 天前';
  }

  // ---------- 拖带 ----------
  function take(cp) {
    const d=game.diver;
    if (!online()) return UI.toast('已离线，暂时不能带走遗体','warn');
    if (d.tow) return UI.toast('先解除队友拖带','warn');
    if (haul) return UI.toast('一次只能带一位潜水员','warn');
    if (cp.net.by) return UI.toast('已经有人在带这位潜水员上岸','warn');
    waiting={id:cp.net.id,t:performance.now()};
    Coop.body({op:'take',id:cp.net.id});
  }
  function begin(cp) {
    haul=cp; waiting=null;
    const d=game.diver;
    d.haul=true;
    cp.path=null;
    audio.gear('tank-on');
    silt.spawn(cp.pos.x,cp.pos.y+.2,cp.pos.z,14,0,.2,0,.9,1);
    UI.toast('浮力袋和拖带绳已系好。带到任意一座'+(game.sea?'潜点的水面，或浮出海面等小艇':'天坑的水面'),'',5000);
    if (!rope) {
      rope=new THREE.Mesh(new THREE.CylinderGeometry(.008,.008,1,5),patchMaterial(new THREE.MeshStandardMaterial({color:0xd8781f,roughness:.7}),{}));
      ALL_PATCHED.push(rope.material); rope.frustumCulled=false;
    }
    worldGroup.add(rope);
  }
  function end() { haul=null; game.diver.haul=false; if (rope) worldGroup.remove(rope); }
  function drop() {
    if (!haul) return false;
    const cp=haul, p=cp.pos, floor=marchY(p.x,p.y,p.z,-1,18);
    if (floor!=null) p.y=floor+.08;
    cp.net.by=null; cp.net.p=p.toArray();
    end();
    seat(cp,cp.net.p,cp.yaw);
    Coop.body({op:'drop',id:cp.net.id,p:cp.net.p});
    refresh();
    return true;
  }
  // 出水时调用。服务器确认后再计入个人记录。
  function deliver() {
    if (!haul) return;
    const cp=haul;
    brought=cp.net.id;
    end();
    cp.mesh.visible=false;
    if (!online()) UI.toast('已离线，这次送达没有登记','warn',5000);
    Coop.body({op:'bring',id:brought});
  }
  // 遗体沿着拖带者游过的路线跟在身后，不会穿过转角的岩壁。自己和队友用同一套算法，各人看到的位置一致。
  function trail(cp,head,dt) {
    if (!cp.path || cp.path.at(-1).distanceToSquared(head)>400) cp.path=[cp.pos.distanceToSquared(head)<400?cp.pos.clone():head.clone(),head.clone()];
    const path=cp.path;
    if (path.at(-1).distanceToSquared(head)>.09) path.push(head.clone());
    let left=TOW, i=path.length-1, prev=head;
    at.copy(head);
    for (;i>=0;i--) {
      const seg=prev.distanceTo(path[i]);
      if (seg>=left) { at.copy(prev).lerp(path[i],left/seg); break; }
      left-=seg; prev=path[i]; at.copy(prev);
    }
    if (i>0) path.splice(0,i);
    at.y-=.35;
    if (WF.field(at.x,at.y,at.z)<.25) { const g=[0,0,0]; WF.grad(at.x,at.y,at.z,g,.2); at.x+=g[0]*.2; at.y+=g[1]*.2; at.z+=g[2]*.2; }
    pose(cp,at,head,cp.pos.distanceToSquared(at)>100?1:1-Math.exp(-dt*5));
  }
  function follow(dt) {
    const d=game.diver, cp=haul;
    trail(cp,d.pos,dt);
    dir.subVectors(d.pos,cp.pos);
    const len=dir.length();
    rope.scale.set(1,Math.max(.1,len-.45),1);
    rope.position.copy(cp.pos).addScaledVector(dir,.55); rope.position.y-=.05;
    rope.quaternion.setFromUnitVectors(up,dir.multiplyScalar(1/Math.max(.01,len)));
  }
  function pose(cp,p,head,k) {
    cp.pos.lerp(p,k);
    dir.subVectors(head,cp.pos);
    if (dir.lengthSq()>.05) {
      cp.yaw=Math.atan2(-dir.x,-dir.z);
      turn.setFromEuler(new THREE.Euler(clamp(Math.atan2(dir.y,Math.hypot(dir.x,dir.z)),-1.1,1.1),cp.yaw,0,'YXZ'));
      cp.mesh.quaternion.slerp(turn,k);
    }
    cp.mesh.position.copy(cp.pos);
  }
  function update(dt) {
    if (!list.size) return;
    if (waiting && performance.now()-waiting.t>5000) { waiting=null; UI.toast('没有收到确认，请再试一次','warn'); }
    const eye=camera.position;
    for (const cp of list.values()) {
      if (cp===haul) { if (game.state==='diving') follow(dt); continue; }
      if (brought===cp.net.id) continue;
      if (cp.net.by) {
        const p=Coop.peers.get(cp.net.by), live=p && performance.now()-p.at<1500 && p.state==='diving';
        cp.mesh.visible=!!live;
        if (!live) continue;
        trail(cp,mate.fromArray(p.p),dt);
        continue;
      }
      const q=cp.pos.distanceToSquared(eye);
      cp.mesh.visible=q<VISIBLE*VISIBLE;
      if (!cp.seen && !cp.net.own && q<30 && game.state==='diving' && !game.paused) {
        cp.seen=true;
        audio.cave('rumble',.45);
        UI.toast(`这里躺着一位失联的潜水员：${cp.net.name}`,'warn',5500);
      }
    }
  }
  // 地图取景时把等待搜寻的范围也包进来
  const spots=()=>[...list.values()].filter(cp=>cp!==haul && !cp.net.by).map(circle);
  const free=cp=>!cp.net || (cp!==haul && !cp.net.by && brought!==cp.net.id);

  // ---------- 界面 ----------
  // 身边的遗体用专门的说明页，自己的遗体仍可取回剩余装备。
  function card(cp,rows) {
    const b=cp.net, near=game.diver.pos.distanceTo(cp.pos)<REACH+2;
    return `<h2>${b.own?'你留下的遗体':'失联潜水员 · '+esc(b.name)}</h2>
      <div class="corpseSub">${b.kind==='post'?'搜寻委托 · '+ago(b.at)+'发布':'在全服共探中遇难 · '+ago(b.at)}</div>
      ${b.note?`<p class="bodyNote">${esc(b.note)}</p>`:''}
      <p class="bodyNote">系上浮力袋后，这位潜水员会跟在你身后。拖带时游得慢，也更费气。到任意一座${game.sea?'潜点出水，或登上来接人的小艇':'天坑的水面出水'}，就算送回岸上。</p>
      ${rows.length?`<div class="lootList">${rows.join('')}</div>`:''}
      <div class="btnRow"><button type="button" id="btnHaul" class="primary"${near?'':' disabled'}>系上拖带绳，带回岸上</button>
      <button type="button" id="btnCorpseClose">离开（${IS_TOUCH?'返回':'Esc'}）</button></div>`;
  }
  function draw(g,project,width,height) {
    if (!list.size) return;
    g.save();
    g.globalAlpha=1; g.globalCompositeOperation='source-over';
    g.font='600 12px "Microsoft YaHei",sans-serif'; g.textAlign='center'; g.textBaseline='middle';
    for (const cp of list.values()) {
      if (cp===haul || cp.net.by) continue;
      const c=circle(cp), pts=[];
      for (let i=0;i<=28;i++) { const q=project(c.x+Math.cos(i/14*Math.PI)*R,c.y,c.z+Math.sin(i/14*Math.PI)*R); if (q) pts.push([q.x,q.y]); }
      if (pts.length<20 || pts.every(([x,y])=>x<0 || y<0 || x>width || y>height)) continue;
      g.beginPath(); pts.forEach((p,i)=>i?g.lineTo(...p):g.moveTo(...p)); g.closePath();
      g.fillStyle='rgba(214,96,38,.16)'; g.fill();
      g.setLineDash([5,4]); g.strokeStyle='#d66026'; g.lineWidth=1.8; g.stroke(); g.setLineDash([]);
      const m=project(c.x,c.y,c.z);
      if (!m) continue;
      const t='搜寻 · '+(cp.net.own?'你的遗体':cp.net.name), w=g.measureText(t).width+12;
      // 圈比文字小时，文字挪到圈的下方
      const small=Math.max(...pts.map(p=>p[0]))-Math.min(...pts.map(p=>p[0]))<w+16;
      const x=clamp(m.x,w/2+2,width-w/2-2), y=small?Math.max(...pts.map(p=>p[1]))+12:m.y;
      g.fillStyle='#2a1408e0'; g.fillRect(x-w/2,y-9,w,18);
      g.fillStyle='#ffc79f'; g.fillText(t,x,y);
    }
    g.restore();
  }
  // 队伍面板的一行提示：在带人，或还有几个人等着被找到。
  function line() {
    if (!ready || Coop.detached) return '';
    if (haul) return `正在带 ${esc(haul.net.name)} 上岸 · 到${game.sea?'潜点':'天坑'}水面出水`;
    const n=[...list.values()].filter(cp=>!cp.net.by).length;
    return n?`${n} 人失联 · 地图上圈出了搜寻范围`:'';
  }
  function html() {
    const open=[...list.values()].sort((a,b)=>b.net.at-a.net.at);
    const rows=open.map(cp=>`<li${cp.net.kind==='post'?' class="post"':''}><div><b${cp.net.kind==='post'?'':' translate="no"'}>${esc(cp.net.own?cp.net.name+'（你）':cp.net.name)}</b><span>${cp.net.kind==='post'?'搜寻委托':'遇难玩家'} · ${ago(cp.net.at)}</span></div>
      ${cp.net.note?`<p>${esc(cp.net.note)}</p>`:''}<p class="where">${area(cp)} · ${depth(cp)}</p>${cp.net.by?`<em>${esc(cp.net.by===Coop.room.me?'你':Coop.nameOf(cp.net.by))} 正在带这位潜水员上岸</em>`:''}</li>`).join('');
    const best=board.best.map(r=>`<li><span translate="no">${esc(r.by)}</span><b>${r.n} 位</b></li>`).join('');
    const recent=board.recent.map(r=>`<li><span>${esc(r.by)} 带回了 ${esc(r.name)}</span><time>${ago(r.at)}</time></li>`).join('');
    return `<div class="rescueBoard"><section><h2>遗体回收</h2>
      <p class="lead">全服共探中遇难的玩家会留在水下，岸站也会定期发布搜寻委托。地图上的橙色圆圈是搜寻范围，人在圈内的某处。找到后系上拖带绳，带到任意一座${game.sea?'潜点':'天坑'}的水面。</p>
      ${rows?`<ul class="rescueList">${rows}</ul>`:'<p class="lead">目前没有等待搜寻的人。新的委托会陆续发布。</p>'}
      ${open.length?'<button class="primary" id="rescueMap">在三维地图上查看搜寻范围</button>':''}</section>
      <aside><h3>已带回 ${board.total} 位</h3>${DiveProfile.brought?`<p>其中由你带回 ${DiveProfile.brought} 位</p>`:''}
      ${best?`<h3>带回最多</h3><ul>${best}</ul>`:''}${recent?`<h3>最近</h3><ul>${recent}</ul>`:''}</aside></div>`;
  }
  function render() {
    const page=$('rescuePage');
    if (!page || page.classList.contains('hidden')) return;
    const next=html();
    if (next===drawn && page.childElementCount) return;
    drawn=next; page.innerHTML=next;
    if ($('rescueMap')) $('rescueMap').onclick=()=>$('pcMap').click();
  }
  let redraw=0;
  function refresh() {
    $('pcRescue').classList.toggle('hidden',!ready);
    if (redraw) return;
    redraw=setTimeout(()=>{ redraw=0; render(); if (game.mapOpen) UI.drawMap(game); else if (Dock.computer) { HoloMap.refresh(); DivePlanner.redraw(); } },120);
  }
  return {list,heard,put,report,take,drop,deliver,update,free,card,draw,line,render,area,circle,spots,
    get haul(){return haul;},get ready(){return ready;},get board(){return board;}};
})();
