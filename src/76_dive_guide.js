// ---------- 首潜引导 ----------
const DIVE_GUIDE_KEY = 'wuguang_cave_guide_seen_v1';
const FIRST_INSTRUMENT_STEP = 2;
const GUIDE_INSTRUMENTS = [
  {
    title: '潜水电脑 · 深度、时间和身体状态',
    face: 'computer',
    rows: [
      ['深度和升速', '大号 m 是当前深度，「最大」是本潜最深处。左侧升速条亮得越高，上浮越快。', [5, 20, 43, 34]],
      ['潜水时间、水温和心率', '右上角的 3′ 代表本潜已过 3 个游戏分钟。°C 是水温，心形数字是每分钟心跳次数。', [56, 20, 40, 27]],
      ['PO₂ 和 CNS', 'PO₂ 是当前氧分压（bar）。CNS% 是累积氧暴露，达到 100% 会触发游戏里的氧中毒。', [51, 47, 45, 10]],
    ],
    note: '气体名称闪烁时留意深度适配。右下角 GF 40/85 是减压计算参数，旁边是该气体的适用深度。',
  },
  {
    title: '压力表 · 当前瓶还剩多少气',
    face: 'pressure',
    rows: [
      ['指针和大号 bar', '两者都指当前呼吸气瓶的余压。换气时，表跟着切到新气瓶。', [30, 58, 40, 15]],
      ['外圈三角和色带', '三角标出返程压力。指针落到橙段就已到返程区，低于 50 bar 进入红色警戒区。', [39, 2, 38, 16]],
      ['「约 …」剩余时间', '例如 8′ 表示按当前耗气速度估算还剩 8 个游戏分钟。99+ 表示至少 99 分钟。', [29, 75, 42, 11]],
    ],
    note: IS_TOUCH ? '用 <kbd>换气</kbd> 切瓶。主背瓶到达返程压力时，游戏会另行提示。' : '用 <kbd>X</kbd> 切瓶。主背瓶到达返程压力时，游戏会另行提示。',
  },
  {
    title: '减压提示 · 看深度和停留时间',
    face: 'deco',
    rows: [
      ['「免减压时间 99+」', '平时电脑下半部显示在当前深度还能待多久才需要减压停留。99+ 表示至少 99 个游戏分钟。'],
      ['「6 m  2′」', '出现减压停留时，大数字变为下一站的深度和时长。图中要在 6 米停留约 2 个游戏分钟。', [9, 62, 47, 32]],
      ['「天花板 5.1 m」和「出水需 5′」', '上浮时至少保持 5.1 米深。预计约 5 个游戏分钟完成余下停留和上升。', [61, 73, 35, 19]],
    ],
    note: IS_TOUCH ? '到达停留深度并稳住后，按住 <kbd>⏩</kbd> 快进。回到天坑水面可点 <kbd>出水</kbd> 补给。' : '到达停留深度并稳住后，按住 <kbd>T</kbd> 快进。回到天坑水面按 <kbd>E</kbd> 出水补给。',
  },
];
const DIVE_GUIDE_LENGTH = FIRST_INSTRUMENT_STEP + GUIDE_INSTRUMENTS.length;

const DiveGuide = {
  seen: localStorage.getItem(DIVE_GUIDE_KEY) === '1',
  step: -1,
  active: false,
  target: new THREE.Vector3(),
  view: new THREE.Vector3(),
  inverseCamera: new THREE.Quaternion(),

  prepare(enabled) {
    this.readoutsOnly = false;
    this.readout = null;
    this.step = enabled ? 0 : -1;
    if (!enabled) this.markSeen();
    this.sync();
  },
  begin(cen) {
    if (this.step < 0) return;
    const node = game.world.nodes[cen.id];
    const line = game.lines.find(l => l.permanent && (l.edge.a === node.id || l.edge.b === node.id));
    if (line) this.target.copy(line.pts[line.edge.a === node.id ? 0 : line.pts.length - 1]);
    this.hasTarget = !!line;
    this.swimDist = 0;
    this.render();
  },
  openReadouts() {
    this.readoutsOnly = true;
    this.step = FIRST_INSTRUMENT_STEP;
    this.render();
  },
  markSeen() {
    if (this.seen) return;
    this.seen = true;
    try { localStorage.setItem(DIVE_GUIDE_KEY, '1'); } catch { /* 本页继续沿用内存中的选择。 */ }
  },
  finish() {
    if (!this.readoutsOnly) this.markSeen();
    this.clear();
  },
  clear() {
    this.step = -1;
    this.readout = null;
    this.sync();
  },
  get firstStep() { return this.readoutsOnly ? FIRST_INSTRUMENT_STEP : 0; },
  get liveReadout() { return this.active && this.readout && this.readout.face !== 'deco'; },
  previous() {
    if (this.active && this.step > this.firstStep) { this.step--; this.render(); }
  },
  next() {
    if (!this.active) return;
    if (this.step === DIVE_GUIDE_LENGTH - 1) this.finish();
    else { this.step++; this.render(); }
  },
  handleKey(e) {
    if (!this.active) return false;
    if (this.readout && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
      e.preventDefault();
      $('guideInstrument').scrollTop += e.code === 'ArrowUp' ? -36 : 36;
      return true;
    }
    if (!['Enter', 'Backspace', 'ArrowLeft'].includes(e.code)) return false;
    e.preventDefault();
    if (!e.repeat) {
      if (e.code === 'Backspace') this.finish();
      else if (e.code === 'ArrowLeft') this.previous();
      else this.next();
    }
    return true;
  },
  render() {
    const steps = [
      ['先试着游几下', IS_TOUCH
        ? '<kbd>左下摇杆</kbd> 游动，拖动右半屏环顾。<kbd>上浮</kbd> / <kbd>下潜</kbd> 控制深度，<kbd>主灯</kbd> 开关照明。'
        : '<kbd>W A S D</kbd> 游动，鼠标环顾。<kbd>空格</kbd> / <kbd>C</kbd> 上浮 / 下潜，<kbd>F</kbd> 开关主灯。'],
      ['靠近主绳并抓住它', (this.hasTarget ? '游向「主绳」标记。' : '找井底的白色引导绳。') + (IS_TOUCH
        ? '点 <kbd>抓绳</kbd>，箭头指向出口。离开主线前用 <kbd>线轴</kbd> 布线。'
        : '靠近按 <kbd>E</kbd> 抓绳，箭头指向出口。离开主线前按 <kbd>R</kbd> 布线。')],
    ];
    const readout = this.readout = GUIDE_INSTRUMENTS[this.step - FIRST_INSTRUMENT_STEP] || null;
    const [title, copy] = readout ? [readout.title, ''] : steps[this.step];
    $('guideProgress').textContent = `${this.step - this.firstStep + 1} / ${DIVE_GUIDE_LENGTH - this.firstStep}`;
    $('guideTitle').textContent = title;
    $('guideCopy').innerHTML = copy;
    $('guideCopy').classList.toggle('hidden', !!readout);
    $('guidePrev').classList.toggle('hidden', this.step === this.firstStep);
    $('guidePrev').innerHTML = '上一步' + (IS_TOUCH ? '' : ' <kbd>←</kbd>');
    const last = this.step === DIVE_GUIDE_LENGTH - 1;
    $('guideNext').innerHTML = (last ? (this.readoutsOnly ? '返回潜水' : '开始探索') : '下一步') + (IS_TOUCH ? '' : ' <kbd>回车</kbd>');
    $('guideSkip').innerHTML = (this.readoutsOnly ? '关闭说明' : '跳过引导') + (IS_TOUCH ? '' : ' <kbd>退格</kbd>');
    $('guideInstrument').classList.toggle('hidden', !readout);
    if (readout) this.renderReadout(readout);
    this.sync();
    if (readout) this.drawReadout(readDiveInstruments(game.diver), false);
  },
  renderReadout({face, rows, note}) {
    const stage = $('guideInstrument');
    stage.dataset.face = face;
    $('guideInstrumentCaption').textContent = face === 'deco' ? '减压停留示例' : '当前读数';
    $('guideInstrumentMarks').innerHTML = rows.map(([, , box], i) => {
      if (!box) return '';
      const [x, y, w, h] = box;
      return `<i style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"><b>${i + 1}</b></i>`;
    }).join('');
    $('guideInstrumentRows').innerHTML = rows.map(([label, text], i) =>
      `<li><b aria-hidden="true">${i + 1}</b><div><strong>${label}</strong><p>${text}</p></div></li>`).join('');
    $('guideInstrumentNote').innerHTML = note;
    stage.scrollTop = 0;
  },
  drawReadout({ computer, pressure }, blink) {
    const ctx = $('guideInstrumentCanvas').getContext('2d');
    if (!ctx) return;
    if (this.readout.face === 'pressure') { UI.drawSPG(pressure, ctx); return; }
    const display = this.readout.face === 'deco' ? {
      ...computer, gas: GASES.air, gasBad: false, ccrOn: false, depth: 6, maxDepth: 28, diveTime: 900,
      temp: 20, heart: 78, po2: 0.34, cns: 4, narc: 0, co2: 0, ascRate: 0,
      ceil: 5.1, violation: 0, plan: { firstStop: 6, firstTime: 2, tts: 5 },
    } : computer;
    UI.drawComputer(display, blink, ctx);
  },
  sync() {
    this.active = this.step >= 0 && game.state === 'diving' && !game.paused &&
      !game.mapOpen && !game.packOpen && !game.corpseOpen && !game.stagePickerOpen;
    $('diveGuide').classList.toggle('hidden', !this.active);
    $('diveGuide').classList.toggle('instrument', this.active && !!this.readout);
    document.body.classList.toggle('guide-open', this.active);
    if (this.active && this.readout) document.body.dataset.guideInstrument = this.readout.face;
    else delete document.body.dataset.guideInstrument;
    const showRope = this.active && this.step === 1 && this.hasTarget;
    $('guideRope').classList.toggle('hidden', !showRope);
    if (showRope) this.panelBounds = $('diveGuide').getBoundingClientRect();
  },
  updateSwim(inp, distance) {
    if (!this.active || this.step !== 0) return;
    if (Math.abs(inp.f) + Math.abs(inp.s) + Math.abs(inp.u) <= 0.2) return;
    this.swimDist += distance;
    if (this.swimDist > 1) this.next();
  },
  grabbedLine() {
    if (this.active && this.step === 1) this.next();
  },
  updateMarker() {
    if (!this.active || this.step !== 1 || !this.hasTarget) return;
    const marker = $('guideRope'), v = this.view;
    v.subVectors(this.target, camera.position).applyQuaternion(this.inverseCamera.copy(camera.quaternion).invert());
    const distance = v.length();
    const depth = Math.max(Math.abs(v.z), 0.1), proj = camera.projectionMatrix.elements;
    let x = v.x * proj[0] / depth, y = -v.y * proj[5] / depth;
    let edge = Math.max(Math.abs(x) / 0.74, Math.abs(y) / 0.48);
    let outside = v.z >= 0 || edge > 1;
    if (outside) {
      if (edge < 0.001) { x = 0.74; y = 0; edge = 1; }
      x /= edge; y /= edge;
    }
    const px = (0.5 + x / 2) * innerWidth;
    const py = (0.5 + y / 2) * innerHeight;
    const panel = this.panelBounds;
    const abovePanel = panel.top - 28, belowPanel = panel.bottom + 28;
    let markerY = IS_TOUCH ? Math.max(Math.min(128, abovePanel), py) : py;
    if (px > panel.left - 44 && px < panel.right + 44 && markerY > abovePanel && markerY < belowPanel) {
      markerY = IS_TOUCH ? abovePanel : belowPanel;
    }
    outside ||= markerY !== py;
    marker.classList.toggle('offscreen', outside);
    marker.style.left = `${px}px`;
    marker.style.top = `${markerY}px`;
    marker.style.setProperty('--rope-angle', `${Math.atan2(y * innerHeight, x * innerWidth)}rad`);
    const label = `主绳 ${Math.round(distance)} m`;
    const text = marker.lastElementChild;
    if (text.textContent !== label) text.textContent = label;
  },
};
$('guidePrev').onclick = () => DiveGuide.previous();
$('guideNext').onclick = () => DiveGuide.next();
$('guideSkip').onclick = () => { if (DiveGuide.active) DiveGuide.finish(); };
