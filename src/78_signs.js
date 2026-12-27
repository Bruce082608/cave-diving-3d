// 告示牌：每块占背包 1×1 格。立在洞底或钉在岩壁上，牌面写几句话，自己、队友和后来的人都能读到。
const SIGN_TEXT=40;
const Signs = (() => {
  const W=.86, H=.6, REACH=2.3, NEAR=34, FAR=48, OWN=8, MAX=400;
  const PHRASES=['出口往这边 →','← 出口往这边','此路不通','前方很窄，先摘瓶','这里存了气瓶','注意深度'];
  const list=[];
  let geo=null, supportMat=null, site=null, item=null, timer=0, serial=0;
  const cleanText=(s,max=SIGN_TEXT)=>typeof s==='string'?[...s.normalize('NFC').replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu,' ').replace(/\s+/g,' ').trim()].slice(0,max).join('').trim():'';
  const esc=s=>s.replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);

  // ---------- 牌面与支架 ----------
  // 逐字断行；英文按单词断。字号从大往小试，直到整段放得下。
  function lines(g,text,width) {
    const words=text.match(/[\x21-\x7e]+|\s|[^\x21-\x7e\s]/gu)||[], rows=[];
    let row='';
    for (const w of words) {
      if (row && g.measureText(row+w).width>width) { rows.push(row.trimEnd()); row=w.trimStart(); }
      else row+=w;
    }
    if (row.trim()) rows.push(row);
    return rows;
  }
  function texture(s) {
    const c=document.createElement('canvas'); c.width=512; c.height=360;
    const g=c.getContext('2d');
    g.fillStyle='#ddd4b2'; g.fillRect(0,0,512,360);
    // 旧塑料板的磨痕和水渍。图案由编号决定，每次读档相同。
    let seed=[...s.text].reduce((h,ch)=>Math.imul(h^ch.codePointAt(0),16777619),2166136261);
    const rnd=()=>((seed=Math.imul(seed^seed>>>15,0x2c1b3c6d)+0x9e3779b9|0)>>>0)/4294967296;
    for (let i=0;i<26;i++) {
      g.strokeStyle=`rgba(${rnd()<.5?'92,78,48':'255,250,230'},${.05+rnd()*.1})`; g.lineWidth=.6+rnd()*2;
      const x=rnd()*512, y=rnd()*360, a=rnd()*6.3, l=20+rnd()*90;
      g.beginPath(); g.moveTo(x,y); g.lineTo(x+Math.cos(a)*l,y+Math.sin(a)*l); g.stroke();
    }
    g.strokeStyle='#b4551f'; g.lineWidth=13; g.strokeRect(14,14,484,332);
    g.fillStyle='#8b8d86';
    for (const [x,y] of [[34,34],[478,34],[34,326],[478,326]]) { g.beginPath(); g.arc(x,y,7,0,7); g.fill(); }
    g.fillStyle='#1d2422'; g.textAlign='center'; g.textBaseline='middle';
    const foot=s.by?40:0, words=I18N.exact(s.text);
    let size=84, rows;
    for (;;size-=6) {
      g.font=`bold ${size}px "KaiTi","STKaiti","Microsoft YaHei","PingFang SC",sans-serif`;
      rows=lines(g,words,412);
      if (size<=30 || (rows.length*size*1.16<=268-foot && rows.every(r=>g.measureText(r).width<=418))) break;
    }
    const step=size*1.16, top=180-foot/2-(rows.length-1)*step/2;
    rows.forEach((r,i)=>g.fillText(r,256,top+i*step,424));
    if (s.by) { g.font='26px "KaiTi","STKaiti","Microsoft YaHei",sans-serif'; g.fillStyle='#5b5038'; g.fillText('—— '+s.by,256,311,400); }
    const t=new THREE.CanvasTexture(c);
    t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4;
    return t;
  }
  function build(s) {
    if (!geo) {
      geo={face:new THREE.PlaneGeometry(W,H), plate:new THREE.BoxGeometry(W,H,.028), post:new THREE.CylinderGeometry(.018,.022,1.05,7), pin:new THREE.CylinderGeometry(.014,.014,.42,6)};
      geo.pin.rotateX(Math.PI/2);
      supportMat=patchMaterial(new THREE.MeshStandardMaterial({color:0x6d6a5f,roughness:.82,metalness:.12}),{silt:.35});
      ALL_PATCHED.push(supportMat);
    }
    const mat=patchMaterial(new THREE.MeshStandardMaterial({map:I18N.keep(()=>texture(s)),color:0x6e6e6e,roughness:.9}),{caustic:false});
    ALL_PATCHED.push(mat);
    const board=new THREE.Mesh(geo.plate,supportMat), face=new THREE.Mesh(geo.face,mat);
    face.position.z=.016; board.add(face);
    if (s.wall) for (const x of [-W*.38,W*.38]) { const pin=new THREE.Mesh(geo.pin,supportMat); pin.position.set(x,H*.32,-.2); board.add(pin); }
    else { const post=new THREE.Mesh(geo.post,supportMat); post.position.set(0,-H/2-.3,-.034); board.add(post); }
    board.position.copy(s.pos);
    board.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),s.facing);
    // 单靠法线会让牌面打转，这里固定上边朝上。
    const up=new THREE.Vector3(0,1,0), right=up.clone().cross(s.facing).normalize();
    if (right.lengthSq()>.5) board.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,s.facing.clone().cross(right),s.facing));
    board.traverse(m=>{ m.frustumCulled=true; });
    worldGroup.add(board);
    s.mesh=board; s.mat=mat;
  }
  function unbuild(s) {
    if (!s.mesh) return;
    worldGroup.remove(s.mesh);
    const i=ALL_PATCHED.indexOf(s.mat);
    if (i>=0) ALL_PATCHED.splice(i,1);
    s.mat.map.dispose(); s.mat.dispose();
    s.mesh=s.mat=null;
  }
  // 牌面贴图只给身边的牌子建。全服共探里牌子再多，显存也不会跟着涨。
  function update(dt) {
    timer-=dt;
    if (timer>0) return;
    timer=.35;
    for (const s of list) {
      const d=s.pos.distanceTo(camera.position);
      if (!s.mesh && d<NEAR) { build(s); break; }
      if (s.mesh && d>FAR) unbuild(s);
    }
  }

  // ---------- 选址 ----------
  // 正前方有岩壁就钉在壁上，否则立在前方洞底。返回位置和朝向，放不下时返回原因。
  function spot(d) {
    const dir=d.forward(new THREE.Vector3()), g=[0,0,0];
    const clear=(p,facing)=>{
      const right=new THREE.Vector3(0,1,0).cross(facing).normalize(), up=facing.clone().cross(right);
      return [[-1,-1],[1,-1],[-1,1],[1,1],[0,0]].every(([x,y])=>{
        const q=p.clone().addScaledVector(right,x*W/2).addScaledVector(up,y*H/2);
        return WF.field(q.x,q.y,q.z)>.02 && !Colliders.resolve(q,.03);
      });
    };
    const spaced=p=>list.every(s=>s.pos.distanceTo(p)>=1.1);
    const hit=traceField(d.pos,dir,3.4);
    if (hit<3.4) {
      const at=d.pos.clone().addScaledVector(dir,hit);
      WF.grad(at.x,at.y,at.z,g,.3);
      const n=new THREE.Vector3(...g).normalize();
      if (Math.abs(n.y)<.62) for (let off=.05;off<.42;off+=.06) {
        const p=at.clone().addScaledVector(n,off);
        if (clear(p,n)) return spaced(p)?{pos:p,facing:n,wall:true}:{why:'离另一块告示牌太近，换个位置'};
      }
    }
    const ahead=new THREE.Vector3(dir.x,0,dir.z);
    if (ahead.lengthSq()<.01) ahead.set(-Math.sin(d.yaw),0,-Math.cos(d.yaw));
    ahead.normalize();
    for (const far of [1.7,1.3,2.2,.9]) {
      const reach=Math.min(far,Math.max(.6,hit-.5)), base=d.pos.clone().addScaledVector(ahead,reach);
      const floor=marchY(base.x,base.y,base.z,-1,5.5);
      if (floor==null) continue;
      const p=base.setY(floor+.92), facing=ahead.clone().negate();
      if (clear(p,facing)) return spaced(p)?{pos:p,facing,wall:false}:{why:'离另一块告示牌太近，换个位置'};
    }
    return {why:'这里立不住牌子，靠近洞底或岩壁再试'};
  }

  // ---------- 增删与同步 ----------
  function add(s) {
    if (list.length>=MAX || list.some(x=>x.id===s.id)) return null;
    list.push(s); timer=0;
    return s;
  }
  function remove(s) {
    const i=list.indexOf(s);
    if (i<0) return;
    list.splice(i,1); unbuild(s);
    if (game.mapOpen) UI.drawMap(game);
  }
  function from(a) {
    return {pos:new THREE.Vector3(a[0],a[1],a[2]),facing:new THREE.Vector3(a[3],a[4],a[5]).normalize(),wall:!!a[6],text:a[7],by:a[8]||''};
  }
  // 存档格式：[x, y, z, 朝向 xyz, 是否钉在壁上, 文字, 署名]
  const pack=s=>[...s.pos.toArray().map(v=>Math.round(v*100)/100),...s.facing.toArray().map(v=>Math.round(v*1000)/1000),s.wall?1:0,s.text,...(s.by?[s.by]:[])];
  const save=()=>list.map(pack);
  function clean(rows) {
    if (!Array.isArray(rows)) return [];
    return rows.slice(0,MAX).filter(a=>Array.isArray(a) && a.length>=8 && a.slice(0,6).every(v=>Number.isFinite(v) && Math.abs(v)<20000) &&
      Math.hypot(a[3],a[4],a[5])>.5 && cleanText(a[7])).map(a=>[...a.slice(0,6),a[6]?1:0,cleanText(a[7]),...(cleanText(a[8],16)?[cleanText(a[8],16)]:[])]);
  }
  function restore(rows,shared=false) {
    clean(rows).forEach((a,i)=>add({...from(a),id:shared?'base:'+i:'own:'+(++serial)}));
  }
  const near=(d,r=REACH)=>{
    if (d.onLine || game.observer) return null;
    let best=null, dist=r;
    for (const s of list) { const q=s.pos.distanceTo(d.pos); if (q<dist) { best=s; dist=q; } }
    return best;
  };
  function stow(d) {
    let slot=PackGrid.findSlot(d.inv,1,1);
    if (!slot && PackGrid.compact(d.inv)) slot=PackGrid.findSlot(d.inv,1,1);
    if (!slot) return false;
    d.inv.push(PackGrid.makeItem('sign',slot.x,slot.y));
    return true;
  }
  function take(s) {
    if (!list.includes(s) || game.coop?.collect?.('unsign',s,keep)) return;
    game.coop?.takeSign(s);
    remove(s);
    keep();
  }
  function keep() {
    const kept=stow(game.diver);
    audio.gear('lift');
    UI.toast(kept?'已收回告示牌':'告示牌已拆下，背包放不下');
    if (game.packOpen) renderDivePack();
    if (!game.coop) writeSave();
  }

  // ---------- 写字 ----------
  const held=d=>d.inv.filter(it=>it.type==='sign');
  function open(chosen=null) {
    const d=game.diver, items=held(d);
    if (game.state!=='diving' || game.stagePickerOpen || game.observer) return;
    if (!items.length) return UI.toast('身上没有告示牌','warn');
    if (game.coop && list.filter(s=>s.mine).length>=OWN) return UI.toast('一次最多立 '+OWN+' 块，先收回几块','warn');
    const place=spot(d);
    if (place.why) return UI.toast(place.why,'warn',3500);
    site=place; item=items.includes(chosen)?chosen:items.at(-1);
    // 先占住焦点，收起背包和草图时才不会重新锁定鼠标
    game.stagePickerOpen=true; game.keys={}; Keys.clear();
    if (game.packOpen) togglePack(false);
    if (game.mapOpen) toggleMap(false);
    if (IS_TOUCH) resetTouch();
    if (document.pointerLockElement) document.exitPointerLock();
    $('signWhere').textContent=place.wall?'钉在面前的岩壁上':'立在面前的洞底';
    $('signText').value=''; countText();
    $('signEditor').classList.remove('hidden');
    $('signText').focus({preventScroll:true});
    updateClickHint();
  }
  function close() {
    if ($('signEditor').classList.contains('hidden')) return;
    $('signEditor').classList.add('hidden');
    $('signText').blur();
    site=item=null;
    game.stagePickerOpen=false;
    if (game.state==='diving' && !game.paused && !game.packOpen && !game.mapOpen) lockPointer();
    updateClickHint();
  }
  function countText() {
    const n=[...cleanText($('signText').value,999)].length;
    $('signCount').textContent=n+' / '+SIGN_TEXT;
    $('signCount').classList.toggle('over',n>SIGN_TEXT);
    $('signOk').disabled=!n || n>SIGN_TEXT;
  }
  function confirm() {
    const d=game.diver, text=cleanText($('signText').value);
    if (!text || $('signOk').disabled || !site) return;
    let place=site;
    const chosen=item;
    close();
    if (game.state!=='diving' || !d.inv.includes(chosen)) return;
    // 打字期间可能被水流带走，离得远了就重新找位置。
    if (place.pos.distanceTo(d.pos)>4.5) place=spot(d);
    if (place.why) return UI.toast(place.why,'warn',3500);
    d.inv.splice(d.inv.indexOf(chosen),1);
    const s=add({...place,text,by:'',mine:true,id:'own:'+(++serial)});
    if (!s) return;
    const net=game.coop?.sign(s);
    if (net) { s.id=net.id; s.by=net.by; }
    audio.gear('place');
    silt.spawn(s.pos.x,s.pos.y-(s.wall?0:.85),s.pos.z,6,0,.12,0,.6,.7,{amax:.3,maxS:1.3});
    UI.toast('告示牌已立好'+(game.coop?.trip.shared?'，所有进入这张地图的人都能看到':'，还剩 '+held(d).length+' 块'),'',3200);
    if (!game.coop) writeSave();
    if (game.mapOpen) UI.drawMap(game);
  }
  function mount() {
    $('signPhrases').replaceChildren(...PHRASES.map(p=>{
      const b=document.createElement('button');
      b.type='button'; b.className='sm'; b.textContent=p;
      b.onclick=()=>{ $('signText').value=I18N.t(p); countText(); $('signText').focus({preventScroll:true}); };
      return b;
    }));
    $('signText').oninput=countText;
    $('signText').addEventListener('keydown',e=>{
      e.stopPropagation();
      if (e.isComposing || e.keyCode===229) return;
      if (e.code==='Enter' && !e.shiftKey) { e.preventDefault(); confirm(); }
      else if (e.code==='Escape') { e.preventDefault(); close(); }
    });
    $('signOk').onclick=confirm; $('signCancel').onclick=close;
    $('signEditor').onclick=e=>{ if (e.target===$('signEditor')) close(); };
  }

  // ---------- 阅读与地图 ----------
  // 看着几米内的牌子时，把文字放大写到提示区。文字来自玩家，写进界面前先转义。
  const ray=new THREE.Vector3(), look=new THREE.Vector3();
  function read(d) {
    for (const s of list) {
      ray.subVectors(s.pos,d.pos);
      const dist=ray.length();
      if (dist<.2 || dist>5) continue;
      ray.multiplyScalar(1/dist);
      if (ray.dot(s.facing)>-.2 || ray.dot(d.forward(look))<.93 || traceField(d.pos,ray,dist-.15)<dist-.15) continue;
      return `<span>告示牌</span> · <span translate="no">${esc(I18N.exact(s.text))}${s.by?' —— '+esc(s.by):''}</span>`;
    }
    return '';
  }
  function draw(g,project,width,height,label) {
    if (!list.length) return;
    g.save();
    g.setLineDash([]); g.globalAlpha=1; g.globalCompositeOperation='source-over';
    g.font='12px "Microsoft YaHei",sans-serif'; g.textAlign='left'; g.textBaseline='middle';
    for (const s of list) {
      if (!s.mine && !game.observer && !game.explore.has(s.pos.x,s.pos.y,s.pos.z)) continue;
      const q=project(...s.pos.toArray());
      if (!q || q.x<0 || q.y<0 || q.x>width || q.y>height) continue;
      g.fillStyle='#ddd4b2'; g.strokeStyle='#7a3914'; g.lineWidth=1.6;
      g.fillRect(q.x-6,q.y-5,12,9); g.strokeRect(q.x-6,q.y-5,12,9);
      g.beginPath(); g.moveTo(q.x,q.y+4); g.lineTo(q.x,q.y+9); g.stroke();
      if (!label) continue;
      const all=[...I18N.exact(s.text)], t=all.length>14?all.slice(0,14).join('')+'…':all.join(''), w=I18N.keep(()=>g.measureText(t).width)+8;
      g.fillStyle='#ece5cbe6'; g.fillRect(q.x+9,q.y-9,w,17);
      g.fillStyle='#3a2a12'; I18N.keep(()=>g.fillText(t,q.x+13,q.y));
    }
    g.restore();
  }
  return {list,MAX_OWN:OWN,add,remove,from,pack,save,clean,cleanText,restore,near,take,open,close,update,read,draw,mount,spot,
    get editing(){return !$('signEditor').classList.contains('hidden');}, count:d=>held(d).length};
})();
Signs.mount();
