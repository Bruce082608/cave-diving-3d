// 所有装备界面共享同一组透明模型图。只解码一次，拖动时仅复制引用。
const packItemSVG = (() => {
  const defs = Object.entries(GEAR_IMAGES).map(([id, [w,h,data]]) =>
    `<image id="kit-${id}" width="${w}" height="${h}" href="data:image/webp;base64,${data}"/>`
  ).join('');
  document.body.insertAdjacentHTML('beforeend',
    `<svg width="0" height="0" aria-hidden="true" style="position:absolute;pointer-events:none"><defs>${defs}</defs></svg>`);
  return type => {
    const id = type === 'backup1' || type === 'backup2' ? 'backup' : type;
    const [w,h] = GEAR_IMAGES[id];
    return `<svg class="gearArt" viewBox="0 0 ${w} ${h}" aria-hidden="true"><use href="#kit-${id}"/></svg>`;
  };
})();
function tankSVG(gasId) { return packItemSVG(GAS_TANK_ITEM[gasId] || 'stage'); }
