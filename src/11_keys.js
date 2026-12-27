// ---------- 键位：动作 → 按键 ----------
// 按键用 KeyboardEvent.code 表示，只允许 Shift 组合（Alt、Ctrl 会撞上截图和浏览器快捷键）。
// 玩家改过的键存在 SETTINGS.keymap，只记与默认不同的动作。
// 固定不改的键：Esc 暂停、数字 1–6 快捷格、Alt + 数字选气瓶、← / → 滚转、鼠标左键与侧键。
const KEY_GROUPS = {
  move: { name: '游动', color: '#7cc8ff' },
  line: { name: '引导绳', color: '#ece6d2' },
  light: { name: '灯具', color: '#f4cf7a' },
  gas: { name: '气瓶', color: '#86e3a6' },
  body: { name: '身体', color: '#ffa86b' },
  gear: { name: '装备与地图', color: '#78e0dc' },
};
const KEY_ACTIONS = [
  { id: 'fwd', name: '前进', def: 'KeyW', group: 'move' },
  { id: 'back', name: '后退', def: 'KeyS', group: 'move' },
  { id: 'left', name: '左移', def: 'KeyA', group: 'move' },
  { id: 'right', name: '右移', def: 'KeyD', group: 'move' },
  { id: 'up', name: '上浮', def: 'Space', group: 'move' },
  { id: 'down', name: '下潜', def: 'KeyC', group: 'move' },
  { id: 'boost', name: '冲刺 / 推进器加速', short: '冲刺 / 推进', def: 'ShiftLeft', group: 'move' },
  { id: 'rollL', name: '向左滚转', short: '左滚', def: 'KeyQ', group: 'move' },
  { id: 'rollR', name: '向右滚转', short: '右滚', def: 'KeyE', group: 'move' },
  { id: 'level', name: '按住回正（正常模式）', short: '回正', def: 'KeyL', group: 'move' },
  { id: 'interact', name: '交互：握绳 / 松手 / 出水 / 取瓶 / 搜遗体', short: '交互', def: 'KeyF', group: 'line' },
  { id: 'reel', name: '线轴：开始 / 停止布线', short: '布线', def: 'KeyR', group: 'line' },
  { id: 'retrieve', name: '按住收回：握绳时收绳，松手时收荧光棒和告示牌', short: '回收', def: 'KeyZ', group: 'line' },
  { id: 'glow', name: '丢下荧光棒做记号', short: '荧光棒', def: 'KeyG', group: 'line' },
  { id: 'sign', name: '立告示牌：写字并放在面前', short: '告示牌', def: 'KeyP', group: 'line' },
  { id: 'light', name: '主灯开关', short: '主灯', def: 'Mouse1', group: 'light' },
  { id: 'backup', name: '备用灯', def: 'KeyB', group: 'light' },
  { id: 'battery', name: '换电池（休闲可换动力电池）', short: '换电池', def: 'KeyN', group: 'light' },
  { id: 'swap', name: '换气：自动换到适合当前深度的气瓶', short: '换气', def: 'KeyX', group: 'gas' },
  { id: 'stage', name: '把侧挂瓶系在引导绳上', short: '挂瓶', def: 'KeyK', group: 'gas' },
  { id: 'inflate', name: 'BCD 充气', short: '充气', def: 'ArrowUp', group: 'body' },
  { id: 'deflate', name: 'BCD 放气', short: '放气', def: 'ArrowDown', group: 'body' },
  { id: 'calm', name: '按住：停下稳住呼吸', short: '稳呼吸', def: 'KeyV', group: 'body' },
  { id: 'deco', name: '减压站快进', short: '加快减压', def: 'KeyT', group: 'body' },
  { id: 'pack', name: '背包', def: 'Tab', group: 'gear' },
  { id: 'homeNav', name: '休闲 · 导航至最近出口', short: '返航', def: 'KeyJ', group: 'gear' },
  { id: 'map', name: '潜水板草图', short: '草图', def: 'KeyM', group: 'gear' },
  { id: 'dpvGear', name: '推进器换挡', short: '换挡', def: 'Mouse2', group: 'gear' },
  { id: 'dpv', name: '收放推进器', short: '推进器', def: 'KeyU', group: 'gear' },
  { id: 'hud', name: '隐藏 HUD', def: 'KeyH', group: 'gear' },
];
// 触屏操作提示里用按钮名代替按键
const TOUCH_ACTION_NAME = { interact: '交互', reel: '线轴', retrieve: '回收', glow: '荧光棒', sign: '告示牌', backup: '备用灯', light: '主灯', inflate: '充气',
  deflate: '放气', deco: '⏩', homeNav:'返航', map: '草图', calm: '稳呼吸', fwd: '摇杆↑', back: '摇杆↓', swap: '换气', stage: '系瓶',
  battery: '电池', dpv: '推进器', dpvGear: '换挡', pack: '背包', up: '上浮', down: '下潜', boost: '冲刺' };
const KEY_NAME = { Space: '空格', ShiftLeft: 'Shift', Tab: 'Tab', Enter: '回车', Backspace: '退格', Backquote: '`', Minus: '-',
  Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.',
  Slash: '/', ArrowUp: '↑', ArrowDown: '↓', Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn',
  Mouse1: '鼠标中键', Mouse2: '鼠标右键' };
const KEY_BINDABLE = /^(Key[A-Z]|Digit[7890]|Numpad\d|Mouse[12]|Space|Tab|Enter|Backspace|ShiftLeft|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|ArrowUp|ArrowDown|Insert|Delete|Home|End|PageUp|PageDown)$/;

const Keys = (() => {
  const byId = Object.fromEntries(KEY_ACTIONS.map(a => [a.id, a]));
  SETTINGS.keymap = Object.fromEntries(Object.entries(SETTINGS.keymap).filter(([id, bind]) =>
    Object.hasOwn(byId, id) && typeof bind === 'string' && KEY_BINDABLE.test(bind.replace(/^Shift\+/, ''))));
  const held = new Set(), touchHeld = {};
  const norm = c => c === 'ShiftRight' ? 'ShiftLeft' : c;
  const get = id => (SETTINGS.keymap && SETTINGS.keymap[id]) || byId[id].def;
  // 旧存档可能已把方向键分给别的动作。保留这些自定义键，仅给冲突的默认 BCD 键另找空位。
  for (const id of ['inflate', 'deflate', 'homeNav', 'retrieve', 'sign']) {
    if (SETTINGS.keymap[id]) continue;
    const used = new Set(KEY_ACTIONS.filter(a => a.id !== id).map(a => get(a.id).replace(/^Shift\+/, '')));
    if (!used.has(get(id))) continue;
    const free = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(k => 'Key' + k)
      .concat('BracketLeft', 'BracketRight', 'Minus', 'Equal', 'Comma', 'Period')
      .find(code => !used.has(code));
    if (free) SETTINGS.keymap[id] = free;
  }
  const parse = b => b.startsWith('Shift+') ? { shift: true, code: b.slice(6) } : { shift: false, code: b };
  const codeLabel = c => c.startsWith('Key') ? c.slice(3) : c.startsWith('Digit') ? c.slice(5)
    : c.startsWith('Numpad') ? '小键盘' + c.slice(6) : KEY_NAME[c] || c;
  const label = b => { const p = parse(b); return (p.shift ? 'Shift + ' : '') + codeLabel(p.code); };
  const comboCodes = () => new Set(KEY_ACTIONS.map(a => parse(get(a.id))).filter(b => b.shift).map(b => b.code));

  // 同一个键同时有单键和 Shift 组合时，按着 Shift 只算组合键；Shift 组合键按下时也不算冲刺。
  function isActive(id, shift, combos) {
    const b = parse(get(id));
    if (b.shift) return shift && held.has(b.code);
    if (!held.has(b.code)) return false;
    if (b.code === 'ShiftLeft') return ![...combos].some(c => held.has(c));
    return !(shift && combos.has(b.code));
  }
  function sync() {
    const shift = held.has('ShiftLeft'), combos = comboCodes();
    for (const a of KEY_ACTIONS) game.keys[a.id] = isActive(a.id, shift, combos) || !!touchHeld[a.id];
    game.keys.ArrowLeft = held.has('ArrowLeft'); game.keys.ArrowRight = held.has('ArrowRight');
  }
  // 这一次按键触发的动作（没有则返回空串）
  function actionOf(code, shift) {
    code = norm(code);
    if (shift && code !== 'ShiftLeft') {
      const hit = KEY_ACTIONS.find(a => get(a.id) === 'Shift+' + code);
      if (hit) return hit.id;
    }
    return KEY_ACTIONS.find(a => get(a.id) === code)?.id || '';
  }
  function set(id, binding) {
    const other = KEY_ACTIONS.find(a => a.id !== id && get(a.id) === binding);
    const old = get(id), map = { ...(SETTINGS.keymap || {}) };
    const put = (k, b) => { if (b === byId[k].def) delete map[k]; else map[k] = b; };
    put(id, binding);
    if (other) put(other.id, old);   // 冲突时两个动作互换按键
    SETTINGS.keymap = map;
    saveSettings(); sync();
    return other || null;
  }
  return {
    actions: KEY_ACTIONS, groups: KEY_GROUPS, get, parse, codeLabel, set,
    has: id => id in byId,
    label: id => label(get(id)),
    bindingLabel: label,
    isDefault: () => !Object.keys(SETTINGS.keymap || {}).length,
    reset() { SETTINGS.keymap = {}; saveSettings(); sync(); },
    // 键盘按下 / 松开。press 返回这次按键对应的动作
    press(e) { const c = norm(e.code); held.add(c); sync(); return actionOf(c, held.has('ShiftLeft')); },
    release(e) { held.delete(norm(e.code)); sync(); },
    clear() { held.clear(); for (const k in touchHeld) delete touchHeld[k]; sync(); },
    hold(id, on) { touchHeld[id] = on; sync(); },
    is: (e, id) => actionOf(e.code, e.shiftKey) === id,
    action: e => actionOf(e.code, e.shiftKey),
    sync,
  };
})();
// 提示文字里的按键名：传动作 id；触屏时换成按钮名
function keyName(id) {
  if (IS_TOUCH) return TOUCH_ACTION_NAME[id] || (Keys.has(id) ? Keys.label(id) : id);
  return Keys.has(id) ? Keys.label(id) : id;
}
