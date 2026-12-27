// ---------- 首潜引导 ----------
const DIVE_GUIDE_KEY = 'wuguang_cave_guide_seen_v1';
const GUIDE_INSTRUMENTS = [
  {
    title: '潜水电脑 · 深度、时间和身体状态',
    face: 'computer',
    rows: [
      ['深度和升速', '大号 m 是当前深度，「最大」是本潜最深处。左侧升速条亮得越高，上浮越快。', [5, 20, 43, 34]],
      ['时刻、已潜时长和身体状态', '「时刻」用 24 小时制显示游戏时间。已潜时长 3′ 表示本潜已过 3 分钟。°C 是水温，心形数字是每分钟心跳次数。', [56, 6, 40, 41]],
      ['PO₂ 和 CNS', 'PO₂ 是当前氧分压（bar）。CNS% 是累积氧暴露，超过 100% 后会逐渐出现氧中毒前兆，换吸空气可以回落。', [51, 47, 45, 10]],
    ],
    note: '气体名称闪烁时留意深度适配。右下角 GF 40/85 是减压计算参数，旁边是该气体的适用深度。',
  },
  {
    title: '开放式压力表 · 当前瓶还剩多少气',
    face: 'pressure',
    rows: [
      ['指针和大号 bar', '两者都指当前呼吸气瓶的余压。换气时，表跟着切到新气瓶。', [30, 58, 40, 15]],
      ['外圈三角和色带', '三角标出返程压力。指针落到橙段就已到返程区，低于 50 bar 进入红色警戒区。', [39, 2, 38, 16]],
      ['「约 …」剩余时间', '例如 8′ 表示按当前耗气速度估算还剩 8 个游戏分钟。99+ 表示至少 99 分钟。', [29, 75, 42, 11]],
    ],
    note: IS_TOUCH ? '用 <kbd>换气</kbd> 切瓶。主背瓶到达返程压力时，游戏会另行提示。' : '用 <kbd>' + K('swap') + '</kbd> 切瓶。主背瓶到达返程压力时，游戏会另行提示。',
  },
  {
    title: '减压提示 · 看深度和停留时间',
    face: 'deco',
    rows: [
      ['「免减压时间 99+」', '平时电脑下半部显示在当前深度还能待多久才需要减压停留。99+ 表示至少 99 个游戏分钟。'],
      ['「6 m  2′」', '出现减压停留时，大数字变为下一站的深度和时长。图中要在 6 米停留约 2 个游戏分钟。', [9, 62, 47, 32]],
      ['「天花板 5.1 m」和「出水需 5′」', '上浮时至少保持 5.1 米深。预计约 5 个游戏分钟完成余下停留和上升。', [61, 73, 35, 19]],
    ],
    get note() {
      const key = IS_TOUCH ? '减压卡' : '<kbd>' + K('deco') + '</kbd>';
      return '到站后轻按' + key + '快进本站。回到天坑水面按 <kbd>' + (IS_TOUCH ? '出水' : K('interact')) + '</kbd> 出水补给。';
    },
  },
];

// 把水下目标投到屏幕上。目标在画面外时贴着边缘画箭头，不压住引导卡。
const markView = new THREE.Vector3(), markTurn = new THREE.Quaternion();
function placeMark(marker, target, panel, label) {
  const v = markView.subVectors(target, camera.position).applyQuaternion(markTurn.copy(camera.quaternion).invert());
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
  const abovePanel = panel.top - 28, belowPanel = panel.bottom + 28;
  // 触屏的引导卡在罗盘下方：标记不进罗盘一行，被卡片挡住时挪到卡片下方
  let markerY = IS_TOUCH ? Math.max(44, py) : py;
  if (px > panel.left - 44 && px < panel.right + 44 && markerY > abovePanel && markerY < belowPanel) {
    markerY = belowPanel;
  }
  outside = outside || markerY !== py;
  marker.classList.toggle('offscreen', outside);
  marker.style.left = `${px}px`;
  marker.style.top = `${markerY}px`;
  marker.style.setProperty('--rope-angle', `${Math.atan2(y * innerHeight, x * innerWidth)}rad`);
  const text = marker.lastElementChild;
  if (text.textContent !== label) text.textContent = label;
}

const DiveGuide = {
  seen: (() => { try { return localStorage.getItem(DIVE_GUIDE_KEY) === '1'; } catch { return false; } })(),
  step: -1,
  active: false,
  notices: new Map(),
  target: new THREE.Vector3(),

  prepare(enabled) {
    this.readoutsOnly = false;
    this.savedStep = -1;
    this.looked = this.inReach = false;
    this.readout = null;
    this.step = enabled ? 0 : -1;
    if (!enabled) this.markSeen();
    this.sync();
  },
  begin(cen) {
    if (this.step < 0) return;
    const node = game.world.nodes[cen.id];
    const line = game.lines.find(l => l.permanent && l.edge && (l.edge.a === node.id || l.edge.b === node.id));
    if (line) this.target.copy(line.pts[line.edge.a === node.id ? 0 : line.pts.length - 1]);
    this.hasTarget = !!line;
    this.swimDist = 0;
    $('guideTrack').style.setProperty('--swum', '0%');
    this.render();
  },
  openReadouts() {
    if (!this.readoutsOnly) this.savedStep = this.step;
    this.readoutsOnly = true;
    this.step = 0;
    this.render();
  },
  markSeen() {
    if (this.seen) return;
    this.seen = true;
    try { localStorage.setItem(DIVE_GUIDE_KEY, '1'); } catch { /* 本页继续沿用内存中的选择。 */ }
  },
  finish() {
    if (this.readoutsOnly && this.savedStep >= 0) {
      this.step = this.savedStep;
      this.readoutsOnly = false;
      this.render();
      return;
    }
    if (!this.readoutsOnly) this.markSeen();
    this.clear();
  },
  clear() {
    this.savedStep = -1; this.readoutsOnly = false;
    this.step = -1;
    this.readout = null;
    this.sync();
    if (game.state !== 'dying') for (const args of this.notices.values()) achievementNotice(...args);
    this.notices.clear();
  },
  get practice() { return !this.readoutsOnly && this.step >= 0; },
  get needsGrip() { return this.practice && this.step === 1 && this.inReach; },
  get needsRelease() { return this.practice && this.step === 2 && game.diver.onLine; },
  get liveReadout() { return this.active && this.readout && this.readout.face !== 'deco' && !wristMode(); },
  previous() {
    if (this.active && this.readoutsOnly && this.step > 0) { this.step--; this.render(); }
  },
  next() {
    if (!this.active || this.needsRelease) return;
    if (this.step === this.count - 1) { this.finish(); return; }
    this.step++;
    if (this.practice && this.step === 2 && !game.diver.onLine) this.step++;
    this.render();
  },
  handleKey(e) {
    if (!this.active) return false;
    if (this.readout && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
      e.preventDefault();
      $('guideInstrument').scrollTop += e.code === 'ArrowUp' ? -36 : 36;
      return true;
    }
    // 实操页要把回车、退格等自定义操作交还给玩家，只有真的显示翻页按钮时才拦截。
    if (e.code !== this.skipCode && !(e.code === 'Enter' && !this.action) &&
        !(e.code === 'ArrowLeft' && this.readoutsOnly)) return false;
    e.preventDefault();
    if (!e.repeat) {
      if (e.code === this.skipCode) this.finish();
      else if (e.code === 'ArrowLeft') this.previous();
      else if (!this.action) this.next();
    }
    return true;
  },
  get count() { return this.readoutsOnly ? GUIDE_INSTRUMENTS.length - (casualDive()?1:0) : 5; },
  lesson() {
    const key = (pc, touch) => '<kbd>' + (IS_TOUCH ? touch : pc) + '</kbd>';
    const interact = key(K('interact'), '抓绳');
    switch (this.step) {
      case 0: return ['向前游 1 米', IS_TOUCH
        ? key('', bi('摇杆 ↑', 'Stick ↑')) + bi(' 向前推，滑动空白处转向', ' Push forward. Swipe empty space to look around')
        : key(K('fwd')) + ' 按住前进，移动鼠标转向', true];
      case 1:
        if (this.inReach) return ['抓住引导绳', IS_TOUCH ? bi('点发亮的 ', 'Tap the highlighted button ') + interact : '现在按 ' + interact + ' 抓绳', true];
        return [this.hasTarget ? '游向金色标记' : '找到白色引导绳', IS_TOUCH ? bi('按住 <kbd>上浮</kbd> / <kbd>下潜</kbd> 调整深度', 'Hold <kbd>Up</kbd> / <kbd>Down</kbd> to adjust depth')
          : key(K('down')) + ' 下潜　' + key(K('up')) + ' 上浮', true];
      case 2: return ['已抓牢，试着松开', '再按一次 ' + key(K('interact'), '松绳') + ' 恢复自由游动', true];
      case 3:
        if (wristMode()) return this.looked
          ? [game.diver.ccrOn?'左边看深度，中间看回路氧分压':'左边看深度，中间看瓶压', '看完松开 ' + key('鼠标左键', '看表') + ' 放下手腕', true]
          : ['抬起左腕', '按住 ' + key('鼠标左键', '看表') + ' 查看潜水电脑', true];
        return [IS_TOUCH ? '看左上角的深度' : '看左下角的深度', '大数字是水深，单位是米。', false, 'computer'];
      case 4:
        if (game.diver.ccrOn) return ['检查回路和应急瓶', '比较 PO₂ 和目标 SP，检查氧气、稀释气和吸收罐。OC 只统计当前深度可用的应急气量。',false,wristMode()?null:'pressure'];
        if (casualDive()) return ['手动换气，记住回程', IS_TOUCH
          ? '点 <kbd>换气</kbd> 切换气瓶，点 <kbd>返航</kbd> 沿已知水路返回，无需减压。'
          : key(K('swap'),'换气')+' 换气。'+key(K('homeNav'),'返回出口')+' 沿已知水路返航，无需减压。',false,'pressure'];
        return wristMode()
        ? ['记住返程刻度', '瓶压降到黄色刻度时，沿引导绳返回。']
        : [IS_TOUCH ? '看右上角的压力表' : '看右下角的压力表', '指针到橙色区时，沿引导绳返回。', false, 'pressure'];
    }
  },
  render() {
    const readout = this.readout = this.readoutsOnly ? GUIDE_INSTRUMENTS[this.step] : null;
    const [title, copy, action, focus] = readout ? [readout.title, ''] : this.lesson();
    this.action = !!action;
    this.focus = focus;
    $('guideProgress').textContent = (this.step + 1) + ' / ' + this.count;
    $('guideTitle').textContent = title;
    $('guideCopy').innerHTML = copy;
    $('guideCopy').classList.toggle('hidden', !!readout);
    $('guideTrack').innerHTML = Array.from({length:this.count}, (_, i) =>
      '<i class="' + (i < this.step ? 'done' : i === this.step ? 'now' : '') + '"></i>').join('');
    $('guidePrev').classList.toggle('hidden', !readout || this.step === 0);
    $('guidePrev').innerHTML = '上一页' + (IS_TOUCH ? '' : ' <kbd>←</kbd>');
    const last = this.step === this.count - 1;
    $('guideNext').classList.toggle('hidden', this.action);
    $('guideNext').innerHTML = (last ? (readout ? '返回潜水' : '开始探索') : '下一步') + (IS_TOUCH ? '' : ' <kbd>回车</kbd>');
    $('guideSkip').classList.toggle('hidden', last);
    this.skipCode = Keys.actions.some(a => Keys.get(a.id).endsWith('Backspace')) ? 'Delete' : 'Backspace';
    $('guideSkip').innerHTML = (readout ? '关闭' : '跳过教程') + (IS_TOUCH ? '' : ' <kbd>' + (this.skipCode === 'Delete' ? 'Del' : '退格') + '</kbd>');
    $('guideInstrument').classList.toggle('hidden', !readout);
    if (readout) this.renderReadout(readout);
    this.sync();
    if (readout) this.drawReadout(readDiveInstruments(game.diver), false);
  },
  renderReadout({face, rows, note}) {
    const stage = $('guideInstrument');
    stage.dataset.face = wristMode() ? 'wrist' : face;
    if (face==='pressure' && game.diver.ccrOn && !wristMode()) {
      $('guideTitle').textContent='CCR · 回路与应急气源';
      rows=[
        ['回路氧分压','PO₂ 是当前值，SP 是目标值，单位都是 bar。浅水或冲洗时两者可能不同。',[21,10,58,24]],
        ['氧气与稀释气','两行瓶压对应当前接入的气源，外接时会标明。',[16,42,68,24]],
        ['吸收罐',casualDive()?'显示剩余的标称分钟数。剧烈运动会加快消耗。':'按近期平均负荷估算剩余的游戏分钟数。',[21,67,58,10]],
        ['应急瓶','仅表示当前深度有可切换的侧挂瓶，撤离所需气量另算。',[29,76,42,11]]
      ];
      note='背包顶部可接纯氧瓶供氧，接空气或三混瓶作稀释气。按 '+(IS_TOUCH?'换气':K('swap'))+' 切至开放式。';
    }
    if (wristMode()) {
      const sample = [
        ['深度与时间', '顶栏是游戏时刻（时:分）。左侧是当前水深，右侧是已潜时长（分:秒）。', [1,1,98,48]],
        ['瓶压', '中间是当前气瓶的余压，黄线标出返程压力。', [35,12,33,44]],
        ['减压停留', '示例中下一站在 6 米，需停留 2 分钟。', [1,56,45,16]],
      ];
      if (game.diver.ccrOn) {
        sample[0][2]=[1,1,98,39];
        if (face==='pressure') $('guideTitle').textContent='CCR · 氧分压与供气';
      }
      rows = game.diver.ccrOn && face==='pressure' ? [
        ['回路 PO₂ 和目标 SP','中间的大数字是当前氧分压，下方是控制器目标。',[35,12,32,29]],
        ['三枚氧探头','C1、C2、C3 是各自的读数。示例中第三枚偏高，另外两枚一致，应当相信多数。',[1,42,98,14]],
        ['两路瓶压','绿色和蓝色分别标出氧气和稀释气。底部显示报警和吸收罐累计时间。',[1,73,73,26]]
      ] : [sample[this.step]];
      note = IS_TOUCH ? '按住「看表」查看实际读数。' : '按住鼠标左键查看实际读数。';
    }
    $('guideInstrumentCaption').textContent = wristMode() ? '左腕电脑示例' : face === 'deco' ? '减压停留示例' : '当前读数';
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
    if (!wristMode() && this.readout.face === 'pressure') { UI.drawSPG(pressure, ctx); return; }
    const display = this.readout.face === 'deco' ? {
      ...computer, gas: GASES.air, gasBad: false, ccrOn: false, depth: 6, maxDepth: 28, diveTime: 900,
      temp: 20, heart: 78, po2: 0.34, cns: 4, narc: 0, co2: 0, ascRate: 0,
      ceil: 5.1, violation: 0, plan: { firstStop: 6, firstTime: 2, tts: 5 },
    } : computer;
    if (wristMode()) {
      ctx.canvas.width = 624; ctx.canvas.height = 384;
      const sample = { ...display, gas:GASES.air, ccrOn:false, gasBad:false, narc:0, co2:0, depth:6, maxDepth:28,
        diveTime:900, temp:20, heart:78, po2:.34, cns:4, ascRate:0, violation:0, ndl:32,
        ceil:this.step === 2 ? 5.1 : 0, plan:{ firstStop:this.step === 2 ? 6 : 0, firstTime:2, tts:5 } };
      if (pressure.loop) {
        // 教学示例独立于玩家的回路，避免故障演示改动真实潜水数据。
        const loop=CCR.create('air',0,sample.depth);
        Object.assign(loop,{sensor:this.readout.face==='pressure',minutes:15,bar:180,dilBar:145});
        CCR.consume(loop,sample.depth,.1,.7);
        const gas=CCR.mix(loop,sample.depth);
        drawWristFace(ctx,{computer:{...sample,ccrOn:true,gas,po2:gas.po2},
          pressure:{loop,bar:loop.bar,alarm:'',bailout:true,bailoutL:1800}},false);
      } else {
        drawWristFace(ctx,{computer:sample,pressure:{bar:180,startBar:START_BAR,turn:START_BAR*2/3,remainMin:38,name:'主背瓶'}},false);
      }
    } else UI.drawComputer(display, blink, ctx);
  },
  sync() {
    this.active = this.step >= 0 && game.state === 'diving' && !game.paused &&
      !game.mapOpen && !game.packOpen && !game.corpseOpen && !game.stagePickerOpen;
    $('diveGuide').classList.toggle('hidden', !this.active);
    $('diveGuide').classList.toggle('instrument', this.active && !!this.readout);
    document.body.classList.toggle('guide-open', this.active);
    if (this.active && (this.readout || this.focus)) document.body.dataset.guideInstrument = this.readout?.face || this.focus;
    else delete document.body.dataset.guideInstrument;
    const showRope = this.active && this.practice && this.step === 1 && this.hasTarget && !this.inReach;
    $('diveGuide').classList.toggle('swimming', this.practice && this.step === 0);
    $('tAct').classList.toggle('guideKey', this.active && this.practice && (this.step === 2 || (this.step === 1 && this.inReach)));
    $('tWrist').classList.toggle('guideKey', this.active && this.practice && this.step === 3 && wristMode());
    $('guideRope').classList.toggle('hidden', !showRope);
    if (showRope) this.panelBounds = $('diveGuide').getBoundingClientRect();
  },
  updatePractice(inp, distance, nearLine) {
    if (!this.active || !this.practice) return;
    const d = game.diver;
    if (this.step === 0 && inp.f > .2) {
      this.swimDist += distance;
      $('guideTrack').style.setProperty('--swum', Math.min(100, Math.round(this.swimDist * 100)) + '%');
      if (this.swimDist >= 1) this.next();
    }
    if (this.step === 1) {
      const reach = !!nearLine && nearLine.dist < 1.6 && !atSurfaceCenote();
      if (reach !== this.inReach) { this.inReach = reach; this.render(); }
    }
    if (this.step === 2 && !d.onLine) this.next();
    if (this.step === 3 && wristMode()) {
      if (!this.looked && Wrist.raised) { this.looked = true; this.render(); }
      if (this.looked && !game.keys.Wrist) this.next();
    }
  },
  grabbedLine() {
    if (this.active && this.practice && this.step < 2) {
      this.step = 2;
      this.render();
      return true;
    }
    return false;
  },
  updateMarker() {
    if (!this.active || !this.practice || this.step !== 1 || !this.hasTarget || this.inReach) return;
    placeMark($('guideRope'), this.target, this.panelBounds, `主绳 ${Math.round(this.target.distanceTo(camera.position))} m`);
  },
};
$('guidePrev').onclick = () => DiveGuide.previous();
$('guideNext').onclick = () => DiveGuide.next();
$('guideSkip').onclick = () => { if (DiveGuide.active) DiveGuide.finish(); };
