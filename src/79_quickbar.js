// 快捷栏只保存操作名，消耗品共用库存，气瓶按气体和当前瓶号匹配。
const QuickBar = (() => {
  const defaults = ['dpv', 'primary', 'backup1', 'reel', 'glow', 'bat'];
  const names = { dpv:'推进器', primary:'主灯', backup1:'备用灯1', backup2:'备用灯2', reel:'线轴', glow:'荧光棒', sign:'告示牌', bat:'电池', ccr:'CCR', back:'主背瓶' };
  const tankTypes = {};
  for (const [type, gas] of Object.entries(TANK_ITEM_GAS)) {
    for (let i = 1; i <= STAGE_MAX; i++) {
      const name = GASES[gas].short + '瓶' + i;
      names[name] = GASES[gas].short + i;
      tankTypes[name] = type;
    }
  }
  const saved = SETTINGS.quickSlots;
  const slots = Array.isArray(saved) && saved.length === 6 && new Set(saved).size === 6 &&
    saved.every(k => typeof k === 'string' && Object.hasOwn(names,k)) ? saved.slice() : defaults;
  const hud = $('quickHud');
  // 触屏：放进底部工具托盘，夹在「草图」和「背包」之间
  if (IS_TOUCH) $('tDock').insertBefore(hud, $('tPack'));

  function icon(key) {
    return packItemSVG(tankTypes[key] || key);
  }
  function state(key, d) {
    const L = d.light;
    switch (key) {
      case 'dpv': return [d.dpvHeld, !d.hasDpv, d.hasDpv ? d.dpvBat / 100 : 0];
      case 'primary': return [d.activeLightKind === 'primary', L.bat[0] <= 0, L.bat[0] / 100];
      case 'backup1': case 'backup2': {
        const i = Number(key.at(-1));
        return [L.mode === 'backup' && L.backupIdx === i, L.bat[i] <= 0, L.bat[i] / 100];
      }
      case 'reel': return [d.reel.laying, !d.reel.laying && d.reel.left < 4];
      case 'glow': return [false, !d.glows];
      case 'sign': return [false, !Signs.count(d)];
      case 'bat': return [false, !d.spareBat, d.spareBat / PACK_ITEMS.bat.max];
      case 'ccr': return [d.ccrOn, !d.hasCCR];
      case 'back': return [!d.hasCCR && d.active === 0, d.hasCCR || d.tanks[0].bar <= 3, d.tanks[0].bar / START_BAR];
      default: {
        const i = d.tanks.findIndex(t => t.name === key);
        return [i === d.active, i < 0 || d.tanks[i].bar <= 3, i < 0 ? 0 : d.tanks[i].bar / STAGE_BAR];
      }
    }
  }
  // 消耗品的剩余数量（触屏托盘上替代原来的状态条读数）
  function count(key, d) {
    if (key === 'glow') return String(d.glows);
    if (key === 'sign') return String(Signs.count(d));
    if (key === 'bat') return String(d.spareBat);
    if (key === 'reel') return Math.round(d.reel.left) + 'm';
    return '';
  }
  function update(bar, d) {
    slots.forEach((key, i) => {
      const b = bar.children[i];
      const [active, dim, remaining] = state(key,d);
      if (b.dataset.quickKey !== key) {
        b.dataset.quickKey = key;
        const gauge = remaining == null ? '' : '<i class="quickTrack" aria-hidden="true"><i class="quickFill"></i></i>';
        const type = tankTypes[key], gas = GASES[TANK_ITEM_GAS[type]];
        b.innerHTML = `<kbd>${i+1}</kbd><i class="quickModel">${icon(key)}${gauge}</i><span${gas ? ` style="color:${gas.color}"` : ''}>${names[key]}</span><b class="quickCount" aria-hidden="true"></b>`;
        b.classList.toggle('gas', !!gas);
        b.setAttribute('aria-label', `${i+1} ${gas && type !== 'stageMix' ? key + ' · ' + gas.mix + ' · ' + gas.range : names[key]}`);
      }
      const n = count(key, d), badge = b.querySelector('.quickCount');
      if (badge && badge.textContent !== n) badge.textContent = n;
      if (remaining != null) {
        // 完全拟真的快捷格只标识气种，余压从左腕读取。
        const hidePressure = bar === hud && wristMode() && (key === 'back' || tankTypes[key]);
        const track = b.querySelector('.quickTrack');
        track.classList.toggle('hidden', !!hidePressure);
        const level = clamp(remaining,0,1);
        const scale = `scaleY(${level.toFixed(3)})`;
        if (track.dataset.scale !== scale) {
          track.dataset.scale = scale;
          track.firstElementChild.style.transform = scale;
          track.style.color = key === 'bat' || level > .35 ? '#76e4cd' : level > .15 ? '#ffb44e' : '#ff6554';
        }
      }
      b.classList.toggle('equipped', active);
      b.classList.toggle('unavailable', dim);
      if (b.getAttribute('aria-pressed') !== String(active)) b.setAttribute('aria-pressed', active);
    });
  }
  function build(bar, d) {
    bar.innerHTML = slots.map((_, i) => `<button type="button" class="quickSlot" data-slot="${i}"></button>`).join('');
    update(bar, d);
  }
  function activate(i) {
    const d = game.diver, key = slots[i];
    switch (key) {
      case 'primary': toggleLight('primary', true); break;
      case 'backup1': case 'backup2': toggleBackupLamp(Number(key.at(-1))); break;
      case 'ccr': if (d.hasCCR) toggleCCR(); else UI.toast('未携带 CCR 主机', 'warn'); break;
      case 'dpv': toggleDpv(); break;
      case 'glow': dropGlow(); break;
      case 'sign': Signs.open(); break;
      case 'reel': if (d.reel.laying) stopReel(); else startReel(); break;
      case 'bat': if (d.spareBat) swapBattery(); else UI.toast('没有备用电池', 'warn'); break;
      default: {
        const idx = key === 'back' ? (d.hasCCR?-1:0) : d.tanks.findIndex(t => t.name === key);
        if (idx < 0) UI.toast('未携带' + key, 'warn');
        else if (idx !== d.active) switchToTankIndex(idx);
      }
    }
    if (!hud.classList.contains('hidden')) update(hud, d);
  }
  hud.onclick = e => {
    const b = e.target.closest('[data-slot]');
    if (b) doAction('Digit' + (Number(b.dataset.slot) + 1));
  };
  function sync(visible, d) {
    hud.classList.toggle('hidden', !visible);
    if (!visible) return;
    if (!hud.childElementCount) build(hud,d);
    else update(hud,d);
  }
  function editorHTML() {
    return `<section class="quickEditor"><div class="quickHelp"><b>快捷装备</b><span>拖入装备绑定 · 拖动格子互换</span></div><div class="quickBar" aria-label="快捷装备"></div></section>`;
  }
  function bind(root, d) {
    const bar = root.querySelector('.quickBar');
    build(bar,d);
    const source = (node, key) => {
      if (!node) return;
      node.dataset.quickKey = key;
      // 配装预览的装备按钮只允许拖动。
      if (node.disabled) { node.disabled = false; node.tabIndex = -1; }
      node.addEventListener('pointerdown', e => {
        if (e.button !== 0 || packDrag.active) return;
        e.stopPropagation();
        node.wasDragged = false;
        if (e.isTrusted) node.setPointerCapture(e.pointerId);
        Object.assign(packDrag, { active:true, started:false, mode:'quick', el:node,
          loadoutEl:root, sx:e.clientX, sy:e.clientY });
      });
      node.addEventListener('click', e => {
        if (node.wasDragged && e.detail) { e.stopImmediatePropagation(); e.preventDefault(); }
      }, true);
    };
    for (const b of bar.children) source(b, b.dataset.quickKey);
    source(root.querySelector('.rigLight .rigLine'), 'primary');
    for (const b of root.querySelectorAll('[data-bkp]')) source(b, 'backup' + b.dataset.bkp);
    source(root.querySelector('.rigMotor .rigLine'), 'dpv');
    source(root.querySelector('.rigBack'), d.hasCCR?'ccr':'back');
    if (d.hasCCR) source(root.querySelector('.rigMask'), 'ccr');
    if (root !== $('packOverlay')) for (const b of root.querySelectorAll('[data-side]')) source(b, d.tanks[b.dataset.side].name);
    bar.diver = d;
  }
  function drop(bar, key, index) {
    const prev = slots.indexOf(key);
    if (prev >= 0) slots[prev] = slots[index];
    slots[index] = key;
    SETTINGS.quickSlots = slots.slice();
    try { saveSettings(); } catch { UI.toast('快捷栏仅在本次游戏中生效', 'warn'); }
    update(bar, bar.diver);
    audio.gear('place',.7);
  }
  return { activate, sync, editorHTML, bind, drop, icon, update };
})();
