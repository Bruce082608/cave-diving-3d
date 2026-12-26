// =====================================================================
//  帕劳 · 海图：由高度图画成的航海图，等深线、水深色、岛屿。选潜点和水下草图共用
// =====================================================================
const SeaChart = (() => {
  let sheet = null;
  const BANDS = [[2, '#e8f3ee'], [6, '#d3ebec'], [12, '#bbdfe6'], [22, '#a2d0de'], [40, '#86bdd2'], [70, '#6ea9c5'], [105, '#5c96b7'], [150, '#4d84a8'], [400, '#3f7096']];
  function build() {
    if (sheet) return sheet;
    const n = 1280, h = SeaStream.terrain.heights, cv = document.createElement('canvas'); cv.width = cv.height = n;
    const g = cv.getContext('2d'), im = g.createImageData(n, n), d = im.data, rgb = BANDS.map(([, c]) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)));
    const band = v => { const q = -v / 100; for (let i = 0; i < BANDS.length; i++) if (q < BANDS[i][0]) return i; return BANDS.length - 1; };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const o = j * n + i, v = h[o], p = o * 4; let c;
      if (v > 20) { const s = clamp((h[o] - h[Math.max(0, o - n - 1)]) / 900, -.16, .16); c = [226, 214, 176].map(q => q * (1 + s - Math.min(.1, v / 90000))); if (v < 60) c = [120, 104, 78]; }
      else {
        const b = band(v); c = rgb[b];
        if (i && j && (band(h[o - 1]) !== b || band(h[o - n]) !== b)) c = c.map(q => q * .78);
        else if (h[o] - h[Math.max(0, o - 1)] > 1100 || h[o] - h[Math.max(0, o - n)] > 1100) c = c.map(q => q * .9);
      }
      d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    // 稀疏的水深注记
    g.font = 'italic 9px Georgia,serif'; g.fillStyle = '#1f4a63b0'; g.textAlign = 'center';
    for (let j = 24; j < n; j += 58) for (let i = 24 + (j / 58 % 2 | 0) * 28; i < n; i += 62) { const v = -h[j * n + i] / 100; if (v > 3) g.fillText(Math.round(v), i, j); }
    return sheet = cv;
  }
  // 以 (cx,cz) 为中心、每米 sc 像素，铺到边长 S 的画布上
  function draw(g, S, cx, cz, sc, H = S) {
    const s = build(), k = sc * 2;
    g.save(); g.imageSmoothingEnabled = k < 3; g.fillStyle = '#3f7096'; g.fillRect(0, 0, S, H);
    g.translate(S / 2 - (cx + 1280) * sc, H / 2 - (cz + 1280) * sc); g.scale(k, k); g.drawImage(s, 0, 0);
    g.restore();
  }
  // 选潜点用的总图
  const plot = cv => { const W = cv.width, H = cv.height, sc = Math.min(W, H) / 2380, cx = 20, cz = 45; return { sc, cx, cz, X: x => W / 2 + (x - cx) * sc, Z: z => H / 2 + (z - cz) * sc }; };
  function hit(cv, x, y) {
    const { X, Z } = plot(cv); let best = null, l = Math.min(cv.width, cv.height) * .036;
    for (const c of game.world.cenotes) { const d = Math.hypot(X(c.x) - x, Z(c.z) - y); if (d < l) { l = d; best = c.id; } }
    return best;
  }
  function locate(cv, e) {
    const b = cv.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * cv.width, y = (e.clientY - b.top) / b.height * cv.height, { sc, cx, cz } = plot(cv);
    return { x, y, wx: cx + (x - cv.width / 2) / sc, wz: cz + (y - cv.height / 2) / sc };
  }
  function overview(cv, pick, known, pin) {
    const g = cv.getContext('2d'), W = Math.min(cv.width, cv.height), H = cv.height, { sc, cx, cz, X, Z } = plot(cv), px = n => Math.round(W * n), text = (t, x, y) => { g.strokeText(t, x, y); g.fillText(t, x, y); };
    draw(g, cv.width, cx, cz, sc, H); SeaSurvey.veil(g, cv.width, cx, cz, sc, H);
    g.textAlign = 'center'; g.lineJoin = 'round';
    // 各片海域的测绘进度
    g.font = `600 ${px(.0155)}px "Microsoft YaHei",sans-serif`; g.lineWidth = W / 260;
    for (const z of SeaSurvey.zones) { const n = SeaSurvey.share(z), r = z.r * sc; g.beginPath(); g.arc(X(z.x), Z(z.z), r, 0, 7); g.setLineDash([W / 200, W / 200]); g.strokeStyle = n === 100 ? '#1f7a4d' : '#1d4a5a80'; g.lineWidth = W / 700; g.stroke(); g.setLineDash([]); }
    const put = [];
    for (const c of game.world.cenotes) {
      const on = known.has(c.id), x = X(c.x), y = Z(c.z), r = W / 88, me = c.id === pick && !pin;
      g.beginPath(); g.arc(x, y, me ? r * 1.5 : r, 0, 7); g.fillStyle = me ? '#e8412c' : on ? '#f4b942' : '#ffffff66'; g.fill(); g.lineWidth = W / 420; g.strokeStyle = on ? '#fff' : '#ffffffa0'; g.stroke();
      g.font = `600 ${px(me ? .029 : .025)}px "Microsoft YaHei",sans-serif`; g.lineWidth = W / 150; g.strokeStyle = '#123247d0'; g.fillStyle = '#fff';
      const t = on ? c.name : '？', size = px(me ? .029 : .025), half = g.measureText(t).width / 2 + W / 150;
      let ty = c.id ? y - r * (me ? 2.1 : 1.7) : y + r * 4;
      if (ty < size * 1.1) ty = y + r * (me ? 1.5 : 1) + size * 1.1;                 // 离上边太近，名字写到圆点下面
      text(t, clamp(x, half, cv.width - half), ty); put.push([x, ty]);
    }
    g.font = `600 ${px(.0165)}px "Microsoft YaHei",sans-serif`; g.lineWidth = W / 260; g.strokeStyle = '#f3f1e6e0'; g.fillStyle = '#17415f';
    for (const z of SeaSurvey.zones) { const t = SeaSurvey.share(z) + '%', x = X(z.x), y = Z(z.z) + z.r * sc + px(.017); if (!put.some(q => Math.abs(q[0] - x) < px(.05) && Math.abs(q[1] - y) < px(.022))) { text(t, x, y); put.push([x, y]); } }
    if (pin) {
      const x = X(pin.x), y = Z(pin.z), r = W / 60; g.strokeStyle = '#fff'; g.fillStyle = '#e8412c'; g.lineWidth = W / 360;
      g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x - r * 1.5, y - r * 1.5, x - r * .95, y - r * 2.7, x, y - r * 2.7); g.bezierCurveTo(x + r * .95, y - r * 2.7, x + r * 1.5, y - r * 1.5, x, y); g.fill(); g.stroke();
      g.beginPath(); g.arc(x, y - r * 1.75, r * .38, 0, 7); g.fillStyle = '#fff'; g.fill();
    }
  }
  return { draw, overview, hit, locate, plot };
})();
if (SEA) Object.assign(SEA, {
  chart: (g, S, cx, cz, sc) => { SeaChart.draw(g, S, cx, cz, sc); SeaSurvey.veil(g, S, cx, cz, sc); g.fillStyle = 'rgba(228,225,214,.20)'; g.fillRect(0, 0, S, S); },
  // 自选入水点。选好以后仍在岸站或浮台上穿装备，走到跳水口改为登艇，由小艇送过去
  pin: null,
  pinName(p = SEA.pin) {
    const z = SEA.names().concat(game.world.cenotes.filter(c => game.discovered.has(c.id))).map(z => [Math.hypot(z.x - p.x, z.z - p.z) - (z.r || z.R || 0), z.name]).sort((a, b) => a[0] - b[0])[0];
    return z && z[0] < 60 ? z[1] : z && z[0] < 400 && !/海$/.test(z[1]) ? bi(z[1] + '外侧', 'Off ' + z[1]) : bi('外海', 'Open sea');
  },
  // 小艇吃水浅，也要给跨步入水留出深度
  sailable(x, z) {
    if (Math.max(Math.abs(x), Math.abs(z)) > 1150) return bi('已经到海图边上了，往里选一点', 'That is the edge of the chart. Pick a spot further in');
    for (let i = 0; i < 9; i++) { const a = i * .785, r = i ? 7 : 0; if (WF.heightFast(x + Math.cos(a) * r, z + Math.sin(a) * r) > -3.5) return bi('这里太浅，小艇过不去。换一处深一点的海面', 'Too shallow for the boat. Pick deeper water'); }
    return '';
  },
  setPin(p) { SEA.pin = p && { x: Math.round(p.x), z: Math.round(p.z) }; if (p) SeaStream.update(0, new THREE.Vector3(p.x, 0, p.z), true); },
  jumpLabel: () => SEA.pin ? bi('登艇出海 · ', 'Board the boat · ') + SEA.pinName() : '',
  // 海图面板。主菜单选潜点和岸上电脑共用。o：observing 观察模式，pick(id) 选了潜点，redraw() 重画，buttons 底部按钮
  chartSheet(card, o) {
    const w = game.world, known = new Set(o.observing ? w.cenotes.map(c => c.id) : discoveredCenotes().map(c => c.id)), cur = w.cenotes[o.cur], rest = w.cenotes.length - known.size, pin = o.observing ? null : SEA.pin;
    const item = c => known.has(c.id) ? `<button type="button" aria-pressed="${c.id === cur.id && !pin}" data-cen="${c.id}">${c.name}</button>` : `<button type="button" disabled aria-label="${bi('尚未到过的浮台', 'A platform you have not reached')}">？</button>`;
    const note = pin ? `<b>${SEA.pinName()}</b>${bi(`水深约 ${Math.round(-WF.heightFast(pin.x, pin.z))} 米。在${cur.name}穿好装备，走到跳水口登艇，小艇会送你过去。`, `About ${Math.round(-WF.heightFast(pin.x, pin.z))} m deep. Gear up at ${cur.name}, then board the boat where you would jump.`)}` : `<b>${cur.name}</b>${cur.note}`;
    card.innerHTML = `<div class="boardSheet seaSheet">
      <canvas id="seaChart" aria-label="${bi('海图', 'Chart')}"></canvas>
      <div class="seaSide"><h2>${o.title}</h2>
      <div class="entrySub">${o.sub || bi(`已开放 ${known.size} / ${w.cenotes.length} 处 · 测绘 ${SeaSurvey.area}`, `${known.size} of ${w.cenotes.length} sites open · ${SeaSurvey.area} surveyed`)}</div>
      <div class="seaSites">${w.cenotes.map(item).join('')}</div>
      <p class="seaNote" role="status">${note}</p>
      ${o.observing ? '' : `<p class="seaNote dim">${bi('点海图上任意一处海面，可以让小艇送你到那里下水。蒙着纸色的地方还没测绘，游过就会清楚。', 'Tap any open water on the chart and the boat will take you there. Pale areas are unsurveyed and clear as you swim them.')}${rest ? bi('「？」是还没到过的浮台，在旁边浮出水面就会开放。', ' A "？" is a platform you have not reached. Surface beside it to open it.') : ''}</p>`}
      <div class="btnRow">${o.buttons(cur, pin)}</div></div></div>`;
    const cv = $('seaChart'), dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.max(320, cv.clientWidth * dpr); cv.height = Math.max(240, cv.clientHeight * dpr);
    SeaChart.overview(cv, cur.id, known, pin);
    const pick = id => { SEA.setPin(null); o.pick(id); o.redraw(); if (audio.ok) audio.click(.06); };
    for (const b of card.querySelectorAll('[data-cen]')) { b.onclick = () => { const id = +b.dataset.cen; if (id !== cur.id || pin) pick(id); }; if (o.go) b.ondblclick = () => { SEA.setPin(null); o.pick(+b.dataset.cen); o.go(); }; }
    // 点浮台就选那处潜点，点别处海面就把入水点定在那里
    cv.onclick = e => {
      const q = SeaChart.locate(cv, e), id = SeaChart.hit(cv, q.x, q.y);
      if (id != null && known.has(id)) { if (id !== cur.id || pin) pick(id); return; }
      if (o.observing) return;
      const no = SEA.sailable(q.wx, q.wz); if (no) { card.querySelector('.seaNote').textContent = no; return; }
      SEA.setPin({ x: q.wx, z: q.wz }); o.redraw(); if (audio.ok) audio.click(.06);
    };
  },
  renderEntry(card, observing) {
    if (!observing && !discoveredCenotes().some(c => c.id === entryCenoteId())) selectEntryCenote(0);
    SEA.chartSheet(card, { observing, cur: entryCenoteId(), title: observing ? bi('选择观察起点', 'Choose where to look') : bi('选择潜点', 'Choose a dive site'),
      sub: observing ? bi('无限气体 · 穿墙与全局照明可开关', 'Unlimited gas. Toggle walls and floodlight') : '',
      pick(id) { selectEntryCenote(id); SEA.preview(id); }, redraw: renderEntryModal, go: launchSelectedDive,
      buttons: (cur, pin) => `<button id="btnLaunchDive" class="primary">${observing ? bi('开始观察', 'Observe') : cur.id ? bi('乘船前往', 'Take the boat') : bi('前往岸边', 'Go to the pier')} · ${cur.name}</button><button id="btnEntryBack">${bi('返回主菜单', 'Main menu')}</button>` });
    $('btnLaunchDive').onclick = launchSelectedDive; $('btnEntryBack').onclick = showMenu;
  },
  // 岸上电脑里打开。moved(id) 换潜点，done() 回到电脑
  openChart(moved, done) {
    $('entryModal').classList.remove('hidden');
    const draw = () => {
      SEA.chartSheet($('entryCard'), { cur: game.lastCenote, title: bi('海图', 'Chart'), pick: moved, redraw: draw, buttons: () => `<button id="btnEntryBack">${bi('返回电脑', 'Back to the laptop')}</button>` });
      $('btnEntryBack').onclick = () => { $('entryModal').classList.add('hidden'); done(); };
    };
    draw();
  },
  // 换潜点前先把那一带的海床准备好
  preview(id) { const s = shores[id].drop; SeaStream.update(0, new THREE.Vector3(s.x, 0, s.z), true); SeaLight.request(new THREE.Vector3(s.x, -8, s.z)); },
});
// 等深线：在 16 m 网格上走行进方格，首尾相接成折线。只算一次
let seaContourCache = null;
if (SEA) SEA.contours = () => {
  if (seaContourCache) return seaContourCache;
  const S = 16, n = 158, H = new Float32Array((n + 1) * (n + 1)), at = (i, j) => H[j * (n + 1) + i], X = i => -1264 + i * S, out = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) H[j * (n + 1) + i] = WF.heightFast(X(i), X(j));
  for (const y of [0, -10, -30, -60, -100, -150, -210]) {
    const next = new Map(), key = (a, b) => a * 100000 + b;
    const put = (a, b) => { const k = key(...a); (next.get(k) || next.set(k, []).get(k)).push([a, b]); };
    const cut = (i0, j0, i1, j1) => { const a = at(i0, j0), b = at(i1, j1), t = (y - a) / (b - a); return [Math.round((i0 + (i1 - i0) * t) * 1000), Math.round((j0 + (j1 - j0) * t) * 1000)]; };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], e = [];
      for (let k = 0; k < 4; k++) { const [a, b] = [c[k], c[(k + 1) % 4]]; if ((at(...a) > y) !== (at(...b) > y)) e.push(at(...a) > y ? cut(...a, ...b) : cut(...b, ...a)); }
      for (let k = 0; k + 1 < e.length; k += 2) { put(e[k], e[k + 1]); put(e[k + 1], e[k]); }
    }
    const used = new Set(), id = (a, b) => { const p = key(...a), q = key(...b); return p < q ? p + '|' + q : q + '|' + p; };
    for (const list of next.values()) for (const [a, b] of list) {
      if (used.has(id(a, b))) continue;
      const run = [a, b]; used.add(id(a, b));
      for (let end = b; ;) { const s = (next.get(key(...end)) || []).find(([p, q]) => !used.has(id(p, q))); if (!s) break; used.add(id(...s)); end = s[1]; run.push(end); }
      if (run.length > 5) out.push(run.flatMap(([u, w]) => [-1264 + u / 1000 * S, y, -1264 + w / 1000 * S]));
    }
  }
  return seaContourCache = out;
};
