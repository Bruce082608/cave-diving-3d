// 岸上只更新步行和相机。入水时才创建本潜装备、启动生理时钟和计数。
const Dock = (() => {
  let sh, guide, panel = '', stride = 0;
  const local = new THREE.Vector3();
  const actions = { computer: '操作笔记本电脑', gear: '选择装备', jump: '跳水' };
  const walking = () => game.state === 'shore' && !panel;

  function enter(id, withGuide = !DiveGuide.seen) {
    sh = shores[id] || shores[0]; guide = withGuide;
    const d = game.diver;
    game.lastCenote = sh.cen.id;
    game.state = 'shore'; panel = ''; stride = 0;
    prepareDiveView();
    d.pos.copy(sh.stand); d.vel.set(0, 0, 0);
    d.yaw = d.vy = sh.yaw - .3; d.pitch = d.vp = -.24; d.roll = 0;
    const place = $('dockPlace');
    place.textContent = sh.cen.name;
    place.animate([{opacity:1},{opacity:1,offset:.65},{opacity:0}], 3200);
    $('fade').style.opacity = 0;
    resetDesktopLook(45);
    update(0);
    if (!showRollHint()) lockPointer();
  }
  function showRollHint() {
    const {id, name} = DIFF();
    if (id === 'casual' || SETTINGS.rollHintSeen?.[id]) return false;
    panel = 'roll'; game.keys = {};
    if (document.pointerLockElement) document.exitPointerLock();
    const dialog = document.createElement('dialog');
    dialog.id = 'rollHint';
    dialog.setAttribute('aria-labelledby', 'rollTitle');
    const controls = IS_TOUCH ? '在右侧视角区放上两根手指，像拧旋钮一样旋转。' :
      '按住 <kbd>←</kbd> 或 <kbd>→</kbd> 向左或向右滚转。也可以按住 <kbd>Alt</kbd> 再按 <kbd>A</kbd> 或 <kbd>D</kbd>，用鼠标侧键微调。';
    const level = id === 'real' ? '完全拟真模式不会自动回正。反向滚转，让视野恢复水平。' :
      (IS_TOUCH ? '' : '按住 <kbd>L</kbd> 回正。') + '可在设置中开关自动回正。';
    dialog.innerHTML = `<small>${name}模式 · 入水前提示</small><h2 id="rollTitle">水下滚转</h2>
      <p>${controls}</p><p>通过窄缝时，先对准通道，再侧身让气瓶避开岩壁。</p>
      <p>${level}</p><button class="primary" autofocus>知道了</button>`;
    const dismiss = () => {
      dialog.close(); dialog.remove();
      panel = ''; game.keys = {};
      (SETTINGS.rollHintSeen ??= {})[id] = true;
      if (game.state === 'shore') { resetDesktopLook(45); updateClickHint(); lockPointer(); }
      saveSettings();
    };
    dialog.onkeydown = e => e.stopPropagation();
    dialog.oncancel = e => { e.preventDefault(); dismiss(); };
    dialog.querySelector('button').onclick = dismiss;
    document.body.append(dialog);
    dialog.showModal();
    return true;
  }
  function leave() {
    if (!walking()) return;
    game.keys = {};
    if (document.pointerLockElement) document.exitPointerLock();
    writeSave(); showMenu();
  }
  function target() {
    if (!walking()) return '';
    local.subVectors(game.diver.pos, sh.origin);
    const u = local.dot(sh.u), v = local.dot(sh.v);
    if (u <= sh.front + .99 && Math.abs(v - sh.jumpV) <= .62) return 'jump';
    if (v < .63 && Math.abs(u - sh.pcU) <= .85) return 'computer';
    if (v < .63 && Math.abs(u - sh.gearU) <= .86) return 'gear';
    return '';
  }
  function update(dt) {
    const now = Math.floor(game.clockMinutes);
    if ($('dockClock')._minute !== now) {
      $('dockClock')._minute = now;
      $('dockClock').textContent = clockLabel(now)+' · '+dayPhase(now);
      $('pcRest').firstElementChild.textContent = clockLabel(now).split(' · ')[1]+' · '+dayPhase(now)+'　';
    }
    if (panel) {
      if (panel === 'computer' && !$('planPage').classList.contains('hidden')) HoloMap.tick(dt);
      return;
    }
    applyDesktopLook(dt);
    const d = game.diver, k = game.keys;
    const f = +!!k.KeyW - +!!k.KeyS + touch.f, s = +!!k.KeyD - +!!k.KeyA + touch.s;
    const len = Math.hypot(f, s), step = dt * 1.85 / Math.max(len, 1);
    const t = d.yaw - sh.yaw, cs = Math.cos(t), sn = Math.sin(t);
    local.subVectors(d.pos, sh.origin);
    // 平台局部坐标，面朝天坑时前方是 -u，右方是 -v。沿桌沿、扶梯滑动。
    const u = clamp(local.dot(sh.u) - (cs * f + sn * s) * step, sh.front + .22, .22);
    let v = clamp(local.dot(sh.v) + (sn * f - cs * s) * step, -1.27, 1.27);
    if (u > -4.35 && u < -.65) v = Math.max(v, -.48);
    if (u < sh.front + .65) v = Math.min(v, .47);
    d.pos.copy(sh.origin).addScaledVector(sh.u,u).addScaledVector(sh.v,v);
    d.pos.y = sh.stand.y;
    stride += len * step * 5;
    camera.position.copy(d.pos); camera.position.y += Math.sin(stride) * .019;
    camera.rotation.set(d.vp = d.pitch, d.vy = d.yaw, 0);
    const active = target(), button = $('dockUse');
    if (button.dataset.target !== active) {
      button.dataset.target = active;
      button.disabled = !active;
      button.innerHTML = active ? (IS_TOUCH ? '' : '<kbd>F</kbd>') + actions[active] : '';
    }
  }
  function close() {
    $('laptop').classList.add('hidden');
    $('panel').classList.add('hidden');
    panel = ''; game.keys = {};
    DivePlanner.unmount();
    $('pcRoute').replaceChildren(); $('pcRecords').replaceChildren();
    // 配装可同时选择另一座已发现的天坑。关闭电脑后从对应平台出发。
    if (game.lastCenote !== sh.cen.id) { enter(game.lastCenote,guide); return; }
    updateClickHint(); resetDesktopLook(45); lockPointer();
  }
  function use() {
    const action = target();
    if (!action) return;
    if (action === 'jump') { startDive(sh.cen.id, guide); return; }
    panel = action; game.keys = {}; updateClickHint();
    if (document.pointerLockElement) document.exitPointerLock();
    if (action === 'gear') {
      openPanel('<div class="packMenuTitle"><h2>装备台 · 本次携带</h2><button class="sm" id="setClose">完成整备</button></div><div id="packBox"></div>', close);
      renderPack($('packBox')); $('panelCard').scrollTop = 0;
    } else {
      camera.position.copy(sh.targets.computer).addScaledVector(sh.v, .62);
      camera.lookAt(sh.targets.computer);
      $('pcTitle').textContent = sh.cen.name + '　/　岸站';
      $('laptop').classList.remove('hidden');
      $('pcRoute').innerHTML = DivePlanner.html(sh.cen.id);
      $('pcRoute').scrollTop = 0;
      page('pcPlan'); $('pcPlan').focus({preventScroll:true});
      DivePlanner.mount($('pcRoute'));
    }
  }
  function key(e) {
    if (e.code === 'Escape' || e.code === 'KeyF') {
      e.preventDefault(); if (e.repeat) return;
      if (panel) close(); else if (e.code === 'Escape') leave(); else use();
    } else if (!panel) {
      if (['Tab','Enter','Space'].includes(e.code)) e.preventDefault();
      game.keys[e.code] = true;
    }
  }
  function record(result, exit = null) {
    const d = game.diver;
    game.history.unshift({num:game.dives, start:game.lastCenote, exit, result, ended:Math.floor(game.clockMinutes),
      seconds:Math.floor(d.diveTime), depth:+d.maxDepth.toFixed(1), distance:Math.round(d.dist)});
    game.history.length = Math.min(50, game.history.length);
  }
  function page(tab) {
    for (const [button,content] of [['pcPlan','pcRoute'],['pcMap','planPage'],['pcLog','logPage']]) {
      $(button).setAttribute('aria-pressed', String(button === tab));
      $(content).classList.toggle('hidden', button !== tab);
    }
    if (tab === 'pcPlan') return;
    if (tab === 'pcMap') { estimate(); HoloMap.show(game, $('planPage')); return; }
    $('pcRecords').innerHTML = DiveRecords.html();
    renderLogStats();
    const rows = $('diveRows'), names = { safe:'安全出水', dcs:'减压事故', lost:'遇难', abort:'中断' };
    rows.replaceChildren();
    if (!game.history.length) rows.textContent = game.dives ? '旧档仅保留累计统计。从下一潜开始记录明细。' : '还没有潜水记录。完成首潜后回到这里查看。';
    for (const r of game.history) {
      const row = document.createElement('div'), cen = game.world.cenotes;
      const route = (cen[r.start]?.name || '—') + (r.exit != null && r.exit !== r.start ? ' → ' + (cen[r.exit]?.name || '—') : '');
      const details=[r.ended!=null && clockLabel(r.ended),r.recovery && '救援恢复 1 天',r.rest!=null && `休息 ${Math.floor(r.rest/60)} 小时 ${r.rest%60} 分`].filter(Boolean).join(' · ');
      for (const value of [`#${r.num}`, route+(details?'　'+details:''), `${Math.floor(r.seconds/60)}:${String(r.seconds%60).padStart(2,'0')}`, `最深 ${r.depth} m`, `游程 ${r.distance} m`, names[r.result] || '—']) {
        const el = document.createElement('span'); el.textContent = value; row.append(el);
      }
      rows.append(row);
    }
    $('logPage').scrollTop = 0;
  }
  function estimate() {
    const depth = Number($('planDepth').value), minutes = Number($('planTime').value), gas = GASES[$('planMix').value];
    $('planMeters').textContent = depth + ' m'; $('planMinutes').textContent = minutes + ' min';
    const T = game.diver.T.slice();
    const ndl = Deco.ndl(T, depth, gas);
    Deco.step(T, depth, minutes, gas);
    const plan = Deco.plan(T, depth, 0, gas);
    const metric = (key,val) => `<div><dt>${key}</dt><dd>${val}</dd></div>`;
    $('estimate').innerHTML = metric('起始免减压时间', ndl >= 999 ? '≥ 999 min' : ndl.toFixed(1) + ' min') +
      metric('首个减压站', plan.firstStop ? `${plan.firstStop} m · ${plan.firstTime} min` : '无需停留') +
      metric('预计上升时间', (plan.truncated ? '≥ ' : '') + Math.ceil(plan.tts) + ' min');
    const packed = gas.id === 'air' || Object.keys(TANK_ITEM_GAS).some(k => TANK_ITEM_GAS[k] === gas.id && game.loadout[k]);
    $('mixNote').textContent = [!packed && '装备中未携带该气体', !gasSuits(gas.id,depth) && '超出游戏内气体适用范围'].filter(Boolean).join(' · ');
  }
  for (const gas of Object.values(GASES)) $('planMix').add(new Option(gas.name + ' · ' + gas.mix, gas.id));
  for (const id of ['planDepth','planTime','planMix']) $(id).oninput = estimate;
  for (const tab of ['pcPlan','pcMap','pcLog']) $(tab).onclick = () => page(tab);
  $('pcRest').onclick = () => settleInterval(()=>{
    DivePlanner.unmount();
    $('pcRoute').innerHTML=DivePlanner.html(DivePlanner.save().S.cen);
    $('pcRoute').scrollTop=0;
    page('pcPlan'); DivePlanner.mount($('pcRoute'));
    $('pcTitle').textContent=sh.cen.name+'　/　岸站';
  },true);
  $('pcClose').onclick = close; $('dockExit').onclick = leave; $('dockUse').onclick = use;
  return {enter, update, walking, target, key, record, get busy() { return !!panel; }};
})();
