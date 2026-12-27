// 岸上只更新步行和相机。入水时才创建本潜装备、启动生理时钟和计数。
const Dock = (() => {
  let sh, guide, panel = '', stride = 0, settle = null;
  const local = new THREE.Vector3(), next = new THREE.Vector3();
  const actions = { computer: '操作笔记本电脑', gear: '选择装备', jump: '跳水' };
  const walking = () => game.state === 'shore' && !panel && !game.paused && !game.mapOpen;
  function guideText() {
    const boat = !!game.sea?.pin;
    if (IS_TOUCH) return boat ? bi('向前推摇杆走到黄框，点「登艇出海」', 'Push the stick forward to the yellow box, then tap Board the boat')
      : bi('向前推摇杆走到黄框，点「跳水」', 'Push the stick forward to the yellow box, then tap Dive');
    const forward = '<kbd>' + K('fwd') + '</kbd>', jump = '<kbd>' + K('interact') + '</kbd>';
    return bi('按住 ' + forward + ' 走到黄框，再按 ' + jump + (boat ? ' 登艇出海' : ' 跳水'),
      'Hold ' + forward + ' to walk to the yellow box, then press ' + jump + (boat ? ' to board the boat' : ' to dive'));
  }
  function updateGuide() {
    // 初次从帕劳开始的玩家也需要找到起跳点。海里没有洞穴的抓绳课程。
    const show = guide && !game.school && !game.coop && !wristMode() && (!game.sea || game.dives===0);
    $('dockGuide').hidden = !show;
    if (show) $('dockGuide').innerHTML = guideText();
  }

  // 队员在走道两侧面对彼此，避开左侧装备桌和前端的梯口。
  function teamStart(d) {
    const ids = Coop.trip.ids, i = ids.indexOf(Coop.room.me);
    const left = i % 2 === 0, near = i === 0 || i === 3;
    const u = Coop.trip.shared ? -.5-(Math.floor(i/2)%6)*.63 : near ? -.5 : -3.65, v = left ? -.23 : .97;
    d.pos.copy(sh.origin).addScaledVector(sh.u, u).addScaledVector(sh.v, v);
    d.pos.y = sh.stand.y;
    const dir = sh.u.clone().multiplyScalar(-2.075-u).addScaledVector(sh.v, .37-v);
    d.yaw = d.vy = Math.atan2(-dir.x, -dir.z);
  }

  function enter(id, withGuide = !game.coop && !DiveGuide.seen) {
    sh = shores[id] || shores[0]; guide = withGuide;
    const d = game.diver;
    game.lastCenote = sh.cen.id;
    game.state = 'shore'; panel = ''; stride = 0; settle = null;
    prepareDiveView();
    d.pos.copy(sh.stand); d.vel.set(0, 0, 0);
    d.yaw = d.vy = sh.yaw - .3; d.pitch = d.vp = -.24; d.roll = 0;
    if (game.coop?.started) teamStart(d);
    const place = $('dockPlace');
    place.textContent = sh.cen.name;
    updateGuide();
    $('fade').style.opacity = 0;
    resetDesktopLook(45);
    update(0);
    const ready = () => {
      panel = ''; settle = null;
      place.animate([{opacity:1},{opacity:1,offset:.65},{opacity:0}], 3200);
      resetDesktopLook(45);
      lockPointer();
    };
    if (!game.pendingRest) { ready(); return; }
    // 先用岸上相机绘制栈桥。等候时锁住步行、跳水与游戏时钟，确认后才交还控制。
    panel = 'rest';
    updateClickHint();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (panel !== 'rest' || game.state !== 'shore') return;
      settle = () => settleInterval(() => {
        ready();
        updateClickHint();
      });
      settle();
    }));
  }
  // 页头列出已发现的天坑。换跳水点后，合上电脑就站到那座平台。
  function sites() {
    const list = discoveredCenotes(), pick = $('pcEntry');
    if ([...pick.options].map(o => o.text).join() !== list.map(c => c.name).join()) pick.replaceChildren(...list.map(c => new Option(c.name, c.id)));
    pick.value = String(game.lastCenote);
    pick.disabled = list.length < 2;
    $('pcChart').classList.toggle('hidden', !game.sea);
    $('pcSite').title = pick.disabled ? game.sea ? '在外海潜点出过水以后可在这里切换' : '探索到新的天坑后可在这里切换' : '';
    $('pcClose').textContent = game.lastCenote === sh.cen.id ? '离开电脑' : '前往跳水点';
  }
  // 页头、规划表单和「更换入水点」共用，单机与联机都只改自己的位置。
  function moveTo(id) {
    if (panel !== 'computer' || !discoveredCenotes().some(c => c.id === id)) return;
    game.lastCenote = id;
    sites();
    HoloMap.refresh();
    writeSave();
  }
  function menu() {
    if (!walking()) return;
    if (game.coop) { pause(); return; }
    if (game.school) { game.school.abort(); return; }
    game.keys = {};
    if (document.pointerLockElement) document.exitPointerLock();
    writeSave(); showMenu();
  }
  function target() {
    if (!walking()) return '';
    if (game.school?.canGear()) return 'gear';
    local.subVectors(game.diver.pos, sh.origin);
    const u = local.dot(sh.u), v = local.dot(sh.v);
    if (u <= sh.front + .99 && Math.abs(v - sh.jumpV) <= .62) return game.school && !game.school.canJump() ? '' : 'jump';
    if (game.school) return '';
    if (v < .63 && Math.abs(u - sh.pcU) <= .85) return 'computer';
    if (v < .63 && Math.abs(u - sh.gearU) <= .86) return 'gear';
    return '';
  }
  // 平台局部坐标；沿桌沿、扶梯滑动。队友改变步行方向后也必须留在同一可行区域。
  function deckPoint(out, u, v) {
    u = clamp(u, sh.front + .22, .22);
    v = clamp(v, -1.27, 1.27);
    if (u > -4.35 && u < -.65) v = Math.max(v, -.48);
    if (u < sh.front + .65) v = Math.min(v, .47);
    out.copy(sh.origin).addScaledVector(sh.u,u).addScaledVector(sh.v,v);
    out.y = sh.stand.y;
  }
  let lastMarkers=0;
  function update(dt) {
    if (game.paused) return;
    const now = Math.floor(game.clockMinutes);
    if ($('dockClock')._minute !== now) {
      $('dockClock')._minute = now;
      $('dockClock').textContent = clockLabel(now)+' · '+dayPhase(now);
      $('pcRest').firstElementChild.textContent = clockLabel(now).split(' · ')[1]+' · '+dayPhase(now)+'　';
    }
    if (panel) {
      // 连按 Esc 或安卓返回键时，浏览器会不经确认就关掉弹窗。还没选完就重新打开，不然人会一直动不了。
      if (settle && !RestClock.isOpen && !$('rescueDialog').open) settle();
      else if (panel === 'computer' && !$('planPage').classList.contains('hidden')) HoloMap.tick(dt);
      else if (panel==='computer' && game.coop?.trip.markers && performance.now()-lastMarkers>150) {
        lastMarkers=performance.now(); DivePlanner.redraw();
      }
      return;
    }
    if (game.mapOpen) return;
    applyDesktopLook(dt);
    const d = game.diver, k = game.keys;
    const f = +!!k.fwd - +!!k.back + touch.f, s = +!!k.right - +!!k.left + touch.s;
    const len = Math.hypot(f, s), step = dt * 1.85 / Math.max(len, 1);
    const t = d.yaw - sh.yaw, cs = Math.cos(t), sn = Math.sin(t);
    local.subVectors(d.pos, sh.origin);
    // 面朝天坑时前方是 -u，右方是 -v。
    deckPoint(next, local.dot(sh.u) - (cs * f + sn * s) * step, local.dot(sh.v) + (sn * f - cs * s) * step);
    if (game.coop && len && CoopCollision.sweep(d.pos, next)) {
      local.subVectors(next, sh.origin);
      deckPoint(local, local.dot(sh.u), local.dot(sh.v));
      if (local.distanceToSquared(next) > 1e-12) next.copy(d.pos);
    }
    d.pos.copy(next);
    stride += len * step * 5;
    camera.position.copy(d.pos); camera.position.y += Math.sin(stride) * .019;
    camera.rotation.set(d.vp = d.pitch, d.vy = d.yaw, 0);
    const mapKbd = $('dockMap').firstElementChild;
    if (mapKbd.textContent !== K('map')) mapKbd.textContent = K('map');
    const active = target(), button = $('dockUse');
    if (button.dataset.target !== active) {
      button.dataset.target = active;
      button.disabled = !active;
      button.innerHTML = active ? (IS_TOUCH ? '' : '<kbd>' + K('interact') + '</kbd>') + (active === 'jump' && game.sea?.jumpLabel() || actions[active]) : '';
    }
  }
  let quickJobs=null;
  function close() {
    quickJobs?.close();
    $('laptop').classList.add('hidden');
    $('panel').classList.add('hidden');
    panel = ''; game.keys = {};
    DivePlanner.unmount();
    $('pcRoute').replaceChildren(); $('pcRecords').replaceChildren();
    // 电脑里换过跳水点，合上后从对应平台出发。
    if (game.lastCenote !== sh.cen.id) { enter(game.lastCenote,guide); return; }
    updateGuide();
    updateClickHint(); resetDesktopLook(45); lockPointer();
  }
  function use() {
    const action = target();
    if (!action) return;
    if (action === 'jump') { startDive(sh.cen.id, guide); return; }
    panel = action; game.keys = {}; updateClickHint();
    if (document.pointerLockElement) document.exitPointerLock();
    if (action === 'gear') {
      openPackPanel({onDockClose: close});
    } else {
      camera.position.copy(sh.targets.computer).addScaledVector(sh.v, .62);
      camera.lookAt(sh.targets.computer);
      sites();
      $('laptop').classList.remove('hidden');
      mapInputs(innerWidth>720 && innerHeight>540 && !casualDive());
      $('pcRoute').innerHTML = DivePlanner.html(sh.cen.id);
      $('pcRoute').scrollTop = 0;
      page('pcPlan'); $('pcPlan').focus({preventScroll:true});
      DivePlanner.mount($('pcRoute'));
    }
  }
  function key(e) {
    if (panel === 'rest') return;
    if (panel && !$('entryModal').classList.contains('hidden')) {      // 海图开在电脑上面，先关海图
      if (!e.repeat && (e.code === 'Escape' || Keys.is(e, 'interact'))) { e.preventDefault(); $('btnEntryBack').click(); }
      return;
    }
    if (game.mapOpen) { mapKey(e); return; }
    if (!panel && !game.school && Keys.is(e, 'map')) { e.preventDefault(); if (!e.repeat) toggleMap(true); return; }
    if (e.code === 'Escape' || Keys.is(e, 'interact')) {
      e.preventDefault(); if (e.repeat) return;
      if (panel) close(); else if (e.code === 'Escape') menu(); else use();
    } else if (!panel) {
      if (['Tab','Enter','Space'].includes(e.code)) e.preventDefault();
      Keys.press(e);
    }
  }
  function record(result, exit = null) {
    const d = game.diver;
    game.history.unshift({num:game.dives, start:game.lastCenote, exit, result, ended:Math.floor(game.clockMinutes),
      seconds:Math.floor(d.diveTime), depth:+d.maxDepth.toFixed(1), distance:Math.round(d.dist)});
    game.history.length = Math.min(50, game.history.length);
  }
  function page(tab) {
    if(tab!=='pcMap')quickJobs?.close();
    for (const [button,content] of [['pcPlan','pcRoute'],['pcMap','planPage'],['pcLog','logPage'],['pcRescue','rescuePage']]) {
      $(button).setAttribute('aria-pressed', String(button === tab));
      $(content).classList.toggle('hidden', button !== tab);
    }
    $('pcInputs').classList.toggle('hidden',tab!=='pcMap');
    if(tab==='pcPlan'){DivePlanner.resume($('pcRoute'));return;}
    DivePlanner.suspend();
    if (tab === 'pcRescue') { Rescue.render(); return; }
    if (tab === 'pcMap') { mixOptions(); estimate(); HoloMap.show(game, $('planPage')); return; }
    $('pcRouteReview').classList.toggle('hidden',!game.lastRoute);
    if (game.lastRoute) {
      $('pcRouteReview').textContent='回看第 '+game.lastRoute.num+' 潜出水轨迹';
      $('pcRouteReview').onclick=showRouteReview;
    }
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
  // 定深估算里也能选当前带着的自配气。
  function mixOptions() {
    const select=$('planMix'), was=select.value;
    select.querySelectorAll('[data-mix]').forEach(o=>o.remove());
    for (const id of new Set(game.loadout.mixes || [])) {
      if (!GASES[id]?.custom) continue;
      const o=new Option('自配混合气 · '+GASES[id].mix,id); o.dataset.mix=''; select.add(o);
    }
    select.value=was; if (select.selectedIndex<0) select.value='air';
  }
  function estimate() {
    const depth=Number($('planDepth').value),minutes=Number($('planTime').value),mix=$('planMix').value;
    $('planMeters').textContent=depth+' m';$('planMinutes').textContent=minutes+' min';
    const input={type:'quick',depth,minutes,mix,game:{difficulty:game.difficulty,
      loadout:{...game.loadout},diver:{T:Array.from(game.diver.T),cns:game.diver.cns}}};
    if(casualDive()) {
      const el=$('planInputs');
      el.querySelector('small').textContent='休闲　/　定深用气估算';
      el.querySelector('small:last-child').textContent='休闲模式无需减压。只估算定深停留，不计往返。水下需手动换瓶。';
    }
    $('estimate').textContent='后台计算中…';$('mixNote').textContent='';
    if(!quickJobs)quickJobs=createPlannerJobs(createPlannerWorker);
    const paint=r=>{
      const {casual,ccr,ndl,plan,fault,usage,density,packed,outside}=r;
      if(casual) {
        $('estimate').textContent=ccr?(fault?'定深预测中断 · '+fault:'耗氧 '+Math.ceil(usage.oxygen)+' L · 稀释 '+Math.ceil(usage.diluent)+' L · 吸收剂 '+usage.scrub.toFixed(1)+' 参考单位'):'预计耗气 '+Math.ceil(r.liters)+' L';
      } else {
        const metric=(key,val)=>`<div><dt>${key}</dt><dd>${val}</dd></div>`;
        $('estimate').innerHTML=metric('起始免减压时间',ndl==null?'预测不可用':ndl>=999?'≥ 999 min':ndl.toFixed(1)+' min')+
          metric('首个减压站',plan.invalid?'预测不可用':plan.firstStop?`${plan.firstStop} m · ${plan.firstTime} min`:'无需停留')+
          metric('预计上升时间',plan.invalid?plan.invalid:(plan.truncated?'≥ ':'')+Math.ceil(plan.tts)+' min')+
          (usage&&!fault?metric('定深耗氧 / 稀释',Math.ceil(usage.oxygen)+' / '+Math.ceil(usage.diluent)+' L')+metric('吸收剂用量',usage.scrub.toFixed(1)+' 参考单位'):'');
      }
      $('mixNote').textContent=casual?density.toFixed(2)+' g/L'+(outside?' · 超出所选气体的适用范围':''):
        [ccr&&'CCR · 预充定深估算（不含下降）',density.toFixed(2)+' g/L',density>5.2&&'注意呼吸负荷',!packed&&'装备中未携带该气体',outside&&'超出游戏内气体适用范围'].filter(Boolean).join(' · ');
    };
    quickJobs.request(input,paint,()=>{
      $('estimate').textContent='后台估算暂不可用';
      const button=document.createElement('button');button.className='sm';button.textContent='手动计算';
      button.onclick=()=>paint(computeQuickEstimate(input));
      $('estimate').appendChild(button);
    });
  }
  for (const gas of Object.values(GASES)) $('planMix').add(new Option(gas.name + ' · ' + gas.mix, gas.id));
  $('planMix').add(new Option('CCR · 动态回路','ccr'));
  for (const id of ['planDepth','planTime','planMix']) $(id).oninput = estimate;
  for (const tab of ['pcPlan','pcMap','pcLog','pcRescue']) $(tab).onclick = () => page(tab);
  $('pcRest').onclick = () => {
    const laptop = $('laptop');
    quickJobs?.close();
    laptop.classList.add('hidden');
    const restore = () => {
      laptop.classList.remove('hidden');
      $('pcRest').focus({preventScroll:true});
    };
    settleInterval(()=>{
      restore();
      DivePlanner.unmount();
      $('pcRoute').innerHTML=DivePlanner.html(DivePlanner.save().S.cen);
      $('pcRoute').scrollTop=0;
      page('pcPlan'); DivePlanner.mount($('pcRoute'));
      sites();
    },true,()=>{
      restore();
      // 打开休息时钟时停掉了后台估算，取消后要重新算一次。
      if($('pcMap').getAttribute('aria-pressed')==='true')estimate();
    });
  };
  function mapInputs(show) {
    $('planPage').classList.toggle('mapOnly',!show);
    $('pcInputs').setAttribute('aria-pressed',String(show));
    if (!$('planPage').classList.contains('hidden')) HoloMap.resize();
  }
  $('pcInputs').onclick = () => mapInputs($('planPage').classList.contains('mapOnly'));
  $('pcExpand').onclick = () => {
    const full=$('lcd').classList.toggle('maximized'), b=$('pcExpand');
    b.setAttribute('aria-pressed',String(full));
    b.setAttribute('aria-label',b.title=full?'还原窗口':'最大化');
    b.textContent=full?'↙':'⛶';
    if (!$('planPage').classList.contains('hidden')) HoloMap.resize();
  };
  $('pcEntry').onchange = e => { const id = Number(e.target.value); moveTo(id); DivePlanner.start(id); };
  // 帕劳的海图：换潜点，或者在海面上自选入水点
  $('pcChart').onclick = () => {
    quickJobs?.close(); $('laptop').classList.add('hidden');
    game.sea.openChart(id => { moveTo(id); DivePlanner.start(id); }, () => { $('laptop').classList.remove('hidden'); sites(); $('pcChart').focus({preventScroll:true}); });
  };
  $('pcClose').onclick = close; $('dockExit').onclick = menu; $('dockUse').onclick = use;
  return {enter, update, walking, target, key, guideText, record, moveTo, sites: () => { if (panel === 'computer') sites(); }, get computer() { return panel==='computer'; }, get busy() { return !!panel; }};
})();
