
// ---------- 主菜单全息地图 ----------
// 潜水板 3D 立体图的菜单版：透明背景上的青色全息投影，底座向上打光，
// 鼠标左键拖动旋转，右键 / Shift 拖动平移，滚轮缩放，双击复位；触屏单指旋转、双指缩放。
// 进入菜单时按存档把已探索内容建成世界坐标场景，之后每帧只做投影；
// 同深度色、同远近、同线宽的图元合并成一条路径绘制（叠加混合，不需要排序）。
function createHoloMap(fig, plan = null) {
  const TAU = Math.PI * 2;
  const ZS = 2.1;                       // 竖向夸张：洞系大多宽而浅，菜单上拉高一些好看清分层
  const BUCKET_M = 8, NB = 20;          // 深度色每 8 m 一档
  const FOG = [1, 0.74, 0.5];           // 近 / 中 / 远
  const DEF = { yaw: -0.68, pitch: 0.44 };
  const PITCH_MIN = -0.12, PITCH_MAX = 1.5;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const cv = fig.querySelector('canvas'), g = cv.getContext('2d');
  const preview = () => !plan && fig.parentNode === $('menu') && !$('menu').classList.contains('survey');
  const view = { yaw: DEF.yaw, pitch: DEF.pitch, zoom: 1, panX: 0, panY: 0, panZ: 0 };
  const st = {
    S: null, t: 0, idle: 0, w: 0, h: 0, k: 1, fit: 1, cam: 1000,
    glitch: 0, nextGlitch: 8, dirty: true, raf: 0, lastDraw: 0, tween: null,
  };
  const drag = { ptrs: new Map(), mode: null, dist: 0, mx: 0, my: 0 };

  // 深度色：沿用潜水板的水面青 → 深水紫红，再往全息青白偏一点
  const rgb = [];
  for (let i = 0; i < NB; i++) {
    const m = UI.depthColor(-i * BUCKET_M).match(/\d+/g).map(Number);
    rgb.push([0, 1, 2].map(j => Math.round(m[j] * 0.8 + [170, 250, 255][j] * 0.2)));
  }
  const col = (b, a) => `rgba(${rgb[b][0]},${rgb[b][1]},${rgb[b][2]},${a.toFixed(3)})`;
  const bucket = y => clamp(Math.round(-y / BUCKET_M), 0, NB - 1);

  // 扫描线：每 4px 一条暗纹，用 destination-out 擦淡
  const stripe = document.createElement('canvas');
  stripe.width = 1; stripe.height = 4;
  { const s = stripe.getContext('2d'); s.fillStyle = 'rgba(0,0,0,0.32)'; s.fillRect(0, 0, 1, 1); }
  const stripePat = g.createPattern(stripe, 'repeat');

  // ---------- 场景（世界坐标） ----------
  function build(game) {
    const ex = game.explore, w = game.world;
    const S = { cells: [], tubes: [], trails: [], perm: [], laid: [], sq: [], cenotes: [], nodes: [], staged: [], km: 0, deepest: 0 };
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = 0;
    const inc = (x, y, z) => {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
      if (y < y0) y0 = y;
    };
    const stride = Math.max(1, Math.ceil(ex.cells.size / 3200));
    let i = 0;
    for (const k of ex.cells.keys()) {
      const d = ex.decode(k);
      inc(d.x, d.y, d.z);
      if (d.y < S.deepest) S.deepest = d.y;
      if (i++ % stride === 0) S.cells.push(d.x, d.y, d.z);
    }
    const addPath = (pts, main) => {
      for (let j = 0; j < pts.length - 1; j++) {
        const A = pts[j], B = pts[j + 1];
        if (!ex.has((A.x + B.x) * 0.5, (A.y + B.y) * 0.5, (A.z + B.z) * 0.5)) continue;
        S.tubes.push(A.x, A.y, A.z, B.x, B.y, B.z, ((A.r || 2) + (B.r || 2)) * 0.5 * (main ? 1.55 : 1.35));
        S.km += Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z) / 1000;
        inc(A.x, A.y, A.z); inc(B.x, B.y, B.z);
      }
    };
    if (plan) {
      // 规划使用路网原始采样点，不做轨迹抽稀，确保所见与可点选的线段一致。
      const { V, runs } = plan.result.g;
      for (const {kind,ids} of runs) {
        const run = [];
        for (const id of ids) {
          const p = V[id];
          inc(p.x,p.y,p.z);
          if (kind === 'tube' && run.length) S.tubes.push(...run.slice(-3),p.x,p.y,p.z,4);
          run.push(p.x,p.y,p.z);
        }
        if (kind !== 'tube') S[kind === 'trail' ? 'trails' : kind].push(run);
      }
    } else buildSurvey();
    function buildSurvey() {
    for (const t of w.tunnels) addPath(t.pts, true);
    for (const bp of w.bypasses || []) addPath(bp.pts, false);
    for (const sp of w.spurs || []) addPath(sp.pts || sp, false);
    for (const n of w.nodes) if (n.shaftPts) addPath(n.shaftPts, true);

    // 游动轨迹：去掉 1.5 m 以内的密点
    for (const tr of game.trails) {
      if (tr.length < 2) continue;
      const run = [];
      let lx = Infinity, ly = 0, lz = 0;
      for (let j = 0; j < tr.length; j++) {
        const [x, y, z] = tr[j];
        if (j && j < tr.length - 1 && (x - lx) ** 2 + (y - ly) ** 2 + (z - lz) ** 2 < 2.25) continue;
        run.push(x, y, z); lx = x; ly = y; lz = z;
        inc(x, y, z);
      }
      if (run.length >= 6) S.trails.push(run);
    }
    // 永久引导绳只画到过的区段；自布线全画
    for (const l of game.lines) {
      if (l.permanent) {
        let run = [];
        for (let j = 0; j < l.pts.length - 1; j++) {
          const A = l.pts[j], B = l.pts[j + 1];
          if (ex.has((A.x + B.x) * 0.5, (A.y + B.y) * 0.5, (A.z + B.z) * 0.5)) {
            if (!run.length) run.push(A.x, A.y, A.z);
            run.push(B.x, B.y, B.z);
          } else if (run.length) { S.perm.push(run); run = []; }
        }
        if (run.length) S.perm.push(run);
      } else if (l.pts.length > 1) {
        const run = [];
        for (const q of l.pts) { run.push(q.x, q.y, q.z); inc(q.x, q.y, q.z); }
        S.laid.push(run);
      }
    }
    for (const sq of w.squeezes || []) {
      if (!game.discSq.has(sq.id)) continue;
      const run = [];
      for (const q of sq.pts) { run.push(q.x, q.y, q.z); inc(q.x, q.y, q.z); }
      const m = sq.pts[sq.pts.length >> 1];
      S.sq.push({ run, x: m.x, y: m.y, z: m.z, text: gapLabel(sq) });
    }
    }
    for (const n of w.nodes) {
      if (!game.discovered.has(n.id)) continue;
      if (n.type === 'cenote') {
        const c = n.cen, rb = c.R + c.bell * 0.7;
        inc(c.x - rb, c.bottom, c.z - rb); inc(c.x + rb, 0, c.z + rb);
        S.cenotes.push({ c, rb, name: n.name || '', last: n.id === game.lastCenote });
      } else {
        const mk = n.mouth || n;
        const ring = !n.mouth && n.rx > 0;
        if (ring) { inc(n.x - n.rx, n.y - (n.ry || 0), n.z - n.rz); inc(n.x + n.rx, n.y, n.z + n.rz); }
        else inc(mk.x, mk.y, mk.z);
        const big = n.type === 'hall' || n.type === 'abyss' || n.type === 'chamber';
        S.nodes.push({
          n, mk, ring, big, drop: n.type === 'hall' || n.type === 'abyss' || !!n.earthHall,
          text: n.name ? n.name + ' ' + Math.round(mk.y) + 'm' : '',
        });
      }
    }
    for (const s of game.staged || []) { S.staged.push(s.pos.x, s.pos.y, s.pos.z); inc(s.pos.x, s.pos.y, s.pos.z); }

    // 第二水域把整片海床的等深线投出来，探过的洞穴叠在里面
    if (SEA && !plan) { S.lines = SEA.contours(); for (const r of S.lines) for (let j = 0; j < r.length; j += 12) inc(r[j], r[j + 1], r[j + 2]); }
    if (!Number.isFinite(x0)) { const c = w.cenotes[0]; x0 = x1 = c.x; z0 = z1 = c.z; }
    S.cx = (x0 + x1) * 0.5; S.cz = (z0 + z1) * 0.5;
    // 投影柱半径 = 离中心最远的内容（比包围盒对角线紧，地图能放得更大）
    let r2 = 0;
    const far = (x, z, pad = 0) => { const d = Math.hypot(x - S.cx, z - S.cz) + pad; if (d > r2) r2 = d; };
    const farRun = (a, step) => { for (let j = 0; j < a.length; j += step) far(a[j], a[j + 2]); };
    farRun(S.cells, 3); farRun(S.tubes, 7);
    for (let j = 0; j < S.tubes.length; j += 7) far(S.tubes[j + 3], S.tubes[j + 5]);
    for (const r of S.trails) farRun(r, 3);
    for (const r of S.lines || []) farRun(r, 3);
    for (const r of S.laid) farRun(r, 3);
    for (const q of S.sq) farRun(q.run, 3);
    farRun(S.staged, 3);
    for (const e of S.cenotes) far(e.c.x, e.c.z, e.rb);
    for (const e of S.nodes) far(e.mk.x, e.mk.z, e.ring ? Math.max(e.n.rx, e.n.rz) : 0);
    S.R = Math.max(34, r2 + 6);
    S.yBot = Math.min(y0, -18);
    S.yBase = S.yBot - Math.max(7, -S.yBot * 0.1);
    S.yMid = S.yBase * 0.5;
    S.explored = ex.cells.size > 0 || S.trails.length > 0 || S.laid.length > 0;
    return S;
  }

  // 按默认仰角把整个投影柱体（底座到水面）装进画布
  function refit() {
    const S = st.S;
    if (!S || !st.w) return;
    const R = S.R * 1.12, Hc = -S.yBase * ZS;
    const cp = Math.cos(DEF.pitch), sp = Math.sin(DEF.pitch);
    st.fit = Math.min(st.w * 0.9 / (2 * R), st.h * 0.7 / (Hc * cp + 2 * R * sp));
    st.cam = Math.max(st.w, st.h) * 2.6;
    if (game.coop?.trip.shared) {
      const half=Math.min(st.w,st.h)*.41;
      const points=UI.showPlayers?[...game.coop.chart.values()].map(c=>c.p):[];
      for (const [x,y,z] of points.concat(Rescue.spots().map(c=>[c.x,c.y,c.z]))) {
        const r=Math.hypot(x-S.cx,(y-S.yMid)*ZS,z-S.cz);
        st.fit=Math.min(st.fit,half/((1+half/st.cam)*Math.max(r,1)));
      }
    }
  }

  function resize() {
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return false;
    const k = Math.min(MOBILE_RENDER ? 1.25 : 1.5, Math.max(1, window.devicePixelRatio || 1));
    const pw = Math.round(w * k), ph = Math.round(h * k);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    if (w !== st.w || h !== st.h || k !== st.k) { st.w = w; st.h = h; st.k = k; refit(); }
    return true;
  }

  // ---------- 绘制 ----------
  const cellB = new Map(), tubeB = new Map();
  const getB = (map, key) => { let a = map.get(key); if (!a) { a = []; map.set(key, a); } return a; };
  const labels = [];

  function draw() {
    const S = st.S;
    if (!S || !resize()) return;
    st.dirty = false;
    st.lastDraw = performance.now();
    const compact = preview();
    const W = st.w, H = st.h, t = st.t, still = !!plan || reduced.matches;
    g.setTransform(st.k, 0, 0, st.k, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.setLineDash([]);
    g.clearRect(0, 0, W, H);

    const cyw = Math.cos(view.yaw), syw = Math.sin(view.yaw);
    const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    const px = S.cx + view.panX, py = S.yMid + view.panY, pz = S.cz + view.panZ;
    const sc = st.fit * view.zoom, cam = st.cam;
    const ox = W * 0.5, oy = H * 0.5 + (still ? 0 : Math.sin(t * 0.9) * 3);
    let qx = 0, qy = 0, qk = 0, qz = 0;
    const P = (x, y, z) => {
      const dx = x - px, dy = (y - py) * ZS, dz = z - pz;
      const rx = dx * cyw - dz * syw, rz = dx * syw + dz * cyw;
      const vy = dy * cp - rz * sp, vz = dy * sp + rz * cp;
      const ze = cam - vz * sc;
      if (ze < 60) return false;
      qk = cam / ze * sc; qx = ox + rx * qk; qy = oy - vy * qk; qz = vz;
      return true;
    };
    const R = S.R * 1.04, nearZ = S.R * 0.35;
    const fogOf = vz => (vz > nearZ ? 0 : vz < -nearZ ? 2 : 1);
    // 水平圆环（可只画一段弧），追加到当前路径
    const ring = (x0, y0, z0, rx, rz, n = 48, a0 = 0, a1 = TAU) => {
      let pen = false;
      for (let i = 0; i <= n; i++) {
        const a = a0 + (a1 - a0) * i / n;
        if (P(x0 + Math.cos(a) * rx, y0, z0 + Math.sin(a) * rz)) { pen ? g.lineTo(qx, qy) : g.moveTo(qx, qy); pen = true; } else pen = false;
      }
    };
    const vring = (x0, y0, z0, rx, ry, n = 32) => {
      let pen = false;
      for (let i = 0; i <= n; i++) {
        const a = TAU * i / n;
        if (P(x0 + Math.cos(a) * rx, y0 + Math.sin(a) * ry, z0)) { pen ? g.lineTo(qx, qy) : g.moveTo(qx, qy); pen = true; } else pen = false;
      }
    };
    const poly = (run) => {
      let pen = false;
      for (let i = 0; i < run.length; i += 3) {
        if (P(run[i], run[i + 1], run[i + 2])) { pen ? g.lineTo(qx, qy) : g.moveTo(qx, qy); pen = true; } else pen = false;
      }
    };
    const seg = (ax, ay, az, bx, by, bz) => {
      if (!P(ax, ay, az)) return;
      const sx = qx, sy = qy;
      if (P(bx, by, bz)) { g.moveTo(sx, sy); g.lineTo(qx, qy); }
    };
    labels.length = 0;
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.globalCompositeOperation = 'lighter';

    // 1) 投影底座与光幕
    let bl = Infinity, br = -Infinity, bt = Infinity, bb = -Infinity, bly = 0, bry = 0;
    let tl = Infinity, tr = -Infinity, tly = 0, try_ = 0;
    for (let i = 0; i < 64; i++) {
      const a = i / 64 * TAU, c = Math.cos(a) * R, s = Math.sin(a) * R;
      if (P(S.cx + c, S.yBase, S.cz + s)) {
        if (qx < bl) { bl = qx; bly = qy; }
        if (qx > br) { br = qx; bry = qy; }
        if (qy < bt) bt = qy;
        if (qy > bb) bb = qy;
      }
      if (P(S.cx + c, 0, S.cz + s)) {
        if (qx < tl) { tl = qx; tly = qy; }
        if (qx > tr) { tr = qx; try_ = qy; }
      }
    }
    const curtain = 1 - smooth(0.95, 1.4, view.pitch);
    if (Number.isFinite(bl) && Number.isFinite(tl)) {
      const bcx = (bl + br) * 0.5, bcy = (bt + bb) * 0.5;
      const brx = Math.max(1, (br - bl) * 0.5), bry2 = Math.max(1, (bb - bt) * 0.5);
      if (curtain > 0.01) {
        const gr = g.createLinearGradient(0, bcy, 0, (tly + try_) * 0.5);
        gr.addColorStop(0, `rgba(90,215,255,${0.12 * curtain})`);
        gr.addColorStop(0.55, `rgba(90,215,255,${0.035 * curtain})`);
        gr.addColorStop(1, 'rgba(90,215,255,0)');
        g.fillStyle = gr;
        g.beginPath(); g.moveTo(bl, bly); g.lineTo(tl, tly); g.lineTo(tr, try_); g.lineTo(br, bry); g.closePath(); g.fill();
      }
      // 发光圆盘
      g.save();
      g.translate(bcx, bcy); g.scale(1, Math.max(0.03, bry2 / brx));
      const rg = g.createRadialGradient(0, 0, 0, 0, 0, brx * 1.08);
      rg.addColorStop(0, 'rgba(150,240,255,0.26)');
      rg.addColorStop(0.5, 'rgba(90,200,255,0.08)');
      rg.addColorStop(1, 'rgba(90,200,255,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(0, 0, brx * 1.08, 0, TAU); g.fill();
      g.restore();
    }
    // 光幕竖线：越往上越淡
    if (curtain > 0.01 && !compact) {
      const segs = 4, lines = 28, yb = S.yBase;
      for (let k = 0; k < segs; k++) {
        const ya = yb - yb * k / segs, yc = yb - yb * (k + 1) / segs;
        g.strokeStyle = `rgba(110,225,255,${(0.14 - k * 0.032) * curtain})`; g.lineWidth = 1;
        g.beginPath();
        for (let i = 0; i < lines; i++) {
          const a = i / lines * TAU + 0.11, x = S.cx + Math.cos(a) * R, z = S.cz + Math.sin(a) * R;
          seg(x, ya, z, x, yc, z);
        }
        g.stroke();
      }
    }
    // 底座圆环、刻度、旋转虚线环
    const spin = still ? 0 : t * 0.18;
    g.strokeStyle = 'rgba(140,240,255,0.75)'; g.lineWidth = 1.6;
    g.beginPath(); ring(S.cx, S.yBase, S.cz, R, R, 72); g.stroke();
    if (!compact) {
      g.strokeStyle = 'rgba(140,240,255,0.22)'; g.lineWidth = 1;
      g.beginPath(); ring(S.cx, S.yBase, S.cz, R * 1.1, R * 1.1, 72); ring(S.cx, S.yBase, S.cz, R * 0.55, R * 0.55, 48); g.stroke();
      g.strokeStyle = 'rgba(140,240,255,0.5)'; g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i < 36; i++) { const a = i / 36 * TAU + spin; ring(S.cx, S.yBase, S.cz, R * 0.86, R * 0.86, 3, a, a + TAU / 90); }
      g.stroke();
    }
    g.strokeStyle = 'rgba(140,240,255,0.42)'; g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < 72; i++) {
      const a = i / 72 * TAU - spin * 0.4, r2 = R * (i % 6 ? 1.035 : 1.075);
      seg(S.cx + Math.cos(a) * R, S.yBase, S.cz + Math.sin(a) * R, S.cx + Math.cos(a) * r2, S.yBase, S.cz + Math.sin(a) * r2);
    }
    g.stroke();

    // 2) 水面镜片：同心圆 + 辐条 + 外缘刻度
    g.strokeStyle = 'rgba(120,230,255,0.12)'; g.lineWidth = 1;
    g.beginPath();
    ring(S.cx, 0, S.cz, R * 0.34, R * 0.34, 40); ring(S.cx, 0, S.cz, R * 0.67, R * 0.67, 56);
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; seg(S.cx, 0, S.cz, S.cx + Math.cos(a) * R, 0, S.cz + Math.sin(a) * R); }
    g.stroke();
    g.strokeStyle = 'rgba(150,242,255,0.5)'; g.lineWidth = 1.3;
    g.beginPath(); ring(S.cx, 0, S.cz, R, R, 80); g.stroke();
    g.strokeStyle = 'rgba(150,242,255,0.3)'; g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < 36; i++) {
      const a = i / 36 * TAU, r2 = R * (i % 9 ? 1.025 : 1.06);
      seg(S.cx + Math.cos(a) * R, 0, S.cz + Math.sin(a) * R, S.cx + Math.cos(a) * r2, 0, S.cz + Math.sin(a) * r2);
    }
    g.stroke();
    for (const [txt, ax, az, c] of [['N', 0, -1, '#ffb19f'], ['E', 1, 0, ''], ['S', 0, 1, ''], ['W', -1, 0, '']]) {
      if (P(S.cx + ax * R * 1.13, 0, S.cz + az * R * 1.13)) labels.push({ text: txt, x: qx, y: qy + 4, pri: 9, font: '600 12px ' + HUDF.num, color: c || 'rgba(170,240,255,0.75)', fixed: true });
    }

    // 3) 深度标尺（总在柱体左缘）与盐跃层
    if (!compact) {
      const axX = S.cx - cyw * R * 1.14, axZ = S.cz + syw * R * 1.14;
      const step = S.yBot < -90 ? 20 : 10;
      g.strokeStyle = 'rgba(150,242,255,0.38)'; g.lineWidth = 1;
      g.beginPath(); seg(axX, 0, axZ, axX, S.yBase, axZ);
      const ticks = [];
      for (let d = 0; d >= S.yBase; d -= step) {
        if (!P(axX, d, axZ)) continue;
        const major = d % (step * 2) === 0;
        g.moveTo(qx, qy); g.lineTo(qx - (major ? 8 : 4), qy);
        if (major) ticks.push([qx, qy, d]);
      }
      g.stroke();
      for (const [x, y, d] of ticks) labels.push({ text: d ? '−' + -d + ' m' : '水面', x: x - 12, y: y + 4, pri: 8, font: '11px ' + HUDF.num, color: 'rgba(160,236,255,0.7)', align: 'right', fixed: true });
      if (!SEA && S.yBot < HALO_Y) {
        g.setLineDash([4, 7]);
        g.strokeStyle = 'rgba(120,180,255,0.26)'; g.lineWidth = 1;
        g.beginPath(); ring(S.cx, HALO_Y, S.cz, R, R, 72); g.stroke();
        g.setLineDash([]);
        if (P(axX, HALO_Y, axZ)) labels.push({ text: '盐跃层', x: qx + 8, y: qy + 4, pri: 8, font: '11px ' + HUDF.cjk, color: 'rgba(140,190,255,0.75)', align: 'left', fixed: true });
      }
    }

    if (S.lines) {
      const by = new Map();
      for (const r of S.lines) { const k = bucket(r[1]); (by.get(k) || by.set(k, []).get(k)).push(r); }
      g.lineWidth = 1;
      for (const [k, runs] of by) { g.strokeStyle = k ? col(k, 0.42) : 'rgba(214,250,240,0.8)'; g.beginPath(); for (const r of runs) poly(r); g.stroke(); }
    }

    // 4) 已探索体素雾点
    for (const a of cellB.values()) a.length = 0;
    const C = S.cells;
    for (let i = 0; i < C.length; i += 3) {
      if (!P(C[i], C[i + 1], C[i + 2])) continue;
      if (qx < -20 || qx > W + 20 || qy < -20 || qy > H + 20) continue;
      getB(cellB, bucket(C[i + 1]) * 3 + fogOf(qz)).push(qx, qy, clamp(2.1 * qk, 1.2, 9));
    }
    for (const [key, a] of cellB) {
      if (!a.length) continue;
      g.fillStyle = col((key / 3) | 0, 0.13 * FOG[key % 3]);
      g.beginPath();
      for (let i = 0; i < a.length; i += 3) { g.moveTo(a[i] + a[i + 2], a[i + 1]); g.arc(a[i], a[i + 1], a[i + 2], 0, TAU); }
      g.fill();
    }

    // 5) 洞道管体：外层光晕 + 中心亮脊
    for (const a of tubeB.values()) a.length = 0;
    const T = S.tubes;
    for (let i = 0; i < T.length; i += 7) {
      if (!P(T[i], T[i + 1], T[i + 2])) continue;
      const ax = qx, ay = qy, ak = qk, az = qz;
      if (!P(T[i + 3], T[i + 4], T[i + 5])) continue;
      if ((ax < -60 && qx < -60) || (ax > W + 60 && qx > W + 60) || (ay < -60 && qy < -60) || (ay > H + 60 && qy > H + 60)) continue;
      const wpx = clamp(T[i + 6] * (ak + qk) * 0.5, 2, 26);
      const key = ((bucket((T[i + 1] + T[i + 4]) * 0.5) * 3 + fogOf((az + qz) * 0.5)) << 4) | Math.round(wpx * 0.5);
      getB(tubeB, key).push(ax, ay, qx, qy);
    }
    for (const [key, a] of tubeB) {
      if (!a.length) continue;
      const b = key >> 4, wpx = Math.max(2, (key & 15) * 2), db = (b / 3) | 0, f = FOG[b % 3];
      g.beginPath();
      for (let i = 0; i < a.length; i += 4) { g.moveTo(a[i], a[i + 1]); g.lineTo(a[i + 2], a[i + 3]); }
      g.strokeStyle = col(db, 0.3 * f); g.lineWidth = wpx; g.stroke();
      g.strokeStyle = col(db, 0.7 * f); g.lineWidth = clamp(wpx * 0.24, 1, 3.2); g.stroke();
    }

    // 6) 游动轨迹与永久引导绳
    g.strokeStyle = 'rgba(205,248,255,0.42)'; g.lineWidth = 1.2;
    g.beginPath(); for (const r of S.trails) poly(r); g.stroke();
    g.setLineDash([5, 4]);
    g.strokeStyle = 'rgba(236,248,244,0.62)'; g.lineWidth = 1.4;
    g.beginPath(); for (const r of S.perm) poly(r); g.stroke();
    g.setLineDash([]);

    // 7) 地点：天坑井筒、洞厅椭球线框
    for (const e of S.cenotes) {
      if (plan) e.last = e.c.id === plan.result.cenId;
      const c = e.c;
      g.strokeStyle = 'rgba(140,246,255,0.85)'; g.lineWidth = 2;
      g.beginPath(); ring(c.x, 0, c.z, c.R, c.R, 40); g.stroke();
      g.strokeStyle = 'rgba(60,180,240,0.45)'; g.lineWidth = 1.3;
      g.beginPath(); ring(c.x, c.bottom, c.z, e.rb, e.rb, 40);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU;
        seg(c.x + Math.cos(a) * c.R, 0, c.z + Math.sin(a) * c.R, c.x + Math.cos(a) * e.rb, c.bottom, c.z + Math.sin(a) * e.rb);
      }
      g.stroke();
      if (P(c.x, 0, c.z)) {
        const lx = qx, ly = qy - c.R * qk * 0.5 - 12;
        if (e.last) {
          const pulse = still ? 0.5 : (t * 0.6) % 1;
          g.strokeStyle = `rgba(255,214,130,${0.75 * (1 - pulse)})`; g.lineWidth = 1.6;
          g.beginPath(); ring(c.x, 0, c.z, c.R * (1.15 + pulse * 0.9), c.R * (1.15 + pulse * 0.9), 40); g.stroke();
        }
        if (e.name && (!compact || (S.explored && W>=360))) labels.push({ key:'exit:'+c.id, text: e.name + (e.last ? ' · 入水点' : ''), x: lx, y: ly, pri: e.last ? 7 : 6, font: '600 13px ' + HUDF.cjk, color: e.last ? '#ffe2a8' : '#b6f7ff' });
      }
    }
    const smallLabels = view.zoom >= 1.6 || S.nodes.length <= 14;
    for (const e of S.nodes) {
      const n = e.n, mk = e.mk;
      if (!P(mk.x, mk.y, mk.z)) continue;
      const mx = qx, my = qy, f = FOG[fogOf(qz)], b = bucket(mk.y);
      if (e.ring) {
        g.strokeStyle = col(b, (e.big ? 0.55 : 0.4) * f); g.lineWidth = n.type === 'hall' ? 1.8 : 1.2;
        g.beginPath(); ring(n.x, n.y, n.z, n.rx, n.rz, 32); g.stroke();
        if (e.big) { g.strokeStyle = col(b, 0.28 * f); g.lineWidth = 1; g.beginPath(); vring(n.x, n.y, n.z, n.rx, n.ry || n.rx * 0.5, 28); g.stroke(); }
      }
      if (e.drop && P(n.x, 0, n.z)) {
        g.setLineDash([2, 5]); g.strokeStyle = col(b, 0.24); g.lineWidth = 1;
        g.beginPath(); g.moveTo(mx, my); g.lineTo(qx, qy); g.stroke(); g.setLineDash([]);
      }
      g.fillStyle = col(b, 0.95 * f);
      g.beginPath(); g.arc(mx, my, n.type === 'hall' ? 3.6 : 2.6, 0, TAU); g.fill();
      if (e.text && (smallLabels || e.drop || n.type === 'hall')) labels.push({ key:'n'+n.id, text: e.text, x: mx, y: my - 9, pri: e.big || e.drop ? 4 : 2, font: (e.big || e.drop ? '600 12px ' : '11px ') + HUDF.cjk, color: '#e4fbff' });
    }

    if (SEA && !compact) for (const z of SEA.names()) if (P(z.x, 0, z.z)) labels.push({ text: z.name, x: qx, y: qy - 6, pri: 3, font: '600 12px ' + HUDF.cjk, color: 'rgba(178,226,240,.9)' });

    // 8) 自布线、极限窄洞、侧挂瓶：保留本色，不做叠加
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = 'rgba(255,190,72,0.92)'; g.lineWidth = 2;
    g.beginPath(); for (const r of S.laid) poly(r); g.stroke();
    g.setLineDash([4, 3]);
    g.strokeStyle = 'rgba(255,92,84,0.95)'; g.lineWidth = 2.2;
    g.beginPath(); for (const s of S.sq) poly(s.run); g.stroke();
    g.setLineDash([]);
    for (const s of S.sq) if (P(s.x, s.y, s.z)) labels.push({ text: s.text, x: qx, y: qy - 9, pri: 5, font: '600 11px ' + HUDF.cjk, color: '#ff8f88' });
    g.fillStyle = '#f0ba2c';
    for (let i = 0; i < S.staged.length; i += 3) {
      if (!P(S.staged[i], S.staged[i + 1], S.staged[i + 2])) continue;
      g.beginPath(); g.moveTo(qx, qy - 5); g.lineTo(qx + 3.5, qy); g.lineTo(qx, qy + 5); g.lineTo(qx - 3.5, qy); g.closePath(); g.fill();
    }

    if (plan) plan.draw(g, p => P(p.x,p.y,p.z) ? {x:qx,y:qy,k:qk} : null, labels);
    // 9) 文字：重要的先占位，重叠的跳过
    labels.sort((a, b) => b.pri - a.pri);
    const placed = [];
    g.shadowColor = 'rgba(70,200,255,0.75)'; g.shadowBlur = 7;
    for (const L of labels) {
      if (compact && !L.fixed && (L.pri<5 || placed.length>=8)) continue;
      if (plan && !L.fixed && (L.x < 0 || L.x > W || L.y < 0 || L.y > H)) continue;
      g.font = L.font;
      const wd = Math.min(W - 16, g.measureText(L.text).width);
      const align = L.align || 'center';
      const x = L.fixed ? L.x : clamp(L.x, wd / 2 + 6, W - wd / 2 - 6);
      const y = L.fixed ? L.y : clamp(L.y, 16, H - 8);
      const left = align === 'right' ? x - wd : align === 'left' ? x : x - wd / 2;
      if (!L.fixed && placed.some(p => left < p.r + 4 && left + wd > p.l - 4 && Math.abs(p.y - y) < 14)) continue;
      if (!L.fixed && placed.length > 46) continue;
      placed.push({ l: left, r: left + wd, y });
      if (plan && L.key) plan.labels.push({key:L.key, left, right:left+wd, y});
      g.textAlign = align; g.fillStyle = L.color;
      g.fillText(L.text, x, y, W - 16);
    }
    g.shadowBlur = 0; g.shadowColor = 'transparent';

    if (game.coop?.trip.shared && UI.showPlayers && P(...game.diver.pos.toArray())) {
      g.fillStyle='#ffffff'; g.strokeStyle='#096a71'; g.lineWidth=2;
      g.beginPath(); g.arc(qx,qy,6,0,TAU); g.fill(); g.stroke();
    }
    UI.drawMarks(g,(x,y,z)=>P(x,y,z)?{x:qx,y:qy}:null,W,H,!compact);
    if (plan) return;
    // 10) 全息质感：扫描光带、扫描线、偶尔的信号撕裂
    if (!still) {
      const band = ((t / 6.5) % 1) * (H + 240) - 120;
      const sg = g.createLinearGradient(0, band - 70, 0, band + 70);
      sg.addColorStop(0, 'rgba(200,250,255,0)');
      sg.addColorStop(0.5, 'rgba(200,250,255,0.4)');
      sg.addColorStop(1, 'rgba(200,250,255,0)');
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = sg; g.fillRect(0, band - 70, W, 140);
    }
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = stripePat; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    if (!compact && st.glitch > 0) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 0.75;
      for (let i = 0; i < 2; i++) {
        const sh = Math.round((6 + Math.random() * 26) * st.k), sy = Math.round(Math.random() * (cv.height - sh));
        g.drawImage(cv, 0, sy, cv.width, sh, Math.round((Math.random() * 2 - 1) * 14 * st.k), sy, cv.width, sh);
      }
      g.globalAlpha = 1;
    }
  }

  // ---------- 视角 ----------
  const requestDraw = () => {
    st.dirty = true;
    if (!st.raf) st.raf = requestAnimationFrame(() => { st.raf = 0; if (st.dirty) draw(); });
  };
  const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
  // 沿屏幕右 / 上方向移动旋转中心（单位：米）
  function movePivot(right, up) {
    const S = st.S;
    if (!S) return;
    const cyw = Math.cos(view.yaw), syw = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    const lim = S.R * 1.6;
    view.panX = clamp(view.panX + cyw * right - sp * syw * up, -lim, lim);
    view.panY = clamp(view.panY + cp / ZS * up, S.yBase, -S.yBase);
    view.panZ = clamp(view.panZ - syw * right - sp * cyw * up, -lim, lim);
  }
  function panBy(dxPx, dyPx) {
    const s = st.fit * view.zoom;
    movePivot(-dxPx / s, dyPx / s);
  }
  function zoomAt(f, mx, my) {
    const z0 = view.zoom, z1 = clamp(z0 * f, 0.45, plan ? 40 : 9);
    if (z1 === z0) return;
    if (mx != null && st.w) {
      const d = 1 / (st.fit * z0) - 1 / (st.fit * z1);
      movePivot((mx - st.w * 0.5) * d, -(my - st.h * 0.5) * d);
    }
    view.zoom = z1;
  }
  function goTo(target) {
    st.tween = null;
    st.idle = 0;
    const to = Object.assign({}, view, target);
    to.yaw = view.yaw + wrapAngle(to.yaw - view.yaw);
    if (plan || reduced.matches) { Object.assign(view, to); requestDraw(); return; }
    st.tween = { from: Object.assign({}, view), to, t: 0 };
    requestDraw();
  }
  function preset(name) {
    if (name === 'top') goTo({ pitch: 1.45 });
    else if (name === 'side') goTo({ pitch: 0.03 });
    else if (name === 'iso') goTo({ yaw: DEF.yaw, pitch: DEF.pitch });
    else goTo({ yaw: DEF.yaw, pitch: DEF.pitch, zoom: 1, panX: 0, panY: 0, panZ: 0 });
  }
  const touched = () => { st.idle = 0; st.tween = null; };

  // ---------- 输入 ----------
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button > 2) return;
    e.preventDefault();
    try { cv.focus({ preventScroll: true }); } catch (err) {}
    drag.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    if (drag.ptrs.size === 1) drag.mode = e.button === 2 || e.button === 1 || e.shiftKey ? 'pan' : 'orbit';
    else {
      const [a, b] = [...drag.ptrs.values()];
      drag.mode = 'pinch'; drag.dist = Math.hypot(a.x - b.x, a.y - b.y);
      drag.mx = (a.x + b.x) * 0.5; drag.my = (a.y + b.y) * 0.5;
    }
    if (plan) drag.tap = drag.mode === 'orbit' ? { x:e.clientX, y:e.clientY } : null;
    cv.classList.add('dragging');
    touched();
  });
  cv.addEventListener('pointermove', (e) => {
    const p = drag.ptrs.get(e.pointerId);
    if (!p) return;
    if (drag.tap) {
      if (Math.hypot(e.clientX-drag.tap.x,e.clientY-drag.tap.y) < 5) return;
      drag.tap = null;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (drag.mode === 'orbit') {
      view.yaw -= dx * 0.0075;
      view.pitch = clamp(view.pitch + dy * 0.0065, PITCH_MIN, PITCH_MAX);
    } else if (drag.mode === 'pan') panBy(dx, dy);
    else if (drag.mode === 'pinch' && drag.ptrs.size >= 2) {
      const [a, b] = [...drag.ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
      const r = cv.getBoundingClientRect();
      if (drag.dist > 4) zoomAt(d / drag.dist, mx - r.left, my - r.top);
      panBy(mx - drag.mx, my - drag.my);
      drag.dist = d; drag.mx = mx; drag.my = my;
    }
    touched();
    requestDraw();
  });
  const endDrag = (e) => {
    if (!drag.ptrs.delete(e.pointerId)) return;
    if (drag.tap && e.type === 'pointerup' && Math.hypot(e.clientX-drag.tap.x,e.clientY-drag.tap.y) < 5) {
      const r = cv.getBoundingClientRect();
      plan.pick((e.clientX-r.left)*st.w/r.width, (e.clientY-r.top)*st.h/r.height);
    }
    drag.tap = null;
    if (drag.ptrs.size === 1) {
      // 双指松开一指后继续单指旋转
      drag.mode = 'orbit';
    } else if (!drag.ptrs.size) {
      drag.mode = null;
      cv.classList.remove('dragging');
    }
  };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('lostpointercapture', endDrag);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    const r = cv.getBoundingClientRect();
    zoomAt(clamp(Math.exp(-dy * 0.0016), 0.7, 1.45), e.clientX - r.left, e.clientY - r.top);
    touched();
    requestDraw();
  }, { passive: false });
  if (!plan) cv.addEventListener('dblclick', (e) => { e.preventDefault(); preset('reset'); });
  cv.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'ArrowRight') view.yaw += (k === 'ArrowLeft' ? 1 : -1) * 0.12;
    else if (k === 'ArrowUp' || k === 'ArrowDown') view.pitch = clamp(view.pitch + (k === 'ArrowUp' ? 0.08 : -0.08), PITCH_MIN, PITCH_MAX);
    else if (k === '+' || k === '=') zoomAt(1.18);
    else if (k === '-' || k === '_') zoomAt(0.85);
    else if (k === '0' || k === 'Home') { preset('reset'); e.preventDefault(); return; }
    else return;
    e.preventDefault();
    touched();
    requestDraw();
  });
  for (const b of fig.querySelectorAll('[data-holo]')) b.addEventListener('click', () => preset(b.dataset.holo));
  // 刚拖动完地图就点工具栏时，部分触屏浏览器只派发 touchend，不会合成 click。
  // 仅接管从同一按钮开始、没有拖出按钮的单指轻点，阻止浏览器再点击一次。
  let tapButton=null;
  fig.addEventListener('touchstart',e=>{
    const button=e.target.closest('.holoBtns button'), t=e.touches[0];
    tapButton=e.touches.length===1 && button && !button.disabled ?
      {button,id:t.identifier,x:t.clientX,y:t.clientY} : null;
  },{passive:true});
  fig.addEventListener('touchmove',e=>{
    const t=e.touches[0];
    if (tapButton && (e.touches.length!==1 || Math.hypot(t.clientX-tapButton.x,t.clientY-tapButton.y)>10)) tapButton=null;
  },{passive:true});
  fig.addEventListener('touchcancel',()=>{ tapButton=null; },{passive:true});
  fig.addEventListener('touchend',e=>{
    const tap=tapButton, t=e.changedTouches[0];
    tapButton=null;
    if (!tap || !e.cancelable || e.touches.length || t?.identifier!==tap.id ||
        Math.hypot(t.clientX-tap.x,t.clientY-tap.y)>10 ||
        !tap.button.contains(document.elementFromPoint(t.clientX,t.clientY))) return;
    e.preventDefault();
    tap.button.click();
  },{passive:false});

  // ---------- 对外 ----------
  return {
    // 主菜单与岸上电脑共用画布和交互，切换时按当前存档重建场景。
    show(game, host = fig.parentNode) {
      UI.syncPlayerButtons();
      if (fig.parentNode !== host) host.insertBefore(fig, host.querySelector('#menuShout'));
      st.w = 0;                       // 下次绘制时重新装框
      view.zoom = 1; view.panX = view.panY = view.panZ = 0;
      st.idle = 0; st.tween = null;
      this.refresh(true);
    },
    refresh(force=false) {
      if (!force && (!st.S || !fig.getClientRects().length)) return;
      const S=st.S=build(game);
      refit();
      if (plan) { draw(); return; }
      $('surveyId').textContent='#'+game.world.seed+'　 /　 '+(game.explore.frac*100).toFixed(1)+'%';
      $('menuMapEmpty').classList.toggle('hidden', S.explored);
      $('holoStats').textContent = S.explored
        ? `已测绘洞道 ${S.km < 1 ? Math.round(S.km * 1000) + ' m' : S.km.toFixed(2) + ' km'} · 最深 ${(-S.deepest).toFixed(0)} m`
        : '等待第一次下潜';
      draw();
    },
    resize() { if (st.S) { st.w = 0; draw(); } },
    // 每帧（菜单状态）调用：自动缓转、过渡动画、全息动效
    tick(dt) {
      if (!st.S || !fig.getClientRects().length) return;          // 菜单隐藏（figure 是 fixed，不能用 offsetParent 判断）
      if (!$('panel').classList.contains('hidden')) return;    // 面板盖住时不刷新
      const still = reduced.matches;
      st.t += dt; st.idle += dt;
      if (st.tween) {
        const tw = st.tween;
        tw.t = Math.min(1, tw.t + dt / 0.6);
        const e = 1 - (1 - tw.t) ** 3;
        for (const k of Object.keys(tw.to)) view[k] = lerp(tw.from[k], tw.to[k], e);
        if (tw.t >= 1) st.tween = null;
        st.dirty = true;
      } else if (!still && !drag.mode && st.idle > 6) {
        view.yaw -= dt * 0.07 * smooth(6, 9, st.idle);
      }
      // 主菜单只给空闲转动限帧，拖动、缩放和视角过渡保持即时响应。
      if (!st.dirty && performance.now()-st.lastDraw < (MOBILE_RENDER?95:60) && preview()) return;
      if (st.glitch > 0) st.glitch -= dt;
      else if (!still && (st.nextGlitch -= dt) <= 0) { st.glitch = 0.07 + Math.random() * 0.09; st.nextGlitch = 7 + Math.random() * 9; }
      if ((still && !st.dirty && !game.coop?.trip.markers) || performance.now() - st.lastDraw < 4) return;
      draw();
    },
    view,
  };
}
const HoloMap = createHoloMap($('menuMap'));
