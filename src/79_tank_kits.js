// 常用气瓶方案：记下侧挂瓶的气体、配比和挂位，装备台和菜单里的背包共用，各存档位通用。
// 只管气瓶，不动背包里的东西；取用后每瓶照旧是满的。
const TankKits = (() => {
  const MAX = 6;
  // 设置文件可能来自旧版或被改过，不合规的整套丢掉。
  const valid = kit => Array.isArray(kit) && kit.length > 0 && kit.length <= STAGE_MAX && new Set(kit.map(t => t?.[1])).size === kit.length &&
    kit.every(t => Array.isArray(t) && isGas(t[0]) && Number.isInteger(t[1]) && t[1] >= 0 && t[1] < STAGE_MAX);
  const list = () => (Array.isArray(SETTINGS.tankKits) ? SETTINGS.tankKits : []).filter(valid).slice(0, MAX);
  const of = items => items.filter(it => isTankItem(it.type)).map(it => [itemGas(it), it.y]).sort((a, b) => a[1] - b[1]);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function store(kits) {
    SETTINGS.tankKits = kits;
    try { saveSettings(); } catch { UI.toast('气瓶方案仅在本次游戏中保留', 'warn'); }
  }
  function name(kit) {
    const count = new Map();
    for (const [gas] of kit) count.set(gas, (count.get(gas) || 0) + 1);
    return [...count].map(([gas, n]) => gasLabel(gas) + (n > 1 ? ' ×' + n : '')).join(' + ');
  }
  // 联机时氦的上限更低，按服务器认的配比取用。
  const usable = kit => kit.map(([gas, at]) => [game.coop ? coopMix(gas) : gas, at]);
  // 画在装备台的标题栏里，不占正文高度。上课和首次配装时没有这一栏。
  function render(el, items) {
    const box = $('tankKits');
    if (!box) return;
    box.innerHTML = game.school ? '' : html(items);
    bind(box, el, items);
  }
  function html(items) {
    const kits = list(), now = of(items);
    if (!kits.length && !now.length) return '';
    const known = kits.some(k => same(usable(k), now));
    return `<b>气瓶方案</b><div class="tankKitList">${kits.map((k, i) => `<span class="tankKit">
      <button class="sm" data-tank-kit="${i}" aria-pressed="${same(usable(k), now)}">${name(k)}</button><button class="sm" data-tank-kit-del="${i}" aria-label="删除方案">×</button></span>`).join('')}
      </div>${now.length && !known && kits.length < MAX ? '<button class="sm" data-tank-kit-save>存下当前气瓶</button>' : ''}`;
  }
  function bind(box, el, items) {
    box.querySelectorAll('[data-tank-kit]').forEach(b => b.onclick = () => {
      const kit = list()[b.dataset.tankKit];
      if (!kit || same(usable(kit), of(items))) return;
      const next = items.filter(it => !isTankItem(it.type));
      for (const [gas, at] of usable(kit)) next.push(PackGrid.makeItem(tankItemOf(gas), -1, at, gas));
      syncLoadoutFromItems(next); audio.gear('tank-on'); renderPack(el);
    });
    box.querySelectorAll('[data-tank-kit-del]').forEach(b => b.onclick = () => {
      store(list().filter((_, i) => i !== +b.dataset.tankKitDel)); audio.gear('lift'); renderPack(el);
    });
    const save = box.querySelector('[data-tank-kit-save]');
    if (save) save.onclick = () => { store([...list(), of(items)]); audio.gear('place'); renderPack(el); };
  }
  return { render, list, name };
})();
