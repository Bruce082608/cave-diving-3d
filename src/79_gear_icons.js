// 所有装备界面共享同一组透明模型图。只解码一次，拖动时仅复制引用。
const packItemSVG = (() => {
  const defs = Object.entries(GEAR_IMAGES).map(([id, [w,h,data]]) =>
    `<image id="kit-${id}" width="${w}" height="${h}" href="data:image/webp;base64,${data}"/>`
  ).join('');
  // 复用空气瓶的透明轮廓与金属明暗；高氧单带、纯氧双带、自配三带，小图也能区分。
  const [w, h] = GEAR_IMAGES.stage;
  const deco = ['stageEAN', 'stageO2', 'stageMix'].map(type => {
    const gas = GASES[TANK_ITEM_GAS[type]];
    const bands = type === 'stageEAN' ? 'M0 .38H1V.6H0Z' : type === 'stageMix' ? 'M0 .34H1V.42H0Z M0 .46H1V.54H0Z M0 .58H1V.66H0Z' : 'M0 .34H1V.46H0Z M0 .52H1V.64H0Z';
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
  // 背挂循环器：氧气与稀释气用不同色带，中间是吸收罐。
  const loopIcon=`<svg class="gearArt" viewBox="0 0 160 154" aria-hidden="true">
    <rect x="27" y="39" width="106" height="102" rx="15" fill="#111c28" stroke="#435366" stroke-width="3"/>
    ${[0,1].map(i=>`<g transform="translate(${i?160:0} 0) scale(${i?-1:1} 1)">
      <path d="M55 42C37 18 7 19 10 48S52 84 80 84" fill="none" stroke="#0a1017" stroke-width="14"/>
      <path d="M55 42C37 18 7 19 10 48S52 84 80 84" fill="none" stroke="#485660" stroke-width="11" stroke-dasharray="2 2"/>
      <path d="M36 44V29M28 32H43" stroke="#d3a256" stroke-width="7"/>
      <rect x="22" y="39" width="29" height="99" rx="13" fill="#344b60" stroke="#7a9099"/>
      <rect x="25" y="41" width="20" height="93" rx="10" fill="#8699a8"/>
      <rect x="28" y="44" width="8" height="88" rx="4" fill="#c1d3d8"/>
      <path stroke="#1a2936" stroke-width="7" d="M21 62H52M21 113H52M23 137H50"/>
      <rect x="22" y="72" width="29" height="20" fill="${i?'#e2b14c':'#55cdac'}"/>
      </g>`).join('')}
    <rect x="53" y="29" width="54" height="115" rx="11" fill="#0a121a" stroke="#475462" stroke-width="2"/>
    <rect x="57" y="32" width="41" height="106" rx="7" fill="#263442"/>
    <path d="M54 48H106M54 126H106" stroke="#546571" stroke-width="5"/>
    <path d="M64 58H96" stroke="#92e4ca" stroke-width="4"/>
    <path d="M65 100H94M65 107H94M65 114H94" stroke="#13212c" stroke-width="4"/>
    <circle cx="80" cy="81" r="13" fill="#13212c" stroke="#b18a50" stroke-width="3"/>
    <circle cx="80" cy="81" r="7" fill="#3c4f61"/></svg>`;
  // 告示牌：旧塑料板、橙色边框和一根短桩。
  const signIcon=`<svg class="gearArt" viewBox="0 0 160 154" aria-hidden="true">
    <path d="M72 96H88L85 148H75Z" fill="#6e7a7c" stroke="#263238" stroke-width="2"/>
    <path d="M75 98L77 146" stroke="#a9b6b5" stroke-width="3"/>
    <g transform="rotate(-4 80 58)"><rect x="17" y="17" width="126" height="86" rx="6" fill="#221a10" opacity=".55" transform="translate(3 4)"/>
      <rect x="17" y="17" width="126" height="86" rx="6" fill="#ded5b4" stroke="#8a8468" stroke-width="2"/>
      <rect x="23" y="23" width="114" height="74" rx="3" fill="none" stroke="#c2611f" stroke-width="5"/>
      <path d="M36 45H124M36 61H112M36 77H92" stroke="#25302e" stroke-width="7" stroke-linecap="round"/>
      <path d="M20 21H140" stroke="#fffbe6" stroke-width="2" opacity=".7"/>
      <g fill="#7b8583" stroke="#2f3a3a"><circle cx="26" cy="26" r="4"/><circle cx="134" cy="26" r="4"/><circle cx="26" cy="94" r="4"/><circle cx="134" cy="94" r="4"/></g></g></svg>`;
  return type => {
    if (type==='ccr') return loopIcon;
    if (type==='sign') return signIcon;
    const id = type === 'backup1' || type === 'backup2' ? 'backup' : type;
    const [w,h] = GEAR_IMAGES[['stageEAN','stageO2','stageMix'].includes(id) ? 'stage' : id];
    return `<svg class="gearArt" viewBox="0 0 ${w} ${h}" aria-hidden="true"><use href="#kit-${id}"/></svg>`;
  };
})();
function tankSVG(gasId) { return packItemSVG(tankItemOf(gasId)); }
