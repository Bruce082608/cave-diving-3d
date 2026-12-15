// 水面间隔。只预览；确认后交给主流程推进时间及保存。
const RestClock = (() => {
  const DAY = 24 * 60;
  const pad = n => String(n).padStart(2, '0');
  let modal, dial, drag, required, onConfirm, onCancel, start, minutes, backdrop;
  const find = selector => modal.querySelector(selector);

  const css = `
#restClock{--rc-gap:18px;--rc-muted:#afbeb6;--rc-mint:#a1e0d9;--rc-edge:12px;
  position:fixed;inset:0;margin:auto;padding:28px;box-sizing:border-box;width:808px;
  max-width:calc(100% - 2 * var(--rc-edge));max-height:calc(100% - 2 * var(--rc-edge));
  max-height:calc(100dvh - 2 * var(--rc-edge));overflow:auto;overscroll-behavior:contain;
  border:1px solid var(--hair2);border-radius:16px;color:var(--line);font:14px/1.45 var(--f-sans);
  font-variant-numeric:tabular-nums;background:radial-gradient(ellipse at 20% 22%,#153b40,transparent 60%),
    linear-gradient(155deg,#0e2227,#060f12);box-shadow:0 24px 90px #000b,inset 0 1px #ffffff0d}
#restClock::backdrop{background:#01090dcc;backdrop-filter:blur(5px)}
#restClock[open]{display:grid;grid-template-columns:minmax(0,1fr) minmax(268px,1fr);column-gap:32px;align-items:center}
#restClock .rc-face{min-width:0;text-align:center}
#restClock .rc-dial{width:100%;max-width:368px;aspect-ratio:1;margin:auto;border-radius:50%;touch-action:none;
  cursor:grab;-webkit-tap-highlight-color:transparent;background:radial-gradient(circle,#133239 0%,#081619 65%,transparent 69%)}
#restClock .rc-dial svg{display:block;width:100%;pointer-events:none;font-family:var(--f-num)}
#restClock .rc-dial:focus-visible,#restClock button:focus-visible{outline:2px solid var(--beam);outline-offset:3px}
#restClock .rc-dial:active{cursor:grabbing}
#restClock .rc-thumb{transition:fill 120ms var(--ease),stroke 120ms var(--ease)}
#restClock .rc-dial:is(:active,:hover) .rc-thumb{fill:#fff5d8;stroke:#fed882}
#restClock .rc-hint{margin:12px 0 0;font-size:13px;color:var(--rc-muted)}
#restClock .rc-detail{display:grid;gap:var(--rc-gap);min-width:0}
#restClock h2{display:flex;align-items:center;gap:12px;font:600 26px/1.25 var(--f-serif);letter-spacing:.12em;color:#f4efdf;margin:0}
#restClock h2::after{content:'';height:1px;background:var(--hair2);flex:1}
#restClock h2 small{order:1;letter-spacing:.06em;color:var(--rc-muted);font:13px var(--f-sans)}
#restClock .rc-value{display:flex;justify-content:center}
#restClock output{display:flex;align-items:baseline;gap:6px;font:14px var(--f-sans);color:var(--rc-muted)}
#restClock output b{font:500 54px/1 var(--f-num);font-variant-numeric:tabular-nums;color:var(--beam)}
#restClock button{touch-action:manipulation;min-height:44px;padding:6px 14px;transition:background 130ms var(--ease),transform 110ms var(--ease)}
#restClock button:active{transform:scale(.97)}
#restClock .rc-times{display:grid;gap:8px;border-block:1px solid var(--hair);padding-block:14px}
#restClock .rc-times>div{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px}
#restClock .rc-times span{color:var(--rc-muted);font-size:13px}
#restClock .rc-times strong{font-weight:500;font-size:16px;overflow-wrap:anywhere}
#restClock .rc-times>div+div strong{color:var(--beam)}
#restClock .rc-times small{display:flex;gap:6px;align-items:center;font-size:13px;color:var(--beam)}
#restClock .rc-times [data-night]{color:var(--rc-mint)}
#restClock .rc-times svg{width:18px;height:18px}
#restClock table{width:100%;table-layout:fixed;border-spacing:0;text-align:right;font-size:13px;color:var(--rc-muted)}
#restClock th{font-weight:400}
#restClock th:first-child{text-align:left;width:39%}
#restClock td,#restClock th{padding:3px 0;overflow-wrap:anywhere}
#restClock td{font:16px/1.35 var(--f-num);font-variant-numeric:tabular-nums;color:var(--line)}
#restClock td:last-child{color:var(--rc-mint)}
#restClock footer{display:flex;gap:12px}
#restClock footer button{flex:1}
#restClock footer .primary{flex:2}
@media(max-width:755px),(max-height:510px){
  #restClock{--rc-gap:12px;padding:16px;font-size:13px}
  #restClock[open]{column-gap:16px}
  #restClock h2{font-size:22px}
  #restClock output b{font-size:40px}
  #restClock .rc-times{padding-block:10px;gap:6px}
  #restClock .rc-times strong{font-size:14px}
  #restClock .rc-hint{margin-top:8px;font-size:12px}
  #restClock td,#restClock th{padding:2px 0}
  #restClock td{font-size:15px}
}
@media(max-width:539px),(max-width:659px) and (orientation:portrait){
  #restClock{width:412px;background:radial-gradient(ellipse at 40% 15%,#14373d,transparent 55%),#081619}
  #restClock[open]{grid-template-columns:minmax(0,1fr);gap:var(--rc-gap)}
  #restClock .rc-detail{display:contents}
  #restClock h2{grid-row:1}
  #restClock .rc-dial{max-width:clamp(164px,calc(100dvh - 448px),300px)}
  #restClock .rc-hint{margin-top:4px}
}
@media(max-height:438px),(max-width:539px) and (max-height:650px){
  #restClock{--rc-gap:8px;--rc-edge:6px;padding:12px}
  #restClock h2{font-size:20px}
  #restClock .rc-times{gap:4px;padding-block:6px}
  #restClock .rc-times>div{gap:8px}
  #restClock .rc-hint{margin-top:4px}
  #restClock td,#restClock th{padding:1px 0}
  #restClock .rc-dial{max-width:clamp(160px,calc(100dvh - 80px),320px)}
  #restClock button{min-height:40px}
}
@media(max-width:539px) and (max-height:650px){
  #restClock .rc-dial{max-width:clamp(160px,calc(100dvh - 366px),280px)}
}
@media(max-height:354px){
  #restClock{--rc-gap:5px;padding:8px}
  #restClock h2{font-size:18px}
  #restClock .rc-times{padding-block:4px;gap:2px}
  #restClock td,#restClock th{padding:0}
  #restClock button{min-height:36px}
}
@media(min-width:460px) and (max-width:539px) and (orientation:landscape){
  #restClock{width:100%;padding:8px}
  #restClock[open]{grid-template-columns:minmax(0,1fr) minmax(242px,1.3fr);column-gap:8px}
  #restClock .rc-detail{display:grid}
  #restClock .rc-dial{max-width:260px}
  #restClock output{gap:4px}
  #restClock output b{font-size:34px}
}
@media(min-width:540px) and (max-height:510px){
  #restClock .rc-dial{max-width:clamp(160px,calc(100dvh - 96px - env(safe-area-inset-bottom)),364px)}
}
@media(max-width:335px){#restClock output b{font-size:32px}#restClock output{gap:3px}}
@supports(padding:max(0px)){
  #restClock{--rc-x:max(var(--rc-edge),env(safe-area-inset-left),env(safe-area-inset-right));
    max-width:calc(100% - 2 * var(--rc-x));top:env(safe-area-inset-top);bottom:env(safe-area-inset-bottom);
    max-height:calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 2 * var(--rc-edge))}
}
@media(prefers-reduced-motion:no-preference){
  #restClock[open]{animation:rc-open 210ms cubic-bezier(.2,.82,.27,1.08)}
  @keyframes rc-open{from{opacity:0;transform:translateY(6px)}}
}
@media(prefers-reduced-motion:reduce){#restClock button,#restClock .rc-thumb{transition:none}#restClock button:active{transform:none}}
`;

  function face() {
    let marks = '';
    for (let i = 0; i < 144; i++) {
      const hour = i % 6 === 0, major = i % 12 === 0, angle = i * 2.5;
      marks += `<path transform="rotate(${angle})" d="M0 -155v${major ? 17 : hour ? 11 : 5}"
        stroke="${major ? '#ece6d2' : hour ? '#a2bcb5' : '#587170'}" stroke-width="${major ? 2.4 : 1.4}"/>`;
      if (major && i) {
        const a = angle * Math.PI / 180;
        marks += `<text x="${118 * Math.sin(a)}" y="${-118 * Math.cos(a)}" font-size="${i % 36 ? 20 : 24}">${pad(i / 6)}</text>`;
      }
    }
    return `<svg viewBox="-180 -180 360 360" aria-hidden="true" fill="none">
      <circle r="174" stroke="#73928d" stroke-opacity=".5"/>
      <circle r="163" stroke="#263f43" stroke-width="7"/>
      <circle class="rc-arc" r="163" stroke="var(--beam)" stroke-width="6" pathLength="1440" transform="rotate(-90)"/>
      <g fill="var(--line)" text-anchor="middle" dominant-baseline="central" font-weight="500">
        ${marks}<text x="-18" y="-118" font-size="20" class="rc-max">24</text>
        <path stroke="#91a69e" d="M0 -128v20"/><text x="18" y="-118" font-size="20" class="rc-min">00</text>
      </g>
      <circle r="94" stroke="#8eb1aa" stroke-opacity=".25"/>
      <circle r="89" stroke="#acbeb7" stroke-dasharray="1 6" stroke-opacity=".4"/>
      <g stroke="#7fafab" stroke-width="2" stroke-linecap="round" opacity=".78">
        <path d="M-15 -50a15 15 0 0 1 30 0M-32 -50h64M-21 -44h42M-10 -38h20M0 -71v-5M-15 -65l-4 -4M15 -65l4 -4M-21 -57h-6M21 -57h6"/>
      </g>
      <g class="rc-hand" fill="var(--beam)">
        <path d="M-4 23L-2 -85H-6L0 -102L6 -85H2L4 23Z" stroke="#071114" stroke-width="1.5"/>
        <path d="M0 -136v-24" stroke="var(--beam)" stroke-width="4"/>
        <circle cy="-163" r="16" fill="#071114" fill-opacity=".75"/>
        <circle cy="-163" class="rc-thumb" r="11.5" stroke="#fff0c6" stroke-width="2"/>
        <circle cy="-163" r="4" fill="#59431e"/>
      </g>
      <circle r="11" fill="#071114" stroke="var(--beam)" stroke-width="2"/><circle r="5" fill="var(--beam)"/>
    </svg>`;
  }

  function showTime(row, time) {
    const phase = dayPhase(time);
    const sun = 'M7 12a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M12 1v2M12 21v2M1 12h2M21 12h2M4 4l2 2M18 18l2 2M4 20l2 -2M18 6l2 -2';
    const moon = 'M21 14A9 9 0 0 1 10 3A9.2 9.2 0 1 0 21 14Z';
    const horizon = 'M2 17h20M6 21h12M6 14a6 6 0 0 1 12 0M12 2v3M3 6l2 2M21 6l-2 2';
    row.querySelector('strong').textContent = clockLabel(time);
    const badge = row.querySelector('small');
    badge.toggleAttribute('data-night', phase === '夜间');
    badge.querySelector('path').setAttribute('d', phase === '夜间' ? moon : phase === '白天' ? sun : horizon);
    badge.lastChild.textContent = phase;
  }

  // Deco.tissues：前 16 舱为氮，后 16 舱为氦。分别取当前各舱最高分压，并非历史峰值。
  function bodyColumn(column, { T, cns }) {
    const cells = modal.querySelectorAll(`tbody td:nth-child(${column})`);
    cells[0].textContent = Math.max(...T.slice(0, 16)).toFixed(2) + ' bar';
    cells[1].textContent = Math.max(...T.slice(16, 32)).toFixed(2) + ' bar';
    cells[2].textContent = cns.toFixed(1) + '%';
  }

  function select(value) {
    const next = Math.min(DAY, Math.max(0, Math.round(value)));
    if (minutes === next) return;
    minutes = next;
    const hours = Math.floor(minutes / 60), mins = minutes % 60;
    dial.setAttribute('aria-valuenow', minutes);
    dial.setAttribute('aria-valuetext', `${hours} 小时 ${mins} 分钟`);
    find('.rc-arc').setAttribute('stroke-dasharray', `${minutes} ${DAY}`);
    find('.rc-hand').setAttribute('transform', `rotate(${minutes / 4})`);
    find('.rc-min').setAttribute('fill', minutes === 0 ? 'var(--beam)' : 'currentColor');
    find('.rc-max').setAttribute('fill', minutes === DAY ? 'var(--beam)' : 'currentColor');
    find('output b').textContent = pad(hours);
    find('output b:last-child').textContent = pad(mins);
    find('.primary').textContent = minutes ? '确认休息' : '不休息，继续';
    showTime(find('.rc-end'), start + minutes);
    bodyColumn(3, restedBody(game.diver.T, game.diver.cns, minutes));
  }

  // 从正上方顺时针，直接用分钟作角度单位。中心附近忽略抖动。
  function point(e) {
    const box = dial.getBoundingClientRect(), r = box.width / 2;
    const x = e.clientX - box.left - r, y = e.clientY - box.top - r;
    const radius = Math.hypot(x, y) / r;
    const angle = (Math.atan2(x, -y) * DAY / (2 * Math.PI) + DAY) % DAY;
    return { angle, radius };
  }

  function beginDrag(e) {
    if (e.button !== 0 || drag) return;
    const { angle, radius } = point(e);
    if (radius < .14 || radius > 1.04) return;
    e.preventDefault(); // 防止浏览器启动原生选区拖动并取消指针捕获。
    dial.focus({ preventScroll: true });
    dial.setPointerCapture(e.pointerId);
    // 按下只记录起点，必须拖动才修改时长。指针附近抓取时保留原值。
    const onHand = Math.abs((angle - minutes + DAY * 1.5) % DAY - DAY / 2) < 22;
    drag = { id: e.pointerId, last: angle, value: onHand ? minutes : angle };
  }

  function moveDrag(e) {
    if (drag?.id !== e.pointerId) return;
    const { angle, radius } = point(e);
    if (radius < .14) return;
    // 跨过零点用最短角差累计，不把 24:00 绕回 00:00（反向同理）。
    const delta = (angle - drag.last + DAY * 1.5) % DAY - DAY / 2;
    drag.value = Math.max(0, Math.min(DAY, drag.value + delta));
    drag.last = angle;
    select(drag.value);
  }

  function endDrag() {
    if (!drag) return;
    if (dial.hasPointerCapture(drag.id)) dial.releasePointerCapture(drag.id);
    drag = null;
  }

  function cancel() {
    if (required) return;
    const callback = onCancel;
    close();
    callback?.();
  }

  function keydown(e) {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!e.repeat) cancel();
    } else if (e.target === dial) {
      const keys = { Home: 0, End: DAY, ArrowUp: minutes + 1, ArrowRight: minutes + 1,
        ArrowDown: minutes - 1, ArrowLeft: minutes - 1, PageUp: minutes + 60, PageDown: minutes - 60 };
      if (Number.isFinite(keys[e.key])) {
        e.preventDefault();
        select(keys[e.key]);
      }
    }
  }

  function mount() {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    modal = document.createElement('dialog');
    modal.id = 'restClock';
    modal.setAttribute('aria-labelledby', 'rc-title');
    const phase = '<small><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path/></svg>时段</small>';
    modal.innerHTML = `
      <div class="rc-face">
        <div class="rc-dial" role="slider" tabindex="0" autofocus aria-label="休息时长" aria-describedby="rc-hint"
          aria-valuemin="0" aria-valuemax="1440" aria-valuenow="720">${face()}</div>
        <p id="rc-hint" class="rc-hint">拖动指针选择时长，方向键微调分钟</p>
      </div>
      <div class="rc-detail">
        <h2 id="rc-title">岸上休息<small>0–24 小时</small></h2>
        <div class="rc-value">
          <output aria-label="休息时长" aria-live="off"><b></b>小时<b></b>分</output>
        </div>
        <div class="rc-times">
          <div class="rc-start"><span>开始</span><strong></strong>${phase}</div>
          <div class="rc-end"><span>结束</span><strong></strong>${phase}</div>
        </div>
        <table aria-label="休息前后身体状态预览">
          <thead><tr><th scope="col">身体状态</th><th scope="col">当前</th><th scope="col">休息后</th></tr></thead>
          <tbody>${['氮最高分压','氦最高分压','氧暴露 CNS'].map(label => `<tr><th scope="row">${label}</th><td></td><td></td></tr>`).join('')}</tbody>
        </table>
        <footer><button type="button" class="rc-cancel">取消</button><button type="button" class="primary"></button></footer>
      </div>`;
    document.body.append(modal);
    dial = find('.rc-dial');
    dial.addEventListener('pointerdown', beginDrag);
    dial.addEventListener('pointermove', moveDrag);
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      dial.addEventListener(event, e => { if (e.pointerId === drag?.id) endDrag(); });
    }
    find('.rc-cancel').onclick = cancel;
    find('.primary').onclick = () => {
      const callback = onConfirm, value = minutes;
      close();
      callback?.(value);
    };
    modal.addEventListener('keydown', keydown);
    modal.addEventListener('cancel', e => { e.preventDefault(); cancel(); });
    // 原生 dialog 在顶层隔离游戏焦点。只在按下、释放均在面板外时取消。
    const outside = e => {
      const r = modal.getBoundingClientRect();
      return e.target === modal && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    };
    modal.addEventListener('pointerdown', e => { backdrop = outside(e); });
    modal.addEventListener('click', e => { if (backdrop && outside(e)) cancel(); });
    for (const type of ['keyup','keypress','pointerdown','pointerup','pointermove','mousedown','mouseup','mousemove','click','wheel']) {
      modal.addEventListener(type, e => e.stopPropagation());
    }
  }

  function open(options = {}) {
    if (!modal) mount();
    endDrag();
    ({ required = false, onConfirm, onCancel } = options);
    find('.rc-cancel').hidden = required;
    start = game.clockMinutes;
    showTime(find('.rc-start'), start);
    bodyColumn(2, game.diver);
    minutes = null;
    select(DAY / 2);
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
    dial.focus({ preventScroll: true });
  }

  function close() {
    endDrag();
    onConfirm = onCancel = null;
    if (modal?.open) modal.close();
  }

  return { open, close, get isOpen() { return !!modal?.open; } };
})();
