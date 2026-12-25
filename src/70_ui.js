// =====================================================================
//  界面：潜水电脑、压力表、指南针、状态栏、提示、地图、菜单面板
// =====================================================================
// HUD 字体与配色：数字用窄体，标签用雅黑；骨白读数、淤泥灰标签、手电黄强调
const HUDF = {
  num: '"Bahnschrift SemiCondensed","Bahnschrift","DIN Alternate","Roboto Condensed","Arial Narrow",sans-serif',
  cjk: '"Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif',
};
const HUDC = { ink: '#eef0e6', dim: '#7f938d', beam: '#f4cf7a', ok: '#86e3a6', warn: '#ffa43a', bad: '#ff5544' };
// 地图上极限窄洞的名牌。写明是宽度，免得和旁边的深度混在一起
const gapLabel = sq => `⚠ ${sq.name} 宽 ${Math.round(sq.gap * 100)} cm`;
const UI = {
  comp: $('computer').getContext('2d'),
  spg: $('spg').getContext('2d'),
  compass: $('compass').getContext('2d'),
  toastEl: $('toasts'),
  last: {},
  toast(text, cls = '', ms = 4200) {
    if (!wristMode()) this.showToast(text, cls, ms);
  },
  discovery(name, detail, kind = '新发现') {
    if (!DIFF().placeNames) return;
    // 地名、类型和深度共用一个生命周期，避免标题被单独挤走。
    this.showToast(name, 'discovery', 5500, kind, detail);
  },
  showToast(text, cls, ms, kind, detail) {
    if (game.state === 'dying' || game.state === 'dead') return;
    const stack = this.toastEl;
    const place = cls === 'discovery';
    // 手机上提示只留一行，读完就走
    if (IS_TOUCH) ms = Math.min(ms, (cls === 'bad' ? 3000 : place ? 2600 : 1400) + (text + (detail || '')).length * 55);
    // 连按同一按键时续时。重复的地名仍可能对应不同地点。
    const repeat = !place && Array.from(stack.children).find(el =>
      el.dataset.kind === cls && el.textContent === text);
    const d = repeat || document.createElement('div');
    if (repeat) {
      clearTimeout(d.expiry);
      d.classList.remove('leaving');
    } else {
      d.dataset.kind = cls;
      d.className = 'toast ' + cls;
      if (place) {
        stack.querySelector('.discovery')?.remove();
        const label = document.createElement('small'), title = document.createElement('strong');
        label.textContent = kind;
        title.textContent = text;
        d.append(label, title);
      } else if (cls === 'warn' || cls === 'bad') {
        d.append($('alertIcon').content.cloneNode(true));
      }
      if (!place || detail) {
        const line = document.createElement('span');
        line.textContent = place ? detail : text;
        d.append(line);
      }
      stack.appendChild(d);
      // 先移除普通回执，危急信息不会被连续操作冲掉。
      const limit = innerHeight < 600 ? 2 : 3;
      while (IS_TOUCH ? stack.querySelectorAll('.toast:not(.discovery)').length > 1 : stack.childElementCount > limit) {
        (stack.querySelector('[data-kind=""]') || stack.querySelector('.warn') ||
          stack.querySelector('.discovery') || stack.firstElementChild).remove();
      }
    }
    d.expiry = setTimeout(() => {
      d.classList.add('leaving');
      d.expiry = setTimeout(() => d.remove(), 450);
    }, ms);
  },
  setText(id, html) { if (this.last[id] !== html) { this.last[id] = html; $(id).innerHTML = html; } },
  fmtMin(m) { return m==null?'—':m >= 99 ? '99+' : Math.floor(m) + "'"; },

  // 仪表画布按设备像素比绘制（高分屏不发虚），逻辑坐标不变
  hiDPI(g, w, h, minScale = 1) {
    const k = Math.min(MOBILE_RENDER ? 1.5 : 2, Math.max(minScale, window.devicePixelRatio || 1)), cv = g.canvas;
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

  // 两种模式共用密封玻璃和坐标系，外壳只需由 CSS 合成一次。
  instrumentScreen(context, alarm = false) {
    // 面板在不同宽度下会缩放。在普通屏也对数字超采样，减轻细笔画发虚。
    const g = this.hiDPI(context, 340, 200, 2);
    g.clearRect(0, 0, 340, 200);
    const glass = g.createLinearGradient(58, -30, 170, 218);
    glass.addColorStop(0, '#13363c');
    glass.addColorStop(.45, '#072127');
    glass.addColorStop(.46, '#061d23');
    glass.addColorStop(1, '#021116');
    g.fillStyle = glass;
    g.beginPath(); g.roundRect(0, 0, 340, 200, 9); g.fill();
    g.strokeStyle = alarm ? '#ff8059' : '#68b9b485'; g.lineWidth = 1;
    g.beginPath(); g.roundRect(4.5, 4.5, 331, 191, 6); g.stroke();
    g.fillStyle = '#80d2cb38';
    g.fillRect(33, 12, 1, 176);
    g.fillRect(40, 117, 285, 1);
    g.fillStyle = alarm ? '#ff8661' : '#73e5d0';
    g.fillRect(40, 117, 34, 2);
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    return g;
  },

  drawComputer(d, blink, context = this.comp) {
    const W = 340, viol = d.violation > .4;
    const g = this.instrumentScreen(context, blink && (d.gasBad || viol || d.ascRate > 12));
    const C = '#f5fff3', DIM = '#abd0cd', WARN = '#ffb356', BAD = '#ff685e', N = HUDF.num, J = HUDF.cjk;
    // 升速柱：五个阈值不变，未亮段保留标尺。
    for (let i = 0; i < 5; i++) {
      const on = d.ascRate > 2 + i * 3.2;
      const color = i >= 3 ? BAD : i >= 2 ? WARN : '#76efd9';
      const y = 141 - i * 26;
      g.fillStyle = on ? color : '#305056';
      for (let j = 0; j < 3; j++) g.fillRect(13, y+j*8, 10, 6);
      g.fillStyle = color; g.fillRect(25, y, 3, 2);
    }
    g.strokeStyle = DIM; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(14,26); g.lineTo(19,20); g.lineTo(24,26); g.stroke();
    g.fillStyle = DIM; g.font = '11px ' + J; g.textAlign = 'center'; g.fillText('升速', 19, 183);
    g.fillStyle = '#80d2cb38'; g.fillRect(191, 13, 1, 97); g.fillRect(265, 14, 1, 46);
    g.fillStyle = DIM; g.font = '600 13px ' + J;
    g.textAlign = 'left'; g.fillText('深度', 42, 27);
    g.textAlign = 'center'; g.fillText('时刻', 228, 27);
    g.textAlign = 'right'; g.fillText('已潜时长', W - 16, 27);
    // 当前气体（不适合所在深度时闪烁警示）
    if (d.gas) {
      const bad = d.gasBad, col = bad ? (blink ? BAD : WARN) : d.gas.color;
      const label = (bad ? '⚠ ' : '') + (d.ccrOn ? 'CCR · ' : '') + d.gas.mix;
      g.font = '600 12px ' + N;
      const tw = Math.min(111, g.measureText(label).width + 25), px = 185 - tw;
      this.pill(g, px, 13, tw, 19, bad ? 'rgba(255,85,68,0.16)' : 'rgba(236,230,210,0.06)', col);
      g.fillStyle = col; g.beginPath(); g.arc(px + 10, 22.5, 3, 0, 7); g.fill();
      g.textAlign = 'left'; g.fillText(label, px + 18, 27, tw - 27);
    }
    // 深度
    const depthStr = d.depth.toFixed(1);
    g.textAlign = 'left'; g.fillStyle = C; g.font = '600 58px ' + N;
    const dw = Math.min(132, g.measureText(depthStr).width);
    g.fillText(depthStr, 37, 85, 132);
    g.fillStyle = DIM; g.font = '20px ' + N; g.fillText('m', 42 + dw, 85);
    g.font = '12px ' + J; g.fillText('最大 ' + d.maxDepth.toFixed(1) + ' m', 40, 105, 80);
    if (d.ascRate > 12) { g.fillStyle = blink ? BAD : WARN; g.font = '600 12px ' + J; g.fillText('上升过快', 126, 105); }
    else if (d.depth > 95 && d.ascRate < -2) {   // 深处显示下降速度：太快会引发高压神经综合征
      const fast = d.ascRate < -14;
      g.fillStyle = fast ? (blink ? BAD : WARN) : DIM; g.font = (fast ? '600 ' : '') + '12px ' + N;
      g.fillText('↓ ' + Math.round(-d.ascRate) + ' m/min', 125, 105, 60);
    }
    // 右侧：时间、温度与醒目心率胶囊、PO2 与 CNS
    g.textAlign = 'center'; g.fillStyle = '#7de3ea'; g.font = '600 23px ' + N;
    g.fillText(clockHHMM(d.clockMinutes), 228, 58, 63);
    g.textAlign = 'right'; g.fillStyle = C; g.font = '600 30px ' + N;
    g.fillText(Math.floor(d.diveTime / 60) + '′', W - 16, 61, 54);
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
    g.fillText(d.temp.toFixed(1) + '°C', hrX - 8, 84, 55);
    const cnsStr = 'CNS ' + Math.round(d.cns) + '%';
    g.font = '13px ' + N;
    g.fillStyle = d.cns > 70 ? (blink ? BAD : WARN) : DIM;
    g.fillText(cnsStr, W - 16, 107);
    const cw = g.measureText(cnsStr).width + 12;
    g.fillStyle = d.po2 < .16 || d.po2 > 1.6 ? (blink ? BAD : WARN) : d.po2 > 1.4 ? WARN : DIM;
    g.fillText('PO₂ ' + d.po2.toFixed(2), W - 16 - cw, 107, 128 - cw);
    // 极深氮醉时的轻微读数重影幻视
    const narcLv = d.narc || 0;
    if (narcLv > 0.95 && blink) {
      g.save();
      g.textAlign = 'left';
      g.globalAlpha = clamp((narcLv - 0.95) * 0.42, 0, 0.32);
      g.fillStyle = '#c89bff'; g.font = '600 58px ' + N;
      const jitter = Math.sin(performance.now() * 0.008) * 3.5;
      g.fillText((d.depth + jitter * 0.6).toFixed(1), 37 + jitter, 85 - jitter * 0.5, 132);
      g.restore();
    }
    // 氮醉 / 碳醉（出现症状时显示）
    const co2Pct = Math.round((d.co2 || 0) * 100);
    let tag = '';
    if (narcLv >= 0.2) tag += '氮醉 ' + Math.min(99, Math.round(narcLv * 62)) + '%';
    if (co2Pct >= 18) tag += (tag ? '   ' : '') + 'CO₂ ' + co2Pct + '%';
    const hpnsPct = Math.round(Math.min(0.99, d.hpns || 0) * 100);
    if (hpnsPct >= 15) tag += (tag ? '   ' : '') + 'HPNS ' + hpnsPct + '%';
    if (tag) {
      const col = (co2Pct >= 65 || narcLv >= 1.05 || hpnsPct >= 65) ? (blink ? BAD : WARN) : WARN;
      g.font = '600 11px ' + J;
      // 多种症状同时出现时，让出左侧的越界警报位置。
      const tw = Math.min(viol ? 149 : 206, g.measureText(tag).width + 14);
      this.pill(g, W - 16 - tw, 126, tw, 19, 'rgba(255,164,58,0.12)', col);
      g.fillStyle = col; g.textAlign = 'right'; g.fillText(tag, W - 23, 140, tw - 14);
    }
    g.textAlign = 'left';
    if (d.ceil > 0.05 || d.plan.firstStop > 0) {
      g.fillStyle = viol ? (blink ? BAD : '#ff967e') : WARN;
      g.font = '600 13px ' + J;
      g.fillText(viol ? '越过减压天花板，下潜！' : '减压停留', 40, 140, 130);
      const st = (d.plan.firstStop || Math.ceil(d.ceil / 3) * 3) + 'm';
      const minutes = d.plan.pending||(d.plan.invalid&&!d.plan.short)?'—':Math.max(1, Math.ceil(d.plan.firstTime)) + '′';
      g.fillStyle = viol ? BAD : WARN; g.font = '600 34px ' + N;
      g.fillText(st+'  '+minutes, 40, 181, 173);
      g.font = '13px ' + J; g.fillStyle = DIM; g.textAlign = 'right';
      g.fillText('天花板 ' + d.ceil.toFixed(1) + ' m', W - 16, 162, 105);
      g.fillText(d.plan.short?d.plan.short+'不够':d.plan.invalid?'预测不可用':d.plan.pending?'预测计算中':'出水需 ' + (d.plan.truncated ? '≥' : '') + Math.ceil(d.plan.tts) + '′', W - 16, 182, 105);
    } else {
      g.fillStyle = DIM; g.font = '600 13px ' + J; g.fillText(d.ndl==null?(d.ndlPending?'免减压 · 计算中':'免减压 · 不可用'):'免减压时间', 40, 140);
      const ndlColor = d.ndl < 5 ? WARN : '#79efd1';
      g.fillStyle = ndlColor; g.font = '600 38px ' + N;
      g.fillText(casualDive()?'∞':this.fmtMin(d.ndl), 40, 182, 69);
      // 与 99+ 读数同一量程的余量指示。
      for (let i=0; i<10; i++) {
        g.fillStyle = d.ndl > i*10 ? ndlColor : '#234044';
        g.fillRect(116+i*7, 169-i, 5, 10+i);
      }
      g.font = '13px ' + J; g.textAlign = 'right';
      const stop = !casualDive() && d.depth > 2 && d.depth < 7 && d.maxDepth > 10;
      g.fillStyle = stop ? HUDC.beam : DIM;
      if (stop) g.fillText('建议安全停留 5 m', W - 16, 161, 130);
      else if (d.gas) g.fillText('适用深度  ' + d.gas.range, W - 16, 161, 130);
      g.fillStyle = DIM;
      const rho=densityAt(d.gas,d.depth);
      g.fillStyle=rho>6.2?BAD:rho>5.2?WARN:DIM;
      g.fillText(densityLabel(d.gas,d.depth)+'   GF 40/85', W - 16, 181, 130);
    }
    g.textAlign = 'left';
  },

  // 自由观察模式的观察仪：深度 / 离底离顶（高度）/ 航向与俯仰 / 速度 / 碰撞开关
  drawObserver(o, blink, context = this.comp) {
    const W = 340, g = this.instrumentScreen(context);
    const { ink: C, warn: WARN, beam: BEAM, ok: OK } = HUDC, DIM = '#abd0cd', N = HUDF.num, J = HUDF.cjk;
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
    g.fillStyle = C; g.font = '600 58px ' + N; g.fillText(depthStr, 37, 85, 132);
    const dw = Math.min(132, g.measureText(depthStr).width);
    g.fillStyle = DIM; g.font = '20px ' + N; g.fillText('m', 42 + dw, 85);
    g.font = '12px ' + J;
    if (o.inRock) { g.fillStyle = blink ? WARN : '#c98a3a'; g.font = '600 12px ' + J; g.fillText('岩层内', 40, 105); }
    else g.fillText('海面以下' + (o.where ? ' · ' + o.where : ''), 40, 105, 144);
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
    g.fillText(o.home > 2 ? '回起点 ' + Math.round(o.home) + ' m · ' + String(Math.round(o.homeHeading) % 360).padStart(3, '0') + '°' : '在起点', W - 16, 107, 133);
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
    if (d.loop) {
      const l=d.loop, mint='#90e7c6', gold='#f2c474', red='#ff8371';
      const line=(txt,y,size,color='#deefec')=>{
        g.fillStyle=color; g.font='600 '+size+'px '+J; g.fillText(txt,cx,y,133);
      };
      g.textAlign='center'; g.textBaseline='middle';
      const po2=d.po2, target=(l.sp===CCR.AUTO?'自动 ':'')+CCR.target(l).toFixed(2);
      line('CCR   SP '+target,30,12,'#85dcff');
      line('PO₂ '+po2.toFixed(2),51,22,po2<.16 || po2>1.6?red:po2>1.4?gold:mint);
      line(d.alarm || (l.flushLeft?'冲洗 · 补氧中':'稀释 '+CCR.diluent(l).label),71,12,d.alarm?red:l.flushLeft?gold:'#c2dbdf');
      for (const [i,name,value,max] of [[0,l.offO2?'外接氧':'氧气',CCR.oxygenBar(l),l.offO2?STAGE_BAR:CCR.pressure],
        [1,l.offDil?'外接稀释':'稀释',CCR.diluentBar(l),l.offDil?STAGE_BAR:CCR.pressure]]) {
        const y=90+i*23, col=value<15?red:value<50?gold:i?'#85dcff':mint;
        g.fillStyle=col; g.font='600 13px '+J;
        g.textAlign='left'; g.fillText(name,36,y);
        g.textAlign='right'; g.fillText(Math.round(value)+' bar',154,y);
        g.fillStyle='#244346'; g.fillRect(36,y+9,118,3);
        g.fillStyle=col; g.fillRect(36,y+9,118*clamp(value/max,0,1),3);
      }
      g.textAlign='center';
      line('吸收罐 '+CCR.scrubText(l),137,12,l.scrub<=27?red:l.scrub<=54?gold:'#deefec');
      line(d.bailout?'OC '+Math.floor(d.bailoutL)+' L'+(d.bailoutShared?' (含共用)':''):'无合适应急瓶',154,11,d.bailout?mint:gold);
      return;
    }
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
    // 手机上不画底板，刻度直接浮在画面里，每一笔垫一道暗边，亮水里也看得清
    const bare = IS_TOUCH;
    const grd = g.createLinearGradient(0, 0, W, 0);
    grd.addColorStop(0, 'rgba(4,11,13,0)'); grd.addColorStop(0.22, 'rgba(4,11,13,0.5)'); grd.addColorStop(0.78, 'rgba(4,11,13,0.5)'); grd.addColorStop(1, 'rgba(4,11,13,0)');
    if (!bare) { g.fillStyle = grd; g.fillRect(0, 2, W, 28); }
    const word = (t, x, y, a) => {
      if (bare) { g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = `rgba(4,14,18,${a * .6})`; g.strokeText(t, x, y); g.lineWidth = 1; }
      g.fillText(t, x, y);
    };
    const pxPerDeg = 3.2, LBL = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineWidth = 1;
    for (let a = Math.ceil((heading - 88) / 5) * 5; a <= heading + 88; a += 5) {
      const x = W / 2 + (a - heading) * pxPerDeg;
      const aa = ((a % 360) + 360) % 360;
      const fade = clamp(1 - Math.pow(Math.abs(x - W / 2) / (W / 2), 2), 0, 1);
      const major = aa % 15 === 0;
      if (bare) {
        g.lineWidth = 3; g.strokeStyle = `rgba(4,14,18,${fade * (major ? .42 : .26)})`;
        g.beginPath(); g.moveTo(x + 0.5, 30); g.lineTo(x + 0.5, major ? 20 : 24); g.stroke(); g.lineWidth = 1;
      }
      g.strokeStyle = `rgba(236,230,210,${fade * (major ? (bare ? 1 : 0.8) : (bare ? .6 : 0.38))})`;
      g.beginPath(); g.moveTo(x + 0.5, 29); g.lineTo(x + 0.5, major ? 21 : 25); g.stroke();
      if (aa % 45 === 0) {
        const card = aa % 90 === 0;
        g.fillStyle = aa === 0 ? `rgba(255,106,77,${fade})` : `rgba(244,239,223,${fade * (card ? 1 : 0.66)})`;
        g.font = (card ? '600 14px ' : '12px ') + N; word(LBL[aa], x, 17, fade);
      }
    }
    // 航向标与读数
    g.fillStyle = HUDC.beam;
    g.beginPath(); g.moveTo(W / 2, 24); g.lineTo(W / 2 - 5, 31); g.lineTo(W / 2 + 5, 31); g.closePath(); g.fill();
    if (!bare) {
      g.fillStyle = 'rgba(4,11,13,0.72)'; g.beginPath(); g.roundRect(W / 2 - 23, 32, 46, 15, 4); g.fill();
      g.strokeStyle = 'rgba(244,207,122,0.55)'; g.stroke();
    }
    g.fillStyle = '#f4efdf'; g.font = '600 13px ' + N;
    word(String(Math.round(heading) % 360).padStart(3, '0') + '°', W / 2, 44, 1);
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

  showPlayers:true, showLabels:true,
  syncPlayerButtons() {
    for (const id of ['btnMapLabels','btnHoloLabels','btnPlanLabels']) {
      const b=$(id);
      if (!b) continue;
      b.onclick=toggleMapLabels;
      b.classList.toggle('active',this.showLabels);
      b.setAttribute('aria-pressed',String(this.showLabels));
      b.title='显示或隐藏告示牌上的字，牌子的位置会保留';
      b.textContent=this.showLabels?'告示牌 · 开':'告示牌 · 关';
    }
    for (const id of ['btnMapPlayers','btnHoloPlayers','btnPlanPlayers']) {
      const b=$(id);
      if (!b) continue;
      b.onclick=togglePlayerMarkers;
      b.classList.toggle('hidden',!game.coop?.trip.markers);
      b.title='显示或隐藏玩家的名字和位置';
      b.classList.toggle('active',this.showPlayers);
      b.setAttribute('aria-pressed',String(this.showPlayers));
      b.textContent=this.showPlayers?'玩家 · 开':'玩家 · 关';
    }
  },
  *mapPlayers(team) {
    const time=performance.now();
    if (!this.showPlayers) return;
    if (team.trip.shared) {
      // 地图快照只用作投影。附近的玩家优先显示更新鲜的实时坐标。
      for (const [slot,m] of team.room.members.entries()) {
        if (m.id===team.room.me) continue;
        const live=team.peers.get(m.id), sample=team.chart.get(m.id);
        const near=live && time-live.at<500;
        if (near ? live.bye || !RemoteDivers.visibleState(live.state) : !sample || time-sample.at>2300) continue;
        yield [m.id,near?live.p:sample.p,slot];
      }
    } else for (const [id,p] of team.peers) {
      if (id!==team.room.me && !p.bye && time-p.at<2000 && RemoteDivers.visibleState(p.state)) yield [id,p.p,p.slot];
    }
  },
  // 地图上的附加标记：搜寻范围、告示牌，最上层是队友。
  drawMarks(g,project,width,height,label=true) {
    if (game.coop?.trip.shared) Rescue.draw(g,project,width,height);
    Signs.draw(g,project,width,height,label && this.showLabels);
    this.drawTeammates(g,project,width,height);
  },
  drawTeammates(g,project,width,height) {
    const team=game.coop;
    if (!team?.trip.markers || !team.started || team.reconnecting || team.detached) return;
    const labels=[];
    g.save();
    g.setLineDash([]); g.globalAlpha=1; g.globalCompositeOperation='source-over';
    g.font='600 13px "Microsoft YaHei",sans-serif'; g.textAlign='center'; g.textBaseline='middle';
    for (const [id,pos,slot] of this.mapPlayers(team)) {
      const q=project(...pos);
      if (!q || q.x<0 || q.y<0 || q.x>width || q.y>height) continue;
      const color=['#ffb83e','#46e0cd','#ff7150','#89aaff'][slot%4]||'#fff';
      const name=team.nameOf(id), w=Math.min(142,g.measureText(name).width+14);
      const x=clamp(q.x,w/2+2,width-w/2-2);
      let y=null;
      for (const dy of [-19,19,-41,41,-63,63]) {
        const cy=q.y+dy;
        if (cy>=10 && cy<=height-10 && !labels.some(l=>Math.abs(cy-l.y)<21 && Math.abs(x-l.x)<(w+l.w)/2+2)) { y=cy; break; }
      }
      if (y===null) {
        g.fillStyle=color; g.strokeStyle='#06202b'; g.lineWidth=2;
        g.beginPath(); g.arc(q.x,q.y,4,0,Math.PI*2); g.fill(); g.stroke();
        continue;
      }
      labels.push({x,y,w});
      g.strokeStyle=color; g.lineWidth=1.5;
      g.beginPath(); g.moveTo(q.x,q.y); g.lineTo(x,y); g.stroke();
      g.fillStyle='#061d27'; g.fillRect(x-w/2,y-10,w,20);
      g.strokeRect(x-w/2,y-10,w,20);
      g.fillStyle=color; g.fillText(name,x,y,w-8);
      g.strokeStyle='#06202b'; g.lineWidth=2;
      g.beginPath(); g.arc(q.x,q.y,5,0,Math.PI*2); g.fill(); g.stroke();
    }
    g.restore();
  },
  drawMap(game) {
    // 首次收到全图位置时缩小到能容纳所有人的比例。手动拖动或缩放立即接管。
    if (this.fitPlayers && game.coop?.chart.size) {
      const p=game.diver.pos, half=$('mapCanvas').width*.42;
      const near=Rescue.spots().map(c=>({p:[c.x,c.y,c.z],d:Math.hypot(c.x-p.x,c.z-p.z)+24})).sort((a,b)=>a.d-b.d)[0];
      for (const {p:[x,y,z]} of [...game.coop.chart.values(),...near?[near]:[]]) {
        this.mapZoom=Math.min(this.mapZoom,half/Math.max(1,Math.abs(x-p.x),Math.abs(z-p.z)));
        const r=Math.hypot(x-p.x,(y-p.y)*this.map3d.zScale,z-p.z);
        this.map3d.zoom=Math.min(this.map3d.zoom,half/((1+half/960)*1.65*Math.max(1,r)));
      }
      this.fitPlayers=false;
    }
    if (this.mapMode === '3d') this.drawMap3D(game);
    else this.drawMap2D(game);
    this.drawMapSelf(game);
  },
  // 自己被拖出或放大到画面外时，在边缘画箭头指过去。点箭头就能回来。
  mapLost: null,
  drawMapSelf(game) {
    this.mapLost=null;
    const cv=$('mapCanvas'), p=game.diver.pos, S=cv.width;
    if (!this.mapProj || !cv.clientWidth) return;
    const q=this.mapProj(p.x,p.y,p.z), k=S/cv.clientWidth, pad=30*k, mid=S/2;
    if (q && q.x>=8*k && q.x<=S-8*k && q.y>=8*k && q.y<=S-8*k) return;
    // 3D 里转到镜头后方时没有投影，改为提示在下方。
    const dx=q?q.x-mid:0, dy=q?q.y-mid:1, f=(mid-pad)/Math.max(Math.abs(dx),Math.abs(dy),1e-6);
    const x=mid+dx*f, y=mid+dy*f, g=cv.getContext('2d'), a=Math.atan2(dy,dx);
    this.mapLost={x,y,r:36*k};
    g.save(); g.translate(x,y); g.scale(k,k);
    g.fillStyle='#b3261e'; g.strokeStyle='#fff5d9'; g.lineWidth=2;
    g.beginPath(); g.arc(0,0,14,0,7); g.fill(); g.stroke();
    g.save(); g.rotate(a); g.beginPath(); g.moveTo(26,0); g.lineTo(16,-7); g.lineTo(16,7); g.closePath(); g.fill(); g.stroke(); g.restore();
    g.fillStyle='#fff'; g.font='bold 13px '+HUDF.cjk; g.textAlign='center'; g.textBaseline='middle'; g.fillText('我',0,1);
    g.restore();
  },

  drawMap2D(game) {
    const cv = $('mapCanvas'), g = cv.getContext('2d'), S = cv.width;
    const p = game.diver.pos, reveal = !!game.observer;
    g.fillStyle = '#e4e1d6'; g.fillRect(0, 0, S, S);
    if (SEA) SEA.chart(g, S, p.x + this.mapPanX, p.z + this.mapPanZ, this.mapZoom);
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
    if (reveal) for (const n of game.world.nodes) if (n.shaftPts) drawSeenRibbon(n.shaftPts, .25, 1.35);

    // 轨迹（铅笔线）
    g.strokeStyle = 'rgba(40,40,44,0.55)'; g.lineWidth = 1.4; g.lineJoin = 'round';
    for (const tr of game.trails) {
      g.beginPath();
      tr.forEach((q, i) => { const x = tx(q[0]), z = tz(q[2]); i ? g.lineTo(x, z) : g.moveTo(x, z); });
      g.stroke();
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
      g.fillText(gapLabel(sq), tx(m.x) + 4, tz(m.z) - 6);
    }
    g.setLineDash([]);
    // 系在绳上的侧挂瓶
    for (const st of game.staged) {
      const x = tx(st.pos.x), z = tz(st.pos.z);
      g.fillStyle = '#d8a21c'; g.strokeStyle = '#4a3a10'; g.lineWidth = 1;
      g.fillRect(x - 3, z - 7, 6, 14); g.strokeRect(x - 3, z - 7, 6, 14);
      const gas = GASES[st.gas] || GASES.air;
      g.fillStyle = gas.color; g.fillRect(x - 2.5, z - 4, 5, 5);
      g.fillStyle = '#6a4d06'; g.font = 'bold 11px Consolas,monospace'; g.textAlign = 'center';
      g.fillText(gas.tag + Math.round(st.bar), x, z + 19);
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
    // 海图上的海域名，跟真的海图一样直接印着
    if (SEA) {
      const put = [];
      g.font = '600 15px "KaiTi","STKaiti","Microsoft YaHei",serif'; g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(238,243,238,.85)'; g.fillStyle = '#17415f';
      for (const n of SEA.names()) {
        const x = tx(n.x), z = tz(n.z), w = g.measureText(n.name).width / 2 + 5;
        if (x < -w || x > S + w || z < 0 || z > S + 16 || put.some(q => Math.abs(q[0] - x) < q[2] + w && Math.abs(q[1] - z) < 18)) continue;
        put.push([x, z, w]); g.strokeText(n.name, x, z); g.fillText(n.name, x, z);
      }
    }
    // 荧光棒
    g.fillStyle = '#3fbf3a';
    for (const gl of game.glowsticks) { g.save(); g.globalAlpha *= gl.strength; g.beginPath(); g.arc(tx(gl.pos.x), tz(gl.pos.z), 3, 0, 7); g.fill(); g.restore(); }
    this.drawMarks(g,this.mapProj,S,S,sc>2.6);
    // 玩家
    g.save(); g.translate(tx(p.x), tz(p.z)); g.rotate(-game.diver.yaw);
    g.fillStyle = '#b3261e'; g.beginPath(); g.moveTo(0, -12); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath(); g.fill();
    g.restore();
    Nav.drawMapRoute(g);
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
    if (cv.id === 'mapCanvas') this.mapProj = proj; // 保留透视比例供线段选点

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
            g.fillText(gapLabel(sq), pm.x, pm.y - 8);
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

    if (SEA) for (const n of SEA.names()) {
      const q = proj(n.x, 0, n.z); if (!q) continue;
      items.push({ z: q.vz + 3, draw: () => { g.textAlign = 'center'; g.fillStyle = `rgba(158,226,240,${.85 * (1 - q.fog * .5)})`; g.font = '600 13px "Microsoft YaHei",sans-serif'; g.fillText(n.name, q.x, q.y - 4); } });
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
          const gas = GASES[st.gas] || GASES.air;
          g.fillStyle = gas.color; g.fillRect(q.x - 3, q.y - 4, 6, 5);
          g.textAlign = 'center'; g.font = 'bold 11px Consolas,monospace';
          g.fillText(gas.tag + Math.round(st.bar), q.x, q.y + 18);
        },
      });
    }
    for (const gl of game.glowsticks) {
      const q = proj(gl.pos.x, gl.pos.y, gl.pos.z);
      if (!q) continue;
      items.push({
        z: q.vz + 2.8,
        draw: () => {
          g.save(); g.globalAlpha *= gl.strength;
          g.fillStyle = 'rgba(85,255,95,0.28)'; g.beginPath(); g.arc(q.x, q.y, 7, 0, 7); g.fill();
          g.fillStyle = '#6dff78'; g.beginPath(); g.arc(q.x, q.y, 3, 0, 7); g.fill(); g.restore();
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
    Nav.drawMapRoute(g);
    this.drawMarks(g,proj,width,height,sc>3.4);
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
    g.fillText('洞道按深度着色 · 虚白: 主引导绳 · 金: 自布线 · 虚红: 极限窄洞' + (Nav.planRoute ? ' · 虚青: 计划路线' : ''), 28, height - 26);
  },
};

// ---------- 面板 ----------

function creditsHTML() {
  const t = MUSIC_TRACKS;
  const st = audio.musicSys ? audio.musicSys.status : (SETTINGS.musicSource === 'synth' ? '程序合成' : typeof MUSIC_URLS !== 'undefined' ? '内置曲目（按需加载）' : (['menu', 'calm', 'tense', 'death'].every(k => MUSIC_BUF[k]) ? '内置曲目' : '程序合成（内置曲目解码失败）'));
  return `<section class="album"><div class="stationCode">SIDE A  /  ORIGINAL SCORE</div>
    <h2>音乐与署名</h2><div class="cassette"></div>
    <strong>${t.album}</strong><div>游戏原创配乐</div>
    <p>当前音源　·　${st}</p>
    <button id="setClose" class="sm">返回</button></section>
  <section class="liner"><div><div class="stationCode">TRACK LIST　 /　 01 — 05</div>
  <table>
  ${Object.values(t).filter(x => x.title).map((x, i) => `<tr><td>0${i + 1}</td><td>${x.title}<br><span class="note">${x.note}</span></td></tr>`).join('')}
  </table>
  <p class="note">五首配乐收录于《无光带》。除遇难曲外，其余曲目循环播放。设置里也可以切换到程序合成音乐。<br>
  洞厅发现音效：<a href="https://freesound.org/people/zazz.sound.design/sounds/754424/" target="_blank" rel="noopener">Deep Cinematic Impact 5</a> · zazz.sound.design（CC0）。<br>
  合成版音乐和洞穴地形由程序实时生成。渲染引擎：three.js r160（MIT 许可，Copyright 2010-2023 Three.js Authors），已内嵌。${SEA_EDITION ? bi('<br>帕劳的岛形与礁形资料：© OpenStreetMap 贡献者（ODbL）、Sentinel-2 cloudless（EOX）。<br>帕劳的鲸声剪自水下实录：<a href="https://www.fisheries.noaa.gov/national/science-data/sounds-ocean-mammals" target="_blank" rel="noopener">NOAA Fisheries</a>, Northeast Fisheries Science Center, Passive Acoustics Branch, 2023（美国政府作品，公有领域）。', '<br>Palau island and reef outlines: © OpenStreetMap contributors (ODbL), Sentinel-2 cloudless (EOX).<br>Whale sounds in Palau are edited from field recordings: <a href="https://www.fisheries.noaa.gov/national/science-data/sounds-ocean-mammals" target="_blank" rel="noopener">NOAA Fisheries</a>, Northeast Fisheries Science Center, Passive Acoustics Branch, 2023. No claim to original U.S. Government works.') : ''}</p></div></section>`;
}

const QUALITY_HINT = { low: '最流畅', medium: '', high: '', ultra: '阴影/抗锯齿', extreme: '原生分辨率' };
function settingsHTML() {
  const s = {...SETTINGS,...game.diveSetup};
  const opt = (v, cur, label) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;
  return `<div class="controls"><header class="stationHead"><h2>设置</h2><span class="stationCode">SYSTEM　 /　 03</span><button class="sm" id="setClose">返回</button></header>
  <div class="controlGrid"><section><h3>显示</h3>
  <div class="row"><span>画质</span><select id="setQ">${QUALITY_ORDER.map(id => opt(id, s.quality,
    QUALITY[id].label + (QUALITY_HINT[id] ? '（' + QUALITY_HINT[id] + '）' : '') + (id === HW_QUALITY.tier ? ' · 推荐' : ''))).join('')}</select></div>
  <div class="row"><span>抗锯齿</span><select id="setAA">${opt('auto', s.aa, '跟随画质（' + AA_LABEL[aaFor(s.quality)] + '）')}${opt('off', s.aa, '关闭')}${opt('fxaa', s.aa, '边缘平滑（几乎不耗性能）')}${opt('msaa', s.aa, '4× 多重采样（更清晰，耗显卡）')}</select></div>
  <div class="row"><span>帧率上限</span><select id="setFps">${opt('auto', s.fps, MOBILE_RENDER ? '自动（30 帧）' : '自动（跟随屏幕）')}${opt('30', s.fps, '30 帧（省电）')}${opt('60', s.fps, '60 帧（流畅）')}</select></div>
  <label class="row"><span>自适应画质</span><input type="checkbox" id="setAdaptive" ${s.adaptive ? 'checked' : ''}></label>
  <div class="row"><span>视野 FOV</span><input type="range" id="setFov" min="60" max="95" step="1" value="${s.fov}"></div>
  <h3>操作</h3><div class="row"><span>操作方式</span><select id="setCtl">${opt('auto', s.controls, '自动识别')}${opt('touch', s.controls, '触屏按钮')}${opt('kbm', s.controls, '键盘 + 鼠标 / 触摸板')}</select></div>
  <div class="row"><span>视角灵敏度</span><input type="range" id="setSens" min="0.3" max="2.5" step="0.05" value="${s.sens}"></div>
  ${IS_TOUCH ? `<div class="row"><span>按键大小</span><input type="range" id="setTouchScale" min="0.8" max="1.3" step="0.05" value="${s.touchScale}"></div>
  <div class="row"><span>按键不透明度</span><input type="range" id="setTouchAlpha" min="0.35" max="1" step="0.05" value="${s.touchAlpha}"></div>
  <label class="row"><span>一直显示按键名称</span><input type="checkbox" id="setTouchNames" ${s.touchNames ? 'checked' : ''}></label>
  <label class="row"><span>左右手互换</span><input type="checkbox" id="setTouchFlip" ${s.touchFlip ? 'checked' : ''}></label>
  <div class="row"><span>按键位置</span><button type="button" class="sm" id="setTouchEdit">拖动调整</button></div>` : ''}
  ${IS_TOUCH ? '' : `<label class="row"><span>触摸板平滑</span><input type="checkbox" id="setLookSmoothing" ${s.lookSmoothing ? 'checked' : ''}></label>`}
  <div class="row"><span>反转 Y 轴</span><input type="checkbox" id="setInv" ${s.invertY ? 'checked' : ''}></div>
  <label class="row"><span>游泳时用手划水</span><input type="checkbox" id="setArmStroke" ${s.armStroke ? 'checked' : ''}></label>
  ${IS_TOUCH ? '' : `<label class="row"><span>水下用滚轮调浮力（向上充气，向下放气）</span><input type="checkbox" id="setWheelBcd" ${s.wheelBcd ? 'checked' : ''}></label>`}
  ${DIFF().id === 'normal' ? `<div class="row"><span>水下自动回正（正常模式，默认关闭）</span><input type="checkbox" id="setLevel" ${s.autoLevel ? 'checked' : ''}></div>` : ''}
  </section><section><h3>音频</h3><div class="row"><span>主音量</span><input type="range" id="setMaster" min="0" max="1" step="0.01" value="${s.master}"></div>
  <div class="row"><span>音乐音量</span><input type="range" id="setMusic" min="0" max="1" step="0.01" value="${s.music}"></div>
  <div class="row"><span>音效音量</span><input type="range" id="setSfx" min="0" max="1" step="0.01" value="${s.sfx}"></div>
  <div class="row"><span>音乐来源</span><select id="setMusicSrc">${opt('file', s.musicSource, '内置曲目')}${opt('synth', s.musicSource, '程序合成')}</select></div>
  <h3>潜水</h3>${DIFF().lockBuoy
    ? `<div class="row"><span>浮力</span><span class="note">完全拟真：固定写实（随水压变化，需 ${K('inflate')} / ${K('deflate')} 调整）</span></div>`
    : `<div class="row"><span>浮力</span><select id="setBuoy">${opt('real', s.buoyancy, '写实（随水压变化，需 ' + K('inflate') + '/' + K('deflate') + ' 调整）')}${opt('easy', s.buoyancy, '简化（自动中性浮力）')}</select></div>`}
  <div class="row"><span>难度（当前存档）</span><span class="note">${DIFF().name} —— 建档时选定，不能更改</span></div>
  ${canObserve() ? `<div class="row"><span>自由观察模式：穿墙（无碰撞，${IS_TOUCH ? '「穿墙」按钮' : 'N'}）</span><input type="checkbox" id="setNoclip" ${s.observeNoclip ? 'checked' : ''}></div>
  <div class="row"><span>自由观察模式：全局照明（整个洞穴均匀照亮，${IS_TOUCH ? '「照明」按钮' : 'L'}）</span><input type="checkbox" id="setFlood" ${s.observeFlood ? 'checked' : ''}></div>` : ''}
  </section></div>${IS_TOUCH ? '' : '<h3>键位</h3>' + keymapHTML()}<p class="note">刷新页面后，画质和操作方式的修改会完全生效（洞壁与钟乳石的细分、粒子数量在载入时生成）。游戏中不会自动调低画质或分辨率。</p></div>`;
}

// ---------- 自定义键位（设置页与「操作与潜水知识」共用） ----------
function keymapHTML() {
  const groups = Object.entries(Keys.groups).map(([g, info]) => `<div class="kmGroup" style="--c:${info.color}"><h4>${info.name}</h4>${
    Keys.actions.filter(a => a.group === g).map(a => `<div class="kmRow"><span title="${a.name}">${a.short || a.name}</span>`
      + `<button type="button" class="kmKey" data-act="${a.id}">${Keys.label(a.id)}</button></div>`).join('')}</div>`).join('');
  return `<div class="keymap"><p class="note">点一个按键，再按下新的键或鼠标中/右键；按住 Shift 再按键盘键可设成组合键。已被占用的键会和原来的动作互换。
    Esc、数字 1–6、Alt + 数字、← / →、鼠标左键和侧键固定不变。不支持 Alt、Ctrl 组合，以免触发截图或浏览器快捷键。</p>
    <div class="kmGrid">${groups}</div>
    <div class="kmFoot"><span class="kmMsg" role="status"></span><button type="button" class="sm kmReset">恢复默认键位</button></div></div>`;
}
// 屏幕右上角的按键速查
function renderShortcuts() {
  const el = $('desktopShortcuts');
  if (!el) return;
  // 速查表地方小，Shift 组合写成 ⇧E，鼠标中/右键简写为中键/右键
  const k = id => K(id).replace('Shift + ', '⇧').replace('鼠标', ''), rows = [
    [['fwd', 'left', 'back', 'right'].map(k).join(' '), '移动'],
    [k('up') + ' / ' + k('down'), '上浮 / 下潜'],
    [k('boost'), '冲刺 / 推进'],
    [k('rollL') + ' / ' + k('rollR'), '左右滚转'],
    [k('interact'), '交互'],
    [k('light') + ' / ' + k('backup'), '主灯 / 备用灯'],
    [k('swap') + ' / ' + k('stage'), '换气 / 挂瓶'],
    [k('reel') + ' / ' + k('glow'), '布线 / 荧光棒'],
    [k('retrieve') + ' / ' + k('sign'), '收回 / 告示牌'],
    [k('battery') + ' / ' + k('dpv'), '换电池 / 推进器'],
    [k('pack') + ' / ' + k('map'), '背包 / 草图', 'mapKey'],
    casualDive() ? ['左键', '按住看表'] : ['左键 / ' + k('dpvGear'), '看表 / 换挡'],
    [k('inflate') + ' / ' + k('deflate'), '充气 / 放气'],
    casualDive() ? [k('calm') + ' / ' + k('homeNav'), '稳呼吸 / 返航'] : [k('calm') + ' / ' + k('deco'), '稳呼吸 / 加快减压'],
    game.coop ? ['Esc / ' + CoopChat.keyLabel, '菜单 / 聊天'] : ['Esc', '暂停'],
  ];
  el.innerHTML = rows.map(([key, t, c]) => `<div${c ? ` class="${c}"` : ''}><kbd>${key}</kbd><span>${t}</span></div>`).join('');
}
const KeymapEditor = (() => {
  let cap = null;   // 正在等待新按键：{ btn, id, shiftOnly }
  // 「操作与潜水知识」里的键位区会在改键后整段重绘，提示要写到重绘后的那一份
  const hostOf = el => el && el.closest('#hKeys') ? '#hKeys' : '#panelCard';
  const root = () => cap && hostOf(cap.btn);
  const msg = (host, text) => { const m = document.querySelector(host + ' .kmMsg'); if (m) m.textContent = text; };
  function refresh() {
    for (const b of document.querySelectorAll('.kmKey')) b.textContent = Keys.label(b.dataset.act);
    renderShortcuts();
    Help.refreshKeys?.();
  }
  function stop() {
    if (!cap) return;
    cap.btn.classList.remove('listening');
    cap = null;
    removeEventListener('keydown', onKey, true);
    removeEventListener('keyup', onUp, true);
    removeEventListener('mousedown', onMouse, true);
    refresh();
  }
  function swallowOnce(type) {
    const fn = ev => { ev.preventDefault(); ev.stopImmediatePropagation(); };
    addEventListener(type, fn, { capture: true, once: true });
    setTimeout(() => removeEventListener(type, fn, true), 400);
  }
  function onMouse(e) {
    if (!cap || !cap.btn.isConnected) { stop(); return; }
    if (e.button !== 1 && e.button !== 2) return;
    e.preventDefault(); e.stopImmediatePropagation();
    swallowOnce('auxclick');
    if (e.button === 2) swallowOnce('contextmenu');
    commit('Mouse' + e.button);
  }
  function commit(binding) {
    const box = root(), act = Keys.actions.find(a => a.id === cap.id);
    const other = Keys.set(cap.id, binding);
    stop();
    msg(box, other ? `「${act.short || act.name}」改为 ${Keys.label(act.id)}，「${other.short || other.name}」换成 ${Keys.label(other.id)}`
      : `「${act.short || act.name}」改为 ${Keys.label(act.id)}`);
  }
  function onKey(e) {
    if (!cap.btn.isConnected) { stop(); return; }   // 面板已关，不再拦截
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.code === 'Escape') { msg(root(), '已取消'); stop(); return; }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { cap.shiftOnly = true; return; }
    cap.shiftOnly = false;
    if (e.altKey || e.ctrlKey || e.metaKey) { msg(root(), '不支持 Alt、Ctrl 组合键，请换一个键'); return; }
    if (!KEY_BINDABLE.test(e.code)) { msg(root(), Keys.codeLabel(e.code) + ' 固定不变或不能用作键位，请换一个键'); return; }
    commit((e.shiftKey ? 'Shift+' : '') + e.code);
  }
  function onUp(e) {
    if (!cap) return;
    e.stopImmediatePropagation();
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && cap.shiftOnly) commit('ShiftLeft');
  }
  document.addEventListener('click', (e) => {
    const key = e.target.closest('.kmKey'), reset = e.target.closest('.kmReset');
    if (reset) { const host = hostOf(reset); stop(); Keys.reset(); refresh(); msg(host, '已恢复默认键位'); return; }
    if (!key) { if (cap && !e.target.closest('.keymap')) stop(); return; }
    const same = cap && cap.btn === key;
    stop();
    if (same) return;
    cap = { btn: key, id: key.dataset.act, shiftOnly: false };
    key.classList.add('listening');
    key.textContent = '按下新按键…';
    msg(hostOf(key), '支持鼠标中/右键 · Esc 取消');
    addEventListener('keydown', onKey, true);
    addEventListener('keyup', onUp, true);
    addEventListener('mousedown', onMouse, true);
  });
  return { stop };
})();

// Browser top layer isolates confirmation from the panel or live pack underneath.
// option 是可选的勾选项文字。有勾选项时，确认后返回 {checked}，否则返回 true。
function stationConfirm(title, detail, action, option = '') {
  const dialog=$('stationConfirm');
  if (dialog.open) return Promise.resolve(false);
  $('confirmTitle').textContent=title;
  $('confirmDetail').textContent=detail;
  $('confirmYes').textContent=action;
  $('confirmOption').hidden=!option;
  $('confirmOption').querySelector('span').textContent=option;
  $('confirmOption').querySelector('input').checked=true;
  dialog.returnValue='cancel';
  dialog.showModal();
  return new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue==='yes' && (!option || {checked:$('confirmOption').querySelector('input').checked})),{once:true}));
}
$('stationConfirm').addEventListener('keydown',e=>e.stopPropagation());
function openPanel(html, onClose, prop = '') {
  // Shared by the shore and pause menus. Only mount a prop when explicitly requested.
  const panel = $('panelCard');
  panel.dataset.prop = prop;
  $('panel').classList.toggle('station', !!prop);
  panel.scrollTop = 0;
  panel.innerHTML = html;
  $('panel').classList.remove('hidden');
  const close = () => { $('panel').classList.add('hidden'); if (onClose) onClose(); };
  const btn = document.createElement('button'); btn.className = 'sm'; btn.textContent = '返回'; btn.style.marginTop = '18px';
  if (!$('setClose')) { btn.onclick = close; $('panelCard').appendChild(btn); }
  else $('setClose').onclick = close;
  if ($('setQ')) {
    for (const row of panel.querySelectorAll('.row')) {
      const field = row.querySelector('input,select');
      if (!field) continue;
      field.setAttribute('aria-label', row.firstElementChild.textContent);
      if (field.type !== 'range') continue;
      const value = document.createElement('output');
      const sync = () => {
        value.textContent = field.id === 'setFov' ? field.value + '°' : field.id === 'setSens'
          ? Number(field.value).toFixed(2) : Math.round(100 * field.value) + '%';
      };
      row.append(value);
      field.addEventListener('input', sync);
      sync();
    }
    const bind = (id, key, conv = (v) => v, after) => {
      $(id).onchange = $(id).oninput = (e) => {
        const value = conv(e.target.type === 'checkbox' ? e.target.checked : e.target.value);
        if (game.diveSetup && Object.hasOwn(game.diveSetup,key)) {
          game.diveSetup[key]=value;
          if (!game.coop) writeSave();
        } else { SETTINGS[key]=value; saveSettings(); }
        if (after) after();
      };
    };
    bind('setQ', 'quality', String, () => {
      SETTINGS.qualityAuto = false; saveSettings();   // 亲自选过，之后不再按硬件改
      const aaAuto = $('setAA')?.options[0];
      if (aaAuto) aaAuto.textContent = '跟随画质（' + AA_LABEL[aaFor(SETTINGS.quality)] + '）';
      QualitySwitch.run();
    });
    bind('setAA', 'aa', String, () => { resize(); requestGameFrame(); });
    bind('setAdaptive','adaptive',Boolean,()=>adaptive.apply(0));
    bind('setFps', 'fps', String, () => { resetFrameTiming(); adaptive.apply(0); });
    bind('setFov', 'fov', Number, () => { camera.fov = SETTINGS.fov; camera.updateProjectionMatrix(); requestGameFrame(); });
    bind('setSens', 'sens', Number, resetDesktopLook);
    bind('setInv', 'invertY', Boolean, resetDesktopLook);
    if ($('setTouchScale')) {
      bind('setTouchScale', 'touchScale', Number, TouchLayout.apply);
      bind('setTouchAlpha', 'touchAlpha', Number, TouchLayout.apply);
      $('setTouchNames').onchange = e => { SETTINGS.touchNames = e.target.checked; saveSettings(); TouchLayout.apply(); };
      $('setTouchFlip').onchange = e => TouchLayout.flip(e.target.checked);
      $('setTouchEdit').onclick = () => TouchLayout.edit();
    }
    bind('setArmStroke', 'armStroke', Boolean);
    if ($('setWheelBcd')) bind('setWheelBcd', 'wheelBcd', Boolean);
    if ($('setLevel')) bind('setLevel', 'autoLevel', Boolean);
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
