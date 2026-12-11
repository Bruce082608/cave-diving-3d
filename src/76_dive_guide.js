// ---------- 首潜引导 ----------
const DIVE_GUIDE_KEY = 'wuguang_cave_guide_seen_v1';
const DiveGuide = {
  seen: localStorage.getItem(DIVE_GUIDE_KEY) === '1',
  step: -1,
  active: false,
  target: new THREE.Vector3(),
  view: new THREE.Vector3(),
  inverseCamera: new THREE.Quaternion(),

  prepare(enabled) {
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
  markSeen() {
    if (this.seen) return;
    this.seen = true;
    localStorage.setItem(DIVE_GUIDE_KEY, '1');
  },
  finish() {
    this.markSeen();
    this.clear();
  },
  clear() {
    this.step = -1;
    this.sync();
  },
  next() {
    if (!this.active) return;
    if (this.step === 2) this.finish();
    else { this.step++; this.render(); }
  },
  handleKey(e) {
    if (!this.active || (e.code !== 'Enter' && e.code !== 'Backspace')) return false;
    e.preventDefault();
    if (!e.repeat) {
      if (e.code === 'Backspace') this.finish();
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
      ['看仪表，认准返程', IS_TOUCH
        ? '压力表显示当前瓶，点 <kbd>换气</kbd> 切瓶。按电脑提示停留，到位按住 <kbd>⏩</kbd> 加速。回到天坑水面点 <kbd>出水</kbd> 补给。'
        : '压力表显示当前瓶，<kbd>X</kbd> 切瓶。按电脑提示停留，到位按住 <kbd>T</kbd> 加速。回到天坑水面按 <kbd>E</kbd> 出水补给。'],
    ];
    const [title, copy] = steps[this.step];
    $('guideProgress').textContent = `${this.step + 1} / ${steps.length}`;
    $('guideTitle').textContent = title;
    $('guideCopy').innerHTML = copy;
    $('guideNext').innerHTML = (this.step === 2 ? '开始探索' : '下一步') + (IS_TOUCH ? '' : ' <kbd>回车</kbd>');
    $('guideSkip').innerHTML = '跳过引导' + (IS_TOUCH ? '' : ' <kbd>退格</kbd>');
    this.sync();
  },
  sync() {
    this.active = this.step >= 0 && game.state === 'diving' && !game.paused &&
      !game.mapOpen && !game.packOpen && !game.corpseOpen && !game.stagePickerOpen;
    $('diveGuide').classList.toggle('hidden', !this.active);
    document.body.classList.toggle('guide-open', this.active);
    document.body.classList.toggle('guide-gauges', this.active && this.step === 2);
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
$('guideNext').onclick = () => DiveGuide.next();
$('guideSkip').onclick = () => { if (DiveGuide.active) DiveGuide.finish(); };
