// 所有装备界面共享同一组透明模型图。只解码一次，拖动时仅复制引用。
const packItemSVG = (() => {
  const defs = Object.entries(GEAR_IMAGES).map(([id, [w,h,data]]) =>
    `<image id="kit-${id}" width="${w}" height="${h}" href="data:image/webp;base64,${data}"/>`
  ).join('');
  // 复用空气瓶的透明轮廓与金属明暗；高氧单带、纯氧双带，小图也能区分。
  const [w, h] = GEAR_IMAGES.stage;
  const deco = ['stageEAN', 'stageO2'].map(type => {
    const gas = GASES[TANK_ITEM_GAS[type]];
    const bands = type === 'stageEAN' ? 'M0 .38H1V.6H0Z' : 'M0 .34H1V.46H0Z M0 .52H1V.64H0Z';
    return `<g id="kit-${type}">
      <use href="#kit-stage"/>
      <g mask="url(#kit-stage-mask)" fill="${gas.color}">
        <rect width="${w}" height="${h}" opacity=".32"/>
        <path transform="scale(${w} ${h})" d="${bands}" opacity=".9"/>
      </g>
    </g>`;
  }).join('');
  document.body.insertAdjacentHTML('beforeend',
    `<svg width="0" height="0" aria-hidden="true" style="position:absolute;pointer-events:none"><defs>${defs}
      <mask id="kit-stage-mask" style="mask-type:alpha"><use href="#kit-stage"/></mask>${deco}</defs></svg>`);
  return type => {
    const id = type === 'backup1' || type === 'backup2' ? 'backup' : type;
    const [w,h] = GEAR_IMAGES[id === 'stageEAN' || id === 'stageO2' ? 'stage' : id];
    return `<svg class="gearArt" viewBox="0 0 ${w} ${h}" aria-hidden="true"><use href="#kit-${id}"/></svg>`;
  };
})();
function tankSVG(gasId) { return packItemSVG(GAS_TANK_ITEM[gasId] || 'stage'); }
