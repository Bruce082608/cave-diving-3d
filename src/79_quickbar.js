// 快捷栏只保存操作名，消耗品共用库存，气瓶按气体和当前瓶号匹配。
const QuickBar = (() => {
  const defaults = ['dpv', 'primary', 'backup1', 'reel', 'glow', 'bat'];
  const names = { dpv:'推进器', primary:'主灯', backup1:'备用灯1', backup2:'备用灯2', reel:'线轴', glow:'荧光棒', bat:'电池', ccr:'CCR', back:'主背瓶' };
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
  if (IS_TOUCH) $('touchUI').appendChild(hud);

  // 把余量嵌入瓶身或电池仓，沿底边缩放填充，外壳和气种色带保持不动。
  function icon(key) {
    const gas = key === 'back' ? 'air' : TANK_ITEM_GAS[tankTypes[key]];
    const fill = (x,y,w,h) => `<rect class="quickFill" x="${x}" y="${y}" width="${w}" height="${h}" rx="1" stroke="none"/>`;
    const svg = body => `<svg viewBox="0 0 40 40" fill="none" stroke="#d3e0dd" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
    if (gas) return svg(`
      <path d="M18 8V3h4v5m0-3h6" stroke-linecap="round"/>
      <rect x="10.5" y="8" width="19" height="30" rx="5" fill="#101d22"/>
      <path d="M11.5 14v-1q0-4 4-4h9q4 0 4 4v1z" stroke="none" fill="${GASES[gas].color}"/>
      ${fill(13,16,14,19)}<path d="M13 25.5h3m8 0h3" stroke="#15272c" stroke-width="1.3"/>`);
    if (key === 'bat') return svg(`
      <path d="M16 6V3h8v3"/><rect x="10" y="7" width="20" height="30" rx="3" fill="#101d22"/>
      ${fill(13,10,14,24)}<path d="M12 16h16M12 22h16M12 28h16" stroke="#101d22"/>`);
    if (key === 'primary' || key.startsWith('backup')) return svg(`
      <path d="M2 13H20L25 9H30V31H25L20 27H2ZM20 13V27" fill="#101d22"/>
      ${fill(4.5,15.5,13,9)}<path stroke="#f4cf7a" d="M33 14l6-3m-6 9h7m-7 6 6 3"/>`);
    if (key === 'dpv') return svg(`
      <path d="M14 12V8H24V12M8 12H28a8 8 0 1 1 0 16H8Z" fill="#101d22"/>
      <rect x="2" y="10" width="6" height="20" rx="1.5" fill="#101d22"/>
      ${fill(11,15,14,10)}<circle cx="30" cy="20" r="2.7" fill="#f4cf7a" stroke="none"/>`);
    return packItemSVG(key);
  }
  function state(key, d) {
    const L = d.light;
    switch (key) {
      case 'dpv': return [d.dpvHeld, !d.hasDpv, d.hasDpv ? d.dpvBat / 100 : 0];
      case 'primary': return [d.activeLightKind === 'primary', L.failed || L.bat[0] <= 0, L.failed ? 0 : L.bat[0] / 100];
      case 'backup1': case 'backup2': {
        const i = Number(key.at(-1));
        return [L.mode === 'backup' && L.backupIdx === i, L.bat[i] <= 0, L.bat[i] / 100];
      }
      case 'reel': return [d.reel.laying, !d.reel.laying && d.reel.left < 4];
      case 'glow': return [false, !d.glows];
      case 'bat': return [false, !d.spareBat, d.spareBat / PACK_ITEMS.bat.max];
      case 'ccr': return [d.ccrOn, !d.hasCCR];
      case 'back': return [d.active === 0, d.tanks[0].bar <= 0, d.tanks[0].bar / START_BAR];
      default: {
        const i = d.tanks.findIndex(t => t.name === key);
        return [i === d.active, i < 0 || d.tanks[i].bar <= 0, i < 0 ? 0 : d.tanks[i].bar / STAGE_BAR];
      }
    }
  }
  function update(bar, d) {
    slots.forEach((key, i) => {
      const b = bar.children[i];
      if (b.dataset.quickKey !== key) {
        b.dataset.quickKey = key;
        b.innerHTML = `<kbd>${i+1}</kbd>${icon(key)}<span>${names[key]}</span>`;
        b.setAttribute('aria-label', `${i+1} ${names[key]}`);
      }
      const [active, dim, remaining] = state(key,d);
      if (remaining != null) {
        // 完全拟真的快捷格只标识气种，余压从左腕读取。
        const hidePressure = bar === hud && wristMode() && (key === 'back' || tankTypes[key]);
        const level = hidePressure ? 0 : clamp(remaining,0,1);
        const meter = b.querySelector('.quickFill');
        const scale = hidePressure ? 'scaleY(0)' : `scaleY(${level.toFixed(3)})`;
        if (meter.dataset.scale !== scale) {
          meter.dataset.scale = scale;
          meter.style.transform = scale;
          meter.setAttribute('fill', key === 'bat' || level > .35 ? '#76e4cd' : level > .15 ? '#ffb44e' : '#ff6554');
          // 极低余量时填充可能不足一像素，轮廓仍然可见。
          const shell = meter.ownerSVGElement;
          shell.setAttribute('stroke', !hidePressure && key !== 'bat' && level <= .15 && !dim ? '#ff7969' : '#d3e0dd');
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
      case 'ccr': if (d.hasCCR) toggleCCR(); else UI.toast('未携带 CCR 面罩', 'warn'); break;
      case 'dpv': toggleDpv(); break;
      case 'glow': dropGlow(); break;
      case 'reel': if (d.reel.laying) stopReel(); else startReel(); break;
      case 'bat': if (d.spareBat) swapBattery(); else UI.toast('没有备用电池', 'warn'); break;
      default: {
        const idx = key === 'back' ? 0 : d.tanks.findIndex(t => t.name === key);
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
        node.setPointerCapture(e.pointerId);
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
    source(root.querySelector('.rigBack'), 'back');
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
    audio.click(0.08);
  }
  return { activate, sync, editorHTML, bind, drop, icon, update };
})();
