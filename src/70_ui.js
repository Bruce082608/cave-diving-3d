// =====================================================================
//  界面：潜水电脑、压力表、指南针、状态栏、提示、地图、菜单面板
// =====================================================================
// HUD 字体与配色：数字用窄体，标签用雅黑；骨白读数、淤泥灰标签、手电黄强调
const HUDF = {
  num: '"Bahnschrift SemiCondensed","Bahnschrift","DIN Alternate","Roboto Condensed","Arial Narrow",sans-serif',
  cjk: '"Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif',
};
const HUDC = { ink: '#eef0e6', dim: '#7f938d', beam: '#f4cf7a', ok: '#86e3a6', warn: '#ffa43a', bad: '#ff5544' };
const UI = {
  comp: $('computer').getContext('2d'),
  spg: $('spg').getContext('2d'),
  compass: $('compass').getContext('2d'),
  toastEl: $('toasts'),
  last: {},
  toast(text, cls = '', ms = 4200) {
    const d = document.createElement('div');
    d.className = 'toast ' + cls; d.textContent = text;
    this.toastEl.appendChild(d);
    while (this.toastEl.children.length > 4) this.toastEl.firstChild.remove();
    setTimeout(() => { d.style.transition = 'opacity 1s'; d.style.opacity = 0; setTimeout(() => d.remove(), 1000); }, ms);
  },
  setText(id, html) { if (this.last[id] !== html) { this.last[id] = html; $(id).innerHTML = html; } },
  fmtMin(m) { return m >= 99 ? '99+' : Math.floor(m) + "'"; },

  // 仪表画布按设备像素比绘制（高分屏不发虚），逻辑坐标不变
  hiDPI(g, w, h) {
    const k = Math.min(MOBILE_RENDER ? 1.5 : 2, Math.max(1, window.devicePixelRatio || 1)), cv = g.canvas;
    const pw = Math.round(w * k), ph = Math.round(h * k);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    g.setTransform(k, 0, 0, k, 0, 0);
    return g;
  },
  // 圆角胶囊标签（气体、氮醉/碳醉）
  pill(g, x, y, w, h, fill, stroke) {
    g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fill();
    if (stroke) { g.save(); g.globalAlpha = 0.7; g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); g.restore(); }
  },

  drawComputer(d, blink, context = this.comp) {
    const W = 340, H = 200, g = this.hiDPI(context, W, H);
    const { ink: C, dim: DIM, warn: WARN, bad: BAD } = HUDC, N = HUDF.num, J = HUDF.cjk;
    g.clearRect(0, 0, W, H);
    // 机身：深色玻璃面 + 一圈细边 + 顶部一道反光
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(11,26,30,0.86)'); bg.addColorStop(1, 'rgba(3,9,11,0.9)');
    g.fillStyle = bg; g.beginPath(); g.roundRect(3, 3, W - 6, H - 6, 16); g.fill();
    g.strokeStyle = 'rgba(236,230,210,0.16)'; g.lineWidth = 1; g.stroke();
    g.strokeStyle = 'rgba(236,230,210,0.08)'; g.beginPath(); g.moveTo(22, 4.5); g.lineTo(W - 22, 4.5); g.stroke();
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    // 上升速度：左侧竖条，越往上越危险
    const ar = d.ascRate;
    for (let i = 0; i < 5; i++) {
      const on = ar > 2 + i * 3.2;
      g.fillStyle = on ? (i >= 3 ? BAD : i >= 2 ? WARN : C) : 'rgba(236,230,210,0.1)';
      g.beginPath(); g.roundRect(17, 146 - i * 24, 7, 19, 2); g.fill();
    }
    g.fillStyle = DIM; g.font = '10px ' + J; g.textAlign = 'center'; g.fillText('升速', 20.5, 183);
    // 标签行
    g.font = '12px ' + J; g.textAlign = 'left'; g.fillText('深度', 40, 27);
    g.textAlign = 'right'; g.fillText('潜水时间', W - 16, 27);
    // 当前气体（不适合所在深度时闪烁警示）
    if (d.gas) {
      const bad = d.gasBad, col = bad ? (blink ? BAD : WARN) : d.gas.color;
      const label = (bad ? '⚠ ' : '') + (d.ccrOn ? 'CCR · ' : '') + d.gas.mix;
      g.font = '600 12px ' + N;
      const tw = g.measureText(label).width + 27, px = 186 - tw / 2;
      this.pill(g, px, 13, tw, 19, bad ? 'rgba(255,85,68,0.16)' : 'rgba(236,230,210,0.06)', col);
      g.fillStyle = col; g.beginPath(); g.arc(px + 10, 22.5, 3, 0, 7); g.fill();
      g.textAlign = 'left'; g.fillText(label, px + 18, 27);
    }
    // 深度
    const depthStr = d.depth.toFixed(1);
    g.textAlign = 'left'; g.fillStyle = C; g.font = '600 58px ' + N;
    g.fillText(depthStr, 37, 85);
    const dw = g.measureText(depthStr).width;
    g.fillStyle = DIM; g.font = '20px ' + N; g.fillText('m', 42 + dw, 85);
    g.font = '12px ' + J; g.fillText('最大 ' + d.maxDepth.toFixed(1) + ' m', 40, 105);
    if (d.ascRate > 12) { g.fillStyle = blink ? BAD : WARN; g.font = '600 12px ' + J; g.fillText('上升过快', 126, 105); }
    // 右侧：时间、温度与醒目心率胶囊、PO2 与 CNS
    g.textAlign = 'right';
    g.fillStyle = C; g.font = '600 32px ' + N;
    g.fillText(Math.floor(d.diveTime / 60) + "'", W - 16, 61);
    // 心率胶囊（按实时 BPM 跳动，心率越高越醒目）
    const hr = Math.round(d.heart);
    const hrPhase = performance.now() * 0.001 * (Math.max(50, d.heart) / 60) * Math.PI * 2;
    const beat = Math.pow(0.5 + 0.5 * Math.sin(hrPhase), 6);
    const hrHigh = hr >= 125, hrMid = hr >= 95;
    const hrCol = hrHigh ? BAD : hrMid ? WARN : '#ff7b7b';
    const hrText = String(hr);
    g.font = '700 17px ' + N;
    const hrNumW = g.measureText(hrText).width;
    const hrW = Math.max(58, hrNumW + 30);
    const hrX = W - 16 - hrW, hrY = 68, hrH = 22;
    const hrFill = hrHigh
      ? `rgba(255,75,68,${(0.22 + beat * 0.24).toFixed(2)})`
      : hrMid
        ? `rgba(255,152,60,${(0.14 + beat * 0.16).toFixed(2)})`
        : `rgba(255,115,115,${(0.10 + beat * 0.10).toFixed(2)})`;
    this.pill(g, hrX, hrY, hrW, hrH, hrFill, hrCol);
    // 跳动心形图标
    g.save();
    g.translate(hrX + 12, hrY + hrH / 2 + 1);
    const hScale = 1 + beat * (hrHigh ? 0.30 : hrMid ? 0.22 : 0.14);
    g.scale(hScale, hScale);
    g.fillStyle = hrCol; g.font = '13px ' + J; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('♥', 0, 0);
    g.restore();
    // 心率数字
    g.textBaseline = 'alphabetic'; g.textAlign = 'right';
    g.fillStyle = hrHigh ? '#ffd2ce' : hrMid ? '#ffe0b3' : C;
    g.font = '700 17px ' + N;
    g.fillText(hrText, W - 23, 85);
    // 水温（随深度下降，低温逐渐偏冷蓝）
    const tempCol = d.temp < 12 ? '#6ec4ff' : d.temp < 19 ? '#8fd4e6' : '#b7c9c4';
    g.fillStyle = tempCol; g.font = '600 13px ' + N;
    g.fillText(d.temp.toFixed(1) + '°C', hrX - 8, 84);
    const cnsStr = 'CNS ' + Math.round(d.cns) + '%';
    g.font = '13px ' + N;
    g.fillStyle = d.cns > 70 ? (blink ? BAD : WARN) : DIM;
    g.fillText(cnsStr, W - 16, 107);
    const cw = g.measureText(cnsStr).width + 12;
    g.fillStyle = d.po2 > 1.4 ? ((d.po2 > 1.6 && blink) ? BAD : WARN) : DIM;
    g.fillText('PO₂ ' + d.po2.toFixed(2), W - 16 - cw, 107);
    // 极深氮醉时的轻微读数重影幻视
    const narcLv = d.narc || 0;
    if (narcLv > 0.95 && blink) {
      g.save();
      g.textAlign = 'left';
      g.globalAlpha = clamp((narcLv - 0.95) * 0.42, 0, 0.32);
      g.fillStyle = '#c89bff'; g.font = '600 58px ' + N;
      const jitter = Math.sin(performance.now() * 0.008) * 3.5;
      g.fillText((d.depth + jitter * 0.6).toFixed(1), 37 + jitter, 85 - jitter * 0.5);
      g.restore();
    }
    // 分隔线
    g.strokeStyle = 'rgba(236,230,210,0.12)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(40, 117.5); g.lineTo(W - 16, 117.5); g.stroke();
    // 氮醉 / 碳醉（出现症状时显示）
    const co2Pct = Math.round((d.co2 || 0) * 100);
    let tag = '';
    if (narcLv >= 0.2) tag += '氮醉 ' + Math.min(99, Math.round(narcLv * 62)) + '%';
    if (co2Pct >= 18) tag += (tag ? '   ' : '') + 'CO₂ ' + co2Pct + '%';
    if (tag) {
      const col = (co2Pct >= 65 || narcLv >= 1.05) ? (blink ? BAD : WARN) : WARN;
      g.font = '600 11px ' + J;
      const tw = g.measureText(tag).width + 18;
      this.pill(g, W - 16 - tw, 127, tw, 18, 'rgba(255,164,58,0.12)', col);
      g.fillStyle = col; g.textAlign = 'right'; g.fillText(tag, W - 25, 140);
    }
    // 减压 / 免减压
    g.textAlign = 'left';
    if (d.ceil > 0.05 || d.plan.firstStop > 0) {
      const viol = d.violation > 0.4;
      g.fillStyle = viol ? (blink ? BAD : '#b8402f') : WARN;
      g.font = '600 13px ' + J;
      g.fillText(viol ? '越过减压天花板，下潜！' : '减压停留', 40, 140);
      const st = (d.plan.firstStop || Math.ceil(d.ceil / 3) * 3) + 'm';
      g.fillStyle = viol ? BAD : WARN; g.font = '600 34px ' + N;
      g.fillText(st, 40, 179);
      g.fillText(Math.max(1, Math.ceil(d.plan.firstTime)) + "'", 40 + g.measureText(st).width + 22, 179);
      g.font = '12px ' + J; g.fillStyle = DIM; g.textAlign = 'right';
      g.fillText('天花板 ' + d.ceil.toFixed(1) + ' m', W - 16, 161);
      g.fillText('出水需 ' + Math.ceil(d.plan.tts) + "'", W - 16, 179);
    } else {
      g.fillStyle = DIM; g.font = '12px ' + J; g.fillText('免减压时间', 40, 140);
      g.fillStyle = d.ndl < 5 ? WARN : C; g.font = '600 34px ' + N;
      g.fillText(this.fmtMin(d.ndl), 40, 179);
      g.font = '12px ' + J; g.textAlign = 'right';
      if (d.depth > 2 && d.depth < 7 && d.maxDepth > 10) { g.fillStyle = HUDC.beam; g.fillText('建议安全停留 5 m', W - 16, 161); }
      g.fillStyle = DIM;
      g.fillText('GF ' + Math.round(GF_LO * 100) + '/' + Math.round(GF_HI * 100) + (d.gas ? '   ' + d.gas.range : ''), W - 16, 179);
    }
    g.textAlign = 'left';
  },

  // 自由观察模式的观察仪：深度 / 离底离顶（高度）/ 航向与俯仰 / 速度 / 碰撞开关
  drawObserver(o, blink, context = this.comp) {
    const W = 340, H = 200, g = this.hiDPI(context, W, H);
    const { ink: C, dim: DIM, warn: WARN, beam: BEAM, ok: OK } = HUDC, N = HUDF.num, J = HUDF.cjk;
    g.clearRect(0, 0, W, H);
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(11,26,30,0.86)'); bg.addColorStop(1, 'rgba(3,9,11,0.9)');
    g.fillStyle = bg; g.beginPath(); g.roundRect(3, 3, W - 6, H - 6, 16); g.fill();
    g.strokeStyle = 'rgba(236,230,210,0.16)'; g.lineWidth = 1; g.stroke();
    g.strokeStyle = 'rgba(236,230,210,0.08)'; g.beginPath(); g.moveTo(22, 4.5); g.lineTo(W - 22, 4.5); g.stroke();
    g.textBaseline = 'alphabetic';
    // 左侧竖条：在洞底与洞顶（或水面）之间所处的高度
    const barT = 40, barB = 166, bx = 17;
    g.fillStyle = 'rgba(236,230,210,0.1)'; g.beginPath(); g.roundRect(bx, barT, 7, barB - barT, 3); g.fill();
    if (!o.inRock && o.floor != null && o.ceil != null) {
      const f = clamp(o.floor / Math.max(0.01, o.floor + o.ceil), 0, 1);
      const y = barB - f * (barB - barT);
      g.fillStyle = 'rgba(244,207,122,0.28)'; g.beginPath(); g.roundRect(bx, y, 7, barB - y, 3); g.fill();
      g.fillStyle = BEAM; g.beginPath(); g.moveTo(bx + 9, y); g.lineTo(bx + 15, y - 4); g.lineTo(bx + 15, y + 4); g.closePath(); g.fill();
      g.fillRect(bx - 2, y - 1, 11, 2);
    }
    g.fillStyle = DIM; g.font = '10px ' + J; g.textAlign = 'center';
    g.fillText(o.ceilWater ? '水面' : '顶', bx + 3.5, barT - 6); g.fillText('高度', bx + 3.5, 183);
    // 标签行 + 模式胶囊
    g.font = '12px ' + J; g.textAlign = 'left'; g.fillText('深度', 40, 27);
    g.textAlign = 'right'; g.fillText('航向', W - 16, 27);
    g.font = '600 12px ' + J;
    const mode = '自由观察', mw = g.measureText(mode).width + 27, mx = 186 - mw / 2;
    this.pill(g, mx, 13, mw, 19, 'rgba(236,230,210,0.06)', BEAM);
    g.fillStyle = BEAM; g.beginPath(); g.arc(mx + 10, 22.5, 3, 0, 7); g.fill();
    g.textAlign = 'left'; g.fillText(mode, mx + 18, 27);
    // 深度
    const depthStr = o.depth.toFixed(1);
    g.fillStyle = C; g.font = '600 58px ' + N; g.fillText(depthStr, 37, 85);
    const dw = g.measureText(depthStr).width;
    g.fillStyle = DIM; g.font = '20px ' + N; g.fillText('m', 42 + dw, 85);
    g.font = '12px ' + J;
    if (o.inRock) { g.fillStyle = blink ? WARN : '#c98a3a'; g.font = '600 12px ' + J; g.fillText('岩层内', 40, 105); }
    else g.fillText('海面以下' + (o.where ? ' · ' + o.where : ''), 40, 105);
    // 航向（度数 + 八方位）与俯仰
    g.textAlign = 'right'; g.fillStyle = C; g.font = '600 32px ' + N;
    g.fillText(String(Math.round(o.heading) % 360).padStart(3, '0') + '°', W - 16, 61);
    const card = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'][Math.round(o.heading / 45) % 8];
    g.font = '600 13px ' + J;
    const cw = Math.max(44, g.measureText(card).width + 22), cx = W - 16 - cw;
    this.pill(g, cx, 68, cw, 22, 'rgba(244,207,122,0.1)', BEAM);
    g.fillStyle = BEAM; g.textAlign = 'center'; g.fillText(card, cx + cw / 2, 84);
    const pt = Math.round(o.pitch);
    g.textAlign = 'right'; g.fillStyle = DIM; g.font = '600 13px ' + N;
    g.fillText(Math.abs(pt) < 2 ? '水平' : (pt > 0 ? '仰 ' : '俯 ') + Math.abs(pt) + '°', cx - 8, 84);
    g.font = '12px ' + J;
    g.fillText(o.home > 2 ? '回起点 ' + Math.round(o.home) + ' m · ' + String(Math.round(o.homeHeading) % 360).padStart(3, '0') + '°' : '在起点', W - 16, 107);
    // 分隔线
    g.strokeStyle = 'rgba(236,230,210,0.12)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(40, 117.5); g.lineTo(W - 16, 117.5); g.stroke();
    // 离底 / 离顶
    const dist = (v, x, label) => {
      g.textAlign = 'left'; g.fillStyle = DIM; g.font = '12px ' + J; g.fillText(label, x, 140);
      const s = o.inRock ? '—' : v == null ? '>80' : v.toFixed(1);
      g.fillStyle = C; g.font = '600 34px ' + N; g.fillText(s, x, 179);
      const w = g.measureText(s).width;
      g.fillStyle = DIM; g.font = '15px ' + N; g.fillText('m', x + w + 3, 179);
    };
    dist(o.floor, 40, '离底');
    dist(o.ceil, 136, o.ceilWater ? '离水面' : '离顶');
    // 碰撞开关
    const ghost = o.noclip, pend = !o.noclip && o.pending;
    const tag = ghost ? '穿墙 开' : pend ? '碰撞 · 离开岩层后生效' : '碰撞 开';
    const col = ghost ? BEAM : pend ? WARN : OK;
    g.font = '600 11px ' + J;
    const tw = g.measureText(tag).width + 18;
    this.pill(g, W - 16 - tw, 127, tw, 18, ghost ? 'rgba(244,207,122,0.12)' : pend ? 'rgba(255,164,58,0.12)' : 'rgba(134,227,166,0.12)', col);
    g.fillStyle = col; g.textAlign = 'right'; g.fillText(tag, W - 25, 140);
    // 全局照明开关
    const ftag = o.flood ? '全局照明 开' : '全局照明 关' + (IS_TOUCH ? '' : ' · L');
    const fw = g.measureText(ftag).width + 18;
    this.pill(g, W - 16 - fw, 149, fw, 17, o.flood ? 'rgba(244,207,122,0.12)' : 'rgba(236,230,210,0.04)', o.flood ? BEAM : 'rgba(236,230,210,0.22)');
    g.fillStyle = o.flood ? BEAM : DIM; g.fillText(ftag, W - 25, 161.5);
    g.font = '12px ' + J; g.fillStyle = DIM;
    const vy = o.vy, arrow = Math.abs(vy) < 0.05 ? '' : vy > 0 ? '↑' : '↓';
    g.fillText(o.speed.toFixed(1) + ' m/s' + (arrow ? '  ' + arrow + Math.abs(vy).toFixed(1) : ''), W - 16, 179);
    g.textAlign = 'left';
  },

  drawSPG(d, context = this.spg) {
    const S = 190, cx = 95, cy = 95, R = 82, g = this.hiDPI(context, S, S), N = HUDF.num, J = HUDF.cjk;
    g.clearRect(0, 0, S, S);
    // 表壳：拉丝金属外圈 + 深色表盘
    g.save(); g.globalAlpha = 0.92;
    const ring = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    ring.addColorStop(0, '#cfd6d2'); ring.addColorStop(0.42, '#4b5659'); ring.addColorStop(0.7, '#262d30'); ring.addColorStop(1, '#8a9592');
    g.fillStyle = ring; g.beginPath(); g.arc(cx, cy, R + 8, 0, 7); g.fill();
    const face = g.createRadialGradient(cx, cy - 24, 8, cx, cy, R + 4);
    face.addColorStop(0, '#142226'); face.addColorStop(1, '#04090a');
    g.fillStyle = face; g.beginPath(); g.arc(cx, cy, R + 4, 0, 7); g.fill();
    g.restore();
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, MAX = 300;
    const ang = (b) => a0 + (a1 - a0) * clamp(b / MAX, 0, 1);
    // 色带：红 = 警戒低压，黄 = 返程与储备，绿 = 三分之一原则内的安全余量
    const startBar = d.startBar || START_BAR;
    const band = (b0, b1, col) => { if (b1 <= b0) return; g.strokeStyle = col; g.beginPath(); g.arc(cx, cy, R - 8, ang(b0), ang(b1)); g.stroke(); };
    g.lineWidth = 5; g.lineCap = 'butt';
    band(0, 50, 'rgba(255,85,68,0.92)');
    band(50, d.turn, 'rgba(255,164,58,0.82)');
    band(d.turn, startBar, 'rgba(134,227,166,0.78)');
    // 刻度：每 10 bar 一小格，每 50 bar 一大格并标数字
    g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let b = 0; b <= MAX; b += 10) {
      const a = ang(b), ca = Math.cos(a), sa = Math.sin(a), big = b % 50 === 0;
      const r0 = R - (big ? 23 : 17), r1 = R - 12;
      g.strokeStyle = big ? 'rgba(236,230,210,0.86)' : 'rgba(236,230,210,0.3)'; g.lineWidth = big ? 1.8 : 1;
      g.beginPath(); g.moveTo(cx + ca * r0, cy + sa * r0); g.lineTo(cx + ca * r1, cy + sa * r1); g.stroke();
      if (big) { g.fillStyle = 'rgba(236,230,210,0.72)'; g.font = '12px ' + N; g.fillText(b, cx + ca * (R - 33), cy + sa * (R - 33)); }
    }
    // 返程压力标记（三分之一原则）：外圈向内的小三角
    const at = ang(d.turn), tc = Math.cos(at), ts = Math.sin(at);
    g.fillStyle = HUDC.beam;
    g.beginPath(); g.moveTo(cx + tc * (R - 13), cy + ts * (R - 13));
    g.lineTo(cx + tc * (R + 1) - ts * 5, cy + ts * (R + 1) + tc * 5);
    g.lineTo(cx + tc * (R + 1) + ts * 5, cy + ts * (R + 1) - tc * 5); g.closePath(); g.fill();
    // 读数
    g.textBaseline = 'alphabetic';
    if (d.name) { g.fillStyle = HUDC.beam; g.font = '600 11px ' + J; g.fillText(d.name, cx, cy - 26); }
    g.fillStyle = d.bar < 50 ? '#ff6b5c' : d.bar < d.turn ? '#ffb557' : HUDC.ink; g.font = '600 24px ' + N;
    g.fillText(Math.round(d.bar), cx, cy + 40);
    g.font = '10.5px ' + J; g.fillStyle = HUDC.dim;
    g.fillText('bar  约 ' + this.fmtMin(d.remainMin), cx, cy + 56);
    // 指针（带配重尾）与表轴
    const na = ang(d.bar), nc = Math.cos(na), ns = Math.sin(na);
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 4; g.shadowOffsetY = 2;
    g.fillStyle = '#ff5a36';
    g.beginPath();
    g.moveTo(cx + nc * (R - 12), cy + ns * (R - 12));
    g.lineTo(cx - ns * 3.2, cy + nc * 3.2);
    g.lineTo(cx - nc * 17 - ns * 2.4, cy - ns * 17 + nc * 2.4);
    g.lineTo(cx - nc * 17 + ns * 2.4, cy - ns * 17 - nc * 2.4);
    g.lineTo(cx + ns * 3.2, cy - nc * 3.2);
    g.closePath(); g.fill();
    g.restore();
    const hub = g.createRadialGradient(cx - 2, cy - 2, 1, cx, cy, 7);
    hub.addColorStop(0, '#eef2f0'); hub.addColorStop(1, '#4a5558');
    g.fillStyle = hub; g.beginPath(); g.arc(cx, cy, 6.5, 0, 7); g.fill();
    g.fillStyle = '#0a1214'; g.beginPath(); g.arc(cx, cy, 2.2, 0, 7); g.fill();
    // 表面玻璃的一道反光
    g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 10; g.lineCap = 'round';
    g.beginPath(); g.arc(cx, cy, R - 30, Math.PI * 1.12, Math.PI * 1.42); g.stroke();
    g.textAlign = 'left';
  },

  drawCompass(yaw) {
    const dpr = window.devicePixelRatio;
    if (this.compassDpr === dpr && Math.abs(yaw - this.compassYaw) < 0.0015) return;
    this.compassDpr = dpr; this.compassYaw = yaw;
    const W = 560, H = 48, g = this.hiDPI(this.compass, W, H), N = HUDF.num;
    g.clearRect(0, 0, W, H);
    const heading = ((-yaw * 180 / Math.PI) % 360 + 360) % 360;
    const grd = g.createLinearGradient(0, 0, W, 0);
    grd.addColorStop(0, 'rgba(4,11,13,0)'); grd.addColorStop(0.22, 'rgba(4,11,13,0.5)'); grd.addColorStop(0.78, 'rgba(4,11,13,0.5)'); grd.addColorStop(1, 'rgba(4,11,13,0)');
    g.fillStyle = grd; g.fillRect(0, 2, W, 28);
    const pxPerDeg = 3.2, LBL = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineWidth = 1;
    for (let a = Math.ceil((heading - 88) / 5) * 5; a <= heading + 88; a += 5) {
      const x = W / 2 + (a - heading) * pxPerDeg;
      const aa = ((a % 360) + 360) % 360;
      const fade = clamp(1 - Math.pow(Math.abs(x - W / 2) / (W / 2), 2), 0, 1);
      const major = aa % 15 === 0;
      g.strokeStyle = `rgba(236,230,210,${fade * (major ? 0.8 : 0.38)})`;
      g.beginPath(); g.moveTo(x + 0.5, 29); g.lineTo(x + 0.5, major ? 21 : 25); g.stroke();
      if (aa % 45 === 0) {
        const card = aa % 90 === 0;
        g.fillStyle = aa === 0 ? `rgba(255,106,77,${fade})` : `rgba(244,239,223,${fade * (card ? 1 : 0.66)})`;
        g.font = (card ? '600 14px ' : '12px ') + N; g.fillText(LBL[aa], x, 17);
      }
    }
    // 航向标与读数
    g.fillStyle = HUDC.beam;
    g.beginPath(); g.moveTo(W / 2, 24); g.lineTo(W / 2 - 5, 31); g.lineTo(W / 2 + 5, 31); g.closePath(); g.fill();
    g.fillStyle = 'rgba(4,11,13,0.72)'; g.beginPath(); g.roundRect(W / 2 - 23, 32, 46, 15, 4); g.fill();
    g.strokeStyle = 'rgba(244,207,122,0.55)'; g.stroke();
    g.fillStyle = '#f4efdf'; g.font = '600 13px ' + N;
    g.fillText(String(Math.round(heading) % 360).padStart(3, '0') + '°', W / 2, 44);
    g.textAlign = 'left';
  },

  // ---------- 地图（潜水板 2D 草图 + 3D 立体地形图） ----------
  mapMode: '2d',
  mapZoom: 1.6,
  mapPanX: 0,
  mapPanZ: 0,
  map3d: { yaw: -0.68, pitch: 0.48, zoom: 1.45, panX: 0, panY: 0, panZ: 0, zScale: 1.45 },

  depthColor(y, alpha = 1) {
    const d = clamp(-y, 0, 145);
    const stops = [
      [0, 90, 240, 235],
      [24, 56, 188, 255],
      [58, 92, 128, 255],
      [96, 178, 102, 255],
      [145, 255, 76, 118],
    ];
    let r = 90, gg = 240, b = 235;
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i], c = stops[i + 1];
      if (d <= c[0]) {
        const t = clamp((d - a[0]) / (c[0] - a[0]), 0, 1);
        r = Math.round(lerp(a[1], c[1], t));
        gg = Math.round(lerp(a[2], c[2], t));
        b = Math.round(lerp(a[3], c[3], t));
        break;
      }
    }
    return `rgba(${r},${gg},${b},${alpha})`;
  },

  drawMap(game) {
    if (this.mapMode === '3d') this.drawMap3D(game);
    else this.drawMap2D(game);
  },

  drawMap2D(game) {
    const cv = $('mapCanvas'), g = cv.getContext('2d'), S = cv.width;
    const p = game.diver.pos, reveal = !!game.observer;
    g.fillStyle = '#e4e1d6'; g.fillRect(0, 0, S, S);
    // 塑料板质感
    g.strokeStyle = 'rgba(0,0,0,0.04)'; g.lineWidth = 1;
    for (let i = 0; i < 60; i++) { g.beginPath(); const y = (i * 97) % S; g.moveTo(0, y); g.lineTo(S, y + 30); g.stroke(); }
    const sc = this.mapZoom;
    const cx = p.x + this.mapPanX, cz = p.z + this.mapPanZ;
    const tx = (x) => S / 2 + (x - cx) * sc, tz = (z) => S / 2 + (z - cz) * sc;
    this.mapProj = (x, y, z) => ({ x: tx(x), y: tz(z) });   // 供导航选点
    // 已探索区域（按深度分层着色，上下叠层处颜色更深）
    const ex = game.explore;
    const pad = Math.max(40, ex.cs * sc * 2);
    for (const [k2, info] of ex.cells2D) {
      const ix = (k2 & 511) - 256, iz = (k2 >> 9) - 256;
      const x = tx(ix * ex.cs), z = tz(iz * ex.cs);
      if (x < -pad || z < -pad || x > S + pad || z > S + pad) continue;
      const avgY = (info.minY + info.maxY) * 0.5;
      const multi = info.maxY - info.minY > 12;
      const dFrac = clamp(-avgY / 85, 0, 1);
      const r = Math.round(lerp(66, 84, dFrac)), gg = Math.round(lerp(110, 56, dFrac)), b = Math.round(lerp(116, 128, dFrac));
      g.fillStyle = `rgba(${r},${gg},${b},${multi ? 0.25 : 0.16})`;
      g.beginPath(); g.arc(x + ex.cs * sc / 2, z + ex.cs * sc / 2, ex.cs * sc * 1.08, 0, 7); g.fill();
    }
    // 已探明洞道/旁路/支洞轮廓（按深度着色，仅绘制去过的区段）
    const drawSeenRibbon = (pts, alpha, widthMul) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5, mz = (a.z + b.z) * 0.5;
        if (!reveal && !ex.has(mx, my, mz)) continue;
        const ax = tx(a.x), az = tz(a.z), bx = tx(b.x), bz = tz(b.z);
        if ((ax < -80 && bx < -80) || (ax > S + 80 && bx > S + 80) || (az < -80 && bz < -80) || (az > S + 80 && bz > S + 80)) continue;
        const dFrac = clamp(-my / 85, 0, 1);
        g.strokeStyle = `rgba(${Math.round(lerp(35, 118, dFrac))},${Math.round(lerp(96, 46, dFrac))},${Math.round(lerp(118, 122, dFrac))},${alpha})`;
        g.lineWidth = Math.max(1.5, ((a.r + b.r) * 0.5) * sc * widthMul);
        g.lineCap = 'round';
        g.beginPath(); g.moveTo(ax, az); g.lineTo(bx, bz); g.stroke();
      }
    };
    for (const t of game.world.tunnels) drawSeenRibbon(t.pts, 0.22, 1.35);
    for (const bp of game.world.bypasses || []) drawSeenRibbon(bp.pts, 0.26, 1.25);
    for (const sp of game.world.spurs || []) drawSeenRibbon(sp.pts || sp, 0.22, 1.15);

    // 轨迹（铅笔线）
    g.strokeStyle = 'rgba(40,40,44,0.55)'; g.lineWidth = 1.4; g.lineJoin = 'round';
    for (const tr of game.trails) {
      g.beginPath();
      tr.forEach((q, i) => { const x = tx(q[0]), z = tz(q[2]); i ? g.lineTo(x, z) : g.moveTo(x, z); });
      g.stroke();
    }
    // 导航路线（休闲模式）
    if (Nav.path && Nav.enabled()) {
      g.save();
      g.strokeStyle = 'rgba(214,52,32,0.85)'; g.lineWidth = 3.2; g.setLineDash([9, 6]); g.lineCap = 'round';
      g.beginPath(); Nav.path.forEach((q, i) => i ? g.lineTo(tx(q.x), tz(q.z)) : g.moveTo(tx(q.x), tz(q.z))); g.stroke();
      g.setLineDash([]);
      const e = Nav.path[Nav.path.length - 1], ex0 = tx(e.x), ez0 = tz(e.z);
      g.fillStyle = '#d63420'; g.strokeStyle = '#3a0c06'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(ex0, ez0); g.lineTo(ex0, ez0 - 22); g.stroke();
      g.beginPath(); g.moveTo(ex0, ez0 - 22); g.lineTo(ex0 + 13, ez0 - 17); g.lineTo(ex0, ez0 - 12); g.closePath(); g.fill();
      g.restore();
    }
    // 永久引导绳（只画到过的部分）
    g.setLineDash([6, 4]); g.strokeStyle = 'rgba(20,20,20,0.78)'; g.lineWidth = 1.6;
    for (const l of game.lines) {
      if (!l.permanent) continue;
      g.beginPath();
      let pen = false;
      for (const q of l.pts) {
        const seen = reveal || ex.has(q.x, q.y, q.z);
        if (seen) { pen ? g.lineTo(tx(q.x), tz(q.z)) : g.moveTo(tx(q.x), tz(q.z)); pen = true; } else pen = false;
      }
      g.stroke();
    }
    g.setLineDash([]);
    // 自己布的线
    g.strokeStyle = '#c9761a'; g.lineWidth = 2.2;
    for (const l of game.lines) {
      if (l.permanent) continue;
      g.beginPath(); l.pts.forEach((q, i) => i ? g.lineTo(tx(q.x), tz(q.z)) : g.moveTo(tx(q.x), tz(q.z))); g.stroke();
    }
    // 发现过的极限窄洞（红色虚线）
    g.textAlign = 'center';
    g.setLineDash([3, 3]); g.strokeStyle = '#b3261e'; g.lineWidth = 2.2;
    for (const sq of game.world.squeezes || []) {
      if (!reveal && !game.discSq.has(sq.id)) continue;
      g.beginPath(); sq.pts.forEach((q, i) => i ? g.lineTo(tx(q.x), tz(q.z)) : g.moveTo(tx(q.x), tz(q.z))); g.stroke();
      const m = sq.pts[sq.pts.length >> 1];
      g.fillStyle = '#b3261e'; g.font = '12px "KaiTi","STKaiti","Microsoft YaHei",serif';
      g.fillText('⚠ ' + sq.name + ' ' + Math.round(sq.gap * 100) + 'cm', tx(m.x) + 4, tz(m.z) - 6);
    }
    g.setLineDash([]);
    // 系在绳上的侧挂瓶
    for (const st of game.staged) {
      const x = tx(st.pos.x), z = tz(st.pos.z);
      g.fillStyle = '#d8a21c'; g.strokeStyle = '#4a3a10'; g.lineWidth = 1;
      g.fillRect(x - 3, z - 7, 6, 14); g.strokeRect(x - 3, z - 7, 6, 14);
      g.fillStyle = '#6a4d06'; g.font = 'bold 11px Consolas,monospace'; g.fillText(Math.round(st.bar), x, z + 19);
    }
    // 地点
    for (const n of game.world.nodes) {
      if (reveal ? !n.name : !game.discovered.has(n.id)) continue;
      const mark = reveal && n.mouth ? { x: n.x, y: n.floorY, z: n.z } : n.mouth || n;
      const x = tx(mark.x), z = tz(mark.z);
      if (n.type === 'cenote') {
        g.strokeStyle = '#1d5d8a'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, z, n.cen.R * sc, 0, 7); g.stroke();
        g.fillStyle = 'rgba(40,120,170,0.15)'; g.fill();
        g.fillStyle = '#123a5a'; g.font = 'bold 15px "Microsoft YaHei",sans-serif'; g.fillText(n.name, x, z - n.cen.R * sc - 6);
      } else {
        g.fillStyle = '#2a2a2a'; g.beginPath(); g.arc(x, z, 3, 0, 7); g.fill();
        g.font = '13px "KaiTi","STKaiti","Microsoft YaHei",serif'; g.fillText(n.name + '  -' + Math.round(-mark.y) + 'm', x, z - 8);
      }
    }
    // 荧光棒
    g.fillStyle = '#3fbf3a';
    for (const gl of game.glowsticks) { g.beginPath(); g.arc(tx(gl.pos.x), tz(gl.pos.z), 3, 0, 7); g.fill(); }
    // 玩家
    g.save(); g.translate(tx(p.x), tz(p.z)); g.rotate(-game.diver.yaw);
    g.fillStyle = '#b3261e'; g.beginPath(); g.moveTo(0, -12); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath(); g.fill();
    g.restore();
    // 比例尺与北向
    g.fillStyle = '#333'; g.font = '13px Consolas,monospace'; g.textAlign = 'left';
    const len = 50 * sc;
    g.fillRect(30, S - 40, len, 3); g.fillText('50 m', 30, S - 48);
    g.fillText('N ↑', S - 60, 40);
    g.fillText('深度 ' + game.diver.depth.toFixed(1) + ' m  ·  2D 平面', 30, 40);
  },

  drawMap3D(game, cv = $('mapCanvas'), width = cv.width, height = cv.height) {
    const g = cv.getContext('2d');
    const p = game.diver.pos, reveal = !!game.observer;
    const m = this.map3d;
    const ex = game.explore;

    // 深海三维测绘背景
    const bg = g.createRadialGradient(width * 0.5, height * 0.48, width * 0.08, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
    bg.addColorStop(0, '#0b1e29');
    bg.addColorStop(0.65, '#07131b');
    bg.addColorStop(1, '#040a0f');
    g.fillStyle = bg; g.fillRect(0, 0, width, height);

    const cx = p.x + m.panX, cy = p.y + m.panY, cz = p.z + m.panZ;
    const cyaw = Math.cos(m.yaw), syaw = Math.sin(m.yaw);
    const cp = Math.cos(m.pitch), sp = Math.sin(m.pitch);
    const rotate = (x, y, z) => {
      const dx = x - cx, dy = (y - cy) * m.zScale, dz = z - cz;
      const rx = dx * cyaw - dz * syaw;
      const rz = dx * syaw + dz * cyaw;
      return { rx, vy: dy * cp - rz * sp, vz: dy * sp + rz * cp };
    };
    const sc = m.zoom * 1.65;
    const camDist = 960;
    const proj = (x, y, z) => {
      const { rx, vy, vz } = rotate(x, y, z);
      const zEff = camDist - vz * sc;
      if (zEff < 70) return null;
      const k = (camDist / zEff) * sc;
      return { x: width / 2 + rx * k, y: height / 2 - vy * k, vz, k, fog: clamp((zEff - 300) / 1700, 0, 0.58) };
    };
    if (cv.id === 'mapCanvas') this.mapProj = (x, y, z) => { const q = proj(x, y, z); return q ? { x: q.x, y: q.y } : null; };   // 供导航选点

    // 1) 水面网格 (y = 0) 与盐跃层深度参考环 (y = -24)
    const gridStep = 50;
    const gx0 = Math.round(cx / gridStep) * gridStep;
    const gz0 = Math.round(cz / gridStep) * gridStep;
    const GSPAN = gridStep * 5;
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(90,210,235,0.11)';
    g.beginPath();
    for (let u = -GSPAN; u <= GSPAN; u += gridStep) {
      const a1 = proj(gx0 + u, 0, gz0 - GSPAN), b1 = proj(gx0 + u, 0, gz0 + GSPAN);
      if (a1 && b1) { g.moveTo(a1.x, a1.y); g.lineTo(b1.x, b1.y); }
      const a2 = proj(gx0 - GSPAN, 0, gz0 + u), b2 = proj(gx0 + GSPAN, 0, gz0 + u);
      if (a2 && b2) { g.moveTo(a2.x, a2.y); g.lineTo(b2.x, b2.y); }
    }
    g.stroke();

    {
      // 盐跃层参考环（以目标点为中心，半径 90m）
      g.setLineDash([5, 6]);
      g.strokeStyle = 'rgba(105,175,255,0.18)';
      g.beginPath();
      let hPen = false;
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const q = proj(cx + Math.cos(a) * 90, HALO_Y, cz + Math.sin(a) * 90);
        if (q) { hPen ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); hPen = true; } else hPen = false;
      }
      g.stroke();
      g.setLineDash([]);

      // 水面罗盘方位标 (N / S / E / W)
      g.font = 'bold 14px Consolas,monospace'; g.textAlign = 'center';
      const cardinals = [
        ['N', gx0, gz0 - GSPAN - 16, '#ff8e7a'],
        ['S', gx0, gz0 + GSPAN + 16, 'rgba(130,210,225,0.55)'],
        ['E', gx0 + GSPAN + 16, gz0, 'rgba(130,210,225,0.55)'],
        ['W', gx0 - GSPAN - 16, gz0, 'rgba(130,210,225,0.55)'],
      ];
      for (const [lbl, x, z, col] of cardinals) {
        const q = proj(x, 0, z);
        if (q) { g.fillStyle = col; g.fillText(lbl, q.x, q.y + 4); }
      }
    }

    // 2) 收集所有 3D 绘制图元，按视角深度 vz 从远到近排序（画家算法）
    const items = [];
    const inView = (a, b) => !(
      (a.x < -120 && b.x < -120) || (a.x > width + 120 && b.x > width + 120) ||
      (a.y < -120 && b.y < -120) || (a.y > height + 120 && b.y > height + 120)
    );

    // 2a) 已探索 3D 体素雾点（大洞厅/自由游动空间的体积感，自动抽样保证流畅）
    const cellCount = ex.cells.size;
    const stride = cellCount > 2600 ? Math.ceil(cellCount / 2600) : 1;
    let ci = 0;
    for (const k of ex.cells.keys()) {
      if ((ci++ % stride) !== 0) continue;
      const d = ex.decode(k);
      const q = proj(d.x, d.y, d.z);
      if (!q || q.x < -40 || q.x > width + 40 || q.y < -40 || q.y > height + 40) continue;
      items.push({
        z: q.vz - 2,
        draw: () => {
          const rad = clamp(ex.cs * 0.42 * q.k, 1.4, 10);
          g.fillStyle = this.depthColor(d.y, 0.14 * (1 - q.fog * 0.7));
          g.beginPath(); g.arc(q.x, q.y, rad, 0, 7); g.fill();
        },
      });
    }

    // 2b) 已探索的 3D 洞道骨架（主廊道 / 竖井 / 螺旋道 / 旁路小洞 / 死胡同支洞）
    const addPath3D = (pts, styleKind) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const A = pts[i], B = pts[i + 1];
        const mx = (A.x + B.x) * 0.5, my = (A.y + B.y) * 0.5, mz = (A.z + B.z) * 0.5;
        if (!reveal && !ex.has(mx, my, mz)) continue;
        const pa = proj(A.x, A.y, A.z), pb = proj(B.x, B.y, B.z);
        if (!pa || !pb || !inView(pa, pb)) continue;
        const vz = (pa.vz + pb.vz) * 0.5;
        const fog = (pa.fog + pb.fog) * 0.5;
        const avgR = ((A.r || 2) + (B.r || 2)) * 0.5;
        const kAvg = (pa.k + pb.k) * 0.5;
        items.push({
          z: vz,
          draw: () => {
            const alpha = (styleKind === 'main' ? 0.36 : styleKind === 'bypass' ? 0.34 : 0.28) * (1 - fog * 0.65);
            const wOuter = clamp(avgR * kAvg * (styleKind === 'main' ? 1.55 : 1.35), 2.2, 26);
            g.lineCap = 'round';
            g.strokeStyle = this.depthColor(my, alpha);
            g.lineWidth = wOuter;
            g.beginPath(); g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y); g.stroke();
            // 中心高光脊线，增强 3D 立体管状感
            g.strokeStyle = this.depthColor(my, Math.min(0.9, alpha * 2.15));
            g.lineWidth = clamp(wOuter * 0.24, 1.0, 3.2);
            g.beginPath(); g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y); g.stroke();
          },
        });
      }
    };
    for (const t of game.world.tunnels) addPath3D(t.pts, 'main');
    for (const bp of game.world.bypasses || []) addPath3D(bp.pts, 'bypass');
    for (const sp of game.world.spurs || []) addPath3D(sp.pts || sp, 'spur');
    for (const n of game.world.nodes) if (n.shaftPts) addPath3D(n.shaftPts, 'main');

    // 2c) 玩家 3D 游动轨迹
    for (const tr of game.trails) {
      for (let i = 0; i < tr.length - 1; i++) {
        const A = tr[i], B = tr[i + 1];
        const pa = proj(A[0], A[1], A[2]), pb = proj(B[0], B[1], B[2]);
        if (!pa || !pb || !inView(pa, pb)) continue;
        const my = (A[1] + B[1]) * 0.5;
        const fog = (pa.fog + pb.fog) * 0.5;
        items.push({
          z: (pa.vz + pb.vz) * 0.5 + 0.5,
          draw: () => {
            g.strokeStyle = `rgba(215,248,255,${0.55 * (1 - fog * 0.6)})`;
            g.lineWidth = 1.4;
            g.beginPath(); g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y); g.stroke();
          },
        });
      }
    }

    // 2d) 永久引导绳（白色虚线）与玩家自布线（琥珀金实线）
    for (const l of game.lines) {
      const pts = l.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const A = pts[i], B = pts[i + 1];
        if (!reveal && l.permanent && !ex.has((A.x + B.x) * 0.5, (A.y + B.y) * 0.5, (A.z + B.z) * 0.5)) continue;
        const pa = proj(A.x, A.y, A.z), pb = proj(B.x, B.y, B.z);
        if (!pa || !pb || !inView(pa, pb)) continue;
        const fog = (pa.fog + pb.fog) * 0.5;
        items.push({
          z: (pa.vz + pb.vz) * 0.5 + 1.2,
          draw: () => {
            if (l.permanent) {
              g.setLineDash([5, 4]);
              g.strokeStyle = `rgba(245,248,242,${0.86 * (1 - fog * 0.5)})`;
              g.lineWidth = 1.7;
            } else {
              g.setLineDash([]);
              g.strokeStyle = `rgba(255,190,72,${0.95 * (1 - fog * 0.4)})`;
              g.lineWidth = 2.3;
            }
            g.beginPath(); g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y); g.stroke();
            g.setLineDash([]);
          },
        });
      }
    }

    // 2d') 导航路线（休闲模式）
    if (Nav.path && Nav.enabled() && cv.id === 'mapCanvas') {
      const np = Nav.path;
      for (let i = 0; i < np.length - 1; i++) {
        const pa = proj(np[i].x, np[i].y, np[i].z), pb = proj(np[i + 1].x, np[i + 1].y, np[i + 1].z);
        if (!pa || !pb || !inView(pa, pb)) continue;
        items.push({
          z: (pa.vz + pb.vz) * 0.5 + 2,
          draw: () => {
            g.setLineDash([8, 5]); g.strokeStyle = 'rgba(255,96,70,0.95)'; g.lineWidth = 3;
            g.beginPath(); g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y); g.stroke(); g.setLineDash([]);
          },
        });
      }
      const e = np[np.length - 1], pe = proj(e.x, e.y, e.z);
      if (pe) items.push({
        z: pe.vz + 6,
        draw: () => {
          g.fillStyle = '#ff6046'; g.strokeStyle = '#fff'; g.lineWidth = 1.3;
          g.beginPath(); g.moveTo(pe.x, pe.y); g.lineTo(pe.x, pe.y - 22); g.stroke();
          g.beginPath(); g.moveTo(pe.x, pe.y - 22); g.lineTo(pe.x + 13, pe.y - 17); g.lineTo(pe.x, pe.y - 12); g.closePath(); g.fill();
        },
      });
    }

    // 2e) 发现过的极限窄洞（亮红色虚线）
    for (const sq of game.world.squeezes || []) {
      if (!reveal && !game.discSq.has(sq.id)) continue;
      for (let i = 0; i < sq.pts.length - 1; i++) {
        const A = sq.pts[i], B = sq.pts[i + 1];
        const pa = proj(A.x, A.y, A.z), pb = proj(B.x, B.y, B.z);
        if (!pa || !pb || !inView(pa, pb)) continue;
        items.push({
          z: (pa.vz + pb.vz) * 0.5 + 1.6,
          draw: () => {
            g.setLineDash([4, 3]);
            g.strokeStyle = '#ff524c';
            g.lineWidth = 2.5;
            g.beginPath(); g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y); g.stroke();
            g.setLineDash([]);
          },
        });
      }
      const mid = sq.pts[sq.pts.length >> 1];
      const pm = proj(mid.x, mid.y, mid.z);
      if (pm) {
        items.push({
          z: pm.vz + 4,
          draw: () => {
            g.textAlign = 'center';
            g.fillStyle = '#ff7b75';
            g.font = 'bold 12px "Microsoft YaHei",sans-serif';
            g.fillText('⚠ ' + sq.name + ' ' + Math.round(sq.gap * 100) + 'cm', pm.x, pm.y - 8);
          },
        });
      }
    }

    // 2f) 发现过的地点（天坑画成 3D 井筒；洞厅/大厅/密室画成 3D 椭球线框 + 深度标注）
    const drawRing3D = (cx0, cy0, cz0, rx, ry, rz, axis, strokeStyle, lw) => {
      g.strokeStyle = strokeStyle; g.lineWidth = lw;
      g.beginPath();
      let pen = false;
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        let x = cx0, y = cy0, z = cz0;
        if (axis === 'y') { x += Math.cos(a) * rx; z += Math.sin(a) * rz; }
        else if (axis === 'x') { y += Math.sin(a) * ry; z += Math.cos(a) * rz; }
        else { x += Math.cos(a) * rx; y += Math.sin(a) * ry; }
        const q = proj(x, y, z);
        if (q) { pen ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); pen = true; } else pen = false;
      }
      g.stroke();
    };
    for (const n of game.world.nodes) {
      if (reveal ? !n.name : !game.discovered.has(n.id)) continue;
      const mark = reveal && n.mouth ? { x: n.x, y: n.floorY, z: n.z } : n.mouth || n;
      const pn = proj(mark.x, mark.y, mark.z);
      if (!pn) continue;
      if (n.type === 'cenote') {
        const c = n.cen;
        const pTop = proj(c.x, 0, c.z);
        items.push({
          z: pn.vz + 2,
          draw: () => {
            drawRing3D(c.x, 0, c.z, c.R, 0, c.R, 'y', 'rgba(130,245,255,0.9)', 2.2);
            drawRing3D(c.x, c.bottom, c.z, c.R + c.bell * 0.7, 0, c.R + c.bell * 0.7, 'y', 'rgba(52,175,235,0.45)', 1.4);
            // 竖直井壁肋线
            g.strokeStyle = 'rgba(72,216,255,0.34)'; g.lineWidth = 1.2;
            g.beginPath();
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * Math.PI * 2;
              const q0 = proj(c.x + Math.cos(a) * c.R, 0, c.z + Math.sin(a) * c.R);
              const q1 = proj(c.x + Math.cos(a) * (c.R + c.bell * 0.7), c.bottom, c.z + Math.sin(a) * (c.R + c.bell * 0.7));
              if (q0 && q1) { g.moveTo(q0.x, q0.y); g.lineTo(q1.x, q1.y); }
            }
            g.stroke();
            if (pTop && n.name) {
              g.textAlign = 'center'; g.fillStyle = '#9ef5ff';
              g.font = 'bold 14px "Microsoft YaHei",sans-serif';
              g.fillText(n.name, pTop.x, pTop.y - c.R * pTop.k * 0.55 - 10);
            }
          },
        });
      } else {
        items.push({
          z: pn.vz + 2.5,
          draw: () => {
            const al = 0.58 * (1 - pn.fog * 0.55);
            const cRing = this.depthColor(mark.y, al);
            if (reveal || !n.mouth) drawRing3D(n.x, n.y, n.z, n.rx, n.ry, n.rz, 'y', cRing, n.type === 'hall' ? 2.0 : 1.3);
            if (n.type === 'hall' || n.type === 'abyss' || n.type === 'chamber' || (reveal && n.type === 'hiddenAbyss')) {
              drawRing3D(n.x, n.y, n.z, n.rx, n.ry, n.rz, 'z', this.depthColor(n.y, al * 0.55), 1.0);
            }
            // 连接到水面的细垂线（仅大洞厅/竖井/深密室，帮助读出高度层级）
            if (n.type === 'hall' || n.type === 'abyss' || n.earthHall) {
              const pSurf = proj(n.x, 0, n.z);
              if (pSurf) {
                g.setLineDash([2, 5]); g.strokeStyle = this.depthColor(n.y, 0.25); g.lineWidth = 1;
                g.beginPath(); g.moveTo(pn.x, pn.y); g.lineTo(pSurf.x, pSurf.y); g.stroke();
                g.setLineDash([]);
              }
            }
            g.fillStyle = this.depthColor(mark.y, 0.96);
            g.beginPath(); g.arc(pn.x, pn.y, n.type === 'hall' ? 4.2 : 3, 0, 7); g.fill();
            if (n.name) {
              g.textAlign = 'center';
              g.fillStyle = '#e7f8fb';
              g.font = (n.type === 'hall' || n.type === 'abyss' || n.earthHall || n.mouth ? 'bold 13px ' : '12px ') + '"Microsoft YaHei",sans-serif';
              g.fillText(n.name + ' ' + Math.round(mark.y) + 'm', pn.x, pn.y - 10);
            }
          },
        });
      }
    }

    // 2g) 存放的侧挂瓶与荧光棒
    for (const st of game.staged) {
      const q = proj(st.pos.x, st.pos.y, st.pos.z);
      if (!q) continue;
      items.push({
        z: q.vz + 3,
        draw: () => {
          g.fillStyle = '#f0ba2c'; g.strokeStyle = '#332406'; g.lineWidth = 1.2;
          g.fillRect(q.x - 3.5, q.y - 7, 7, 14); g.strokeRect(q.x - 3.5, q.y - 7, 7, 14);
          g.textAlign = 'center'; g.fillStyle = '#ffd978'; g.font = 'bold 11px Consolas,monospace';
          g.fillText(Math.round(st.bar), q.x, q.y + 18);
        },
      });
    }
    for (const gl of game.glowsticks) {
      const q = proj(gl.pos.x, gl.pos.y, gl.pos.z);
      if (!q) continue;
      items.push({
        z: q.vz + 2.8,
        draw: () => {
          g.fillStyle = 'rgba(85,255,95,0.28)'; g.beginPath(); g.arc(q.x, q.y, 7, 0, 7); g.fill();
          g.fillStyle = '#6dff78'; g.beginPath(); g.arc(q.x, q.y, 3, 0, 7); g.fill();
        },
      });
    }

    // 2h) 玩家 3D 标记 + 水面投影垂线
    const pp = proj(p.x, p.y, p.z);
    if (pp) {
      const pSurf = proj(p.x, 0, p.z);
      const fwd = game.diver.forward(new THREE.Vector3());
      const pTip = proj(p.x + fwd.x * 9, p.y + fwd.y * 9, p.z + fwd.z * 9);
      items.push({
        z: pp.vz + 5,
        draw: () => {
          if (pSurf) {
            g.setLineDash([4, 4]); g.strokeStyle = 'rgba(255,110,98,0.52)'; g.lineWidth = 1.3;
            g.beginPath(); g.moveTo(pp.x, pp.y); g.lineTo(pSurf.x, pSurf.y); g.stroke();
            g.setLineDash([]);
            g.strokeStyle = 'rgba(255,130,118,0.6)'; g.lineWidth = 1.2;
            g.beginPath(); g.arc(pSurf.x, pSurf.y, 4.5, 0, 7); g.stroke();
          }
          g.fillStyle = 'rgba(255,92,82,0.22)';
          g.beginPath(); g.arc(pp.x, pp.y, 16, 0, 7); g.fill();
          let ang = -game.diver.yaw - m.yaw;
          if (pTip && Math.hypot(pTip.x - pp.x, pTip.y - pp.y) > 2) ang = Math.atan2(pTip.y - pp.y, pTip.x - pp.x) + Math.PI / 2;
          g.save(); g.translate(pp.x, pp.y); g.rotate(ang);
          g.fillStyle = '#ff5447'; g.strokeStyle = '#fff'; g.lineWidth = 1.5;
          g.beginPath(); g.moveTo(0, -13); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath();
          g.fill(); g.stroke();
          g.restore();
        },
      });
    }

    items.sort((a, b) => a.z - b.z);
    for (let i = 0; i < items.length; i++) items[i].draw();
    // 3) 3D 界面覆盖层：左侧深度色标 + 右上角 3D 坐标轴指南针 + 底部图例
    // 3a) 深度色标（0 ~ 145 m）
    const bx = 30, by = 82, bw = 14, bh = 270;
    const grd = g.createLinearGradient(0, by, 0, by + bh);
    grd.addColorStop(0.0, this.depthColor(0, 1));
    grd.addColorStop(24 / 145, this.depthColor(-24, 1));
    grd.addColorStop(58 / 145, this.depthColor(-58, 1));
    grd.addColorStop(96 / 145, this.depthColor(-96, 1));
    grd.addColorStop(1.0, this.depthColor(-145, 1));
    g.fillStyle = grd; g.fillRect(bx, by, bw, bh);
    g.strokeStyle = 'rgba(180,235,245,0.4)'; g.lineWidth = 1; g.strokeRect(bx, by, bw, bh);
    g.textAlign = 'left'; g.font = '11px Consolas,"Microsoft YaHei",monospace';
    for (const [d, lbl] of [[0, '0m 水面'], [24, '-24m 盐跃层'], [60, '-60m 深层'], [100, '-100m 百米禁区'], [145, '-145m 极渊']]) {
      const yy = by + (d / 145) * bh;
      g.strokeStyle = 'rgba(200,245,255,0.45)';
      g.beginPath(); g.moveTo(bx + bw, yy); g.lineTo(bx + bw + 5, yy); g.stroke();
      g.fillStyle = d === 24 ? '#7fd6ff' : d >= 100 ? '#ff8ba8' : '#9cc3cc';
      g.fillText(lbl, bx + bw + 9, yy + 4);
    }
    // 玩家当前深度指针
    const curY = by + clamp(game.diver.depth / 145, 0, 1) * bh;
    g.fillStyle = '#ff5d52';
    g.beginPath(); g.moveTo(bx - 2, curY); g.lineTo(bx - 11, curY - 5); g.lineTo(bx - 11, curY + 5); g.closePath(); g.fill();
    g.fillStyle = '#dff8ff'; g.font = 'bold 14px Consolas,"Microsoft YaHei",monospace';
    g.fillText('深度 ' + game.diver.depth.toFixed(1) + ' m  ·  3D 立体', 26, 42);
    g.fillStyle = '#7fa9b4'; g.font = '12px Consolas,monospace';
    g.fillText('仰角 ' + Math.round(m.pitch * 180 / Math.PI) + '°  ·  缩放 ' + m.zoom.toFixed(1) + 'x', 26, 62);

    // 3b) 右上角 3D 坐标轴指南针 (N / E / D)
    const ox = width - 74, oy = 74, ar = 34;
    g.fillStyle = 'rgba(6,18,26,0.72)'; g.strokeStyle = 'rgba(110,200,220,0.28)'; g.lineWidth = 1;
    g.beginPath(); g.arc(ox, oy, ar + 14, 0, 7); g.fill(); g.stroke();
    const axes = [
      { v: [0, 0, -1], lbl: 'N', col: '#ff7d6b' },
      { v: [1, 0, 0], lbl: 'E', col: '#69d9e8' },
      { v: [0, -1, 0], lbl: '深', col: '#c190ff' },
    ];
    for (const ax of axes) {
      const [dx, dy, dz] = ax.v;
      const rx = dx * cyaw - dz * syaw;
      const rz = dx * syaw + dz * cyaw;
      const vy = dy * cp - rz * sp;
      const ex2 = ox + rx * ar, ey2 = oy - vy * ar;
      g.strokeStyle = ax.col; g.lineWidth = 2;
      g.beginPath(); g.moveTo(ox, oy); g.lineTo(ex2, ey2); g.stroke();
      g.fillStyle = ax.col; g.font = 'bold 11px Consolas,"Microsoft YaHei",monospace'; g.textAlign = 'center';
      g.fillText(ax.lbl, ox + rx * (ar + 9), oy - vy * (ar + 9) + 4);
    }

    // 3c) 左下角图例
    g.textAlign = 'left'; g.font = '12px "Microsoft YaHei",sans-serif';
    g.fillStyle = 'rgba(165,215,225,0.82)';
    g.fillText('洞道按深度着色 · 虚白: 主引导绳 · 金: 自布线 · 虚红: 极限窄洞', 28, height - 26);
  },
};

// ---------- 面板 ----------
const KEY_TABLE = `<table class="keys">
<tr><td>鼠标 / 触摸板</td><td>环顾（朝哪看就往哪游）</td></tr>
<tr><td><kbd>W</kbd> <kbd>S</kbd></td><td>前进 / 后退</td></tr>
<tr><td><kbd>A</kbd> <kbd>D</kbd></td><td>侧移</td></tr>
<tr><td><kbd>空格</kbd> <kbd>C</kbd></td><td>上浮 / 下潜</td></tr>
<tr><td><kbd>Shift</kbd></td><td>用力蹬蹼 / 装备水下推进器时按住即启动推进（不按则常规游速；推进尾流会更快更广地搅起淤泥）</td></tr>
<tr><td><kbd>Q</kbd> <kbd>Z</kbd></td><td>浮力背心充气 / 放气（写实浮力模式）</td></tr>
<tr><td><kbd>F</kbd></td><td>主灯 / 水下推进器自带手电 开/关</td></tr>
<tr><td><kbd>B</kbd></td><td>切换备用灯（两支）</td></tr>
<tr><td><kbd>E</kbd></td><td>握住 / 松开引导绳 · 出水 · 取回侧挂瓶 · 搜寻遗体装备</td></tr>
<tr><td><kbd>R</kbd></td><td>线轴：开始 / 停止布线</td></tr>
<tr><td><kbd>G</kbd></td><td>丢下荧光棒（标记位置）</td></tr>
<tr><td><kbd>X</kbd></td><td>换气：当前气体不适合所在深度时，直接换到身上适合的气瓶；否则按顺序换下一个</td></tr>
<tr><td><kbd>1</kbd>–<kbd>6</kbd></td><td>直接选第几个气瓶（1 = 主背瓶）</td></tr>
<tr><td><kbd>K</kbd></td><td>把侧挂瓶系在附近的引导绳上。携带多个瓶时先选要挂的瓶，下次按 E 取回。</td></tr>
<tr><td><kbd>N</kbd></td><td>更换通用电池（手电与水下推进器共用，没备用电池时也可在两者间互换）</td></tr>
<tr><td><kbd>U</kbd></td><td>水下推进器 展开 / 收起（携带时生效；推进时不增加耗气）</td></tr>
<tr><td>按住 <kbd>V</kbd></td><td>停下来控制呼吸，平复心率</td></tr>
<tr><td><kbd>T</kbd></td><td>减压停留（屏幕中下方会出现减压卡）：休闲 / 正常按一下，几秒钟内快进完这一站；完全拟真按住时间加快 5 倍</td></tr>
<tr><td><kbd>M</kbd></td><td>潜水板草图（支持一键切换 2D 平面 / 3D 立体地形图，拖动平移/旋转与滚轮缩放；休闲模式可点击设导航目的地；完全拟真水下不能看）</td></tr>
<tr><td><kbd>Tab</kbd></td><td>打开 / 关闭格子背包（可拖动装备整理或使用）</td></tr>
<tr><td><kbd>H</kbd></td><td>显示 / 隐藏本次下潜的 HUD</td></tr>
<tr><td><kbd>Esc</kbd></td><td>暂停</td></tr>
</table>`;
const TOUCH_TABLE = `<table>
<tr><td>左下摇杆</td><td>游动（在屏幕左下任意位置按下即出现）</td></tr>
<tr><td>右半屏拖动</td><td>环顾（朝哪看就往哪游）</td></tr>
<tr><td>上浮 / 下潜</td><td>按住</td></tr>
<tr><td>冲刺 / 推进</td><td>按住：用力蹬蹼；双手持水下推进器时按住启动推进（不按则常规游速）</td></tr>
<tr><td>交互</td><td>握住 / 松开引导绳 · 出水 · 取瓶 · 搜寻遗体（按钮发亮时可用）</td></tr>
<tr><td>充气 / 放气</td><td>按住：浮力背心（写实浮力模式）</td></tr>
<tr><td>稳呼吸</td><td>按住：停下来控制呼吸，平复心率</td></tr>
<tr><td>⏩</td><td>减压卡（到达减压站时出现在屏幕中下方）：休闲 / 正常点一下卡片，几秒钟内快进完这一站；完全拟真按住卡片时间加快 5 倍</td></tr>
<tr><td>顶部按钮</td><td>主灯/推进器灯 · 备用灯 · 线轴布线 · 荧光棒 · 换气（切换气瓶）· 系瓶（把侧挂瓶系在引导绳上留给下一潜）· 通用电池（主灯与推进器通用）· 推进器 · 潜水板草图 · 格子背包 · 暂停</td></tr>
</table>
<p class="note">建议横屏、全屏游玩。画面卡顿时在设置里把画质调到"低"。</p>`;
function helpHTML() { return `
<h2>操作与潜水知识</h2>
${IS_TOUCH ? TOUCH_TABLE : KEY_TABLE}
<h3>难度（当前：${DIFF().name}）</h3>
三档用同一个洞穴、同一套物理与生理，耗气也完全一样，只区分水下能拿到多少信息与辅助：<br>
<b>休闲</b>：水下随时看草图（只显示到过的地方），可以在草图上点选目的地或「最近出口」，沿你游过的路线导航，屏幕上有箭头一路指引。<br>
<b>正常</b>：水下随时看草图，没有导航。<br>
<b>完全拟真</b>：水下不能看地图，只有回到岸上才能看；握绳时只有手滑过绳上的线箭头才知道出口方向；地名和新发现照常播报，其余只留潜水电脑会报的警；浮力固定写实；减压要按住 ${K('T')} 慢慢等。<br>
难度在新建存档时选定，之后不能更改（每个存档单独记录；「重随新图」等于从头建档，可以重选）。
<h3>气体</h3>
默认携带主背瓶（2×12 L，${START_BAR} bar），不占背包格。越深，每口气消耗的气体越多（10 m 是水面的 2 倍，30 m 是 4 倍）。用力游、紧张、心率高都会加快呼吸。
压力表上绿色弧段是从满瓶到"三分之一原则"返程压力的安全余量（用掉三分之一就该掉头），黄色为返程与储备段，红色为警戒低气压。气体耗尽后只能屏住呼吸约 30 秒。
<h3>气瓶与深度</h3>
<b>普通空气</b>（主背瓶和空气侧挂瓶）适用 ${GASES.air.range}；<b>标准三混</b>（${GASES.tx.mix}）适用 ${GASES.tx.range}；<b>深潜三混</b>（${GASES.deep.mix}）适用 ${GASES.deep.range}。
三混气里掺了氦，深水中的氮醉和碳醉轻得多。每个气瓶有两个独立的属性：余量（bar）和适用深度。余量再足，气体不适合所在深度也会出问题：
比适用深度深，氮醉、碳醉加重得更快；比适用深度浅，三混气里的氧气不够用，会慢慢缺氧（没有任何气饿感），持续下去会昏迷。
潜水电脑顶部显示正在吸的气体，不适合时会闪烁。按 ${K('X')} 换气，或在背包里把气瓶拖到"当前呼吸"槽。
<h3>水压与减压</h3>
身体组织会随深度和时间吸收氮气（Bühlmann ZH-L16C 模型，GF 40/85）。电脑显示"免减压时间"；超过后会出现"减压停留"：
必须在指定深度停留足够时间才能继续上浮。越过减压天花板、上升过快（超过约 12 m/分）、或带着减压义务出水，都会累积减压病。<br>
持续快速上升（超过约 12 m/分）时，耳朵和鼻窦里的气体来不及排出：先是耳朵咯吱作响、耳鸣、声音发闷，再快就会<b>眩晕</b> —— 天旋地转、视线往一边转、游不直。越靠近水面越容易出现。
停止上浮、往下沉一两米或按住 ${K('V')} 稳呼吸就会慢慢缓过来；它本身不致命，但在洞里晕头转向很危险。用真实浮力时，上升中背心里的气会膨胀，记得按 ${K('Z')} 放气。
<h3>氮醉、碳醉与百米深渊禁区</h3>
呼吸空气时，30 m 以下开始出现氮醉：视野摇晃、反应迟钝；越深症状越剧烈 —— 60 m 以下出现明显的视野扭曲、视野收窄、复视重影、耳鸣与失焦模糊；进入 100 m 以上的极渊禁区后，甚至会产生强烈幻觉（余光暗影、幻影潜水员、虚幻浮光与耳鸣低语），且仪表读数也会出现短暂幻视。<br>
深水区气体密度极高，用力蹬蹼、恐慌或在窄洞挣扎会导致二氧化碳滞留（<b>碳醉</b>）：太阳穴搏动式发暗发红、强烈视野收窄、耳鸣、剧烈心跳与窒息感，并会成倍加重氮醉；重度碳醉持续过久会导致昏迷。停下来按住 ${K('V')} 控制呼吸、用推进器匀速航行，或尽快上浮都能有效排出 CO₂。<br>
此外，超过 56 m 后氧分压（PO₂）超标会迅速累积中枢神经氧中毒（CNS%），满 100% 会抽搐溺亡。
<h3>浮力</h3>
潜水服会被水压压缩，越深越往下沉；上升时浮力背心里的气体膨胀，会越浮越快。用 ${K('Q')}/${K('Z')} 保持中性浮力。设置里可改为简化浮力。
<h3>淤泥与引导绳</h3>
洞底是细软的淤泥，蹬蹼或碰壁都会扬起泥云，能见度可能瞬间变成零，灯光打上去只剩一片白。这时按 ${K('E')} 抓住引导绳，靠绳上箭头摸回出口方向。
永久引导绳连接着所有天坑，箭头指向最近的出口。离开主线探索时，务必用线轴（${K('R')}）布下自己的线。
<h3>极限窄洞与 140 米地心厅</h3>
有些洞宽度只有一米出头，刚好塞得下一个人（草图上标红）。在里面蹬不开蹼，只能慢慢挪；身体一路蹭起淤泥，呼出的气泡还会把洞顶的沉积物震落。
往前硬挤时气瓶可能卡在岩缝里 —— 别慌，往后退一点（${K('S')}），或按住 ${K('V')} 冷静下来慢慢扭出来。身上挂的侧挂瓶越多越容易卡住。
百米深渊之下还有"无底竖井"直插 -128 m，井底的"针眼"窄缝通往 <b>-143 m 地心厅</b>。
<h3>背包、侧挂瓶与存放气瓶</h3>
背包采用 ${PACK_W}×${PACK_H}（共 ${PACK_CAP} 格）方格。侧挂气瓶竖放占 1×2 格（最多 ${STAGE_MAX} 个，可混带不同气体），水下推进器与 CCR 面罩各占 2×2 格，通用电池、线轴和荧光棒各占一格。水下推进器双手持握，按住 ${IS_TOUCH ? '「推进」' : '<kbd>Shift</kbd>'} 即可高速推进（极窄洞内自动收起）；推进器与主灯共用通用电池。出水休整、主菜单或潜水中都可以打开背包整理装备。<br>
CCR 循环式呼吸面罩随装备入水自动启用，呼吸耗气约为开放式呼吸的 ${Math.round(CCR_GAS_FACTOR * 100)}%。心率超过 ${CCR_CO2_HEART_START} bpm 时开始额外滞留 CO₂，心率越高，碳醉越容易加重。停下来按住 ${K('V')} 稳呼吸可缓解，也可在背包的「当前呼吸」区切回开放式呼吸，解除额外负担。循环模式沿用当前气瓶，深潜仍须按深度换气。<br>
潜水中按 ${K('X')}（或点击装备图上的气瓶）即可在主背瓶和侧挂瓶之间换气。按 ${K('K')}（或拖到引导绳挂点）可以把侧挂瓶系在附近的引导绳上留在洞里 —— 它会一直在那里（存档保留），下一潜游到那里按 ${K('E')} 取下，接着往更远处探索。这就是洞潜里的"分段布气"。
<h3>时间</h3>
生理时间压缩为 6 倍：现实 10 分钟 ≈ 潜水 1 小时。所有天坑都可以出水（在水面按 ${K('E')}），出水后补充气瓶、电池与线轴，再从任意已发现的天坑下潜。`; }

function creditsHTML() {
  const t = MUSIC_TRACKS;
  const st = audio.musicSys ? audio.musicSys.status : (SETTINGS.musicSource === 'synth' ? '程序合成' : (Object.keys(MUSIC_BUF).length === 3 ? '内置曲目' : '程序合成（内置曲目解码失败）'));
  return `<h2>音乐与署名</h2>
  <p>当前音乐来源：<b>${st}</b></p>
  <p>音乐：${t.author}<br><span class="note">${t.album}</span></p>
  <table>
  ${[['平静', t.calm], ['紧张', t.tense], ['死亡', t.death], ['自由观察', t.free]].map(([n, x]) => `<tr><td>${n}</td><td>"${x.title}" ${x.range}<br><span class="note">${x.note}</span></td></tr>`).join('')}
  </table>
  <p class="note">音乐版权归原作者及版权方所有，仅供个人使用。各段已统一响度，平静 / 紧张 / 自由观察做成无缝循环，死亡段只播一次；压缩（MP3 96 kbps）后内嵌在本游戏文件中，离线也能播放。设置里可改为程序合成音乐。<br>
  其余所有音效、音乐（合成版）、纹理与洞穴地形均由程序实时生成。渲染引擎：three.js r160（MIT 许可，Copyright 2010-2023 Three.js Authors），已内嵌，整个游戏无需联网。</p>`;
}

function settingsHTML() {
  const s = SETTINGS;
  const opt = (v, cur, label) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;
  return `<h2>设置</h2>
  <div class="row"><span>画质</span><select id="setQ">${opt('low', s.quality, '低（更流畅）')}${opt('medium', s.quality, '中')}${opt('high', s.quality, '高（体积光/阴影/抗锯齿）')}</select></div>
  <div class="row"><span>帧率上限</span><select id="setFps">${opt('auto', s.fps, MOBILE_RENDER ? '自动（30 帧）' : '自动（跟随屏幕）')}${opt('30', s.fps, '30 帧（省电）')}${opt('60', s.fps, '60 帧（流畅）')}</select></div>
  <div class="row"><span>视野 FOV</span><input type="range" id="setFov" min="60" max="95" step="1" value="${s.fov}"></div>
  <div class="row"><span>操作方式</span><select id="setCtl">${opt('auto', s.controls, '自动识别')}${opt('touch', s.controls, '触屏按钮')}${opt('kbm', s.controls, '键盘 + 鼠标 / 触摸板')}</select></div>
  <div class="row"><span>视角灵敏度</span><input type="range" id="setSens" min="0.3" max="2.5" step="0.05" value="${s.sens}"></div>
  ${IS_TOUCH ? '' : `<label class="row"><span>触摸板平滑</span><input type="checkbox" id="setLookSmoothing" ${s.lookSmoothing ? 'checked' : ''}></label>`}
  <div class="row"><span>反转 Y 轴</span><input type="checkbox" id="setInv" ${s.invertY ? 'checked' : ''}></div>
  <div class="row"><span>主音量</span><input type="range" id="setMaster" min="0" max="1" step="0.01" value="${s.master}"></div>
  <div class="row"><span>音乐音量</span><input type="range" id="setMusic" min="0" max="1" step="0.01" value="${s.music}"></div>
  <div class="row"><span>音效音量</span><input type="range" id="setSfx" min="0" max="1" step="0.01" value="${s.sfx}"></div>
  <div class="row"><span>音乐来源</span><select id="setMusicSrc">${opt('file', s.musicSource, '内置曲目')}${opt('synth', s.musicSource, '程序合成')}</select></div>
  ${DIFF().lockBuoy
    ? `<div class="row"><span>浮力</span><span class="note">完全拟真：固定写实（随水压变化，需 ${K('Q')}/${K('Z')} 调整）</span></div>`
    : `<div class="row"><span>浮力</span><select id="setBuoy">${opt('real', s.buoyancy, '写实（随水压变化，需 ' + K('Q') + '/' + K('Z') + ' 调整）')}${opt('easy', s.buoyancy, '简化（自动中性浮力）')}</select></div>`}
  <div class="row"><span>难度（当前存档）</span><span class="note">${DIFF().name} —— 建档时选定，不能更改</span></div>
  ${hasAllAchievements(game.achievements) ? `<div class="row"><span>自由观察模式：穿墙（无碰撞，${IS_TOUCH ? '「穿墙」按钮' : 'N'}）</span><input type="checkbox" id="setNoclip" ${s.observeNoclip ? 'checked' : ''}></div>
  <div class="row"><span>自由观察模式：全局照明（整个洞穴均匀照亮，${IS_TOUCH ? '「照明」按钮' : 'L'}）</span><input type="checkbox" id="setFlood" ${s.observeFlood ? 'checked' : ''}></div>` : ''}
  <p class="note">画质的修改在刷新后完全生效；操作方式的修改需要刷新页面。</p>
  <button class="sm" id="setClose">返回</button>`;
}

function openPanel(html, onClose) {
  $('panelCard').innerHTML = html;
  $('panel').classList.remove('hidden');
  const close = () => { $('panel').classList.add('hidden'); if (onClose) onClose(); };
  const btn = document.createElement('button'); btn.className = 'sm'; btn.textContent = '返回'; btn.style.marginTop = '18px';
  if (!$('setClose')) { btn.onclick = close; $('panelCard').appendChild(btn); }
  else $('setClose').onclick = close;
  if ($('setQ')) {
    const bind = (id, key, conv = (v) => v, after) => { $(id).onchange = $(id).oninput = (e) => { SETTINGS[key] = conv(e.target.type === 'checkbox' ? e.target.checked : e.target.value); saveSettings(); if (after) after(); }; };
    bind('setQ', 'quality', String, () => {
      resize();
      refreshQualityDefines();
      const size = Q().shadow;
      flashlight.castShadow = renderer.shadowMap.enabled = size > 0;
      if (flashlight.shadow.map && flashlight.shadow.map.width !== size) {
        flashlight.shadow.map.dispose();
        flashlight.shadow.map = null;
      }
      if (size) flashlight.shadow.mapSize.set(size, size);
      requestGameFrame();
    });
    bind('setFps', 'fps', String, resetFrameTiming);
    bind('setFov', 'fov', Number, () => { camera.fov = SETTINGS.fov; camera.updateProjectionMatrix(); requestGameFrame(); });
    bind('setSens', 'sens', Number, resetDesktopLook);
    bind('setInv', 'invertY', Boolean, resetDesktopLook);
    if ($('setLookSmoothing')) bind('setLookSmoothing', 'lookSmoothing', Boolean, resetDesktopLook);
    bind('setMaster', 'master', Number, () => audio.applyVolumes());
    bind('setMusic', 'music', Number, () => audio.applyVolumes());
    bind('setSfx', 'sfx', Number, () => audio.applyVolumes());
    bind('setMusicSrc', 'musicSource', String, () => audio.musicSys?.refreshSource());
    bind('setCtl', 'controls', String);
    if ($('setBuoy')) bind('setBuoy', 'buoyancy', String);
    if ($('setFlood')) bind('setFlood', 'observeFlood', Boolean);
    if ($('setNoclip')) bind('setNoclip', 'observeNoclip', Boolean, () => { if (game.observer) { const p = game.diver.pos; game.observer.pending = !SETTINGS.observeNoclip && WF.field(p.x, p.y, p.z) < PLAYER_R; } });
  }
}
