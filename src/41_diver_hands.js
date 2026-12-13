// =====================================================================
//  主角双手（右手 + 左手）、哑光氯丁橡胶潜水手套、前臂袖口、腕表/指北针与主洞穴灯
//  纯有机连续蒙皮建模：零金属光泽、零球形机械关节，柔和双色哑光潜水布料质感
// =====================================================================
const DiverHands = (() => {
  let _THREE = typeof THREE !== 'undefined' ? THREE : null;
  let _patchMaterial = typeof patchMaterial !== 'undefined' ? patchMaterial : null;
  let _ALL_PATCHED = typeof ALL_PATCHED !== 'undefined' ? ALL_PATCHED : null;
  let _renderer = typeof renderer !== 'undefined' ? renderer : null;
  let _assets = null;

  function ensureEnv() {
    if (!_THREE && typeof THREE !== 'undefined') _THREE = THREE;
    if (!_patchMaterial && typeof patchMaterial !== 'undefined') _patchMaterial = patchMaterial;
    if (!_ALL_PATCHED && typeof ALL_PATCHED !== 'undefined') _ALL_PATCHED = ALL_PATCHED;
    if (!_renderer && typeof renderer !== 'undefined') _renderer = renderer;
    if (!_THREE) throw new Error('DiverHands: THREE is not initialized');
  }

  function init(ctx = {}) {
    if (ctx.THREE) _THREE = ctx.THREE;
    if (ctx.patchMaterial) _patchMaterial = ctx.patchMaterial;
    if (ctx.ALL_PATCHED) _ALL_PATCHED = ctx.ALL_PATCHED;
    if (ctx.renderer) _renderer = ctx.renderer;
    _assets = null;
  }

  function clampVal(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerpVal(a, b, t) { return a + (b - a) * t; }
  function smoothStep(a, b, x) { const t = clampVal((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  // ---------- 程序纹理（严格 sRGB 编码 + 中高明度织物贴图，杜绝 color*map 叠暗变黑） ----------
  function makeCanvasTex(w, h, draw, repX = 1, repY = 1, isColor = true) {
    const T = _THREE;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    draw(cv.getContext('2d'), w, h);
    const tex = new T.CanvasTexture(cv);
    if (isColor && T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
    tex.wrapS = repX > 1 ? T.RepeatWrapping : T.ClampToEdgeWrapping;
    tex.wrapT = repY > 1 ? T.RepeatWrapping : T.ClampToEdgeWrapping;
    tex.repeat.set(repX, repY);
    if (_renderer && _renderer.capabilities) {
      tex.anisotropy = Math.min(8, _renderer.capabilities.getMaxAnisotropy());
    }
    tex.needsUpdate = true;
    return tex;
  }

  // ---------- 握灯手的骨架（灯轴 = +Z，灯头在 -Z，单位 mm） ----------
  // 斜握：筒身从掌根小鱼际斜穿掌心到食指根，四指绕筒身包住，拇指顺着筒身压在开关上，
  // 手背朝 +X。手腕基本伸直（只留握筒时自然的一点尺偏），前臂顺着手背的方向接出去，筒尾从手腕旁伸出。
  const GRIP_A = 40 * Math.PI / 180;                             // 指根连线与灯轴的夹角
  const GRIP_U = [0, -Math.cos(GRIP_A), -Math.sin(GRIP_A)];      // 掌骨方向：腕 → 指根
  const GRIP_R = [0, Math.sin(GRIP_A), -Math.cos(GRIP_A)];       // 桡侧：小指 → 食指
  const GRIP_O = [40, 51.4, 58];                                 // 腕口中心
  const KNUCKLES = [[31, 86], [10, 88], [-11, 85], [-30, 78]];   // 食指→小指的掌指关节 (桡侧 s, 掌骨 t)
  const ULNAR_DEV = 10 * Math.PI / 180, WRIST_EXT = 0;           // 尺偏；背伸为正、屈腕为负（再大画面上就看得出手腕折了）
  // 拳头在相机空间里的朝向（弧度）：灯头向左、向上偏的角度，手背从正上方转开的角度（负 = 转向左边、正对镜头）。
  // 手在画面右下，镜头从左上方看过来，所以手背朝左上；手腕伸直时前臂从右下方进画面，和手背连成一条线，
  // 灯身斜着穿过拳头指向左上。手背越正对镜头，灯头就得越往左偏，这组值是两者的折中。
  const LENS_YAW = .655, LENS_PITCH = .131, FIST_ROLL = -1.606;
  const gripPt = (s, t, h = 0) => [
    GRIP_O[0] + h,
    GRIP_O[1] + s * GRIP_R[1] + t * GRIP_U[1],
    GRIP_O[2] + s * GRIP_R[2] + t * GRIP_U[2],
  ];
  // 掌指关节连线在掌骨方向上的位置（小指关节更靠近手腕）。
  const knuckleT = s => {
    const k = KNUCKLES;
    if (s >= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) {
      if (s >= k[i][0]) return lerpVal(k[i][1], k[i - 1][1], (s - k[i][0]) / (k[i - 1][0] - k[i][0]));
    }
    return k[k.length - 1][1];
  };
  const LIGHT_TAIL = .101;

  function buildSharedAssets() {
    if (_assets) return _assets;
    ensureEnv();
    const T = _THREE;

    // 1. 细腻中性氯丁橡胶针织布纹（与顶点双色相乘：手背石板灰蓝、掌心暖灰麂皮）
    const fabricMap = makeCanvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#dde2e7';
      g.fillRect(0, 0, w, h);
      const s = 6;
      for (let y = 0; y < h; y += s) {
        for (let x = 0; x < w; x += s) {
          const p = ((x / s) + (y / s)) & 1;
          g.fillStyle = p ? '#e7ecf0' : '#cdd4dc';
          g.fillRect(x, y, s - 1, s - 1);
        }
      }
      g.strokeStyle = 'rgba(255,255,255,0.12)';
      g.lineWidth = 1;
      for (let i = -h; i < w + h; i += 12) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
      }
    }, 5, 5, true);

    const fabricBump = makeCanvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, w, h);
      const s = 6;
      for (let y = 0; y < h; y += s) {
        for (let x = 0; x < w; x += s) {
          const p = ((x / s) + (y / s)) & 1;
          g.fillStyle = p ? '#b8b8b8' : '#585858';
          g.fillRect(x + 1, y + 1, s - 2, s - 2);
        }
      }
    }, 5, 5, false);

    // 握灯手套的手背展开图：u 绕掌一圈（0 = 掌心正中，0.5 = 手背正中），v 从腕口到指根。
    // 每根掌骨上一块分段护垫，护垫在指根处最宽；虎口一侧有一道双线缝边。
    const backMap = makeCanvasTex(1024, 1024, (g, w, h) => {
      g.scale(.65, .65);
      g.fillStyle = g.createPattern(fabricMap.image, 'repeat');
      g.fillRect(0, 0, w / .65, h / .65);
      g.resetTransform();
      g.translate(0, h); g.scale(1, -1);
      g.lineJoin = g.lineCap = 'round';
      const uOf = s => (Math.acos(clampVal(s / 42, -1, 1)) + Math.PI / 2) / (2 * Math.PI);
      const seam = new Path2D();
      seam.moveTo(uOf(40) * w, .16 * h);
      seam.quadraticCurveTo(uOf(37) * w, .5 * h, uOf(34) * w, .8 * h);
      g.strokeStyle = '#7e888e'; g.lineWidth = 15; g.stroke(seam);
      g.strokeStyle = '#eef1f2'; g.lineWidth = 4; g.setLineDash([9, 10]); g.stroke(seam);
      g.setLineDash([]);
      for (let i = 0; i < 4; i++) {
        const [s, t] = KNUCKLES[i];
        // 掌部放样的 v = (t + 8) / (指根 t + 17)，护垫止于指根前 3 mm。
        const u = uOf(s) * w, v1 = (t + 5) / (t + 17) * h, v0 = v1 - [.25, .27, .25, .2][i] * h;
        const pw = [.034, .038, .035, .03][i] * w;
        g.beginPath();
        g.moveTo(u - pw * .55, v0);
        g.quadraticCurveTo(u, v0 - pw * .5, u + pw * .55, v0);
        g.lineTo(u + pw, v1 - pw * .6);
        g.quadraticCurveTo(u, v1 + pw * .9, u - pw, v1 - pw * .6);
        g.closePath();
        g.fillStyle = '#919ba2'; g.fill();
        g.strokeStyle = '#606c74'; g.lineWidth = 6; g.stroke();
        g.strokeStyle = '#bac4ca'; g.lineWidth = 4;
        for (let y = v0 + 16; y < v1 - 10; y += 22) {
          const k = (y - v0) / (v1 - v0), hw = pw * (.45 + .45 * k);
          g.beginPath(); g.moveTo(u - hw, y); g.lineTo(u, y + 8); g.lineTo(u + hw, y); g.stroke();
        }
      }
    });

    // 每根手指独立展开 UV。背面有分段橡胶护片，两侧是双线缝边，指尖是斜纹防滑层。
    const fingerMap = makeCanvasTex(512, 768, (g, w, h) => {
      g.fillStyle = '#e5ebed'; g.fillRect(0, 0, w, h);
      g.translate(0, h); g.scale(1, -1);
      g.fillStyle = '#91999f'; g.fillRect(0, h * .8, w, h * .2);
      g.strokeStyle = '#bbc2c5'; g.lineWidth = 3;
      for (let x = -26; x < w + 26; x += 23) {
        g.beginPath(); g.moveTo(x - 13, h * .84); g.lineTo(x, h * .9); g.lineTo(x - 13, h * .98); g.stroke();
      }
      // 指背位于展开图宽度的 1/4 处。
      for (const [y, end] of [[.21,.387], [.42,.49], [.515,.664]]) {
        g.beginPath();
        if (g.roundRect) g.roundRect(59, y * h, 138, (end - y) * h, 22);
        else g.rect(59, y * h, 138, (end - y) * h);
        g.fillStyle = '#929ca1'; g.fill();
        g.strokeStyle = '#6a747a'; g.lineWidth = 6; g.stroke();
        g.strokeStyle = '#ced5d7'; g.lineWidth = 4;
        for (let j = y * h + 14; j < end * h - 9; j += 18) {
          g.beginPath(); g.moveTo(80, j); g.lineTo(128, j + 6); g.lineTo(176, j); g.stroke();
        }
      }
      for (const x of [24, 232]) {
        g.fillStyle = '#707b81'; g.fillRect(x - 9, h * .18, 18, h * .61);
        g.fillStyle = '#f7faf9';
        for (let y = h * .19; y < h * .78; y += 24) g.fillRect(x - 3, y, 6, 15);
      }
      g.fillStyle = '#676f74'; g.fillRect(0, h * .79, w, 6);
    });

    // 2. 哑光干衣/湿衣氯丁橡胶袖口细斜纹（明快石板蓝灰，水下清晰柔和）
    const sleeveMap = makeCanvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#4c5968';
      g.fillRect(0, 0, w, h);
      const grid = 14;
      g.strokeStyle = '#5a6878';
      g.lineWidth = 2;
      for (let i = 0; i <= w; i += grid) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
        g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke();
      }
      g.strokeStyle = '#414c59';
      g.lineWidth = 1;
      for (let i = 7; i < w; i += grid) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
      }
    }, 4, 4, true);

    const sleeveBump = makeCanvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#7e7e7e';
      g.fillRect(0, 0, w, h);
      const grid = 14;
      g.strokeStyle = '#b4b4b4';
      g.lineWidth = 2;
      for (let i = 0; i <= w; i += grid) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
        g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke();
      }
    }, 4, 4, false);

    // 3. 手电筒体细腻哑光滚花纹理
    const knurlMap = makeCanvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#363f49';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#4f5b67';
      g.lineWidth = 2.4;
      for (let i = -h; i < w + h; i += 14) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
        g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke();
      }
    }, 5, 3, true);

    const knurlBump = makeCanvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#606060';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#d4d4d4';
      g.lineWidth = 3;
      for (let i = -h; i < w + h; i += 14) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
        g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke();
      }
    }, 5, 3, false);

    const pm = (opts) => {
      const mat = new T.MeshStandardMaterial(opts);
      const patched = _patchMaterial ? _patchMaterial(mat, { caustic: false, hand: true }) : mat;
      if (_ALL_PATCHED && !_ALL_PATCHED.includes(patched)) _ALL_PATCHED.push(patched);
      return patched;
    };

    const mats = {
      // 核心双色哑光手套布料（roughness 0.93, metalness 0.0 -> 零金属反光！）
      gloveOrganic: pm({
        color: 0xffffff,
        vertexColors: true,
        map: fabricMap,
        bumpMap: fabricBump,
        bumpScale: 0.0014,
        roughness: 0.93,
        metalness: 0.0,
      }),
      finger: pm({ vertexColors: true, map: fingerMap, bumpMap: fabricBump, bumpScale: .0011, roughness: .86 }),
      gloveBack: pm({ vertexColors: true, map: backMap, bumpMap: fabricBump, bumpScale: .0014, roughness: .91 }),
      // 哑光潜水衣前臂袖筒
      sleeve: pm({
        color: 0xffffff,
        map: sleeveMap,
        bumpMap: sleeveBump,
        bumpScale: 0.0018,
        roughness: 0.94,
        metalness: 0.0,
      }),
      // 哑光腕带魔术贴 & 耐磨肘布贴片
      cuffStrap: pm({ color: 0x3b444f, bumpMap: fabricBump, bumpScale: 0.0015, roughness: 0.93, metalness: 0.0 }),
      cuffTrim: pm({ color: 0x303740, roughness: 0.90, metalness: 0.0 }),
      amberTab: pm({ color: 0xc48b32, roughness: 0.88, metalness: 0.0 }),
      seamLine: pm({ color: 0x627080, roughness: 0.94, metalness: 0.0 }),
      // 哑光工程塑料腕表壳 & 弹性绳（拒绝金属高光刺眼）
      compBody: pm({ color: 0x2f3740, roughness: 0.78, metalness: 0.06 }),
      compBezel: pm({ color: 0x46515c, roughness: 0.65, metalness: 0.14 }),
      bungee: pm({ color: 0x262c32, roughness: 0.92, metalness: 0.0 }),
      // 手电筒身（适度阳极氧化缎面，非镜面铬）
      lightKnurl: pm({ color: 0xffffff, map: knurlMap, bumpMap: knurlBump, bumpScale: 0.0020, roughness: 0.52, metalness: 0.34 }),
      lightAnod: pm({ color: 0x323b44, roughness: 0.46, metalness: 0.42 }),
      lightHead: pm({ color: 0x45505c, roughness: 0.40, metalness: 0.50 }),
      steel: pm({ color: 0x8f9ba6, roughness: 0.30, metalness: 0.78 }),
      brass: pm({ color: 0xa68544, roughness: 0.38, metalness: 0.68 }),
      orangePip: pm({ color: 0xd4622a, roughness: 0.55, metalness: 0.08 }),
      reflector: pm({ color: 0xc2d0d8, roughness: 0.16, metalness: 0.92 }),
      cord: pm({ color: 0x282e35, roughness: 0.86, metalness: 0.0 }),
    };

    _assets = { mats };
    return _assets;
  }

  function addM(parent, geo, mat, fn) {
    const m = new _THREE.Mesh(geo, mat);
    if (fn) fn(m);
    parent.add(m);
    return m;
  }

  // ---------- 通用网格构建：支持逐顶点双色布料着色（手背石板灰蓝 / 掌心暖灰麂皮） ----------
  const LIN_BACK = new _THREE.Color(0x415462);

  function buildLoftedGeometry(rings, { capStart = false, capEnd = false, ringColors = null, autoFixWinding = true } = {}) {
    const T = _THREE;
    const nR = rings.length;
    const nS = rings[0].length;

    if (autoFixWinding && nR >= 2) {
      const midI = Math.min(nR - 2, Math.floor(nR / 2));
      const rA = rings[midI], rB = rings[midI + 1];
      const cx = rA.reduce((s, p) => s + p.x, 0) / nS;
      const cy = rA.reduce((s, p) => s + p.y, 0) / nS;
      const cz = rA.reduce((s, p) => s + p.z, 0) / nS;
      const e1 = new T.Vector3().subVectors(rA[1], rA[0]);
      const e2 = new T.Vector3().subVectors(rB[0], rA[0]);
      const nrm = new T.Vector3().crossVectors(e1, e2);
      const out = new T.Vector3(rA[0].x - cx, rA[0].y - cy, rA[0].z - cz);
      if (nrm.dot(out) < 0) {
        rings.forEach(r => r.reverse());
        if (ringColors) ringColors.forEach(c => c.reverse());
      }
    }

    const positions = [];
    const uvs = [];
    const colors = ringColors ? [] : null;
    const indices = [];

    for (let i = 0; i < nR; i++) {
      const v = nR > 1 ? i / (nR - 1) : 0;
      const ring = rings[i];
      const cRing = ringColors ? ringColors[i] : null;
      for (let j = 0; j <= nS; j++) {
        const jj = j % nS;
        const pt = ring[jj];
        positions.push(pt.x, pt.y, pt.z);
        uvs.push(j / nS, v);
        if (colors) {
          const c = cRing[jj];
          colors.push(c.r, c.g, c.b);
        }
      }
    }

    const stride = nS + 1;
    for (let i = 0; i < nR - 1; i++) {
      for (let j = 0; j < nS; j++) {
        const a = i * stride + j;
        const b = i * stride + j + 1;
        const c = (i + 1) * stride + j + 1;
        const d = (i + 1) * stride + j;
        indices.push(a, b, c, a, c, d);
      }
    }

    const addCap = (ringIdx, flip) => {
      const ring = rings[ringIdx];
      const cRing = ringColors ? ringColors[ringIdx] : null;
      let cx = 0, cy = 0, cz = 0, cr = 0, cg = 0, cb = 0;
      for (let j = 0; j < nS; j++) {
        cx += ring[j].x; cy += ring[j].y; cz += ring[j].z;
        if (cRing) { cr += cRing[j].r; cg += cRing[j].g; cb += cRing[j].b; }
      }
      cx /= nS; cy /= nS; cz /= nS; cr /= nS; cg /= nS; cb /= nS;
      const centerIdx = positions.length / 3;
      positions.push(cx, cy, cz);
      uvs.push(0.5, flip ? 1 : 0);
      if (colors) colors.push(cr, cg, cb);
      const base = positions.length / 3;
      for (let j = 0; j < nS; j++) {
        const p = ring[j];
        positions.push(p.x, p.y, p.z);
        uvs.push(0.5 + 0.5 * Math.cos(j / nS * Math.PI * 2), 0.5 + 0.5 * Math.sin(j / nS * Math.PI * 2));
        if (colors) colors.push(cRing[j].r, cRing[j].g, cRing[j].b);
      }
      for (let j = 0; j < nS; j++) {
        const p0 = base + j;
        const p1 = base + ((j + 1) % nS);
        if (flip) indices.push(centerIdx, p0, p1);
        else indices.push(centerIdx, p1, p0);
      }
    };

    if (capStart) addCap(0, false);
    if (capEnd) addCap(nR - 1, true);

    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    if (colors) geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function makeCurveFrames(points, upHint) {
    const T = _THREE;
    const n = points.length;
    const tangents = [];
    for (let i = 0; i < n; i++) {
      const pPrev = points[Math.max(0, i - 1)];
      const pNext = points[Math.min(n - 1, i + 1)];
      tangents.push(new T.Vector3().subVectors(pNext, pPrev).normalize());
    }
    const frames = [];
    let u = new T.Vector3().crossVectors(upHint, tangents[0]);
    if (u.lengthSq() < 1e-5) u = new T.Vector3().crossVectors(new T.Vector3(1, 0, 0), tangents[0]);
    u.normalize();
    let v = new T.Vector3().crossVectors(tangents[0], u).normalize();
    if (new T.Vector3().crossVectors(u, v).dot(tangents[0]) < 0) v.negate();
    frames.push({ c: points[0].clone(), t: tangents[0], u: u.clone(), v: v.clone() });

    const q = new T.Quaternion();
    for (let i = 1; i < n; i++) {
      q.setFromUnitVectors(tangents[i - 1], tangents[i]);
      u = u.clone().applyQuaternion(q).normalize();
      u.addScaledVector(tangents[i], -u.dot(tangents[i])).normalize();
      v = new T.Vector3().crossVectors(tangents[i], u).normalize();
      frames.push({ c: points[i].clone(), t: tangents[i], u, v });
    }
    return frames;
  }

  // 手套的控制点以握把为原点，单位 mm。沿指骨扫掠截面，保留指节、指腹和指尖的不同厚度。
  // 静止和用力两种姿态共用拓扑，交给 GPU 插值，避免每帧重建手指和法线。
  const LIGHT_GRIP_MM = 22.5, SWITCH_ANGLE = .18, SWITCH_Z = -.033, SWITCH_TRAVEL_MM = 1.6;
  function makeGlove(parent, mats, dpv, side) {
    const T = _THREE, V = T.Vector3;
    const glove = new T.Group();
    glove.scale.set(side, 1, 1);
    parent.add(glove);
    const shell = new T.Color(0x485d6c), suede = new T.Color(0x65747a);
    const rubber = new T.Color(0x42596a), trim = new T.Color(0xe89136);
    const thread = new T.Color(0xa1bbc0);
    const bell = (x, w) => Math.exp(-Math.pow(x / w, 2));
    const signedPow = x => Math.sign(x) * Math.pow(Math.abs(x), 0.83);

    const palm = [], colors = [];
    if (dpv) {
      // 推进器握把：掌骨向指根扇形展开，虎口沿握把内侧收拢，掌根过渡到袖口椭圆。
      // z, 中心 x/y, 半厚/半宽, 沿掌缘的弯曲量
      const sections = [
        [-14, 29, 3, 3, 31, 0], [-8, 30, 0, 11, 41, 0], [2, 31, -1, 14, 45, 0],
        [14, 31, -3, 17, 46, 2], [26, 28, -6, 22, 44, 5], [38, 24, -10, 26, 38, 5],
        [50, 25, -14, 24, 31, 4], [62, 27, -17, 23, 29, 1], [76, 30, -21, 22, 28, 0]
      ];
      const sides = 40;
      for (let i = 0; i < sections.length; i++) {
        const [z, x, y, rx, ry, bend] = sections[i];
        const ring = [], shades = [];
        for (let j = 0; j < sides; j++) {
          const a = j / sides * 2 * Math.PI, c = signedPow(Math.cos(a)), s = signedPow(Math.sin(a));
          // 四个掌指关节在拳峰处最清晰，向手腕平滑消退。
          const ridge = Math.cos((y + s * ry - 9) * .28);
          const relief = Math.max(c,0) * (1.3 * ridge + 1) * bell(z,38);
          ring.push(new V(x + rx*c - bend*s*s + relief, y + ry*s, z).multiplyScalar(.001));
          const color = shell.clone().lerp(suede, .45 * smoothStep(0, -0.36, c));
          if (i === sections.length - 3) color.lerp(rubber, .5);
          if (j === 34 || j === 6) color.copy(thread);
          shades.push(color.multiplyScalar(0.72 + 0.22 * c + 0.06 * ridge));
        }
        palm.push(ring); colors.push(shades);
      }
    } else {
      // 握灯手掌：截面垂直于掌骨方向（GRIP_U），从腕口一直放样到指根。
      // 每一圈按 λ 在「腕口 → 该处指根」之间取位置，所以小指一侧的掌缘比食指一侧短。
      // 截面零点在掌心正中（接缝贴着筒身），手背正中在 u = 0.5。
      const sides = 56, rows = 54;
      for (let i = 0; i <= rows; i++) {
        const lam = i / rows;
        const ring = [], shades = [];
        for (let j = 0; j < sides; j++) {
          const a = j / sides * 2 * Math.PI - Math.PI / 2;
          const c = signedPow(Math.cos(a)), s = signedPow(Math.sin(a));
          const tEnd = knuckleT(42 * c);
          const t = -8 + lam * (tEnd + 17);
          // 半宽（桡-尺向）、手背侧和掌心侧的半厚
          const w = 29 + 14 * smoothStep(-4, 48, t);
          const hd = 20 - 6.5 * smoothStep(0, 45, t);
          const hv = 21 - 7.5 * smoothStep(0, 62, t);
          // 指根处收成圆头，手指从里面长出来。
          const e = Math.max(0, t - tEnd + 2) / 11;
          const end = Math.sqrt(Math.max(.02, 1 - e * e));
          const sx = w * c * end;
          let h = (s > 0 ? hd : hv) * s * end;
          // 大鱼际、小鱼际向掌心鼓起，包住筒身两侧。
          h -= Math.max(-s, 0) * (7 * bell(c - .62, .38) * bell(t - 30, 20) + 5 * bell(c + .66, .38) * bell(t - 24, 22));
          // 拳峰：四个掌指关节在手背上的隆起，以及向手腕消退的掌骨棱。
          let ridge = 0;
          for (const [ks, kt] of KNUCKLES) {
            ridge += bell(sx - ks, 8) * (3.6 * bell(t - kt + 2, 6) + 1.1 * smoothStep(28, 76, t));
          }
          h += Math.max(s, 0) * ridge;
          ring.push(new V(...gripPt(sx, t, h)).multiplyScalar(.001));
          const color = shell.clone().lerp(suede, .5 * smoothStep(0, -0.4, s));
          shades.push(color.multiplyScalar(0.72 + 0.2 * s + 0.05 * ridge));
        }
        palm.push(ring); colors.push(shades);
      }
    }
    // 只在建模时处理两种姿态。手套受力处贴合筒面，指背仍保留圆弧。
    function fitGrip(attr) {
      if (dpv) return;
      const surface = LIGHT_GRIP_MM * .001 + .0003; // 包括滚花层
      for (let i = 0; i < attr.count; i++) {
        const x = attr.getX(i), y = attr.getY(i), z = attr.getZ(i);
        const r = Math.hypot(x, y);
        if (z > LIGHT_TAIL || z < -.049 || r >= surface || r < 1e-6) continue;
        attr.setXY(i, x * surface / r, y * surface / r);
      }
    }
    const palmGeo = buildLoftedGeometry(palm, { capStart: true, capEnd: true, ringColors: colors });
    fitGrip(palmGeo.attributes.position);
    if (!dpv) palmGeo.computeVertexNormals();
    addM(glove, palmGeo, dpv ? mats.gloveOrganic : mats.gloveBack);

    function digit(path, up, radius, thumb, squeeze) {
      const rows = 44, sides = 24;
      const frames = makeCurveFrames(new T.CatmullRomCurve3(path.map(p => new V(...p))).getSpacedPoints(rows), new V(...up));
      const rings = [], colors = [], offsets = [];
      for (let i = 0; i <= rows; i++) {
        const f = i / rows, fr = frames[i];
        const pad = Math.sqrt(Math.max(.0001, 1 - Math.pow(Math.max(0, (f - .88) / .12), 2)));
        const joint = bell(f - .46, .075) + (thumb ? 0 : .75 * bell(f - .72, .056));
        const flex = bell(f - .40, .019) + bell(f - .50, .018) + (thumb ? 0 : bell(f - .68, .016));
        const root = thumb ? .32 + .68 * smoothStep(0, .16, f) : (dpv ? 1 : .52 + .48 * smoothStep(0, .08, f));
        const r = radius * root * pad * (1.06 - .24 * f + .07 * joint + .06 * bell(f - .83, .1)
          + (thumb ? (dpv ? .51 : .59) : .14) * bell(f, dpv ? .26 : .32));
        const ring = [], shades = [];
        for (let j = 0; j < sides; j++) {
          const a = j * 2 * Math.PI / sides, u = signedPow(Math.cos(a)), v = signedPow(Math.sin(a));
          const guard = smoothStep(.33, .78, v) * smoothStep(.11, .2, f) * (1 - smoothStep(.76, .82, f));
          const rib = guard * (1 - flex) * (.65 + .35 * Math.cos(f * 68));
          const seam = j === 1 || j === 11;
          const h = r * (v < 0 ? .83 : 1) * (1 - .064 * flex) + pad * (rib + (seam ? .48 : 0));
          ring.push(fr.c.clone().addScaledVector(fr.u, u * r).addScaledVector(fr.v, v * h).multiplyScalar(.001));
          const col = shell.clone().lerp(suede, smoothStep(.12, -.38, v));
          col.lerp(rubber, guard * .84).lerp(rubber, smoothStep(.78, .84, f) * .95);
          if (seam && f < .78 && (!thumb || f > .26)) col.lerp(thread, .44);
          if ((i === 32 || i === 33) && v > .24 && (thumb || j < 7)) col.copy(trim);
          col.multiplyScalar((.68 + .32 * Math.abs(v)) * (1 - .46 * flex) * (.62 + .38 * smoothStep(0, .28, f)) * (1 + .26 * rib));
          shades.push(col);
        }
        rings.push(ring); colors.push(shades);
        offsets.push(squeeze(f, fr).multiplyScalar(.001));
      }
      const geo = buildLoftedGeometry(rings, { capStart: true, capEnd: true, ringColors: colors });
      const target = geo.attributes.position.clone();
      for (let i = 0; i < target.count; i++) {
        const row = Math.floor(i / (sides + 1));
        const d = offsets[row === rows + 1 ? 0 : Math.min(row, rows)];
        target.setXYZ(i, target.getX(i) + d.x, target.getY(i) + d.y, target.getZ(i) + d.z);
      }
      fitGrip(geo.attributes.position);
      fitGrip(target);
      if (!dpv) geo.computeVertexNormals();
      // 法线也跟随形变，按压开关时高光沿着指背移动。
      const pressed = new T.BufferGeometry().setIndex(geo.index).setAttribute('position', target);
      pressed.computeVertexNormals();
      geo.morphAttributes.position = [target];
      geo.morphAttributes.normal = [pressed.attributes.normal];
      return addM(glove, geo, mats.finger);
    }

    const fingers = [];
    for (let i = 0; i < 4; i++) {
      const radius = [11.5, 11.9, 11.2, 9.9][i];
      if (dpv) {
        const trigger = i === 0, path = [];
        for (let k = 0; k <= 10; k++) {
          const t = k / 10, a = .28 - t * [3.47, 4.42, 4.25, 3.95][i];
          const r = 18 + radius * (.88 - .21 * t) + 2.5 * bell(t, .2);
          path.push([Math.cos(a) * r, [32, 9, -13, -34][i] + (i - 1.7) * t * 2 - (trigger ? 5 * t : 0),
            Math.sin(a) * r - (trigger ? 13.5 * bell(a + 1.57, .72) : 0)]);
        }
        fingers.push(digit(path, [1, 0, .28], radius, false,
          (f, fr) => trigger ? new V(0, -1.1, 4.4).multiplyScalar(bell(f - .58, .24))
            : fr.v.clone().multiplyScalar(-1.45 * smoothStep(.13, .85, f))));
      } else {
        // 手指从掌指关节出发，在垂直于指根连线的平面里绕筒身弯曲（斜握时这个平面相对灯轴倾斜），
        // 依次经过近端指节、中节和远节，指尖回到筒身另一侧、朝向掌根。
        const bend = [
          [0, -31, -67, -100, -135, -169, -193],
          [0, -32, -69, -104, -140, -173, -195],
          [0, -32, -67, -100, -134, -162, -182],
          [0, -30, -61, -90, -118, -143, -161]
        ][i];
        const [ks, kt] = KNUCKLES[i];
        const K = gripPt(ks, kt);
        const a0 = Math.atan2(K[1], K[0]), tilt = Math.tan(GRIP_A);
        const path = bend.map((degrees, k) => {
          if (k === 0) return K;
          const a = a0 + degrees * Math.PI / 180, t = k / 6;
          const r = LIGHT_GRIP_MM + radius * (.87 - .18*t) + [10, 5, 1.1, 1.5, .85, .25, 0][k];
          const y = r * Math.sin(a);
          return [r * Math.cos(a), y, K[2] + (y - K[1]) * tilt];
        });
        fingers.push(digit(path, [Math.cos(a0), Math.sin(a0), 0], radius, false,
          (f, fr) => fr.v.clone().multiplyScalar(-.85 * smoothStep(.16, .84, f))));
      }
    }
    const thumb = dpv
      ? digit([[22, -12, 51], [18, 6, 43], [15, 20, 36], [4, 32, 30], [-14, 38, 28], [-28, 36, 20], [-34, 24, 11]],
          [0, .6, .8], 14, true, f => new V(-3, 4, 3).multiplyScalar(smoothStep(.15, .9, f)))
      // 拇指从大鱼际抬起，顺着筒身朝灯头方向伸出，指腹压在开关上，指尖略微绕向筒身另一侧。
      : digit([gripPt(24, 20, -4), gripPt(36, 38, -12), [14, 31, -12], [2, 33, -26], [-9, 31.5, -37], [-16, 28, -44]],
          [.25, .97, 0], 13.7, true, f => new V(Math.sin(SWITCH_ANGLE), -Math.cos(SWITCH_ANGLE), -.32)
            .multiplyScalar(SWITCH_TRAVEL_MM * smoothStep(.46, .93, f)));
    return {
      setGrip(t) { for (const m of fingers) m.morphTargetInfluences[0] = clampVal(t, 0, 1); },
      setSwitch(t) { thumb.morphTargetInfluences[0] = clampVal(t, 0, 1); }
    };
  }

  function buildDiveComputerCanvas() {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 192;
    const ctx = cv.getContext('2d');
    const tex = new _THREE.CanvasTexture(cv);
    if (_THREE.SRGBColorSpace) tex.colorSpace = _THREE.SRGBColorSpace;
    tex.minFilter = _THREE.LinearFilter;
    tex.magFilter = _THREE.LinearFilter;
    let lastKey = '';

    const update = (data = {}) => {
      const depth = Math.max(0, data.depth ?? 24.6);
      const timeSec = Math.max(0, Math.floor(data.diveTime ?? 845));
      const bar = Math.max(0, Math.round(data.bar ?? 158));
      const ndl = data.ndl ?? 28;
      const ceil = data.ceil ?? 0;
      const bat = clampVal(data.bat ?? 84, 0, 100);
      const po2 = data.po2 ?? 0.73;
      const gas = data.gas || 'AIR 21%';
      const key = `${depth.toFixed(1)}|${timeSec}|${bar}|${Math.round(ndl)}|${ceil.toFixed(1)}|${Math.round(bat)}|${po2.toFixed(2)}|${gas}`;
      if (key === lastKey) return;
      lastKey = key;

      const w = 256, h = 192;
      ctx.fillStyle = '#040b0e';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#153a44';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, w - 8, h - 8);

      ctx.fillStyle = '#538a96';
      ctx.font = 'bold 14px Consolas, monospace';
      ctx.fillText('DEPTH', 16, 26);
      ctx.fillText('DIVE TIME', 120, 26);

      const bx = 216, by = 14;
      ctx.strokeStyle = bat > 20 ? '#3ee6a8' : '#ff4c42';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, 24, 12);
      ctx.fillStyle = bat > 20 ? '#3ee6a8' : '#ff4c42';
      ctx.fillRect(bx + 24, by + 3, 3, 6);
      ctx.fillRect(bx + 2, by + 2, Math.max(1, (bat / 100) * 20), 8);

      ctx.fillStyle = '#d7fbff';
      ctx.font = 'bold 46px Consolas, monospace';
      ctx.fillText(depth.toFixed(1), 14, 74);
      ctx.fillStyle = '#6ec2d0';
      ctx.font = 'bold 18px Consolas, monospace';
      ctx.fillText('m', 112, 74);

      const mm = String(Math.floor(timeSec / 60)).padStart(2, '0');
      const ss = String(timeSec % 60).padStart(2, '0');
      ctx.fillStyle = '#9ce6f0';
      ctx.font = 'bold 34px Consolas, monospace';
      ctx.fillText(`${mm}:${ss}`, 132, 72);

      ctx.strokeStyle = '#113038';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(14, 90); ctx.lineTo(w - 14, 90); ctx.stroke();

      if (ceil > 0.2) {
        ctx.fillStyle = '#ff9838';
        ctx.font = 'bold 13px Consolas, monospace';
        ctx.fillText('DECO STOP', 16, 110);
        ctx.fillStyle = '#ffb85c';
        ctx.font = 'bold 30px Consolas, monospace';
        ctx.fillText(`${Math.ceil(ceil / 3) * 3}m`, 16, 142);
      } else {
        ctx.fillStyle = '#538a96';
        ctx.font = 'bold 13px Consolas, monospace';
        ctx.fillText('NDL', 16, 110);
        ctx.fillStyle = ndl < 8 ? '#ffae38' : '#3ee6a8';
        ctx.font = 'bold 30px Consolas, monospace';
        ctx.fillText(ndl >= 99 ? '99+' : `${Math.max(0, Math.round(ndl))}`, 16, 142);
      }

      ctx.fillStyle = '#538a96';
      ctx.font = 'bold 13px Consolas, monospace';
      ctx.fillText('TANK', 132, 110);
      ctx.fillStyle = bar < 50 ? '#ff5040' : bar < 90 ? '#ffb83c' : '#57f0c8';
      ctx.font = 'bold 28px Consolas, monospace';
      ctx.fillText(`${bar}`, 132, 140);
      ctx.fillStyle = '#6ec2d0';
      ctx.font = 'bold 13px Consolas, monospace';
      ctx.fillText('BAR', 194, 140);

      ctx.fillStyle = '#0b1d24';
      ctx.fillRect(14, 154, w - 28, 24);
      ctx.fillStyle = '#4ad2e6';
      ctx.font = 'bold 14px Consolas, monospace';
      ctx.fillText(`${gas.toUpperCase()}  PO2 ${po2.toFixed(2)}`, 24, 171);

      tex.needsUpdate = true;
    };

    update();
    return { cv, ctx, tex, update };
  }

  // ---------- 实时液体阻尼腕表指北针（左前臂） ----------
  function buildCompassCanvas() {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const ctx = cv.getContext('2d');
    const cx = 128, cy = 128;

    const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, 120);
    bg.addColorStop(0, '#0f2128');
    bg.addColorStop(0.75, '#0a161b');
    bg.addColorStop(1, '#14262e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 256);

    for (let deg = 0; deg < 360; deg += 5) {
      const a = (deg - 90) * Math.PI / 180;
      const major = deg % 30 === 0;
      const mid = deg % 10 === 0;
      const r0 = major ? 90 : mid ? 99 : 107;
      const r1 = 117;
      ctx.strokeStyle = major ? '#96ffe6' : mid ? '#52baa6' : '#2d665f';
      ctx.lineWidth = major ? 3.2 : 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }

    const cardinals = [
      { deg: 0, label: 'N', color: '#ff6440' },
      { deg: 90, label: 'E', color: '#a8ffeb' },
      { deg: 180, label: 'S', color: '#a8ffeb' },
      { deg: 270, label: 'W', color: '#a8ffeb' },
    ];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const c of cardinals) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(c.deg * Math.PI / 180);
      if (c.deg === 0) {
        ctx.fillStyle = '#ff6440';
        ctx.beginPath();
        ctx.moveTo(0, -88); ctx.lineTo(-10, -66); ctx.lineTo(10, -66); ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = c.color;
      ctx.font = 'bold 26px Consolas, monospace';
      ctx.fillText(c.label, 0, -48);
      ctx.restore();
    }

    ctx.strokeStyle = '#3f8a7d';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, 22, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 30, cy); ctx.lineTo(cx + 30, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - 30); ctx.lineTo(cx, cy + 30); ctx.stroke();
    ctx.fillStyle = '#89ffe4';
    ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill();

    const tex = new _THREE.CanvasTexture(cv);
    if (_THREE.SRGBColorSpace) tex.colorSpace = _THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function makeWatchBasis(armDir, upDir) {
    const T = _THREE;
    const yAxis = armDir.clone().negate().normalize();
    const xAxis = new T.Vector3().crossVectors(yAxis, upDir).normalize();
    const zAxis = new T.Vector3().crossVectors(xAxis, yAxis).normalize();
    return new T.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  }

  function buildDiveComputerMount(parent, at, armDir, upDir, sleeveR, mats) {
    const T = _THREE;
    const grp = new T.Group();
    grp.position.copy(at);
    grp.quaternion.setFromRotationMatrix(makeWatchBasis(armDir, upDir));
    parent.add(grp);

    for (const yOff of [-0.018, 0.018]) {
      const pts = [];
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        pts.push(new T.Vector3(Math.sin(a) * sleeveR * 1.03, yOff, Math.cos(a) * sleeveR * 1.03));
      }
      addM(grp, new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 24, 0.0026, 6, true), mats.bungee);
    }

    const mountZ = sleeveR + 0.008;
    const bw = 0.054, bh = 0.044, br = 0.006;
    const shape = new T.Shape();
    shape.moveTo(-bw / 2 + br, -bh / 2);
    shape.lineTo(bw / 2 - br, -bh / 2);
    shape.quadraticCurveTo(bw / 2, -bh / 2, bw / 2, -bh / 2 + br);
    shape.lineTo(bw / 2, bh / 2 - br);
    shape.quadraticCurveTo(bw / 2, bh / 2, bw / 2 - br, bh / 2);
    shape.lineTo(-bw / 2 + br, bh / 2);
    shape.quadraticCurveTo(-bw / 2, bh / 2, -bw / 2, bh / 2 - br);
    shape.lineTo(-bw / 2, -bh / 2 + br);
    shape.quadraticCurveTo(-bw / 2, -bh / 2, -bw / 2 + br, -bh / 2);

    const bodyGeo = new T.ExtrudeGeometry(shape, { depth: 0.013, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 });
    bodyGeo.translate(0, 0, mountZ - 0.0065);
    addM(grp, bodyGeo, mats.compBody);

    addM(grp, new T.BoxGeometry(bw + 0.001, bh + 0.001, 0.002), mats.compBezel, m => {
      m.position.z = mountZ + 0.0076;
    });
    for (const sx of [-1, 1]) {
      addM(grp, new T.BoxGeometry(0.0036, 0.012, 0.006), mats.compBezel, m => {
        m.position.set(sx * (bw / 2 + 0.0025), 0, mountZ + 0.0015);
      });
    }

    const diveComp = buildDiveComputerCanvas();
    const scrMat = new T.MeshBasicMaterial({ map: diveComp.tex, color: 0x9faeb4 });
    const screenMesh = addM(grp, new T.PlaneGeometry(0.043, 0.033), scrMat, m => {
      m.position.z = mountZ + 0.0092;
    });

    return { group: grp, screenMesh, diveComp };
  }

  function buildWristCompassMount(parent, at, armDir, upDir, sleeveR, mats) {
    const T = _THREE;
    const grp = new T.Group();
    grp.position.copy(at);
    grp.quaternion.setFromRotationMatrix(makeWatchBasis(armDir, upDir));
    parent.add(grp);

    for (const yOff of [-0.017, 0.017]) {
      const pts = [];
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        pts.push(new T.Vector3(Math.sin(a) * sleeveR * 1.03, yOff, Math.cos(a) * sleeveR * 1.03));
      }
      addM(grp, new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 24, 0.0026, 6, true), mats.bungee);
    }

    const mountZ = sleeveR + 0.008;
    addM(grp, new T.BoxGeometry(0.048, 0.044, 0.009), mats.compBody, m => { m.position.z = mountZ - 0.002; });
    addM(grp, new T.CylinderGeometry(0.0235, 0.0255, 0.013, 24), mats.compBody, m => {
      m.rotation.x = Math.PI / 2; m.position.z = mountZ + 0.004;
    });

    const bezel = new T.Group();
    bezel.position.z = mountZ + 0.0125;
    addM(bezel, new T.TorusGeometry(0.0225, 0.0032, 8, 24), mats.compBezel);
    for (const dx of [-0.0035, 0.0035]) {
      addM(bezel, new T.BoxGeometry(0.0022, 0.0042, 0.0018), new T.MeshBasicMaterial({ color: 0x359c84 }), m => {
        m.position.set(dx, 0.0225, 0.0022);
      });
    }
    grp.add(bezel);

    const cTex = buildCompassCanvas();
    const cardMesh = addM(grp, new T.CircleGeometry(0.0205, 24), new T.MeshBasicMaterial({ map: cTex, color: 0x8daba5 }), m => {
      m.position.z = mountZ + 0.0114;
    });
    addM(grp, new T.BoxGeometry(0.0014, 0.037, 0.0009), new T.MeshBasicMaterial({ color: 0x9c281c }), m => {
      m.position.set(0, 0, mountZ + 0.0130);
    });

    const setHeading = (yawRad = 0) => {
      cardMesh.rotation.z = -yawRad;
    };

    return { group: grp, bezel, cardMesh, setHeading };
  }

  // ---------- 柔和哑光氯丁橡胶手套腕口 + 魔术贴腕带 + 哑光前臂袖筒（彻底去除金属锁环） ----------
  function buildForearmAssembly({ parent, side, wPos, ePos, wristRx = 0.035, wristRy = 0.027, wristUpHint, cuffOverlap = .026, sag = null, mats }) {
    const T = _THREE;
    const grp = new T.Group();
    parent.add(grp);

    const armVec = new T.Vector3().subVectors(ePos, wPos);
    const totalLen = armVec.length();
    const armDir = armVec.clone().normalize();
    const mid = new T.Vector3().lerpVectors(wPos, ePos, 0.45);
    // 前臂中段向下、向外微微下垂（sag 用父级坐标给出，缺省按相机空间）
    if (sag) mid.add(sag);
    else { mid.y -= 0.014; mid.x += side * 0.012; }

    const curve = new T.CatmullRomCurve3([wPos.clone(), mid, ePos.clone()]);
    const nPts = 26;
    const pts = curve.getPoints(nPts);
    const frames = makeCurveFrames(pts, wristUpHint || new T.Vector3(0, 1, 0));

    // 1. 柔和氯丁橡胶手套腕口（无缝衔接掌根，覆盖在干衣袖口外侧）
    const cuffStart = wPos.clone().addScaledVector(frames[0].t, -cuffOverlap);
    const cuffPts = [cuffStart, ...pts.slice(0, 5)];
    const cuffFrames = makeCurveFrames(cuffPts, wristUpHint || new T.Vector3(0, 1, 0));
    const cuffRings = [], cuffColors = [];
    const segs = 32;
    for (let i = 0; i < cuffFrames.length; i++) {
      const f = i / (cuffFrames.length - 1);
      const fr = cuffFrames[i];
      // 柔和贴合手腕，尾部微微包边收口
      const flare = 1 + 0.14 * f - 0.03 * Math.pow(f, 4) + .12 * Math.exp(-f * 8);
      const rx = wristRx * flare;
      const ry = wristRy * flare;
      const ring = [], cRing = [];
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        const crease = 1 + 0.018 * Math.sin(a * 4 + f * 6);
        ring.push(fr.c.clone().addScaledVector(fr.u, Math.cos(a) * rx * crease).addScaledVector(fr.v, Math.sin(a) * ry * crease));
        cRing.push(LIN_BACK);
      }
      cuffRings.push(ring);
      cuffColors.push(cRing);
    }
    addM(grp, buildLoftedGeometry(cuffRings, { capStart: true, capEnd: true, ringColors: cuffColors }), mats.gloveOrganic);

    // 腕口双层包边，压住掌根与袖筒相接的裁片。
    const lip = cuffFrames[0];
    for (const [dist, r, mat] of [[.005, .004, mats.cuffTrim], [.010, .0012, mats.seamLine]]) {
      addM(grp, new T.TorusGeometry(wristRx * 1.14, r, 8, 36), mat, m => {
        m.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(lip.u, lip.v, lip.t));
        m.position.copy(lip.c).addScaledVector(lip.t, dist);
        m.scale.set(1, wristRy / wristRx, 1.3);
      });
    }

    // 哑光包边缝线滚边 + 魔术贴腕带（全布料无金属反光）
    const edgeFr = cuffFrames[cuffFrames.length - 1];
    const edgeQ = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(edgeFr.u, edgeFr.v, edgeFr.t));
    addM(grp, new T.TorusGeometry(wristRx * 1.11, 0.0028, 6, 22), mats.cuffTrim, m => {
      m.position.copy(edgeFr.c);
      m.quaternion.copy(edgeQ);
      m.scale.set(1.0, wristRy / wristRx, 1.0);
    });

    const strapFr = frames[2];
    const strapQ = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(strapFr.u, strapFr.v, strapFr.t));
    addM(grp, new T.TorusGeometry(wristRx * 1.09, 0.0046, 6, 22), mats.cuffStrap, m => {
      m.position.copy(strapFr.c);
      m.quaternion.copy(strapQ);
      m.scale.set(1.02, wristRy / wristRx * 1.04, 1.6);
    });
    // 魔术贴背侧哑光琥珀色小拉片
    addM(grp, new T.BoxGeometry(0.015, 0.003, 0.012), mats.amberTab, m => {
      m.position.copy(strapFr.c).addScaledVector(strapFr.v, wristRy * 1.31);
      m.quaternion.copy(strapQ);
    });

    // 2. 哑光潜水衣前臂袖筒（带自然宽大布料褶皱，零反光）
    const sleeveRings = [];
    const sStart = 3;
    for (let i = sStart; i <= nPts; i++) {
      const f = (i - sStart) / (nPts - sStart);
      const fr = frames[i];
      const baseR = lerpVal(wristRx * 1.04, 0.064, Math.pow(f, 0.72));
      const rx = baseR * 1.04;
      const ry = baseR * 0.93;
      const ring = [];
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        const foldEnv = 0.4 + 0.6 * (Math.exp(-f * 4.5) + Math.exp(-(1 - f) * 3.5));
        const fold = 1
          + 0.042 * foldEnv * Math.sin(f * 20 + a * 2) * Math.sin(a * 3 + f * 6)
          + 0.018 * Math.sin(a * 5 - f * 12);
        ring.push(fr.c.clone().addScaledVector(fr.u, Math.cos(a) * rx * fold).addScaledVector(fr.v, Math.sin(a) * ry * fold));
      }
      sleeveRings.push(ring);
    }
    addM(grp, buildLoftedGeometry(sleeveRings, { capStart: true, capEnd: true }), mats.sleeve);

    // 外侧柔和车缝压线
    const seamPts = [];
    for (let i = sStart; i <= nPts; i += 2) {
      const f = (i - sStart) / (nPts - sStart);
      const fr = frames[i];
      const r = lerpVal(wristRx * 1.04, 0.064, Math.pow(f, 0.72)) * 1.03;
      seamPts.push(fr.c.clone().addScaledVector(fr.u, side * r * 0.98));
    }
    addM(grp, new T.TubeGeometry(new T.CatmullRomCurve3(seamPts), 14, 0.0022, 6, false), mats.seamLine);

    const sleeveRadiusAt = (frac) => {
      const f = clampVal((frac - 0.11) / 0.89, 0, 1);
      return lerpVal(wristRx * 1.04, 0.064, Math.pow(f, 0.72));
    };

    const pointAtDist = (dist) => curve.getPoint(clampVal(dist / totalLen, 0, 1));
    const tanAtDist = (dist) => curve.getTangent(clampVal(dist / totalLen, 0, 1));

    return { group: grp, curve, totalLen, armDir, pointAtDist, tanAtDist, sleeveRadiusAt };
  }

  // ---------- 模式 1：主角右手 + 主洞穴罐灯（恢复 GitHub 9b57e63 版的握灯手） ----------
  // 右手沿用 GitHub 版自己的手指、手掌、手套配色和腕口袖筒，放在独立作用域里，
  // 不影响推进器双手使用的 makeGlove / buildForearmAssembly。
  const buildPrimaryHandLightRig = (() => {
    const COL_BACK = { r: 0.46, g: 0.53, b: 0.61 };  // 哑光氯丁橡胶背侧（sRGB ≈ #6f7c8b）
    const COL_PALM = { r: 0.64, g: 0.61, b: 0.55 };  // 哑光 Amara 暖灰麂皮掌侧/指腹（sRGB ≈ #9b968c）

    function srgbToLin(c) {
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
    const LIN_BACK = { r: srgbToLin(COL_BACK.r), g: srgbToLin(COL_BACK.g), b: srgbToLin(COL_BACK.b) };
    const LIN_PALM = { r: srgbToLin(COL_PALM.r), g: srgbToLin(COL_PALM.g), b: srgbToLin(COL_PALM.b) };

    function solveCylinderWrapCurl(L1, L2, L3, Rc, tight = 1.0) {
      const s1 = clampVal(L1 / (2 * Rc) * tight, 0.1, 0.90);
      const s2 = clampVal(L2 / (2 * Rc) * tight, 0.1, 0.90);
      const s3 = clampVal(L3 / (2 * Rc) * tight, 0.1, 0.90);
      const a = Math.asin(s1), b = Math.asin(s2), c = Math.asin(s3);
      return [a, a + b, b + c];
    }

    // ---------- 连续单网格有机手指（零球形关节、零分体接缝、支持实时弯曲变形） ----------
    /**
     * 构造单张连续蒙皮的有机手指/拇指网格：
     * - 局部约定：+Y 沿指骨伸展，-Z 为掌心弯曲方向，+Z 为手背方向，±X 为手指两侧。
     * - 通过平滑三段（或两段）骨骼样条实时更新顶点位置，弯曲自然顺滑，彻底告别机械球关节。
     */
    function createOrganicFinger({ lengths, radii, curl, segs = 14, slices = 24, mats, isThumb = false }) {
      const T = _THREE;
      const nSegs = lengths.length; // 3 for finger, 2 for thumb
      const totalLen = lengths.reduce((a, b) => a + b, 0);
      const stride = segs + 1;
      const nRings = slices + 1;

      // 预分配静态几何体（含头尾封口）
      const numSideVerts = nRings * stride;
      const capStartCenter = numSideVerts;
      const capEndCenter = numSideVerts + 1;
      const totalVerts = numSideVerts + 2;

      const positions = new Float32Array(totalVerts * 3);
      const uvs = new Float32Array(totalVerts * 2);
      const colors = new Float32Array(totalVerts * 3);
      const indices = [];

      // 预计算静态 UV 与双色布料顶点色（掌心侧与指尖圆头为暖灰麂皮，背侧为哑光石板灰蓝）
      for (let i = 0; i < nRings; i++) {
        const f = i / slices;
        // 关节弯折处加极轻微的布料柔和褶皱暗影
        const j1 = lengths[0] / totalLen;
        const j2 = nSegs === 3 ? (lengths[0] + lengths[1]) / totalLen : 2.0;
        const crease = Math.exp(-Math.pow((f - j1) / 0.055, 2)) + Math.exp(-Math.pow((f - j2) / 0.05, 2));

        for (let j = 0; j <= segs; j++) {
          const idx = i * stride + j;
          const theta = (j / segs) * Math.PI * 2;
          const st = Math.sin(theta); // st > 0 -> 局部 -Z (掌侧)；st < 0 -> 局部 +Z (背侧)
          uvs[idx * 2] = j / segs;
          uvs[idx * 2 + 1] = f * 1.4;

          // 掌侧(st > -0.05)与指尖顶部(f > 0.86)平滑过渡为暖灰麂皮防滑面料
          const palmBlend = clampVal(smoothStep(-0.18, 0.25, st) + smoothStep(0.84, 0.96, f) * 0.85, 0, 1);
          // 掌侧关节内折微暗、背侧关节微柔和亮
          const shade = 1.0 - crease * (st > 0 ? 0.14 : 0.04);
          colors[idx * 3] = lerpVal(LIN_BACK.r, LIN_PALM.r, palmBlend) * shade;
          colors[idx * 3 + 1] = lerpVal(LIN_BACK.g, LIN_PALM.g, palmBlend) * shade;
          colors[idx * 3 + 2] = lerpVal(LIN_BACK.b, LIN_PALM.b, palmBlend) * shade;
        }
      }
      // 封口中心点颜色
      uvs[capStartCenter * 2] = 0.5; uvs[capStartCenter * 2 + 1] = 0;
      colors[capStartCenter * 3] = LIN_BACK.r; colors[capStartCenter * 3 + 1] = LIN_BACK.g; colors[capStartCenter * 3 + 2] = LIN_BACK.b;
      uvs[capEndCenter * 2] = 0.5; uvs[capEndCenter * 2 + 1] = 1.4;
      colors[capEndCenter * 3] = LIN_PALM.r; colors[capEndCenter * 3 + 1] = LIN_PALM.g; colors[capEndCenter * 3 + 2] = LIN_PALM.b;

      // 侧壁绕序：确保法线朝外（+X × -Z = +Y，沿 +Y 增长，theta=0 在 +X，theta=pi/2 在 -Z）
      for (let i = 0; i < slices; i++) {
        for (let j = 0; j < segs; j++) {
          const a = i * stride + j;
          const b = i * stride + j + 1;
          const c = (i + 1) * stride + j + 1;
          const d = (i + 1) * stride + j;
          indices.push(a, b, c, a, c, d);
        }
      }
      for (let j = 0; j < segs; j++) {
        indices.push(capStartCenter, j + 1, j);
        const last = slices * stride;
        indices.push(capEndCenter, last + j, last + j + 1);
      }

      const geo = new T.BufferGeometry();
      const posAttr = new T.BufferAttribute(positions, 3);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
      geo.setAttribute('color', new T.BufferAttribute(colors, 3));
      geo.setIndex(indices);

      const mesh = new T.Mesh(geo, mats.gloveOrganic);

      // 预分配采样缓冲（零 GC）
      const spineY = new Float32Array(nRings);
      const spineZ = new Float32Array(nRings);
      const tanY = new Float32Array(nRings);
      const tanZ = new Float32Array(nRings);
      let lastKey = '';

      const updatePose = (c0, c1, c2 = 0) => {
        const key = `${c0.toFixed(3)}|${c1.toFixed(3)}|${c2.toFixed(3)}`;
        if (key === lastKey) return;
        lastKey = key;

        // 计算平滑连续的局部切线角度 angle(s)（在 Y-Z 平面向 -Z 内卷，绕 +X 负角）
        const b1 = lengths[0] / totalLen;
        const b2 = nSegs === 3 ? (lengths[0] + lengths[1]) / totalLen : 2.0;
        const a0 = c0;
        const a1 = c0 + c1;
        const a2 = c0 + c1 + c2;

        let cy = 0, cz = 0;
        const ds = totalLen / slices;
        for (let i = 0; i < nRings; i++) {
          const f = i / slices;
          // 关节处采用平滑过渡窗，形成真实的柔软布料弯弧而非生硬折线
          const w1 = smoothStep(b1 - 0.11, b1 + 0.11, f);
          const w2 = nSegs === 3 ? smoothStep(b2 - 0.10, b2 + 0.10, f) : 0;
          const ang = a0 + (a1 - a0) * w1 + (a2 - a1) * w2;
          const ty = Math.cos(ang);
          const tz = -Math.sin(ang);
          if (i > 0) {
            cy += (tanY[i - 1] + ty) * 0.5 * ds;
            cz += (tanZ[i - 1] + tz) * 0.5 * ds;
          }
          spineY[i] = cy;
          spineZ[i] = cz;
          tanY[i] = ty;
          tanZ[i] = tz;
        }

        // 沿连续样条生成解剖截面（柔和渐变粗细 + 轻微椭圆扁平 + 圆润指尖）
        for (let i = 0; i < nRings; i++) {
          const f = i / slices;
          // 分段线性插值半径
          let r;
          if (nSegs === 3) {
            if (f < b1) r = lerpVal(radii[0], radii[1], f / b1);
            else if (f < b2) r = lerpVal(radii[1], radii[2], (f - b1) / (b2 - b1));
            else r = lerpVal(radii[2], radii[3], (f - b2) / (1 - b2));
          } else {
            if (f < b1) r = lerpVal(radii[0], radii[1], f / b1);
            else r = lerpVal(radii[1], radii[2], (f - b1) / (1 - b1));
          }

          // 自然微收口指尖半球包络（最后 16%）
          let tipK = 1.0;
          let tipPull = 0;
          if (f > 0.84) {
            const tf = (f - 0.84) / 0.16;
            tipK = Math.sqrt(Math.max(0.04, 1 - tf * tf * 0.96));
            tipPull = -0.002 * tf * tf;
          }

          // 根部轻微收合融入掌肉，关节处极其克制的软骨微膨
          const knuckleSoft = 1.0 + 0.035 * Math.exp(-Math.pow((f - b1) / 0.06, 2));
          const rx = r * (isThumb ? 1.12 : 1.08) * knuckleSoft * tipK;
          const rz = r * (isThumb ? 0.90 : 0.88) * knuckleSoft * tipK;

          // 截面法向量：沿 Y-Z 平面垂直于切线 (ty, tz)，指向手背侧 (+Z)
          const ny = -tanZ[i]; // = sin(ang)
          const nz = tanY[i];  // = cos(ang)
          const sy = spineY[i] + tanY[i] * tipPull;
          const sz = spineZ[i] + tanZ[i] * tipPull;

          for (let j = 0; j <= segs; j++) {
            const theta = (j / segs) * Math.PI * 2;
            const ct = Math.cos(theta), st = Math.sin(theta);
            // 掌侧（st > 0 -> 沿 -normal 方向）略微扁平贴合握持面
            const palmSoft = st > 0 ? 0.94 : 1.02;
            const px = ct * rx;
            const offN = -st * rz * palmSoft;
            const py = sy + ny * offN;
            const pz = sz + nz * offN;
            const idx = (i * stride + j) * 3;
            positions[idx] = px;
            positions[idx + 1] = py;
            positions[idx + 2] = pz;
          }
        }

        // 更新头尾封口中心
        positions[capStartCenter * 3] = 0;
        positions[capStartCenter * 3 + 1] = spineY[0];
        positions[capStartCenter * 3 + 2] = spineZ[0];
        positions[capEndCenter * 3] = 0;
        positions[capEndCenter * 3 + 1] = spineY[slices] + tanY[slices] * 0.0015;
        positions[capEndCenter * 3 + 2] = spineZ[slices] + tanZ[slices] * 0.0015;

        posAttr.needsUpdate = true;
        geo.computeVertexNormals();
      };

      updatePose(curl[0], curl[1], curl[2] || 0);
      return { mesh, updatePose };
    }


    // ---------- 柔和雕塑有机手掌（双色布料、无任何突起块/球） ----------
    function buildOrganicPalm({ side, mode, mats }) {
      const T = _THREE;
      const grp = new T.Group();

      if (mode === 'light') {
        const nZ = 16, nC = 24;
        const rings = [], ringColors = [];
        for (let i = 0; i <= nZ; i++) {
          const f = i / nZ; // 0 = 指根, 1 = 腕口
          const z = lerpVal(-0.056, 0.078, f);
          const span = lerpVal(2.12, 1.50, Math.pow(f, 1.35));
          const aCenter = lerpVal(-0.22, -0.36, f);
          const thick = lerpVal(0.020, 0.026, Math.sin(f * Math.PI * 0.78));
          const rInner = lerpVal(0.0315, 0.018, Math.pow(f, 1.7));
          const ring = [], cRing = [];
          for (let j = 0; j < nC; j++) {
            const u = (j / nC) * Math.PI * 2;
            const cu = Math.cos(u), su = Math.sin(u);
            const ang = aCenter + cu * (span * 0.5);
            let radialOff = su > 0
              ? thick * su * (1 + 0.05 * Math.cos(cu * Math.PI * 3.0) * (1 - f))
              : thick * 0.14 * su;
            // 柔和鱼际肌肉轮廓
            if (cu > 0.30 && f > 0.28 && f < 0.86) radialOff += 0.0055 * Math.sin((f - 0.28) / 0.58 * Math.PI);
            if (cu < -0.35 && f > 0.38 && f < 0.90) radialOff += 0.0040 * Math.sin((f - 0.38) / 0.52 * Math.PI);
            const r = Math.max(0.010, rInner + radialOff + 0.0045);
            ring.push(new T.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, z));

            // su < 0 为贴近灯筒的掌心侧（暖灰麂皮），su > 0 为手背侧（哑光石板灰蓝）
            const palmB = smoothStep(0.15, -0.35, su) * (1 - smoothStep(0.78, 0.98, f));
            cRing.push({
              r: lerpVal(LIN_BACK.r, LIN_PALM.r, palmB),
              g: lerpVal(LIN_BACK.g, LIN_PALM.g, palmB),
              b: lerpVal(LIN_BACK.b, LIN_PALM.b, palmB),
            });
          }
          rings.push(ring);
          ringColors.push(cRing);
        }
        addM(grp, buildLoftedGeometry(rings, { capStart: true, capEnd: true, ringColors }), mats.gloveOrganic);
      } else {
        // DPV 垂直握把有机手掌：无缝延展至腕部
        const nY = 16, nC = 24;
        const rings = [], ringColors = [];
        for (let i = 0; i <= nY; i++) {
          const f = i / nY;
          const yTop = lerpVal(0.036, -0.004, Math.pow(f, 1.05));
          const yBot = lerpVal(-0.049, -0.056, Math.pow(f, 1.05));
          const yMid = (yTop + yBot) * 0.5;
          const yHalf = (yTop - yBot) * 0.5;

          const arcA = lerpVal(-0.16, 1.14, Math.pow(f, 0.92));
          const distFromGrip = lerpVal(0.0265, 0.072, Math.pow(f, 0.94));
          const cx = side * Math.cos(arcA) * distFromGrip;
          const cz = Math.sin(arcA) * distFromGrip;
          const thick = lerpVal(0.0135, 0.023, Math.sin(Math.min(1, f * 1.12) * Math.PI * 0.55));

          const ring = [], cRing = [];
          for (let j = 0; j < nC; j++) {
            const u = (j / nC) * Math.PI * 2;
            const cu = Math.cos(u), su = Math.sin(u);
            let rOff = thick * cu;
            if (cu > 0) rOff *= (1 + 0.05 * Math.cos(su * Math.PI * 3) * (1 - f));
            if (su > 0.25 && f > 0.18 && f < 0.85) rOff += 0.0038 * Math.sin((f - 0.18) / 0.67 * Math.PI);

            const radDirX = side * Math.cos(arcA);
            const radDirZ = Math.sin(arcA);
            ring.push(new T.Vector3(cx + radDirX * rOff, yMid + su * yHalf, cz + radDirZ * rOff));

            // cu < 0 为贴靠握把的内掌心（暖灰麂皮），cu > 0 为手背（石板灰蓝）
            const palmB = smoothStep(0.12, -0.35, cu) * (1 - smoothStep(0.75, 0.96, f));
            cRing.push({
              r: lerpVal(LIN_BACK.r, LIN_PALM.r, palmB),
              g: lerpVal(LIN_BACK.g, LIN_PALM.g, palmB),
              b: lerpVal(LIN_BACK.b, LIN_PALM.b, palmB),
            });
          }
          rings.push(ring);
          ringColors.push(cRing);
        }
        addM(grp, buildLoftedGeometry(rings, { capStart: true, capEnd: true, ringColors }), mats.gloveOrganic);
      }

      return grp;
    }


    // ---------- 柔和哑光氯丁橡胶手套腕口 + 魔术贴腕带 + 哑光前臂袖筒（彻底去除金属锁环） ----------
    function buildForearmAssembly({ parent, side, wPos, ePos, wristRx = 0.035, wristRy = 0.027, wristUpHint, mats }) {
      const T = _THREE;
      const grp = new T.Group();
      parent.add(grp);

      const armVec = new T.Vector3().subVectors(ePos, wPos);
      const totalLen = armVec.length();
      const armDir = armVec.clone().normalize();
      const mid = new T.Vector3().lerpVectors(wPos, ePos, 0.45);
      mid.y -= 0.014;
      mid.x += side * 0.012;

      const curve = new T.CatmullRomCurve3([wPos.clone(), mid, ePos.clone()]);
      const nPts = 26;
      const pts = curve.getPoints(nPts);
      const frames = makeCurveFrames(pts, wristUpHint || new T.Vector3(0, 1, 0));

      // 1. 柔和氯丁橡胶手套腕口（无缝衔接掌根，覆盖在干衣袖口外侧）
      const cuffStart = wPos.clone().addScaledVector(frames[0].t, -0.020);
      const cuffPts = [cuffStart, ...pts.slice(0, 5)];
      const cuffFrames = makeCurveFrames(cuffPts, wristUpHint || new T.Vector3(0, 1, 0));
      const cuffRings = [], cuffColors = [];
      const segs = 22;
      for (let i = 0; i < cuffFrames.length; i++) {
        const f = i / (cuffFrames.length - 1);
        const fr = cuffFrames[i];
        // 柔和贴合手腕，尾部微微包边收口
        const flare = 1 + 0.14 * f - 0.03 * Math.pow(f, 4);
        const rx = wristRx * flare;
        const ry = wristRy * flare;
        const ring = [], cRing = [];
        for (let j = 0; j < segs; j++) {
          const a = (j / segs) * Math.PI * 2;
          const crease = 1 + 0.018 * Math.sin(a * 4 + f * 6);
          ring.push(fr.c.clone().addScaledVector(fr.u, Math.cos(a) * rx * crease).addScaledVector(fr.v, Math.sin(a) * ry * crease));
          cRing.push(LIN_BACK);
        }
        cuffRings.push(ring);
        cuffColors.push(cRing);
      }
      addM(grp, buildLoftedGeometry(cuffRings, { capStart: true, capEnd: true, ringColors: cuffColors }), mats.gloveOrganic);

      // 哑光包边缝线滚边 + 魔术贴腕带（全布料无金属反光）
      const edgeFr = cuffFrames[cuffFrames.length - 1];
      const edgeQ = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), edgeFr.t);
      addM(grp, new T.TorusGeometry(wristRx * 1.11, 0.0028, 6, 22), mats.cuffTrim, m => {
        m.position.copy(edgeFr.c);
        m.quaternion.copy(edgeQ);
        m.scale.set(1.0, wristRy / wristRx, 1.0);
      });

      const strapFr = frames[2];
      const strapQ = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), strapFr.t);
      addM(grp, new T.TorusGeometry(wristRx * 1.09, 0.0046, 6, 22), mats.cuffStrap, m => {
        m.position.copy(strapFr.c);
        m.quaternion.copy(strapQ);
        m.scale.set(1.02, wristRy / wristRx * 1.04, 1.6);
      });
      // 魔术贴背侧哑光琥珀色小拉片
      addM(grp, new T.BoxGeometry(0.012, 0.005, 0.018), mats.amberTab, m => {
        m.position.copy(strapFr.c).addScaledVector(strapFr.v, wristRy * 1.14);
        m.quaternion.copy(strapQ);
      });

      // 2. 哑光潜水衣前臂袖筒（带自然宽大布料褶皱，零反光）
      const sleeveRings = [];
      const sStart = 3;
      for (let i = sStart; i <= nPts; i++) {
        const f = (i - sStart) / (nPts - sStart);
        const fr = frames[i];
        const baseR = lerpVal(wristRx * 1.04, 0.064, Math.pow(f, 0.72));
        const rx = baseR * 1.04;
        const ry = baseR * 0.93;
        const ring = [];
        for (let j = 0; j < segs; j++) {
          const a = (j / segs) * Math.PI * 2;
          const foldEnv = 0.4 + 0.6 * (Math.exp(-f * 4.5) + Math.exp(-(1 - f) * 3.5));
          const fold = 1
            + 0.042 * foldEnv * Math.sin(f * 20 + a * 2) * Math.sin(a * 3 + f * 6)
            + 0.018 * Math.sin(a * 5 - f * 12);
          ring.push(fr.c.clone().addScaledVector(fr.u, Math.cos(a) * rx * fold).addScaledVector(fr.v, Math.sin(a) * ry * fold));
        }
        sleeveRings.push(ring);
      }
      addM(grp, buildLoftedGeometry(sleeveRings, { capStart: true, capEnd: true }), mats.sleeve);

      // 外侧柔和车缝压线
      const seamPts = [];
      for (let i = sStart; i <= nPts; i += 2) {
        const f = (i - sStart) / (nPts - sStart);
        const fr = frames[i];
        const r = lerpVal(wristRx * 1.04, 0.064, Math.pow(f, 0.72)) * 1.03;
        seamPts.push(fr.c.clone().addScaledVector(fr.u, side * r * 0.98));
      }
      addM(grp, new T.TubeGeometry(new T.CatmullRomCurve3(seamPts), 14, 0.0022, 6, false), mats.seamLine);

      const sleeveRadiusAt = (frac) => {
        const f = clampVal((frac - 0.11) / 0.89, 0, 1);
        return lerpVal(wristRx * 1.04, 0.064, Math.pow(f, 0.72));
      };

      const pointAtDist = (dist) => curve.getPoint(clampVal(dist / totalLen, 0, 1));
      const tanAtDist = (dist) => curve.getTangent(clampVal(dist / totalLen, 0, 1));

      return { group: grp, curve, totalLen, armDir, pointAtDist, tanAtDist, sleeveRadiusAt };
    }


    function buildPrimaryHandLightRig() {
      const T = _THREE;
      const { mats } = buildSharedAssets();
      const handLight = new T.Group();
      // updateHand 每帧把 handLight 自身缩放设为 .93·视场系数，并在光束朝向后乘上 handLight 的初始朝向；
      // GitHub 版是固定 0.8 缩放 + 绕视线 -0.18 滚转，所以零件都挂在 inner 上，由它补足这两项。
      const inner = new T.Group();
      inner.scale.setScalar(0.8 / 0.93);
      inner.rotation.z = -0.18;
      handLight.add(inner);

      // 1. 精致哑光缎面技术潜水主灯头
      const lightGroup = new T.Group();
      inner.add(lightGroup);

      const bodyPts = [
        new T.Vector2(0.0001, 0.088),
        new T.Vector2(0.024, 0.086),
        new T.Vector2(0.029, 0.078),
        new T.Vector2(0.031, 0.068),
        new T.Vector2(0.031, -0.056),
        new T.Vector2(0.034, -0.064),
        new T.Vector2(0.036, -0.082),
        new T.Vector2(0.043, -0.102),
        new T.Vector2(0.044, -0.127),
        new T.Vector2(0.035, -0.127),
        new T.Vector2(0.033, -0.108),
      ].reverse();
      const bodyGeo = new T.LatheGeometry(bodyPts, 32);
      bodyGeo.rotateX(Math.PI / 2);
      addM(lightGroup, bodyGeo, mats.lightAnod);

      addM(lightGroup, new T.CylinderGeometry(0.0314, 0.0314, 0.106, 32, 1, true), mats.lightKnurl, m => {
        m.rotation.x = Math.PI / 2; m.position.z = 0.002;
      });
      for (let i = 0; i < 5; i++) {
        addM(lightGroup, new T.TorusGeometry(0.037 + (i > 1 ? 0.005 : 0), 0.0019, 6, 32), mats.lightHead, m => {
          m.position.z = -0.070 - i * 0.011;
        });
      }
      addM(lightGroup, new T.TorusGeometry(0.0425, 0.0030, 8, 32), mats.steel, m => { m.position.z = -0.127; });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addM(lightGroup, new T.BoxGeometry(0.0085, 0.0048, 0.0085), mats.steel, m => {
          m.position.set(Math.cos(a) * 0.0415, Math.sin(a) * 0.0415, -0.131);
          m.rotation.z = a;
        });
      }
      addM(lightGroup, new T.CylinderGeometry(0.034, 0.015, 0.024, 24, 1, true), mats.reflector, m => {
        m.rotation.x = Math.PI / 2; m.position.z = -0.114;
      });
      const lensMat = new T.MeshBasicMaterial({ color: 0xffffff });
      const lens = addM(lightGroup, new T.CircleGeometry(0.036, 24), lensMat, m => {
        m.position.z = -0.126; m.rotation.y = Math.PI;
      });
      const spillMat = new T.MeshBasicMaterial({ color: 0x35484e });
      const spillRing = addM(lightGroup, new T.TorusGeometry(0.0432, 0.0020, 6, 28), spillMat, m => {
        m.position.z = -0.114;
      });

      const switchRing = new T.Group();
      switchRing.position.z = -0.056;
      addM(switchRing, new T.TorusGeometry(0.0345, 0.0036, 8, 28), mats.lightHead);
      const switchLug = addM(switchRing, new T.BoxGeometry(0.010, 0.010, 0.013), mats.orangePip, m => {
        m.position.set(0.004, 0.0375, 0.0);
        m.rotation.z = -0.12;
      });
      lightGroup.add(switchRing);

      addM(lightGroup, new T.CylinderGeometry(0.010, 0.012, 0.020, 12), mats.brass, m => {
        m.rotation.x = Math.PI / 2; m.position.set(-0.004, -0.006, 0.095);
      });
      const cordCurve = new T.CatmullRomCurve3([
        new T.Vector3(-0.004, -0.006, 0.104),
        new T.Vector3(-0.016, -0.034, 0.138),
        new T.Vector3(-0.020, -0.092, 0.185),
        new T.Vector3(-0.012, -0.175, 0.255),
      ]);
      addM(lightGroup, new T.TubeGeometry(cordCurve, 16, 0.0058, 8, false), mats.cord);

      // 2. 连续有机哑光右手（手掌 + 四根连续柔和手指 + 连续拇指）
      const handGroup = new T.Group();
      inner.add(handGroup);
      handGroup.add(buildOrganicPalm({ side: 1, mode: 'light', mats }));

      const fingerSpecs = [
        { z: -0.044, L: [0.039, 0.027, 0.021], R: [0.0110, 0.0096, 0.0085, 0.0074], startAng: -1.02, splay: -0.04 },
        { z: -0.016, L: [0.043, 0.029, 0.022], R: [0.0114, 0.0099, 0.0088, 0.0076], startAng: -1.08, splay: -0.01 },
        { z:  0.012, L: [0.040, 0.027, 0.020], R: [0.0108, 0.0093, 0.0082, 0.0071], startAng: -1.14, splay:  0.03 },
        { z:  0.038, L: [0.032, 0.022, 0.017], R: [0.0096, 0.0083, 0.0073, 0.0063], startAng: -1.22, splay:  0.06 },
      ];

      const fingerHandles = [];
      for (const fs of fingerSpecs) {
        const Rc = 0.0315 + fs.R[0] * 0.94;
        const baseCurl = solveCylinderWrapCurl(fs.L[0], fs.L[1], fs.L[2], Rc, 0.98);
        const fRig = createOrganicFinger({ lengths: fs.L, radii: fs.R, curl: baseCurl, mats });
        const mount = new T.Group();
        mount.position.set(Math.cos(fs.startAng) * Rc, Math.sin(fs.startAng) * Rc, fs.z);
        const axX = new T.Vector3(0, 0, 1);
        const axZ = new T.Vector3(Math.cos(fs.startAng), Math.sin(fs.startAng), 0);
        const axY = new T.Vector3().crossVectors(axZ, axX).normalize();
        mount.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(axX, axY, axZ));
        fRig.mesh.rotation.z = fs.splay;
        mount.add(fRig.mesh);
        handGroup.add(mount);
        fingerHandles.push({ fRig, baseCurl });
      }

      // 连续有机大拇指
      const thumbMount = new T.Group();
      thumbMount.position.set(0.037, 0.012, 0.032);
      const thTarget = new T.Vector3(0.008, 0.043, -0.044);
      const thY = new T.Vector3().subVectors(thTarget, thumbMount.position).normalize();
      const thZ = new T.Vector3(0.35, 0.92, 0.15).normalize();
      const thX = new T.Vector3().crossVectors(thY, thZ).normalize();
      thZ.crossVectors(thX, thY).normalize();
      thumbMount.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(thX, thY, thZ));
      const thumb = createOrganicFinger({
        lengths: [0.038, 0.030],
        radii: [0.0126, 0.0108, 0.0092],
        curl: [0.16, 0.32],
        isThumb: true,
        mats,
      });
      thumbMount.add(thumb.mesh);
      handGroup.add(thumbMount);

      // 3. 柔和哑光腕口 + 前臂袖筒 + OLED 潜水电脑
      const W = new T.Vector3(0.042, -0.022, 0.074);
      const E = new T.Vector3(0.21, -0.25, 0.62);
      const forearm = buildForearmAssembly({
        parent: handGroup,
        side: 1,
        wPos: W,
        ePos: E,
        wristRx: 0.034,
        wristRy: 0.026,
        wristUpHint: new T.Vector3(-0.35, 0.90, 0.25).normalize(),
        mats,
      });

      const compDist = 0.115;
      const compMount = buildDiveComputerMount(
        forearm.group,
        forearm.pointAtDist(compDist),
        forearm.tanAtDist(compDist),
        new T.Vector3(-0.56, 0.78, 0.26).normalize(),
        forearm.sleeveRadiusAt(compDist / forearm.totalLen),
        mats
      );

      handLight.scale.setScalar(0.93);
      handLight.position.set(0.26, -0.235, -0.48);
      handLight.userData.base = handLight.position.clone();
      handLight.userData.lens = lens;
      handLight.userData.spillRing = spillRing;
      handLight.userData.screen = compMount.screenMesh;
      handLight.userData.diveComp = compMount.diveComp;
      handLight.userData.switchRing = switchRing;
      handLight.userData.switchLug = switchLug;

      handLight.userData.setLightState = (intensity, isBackup = false) => {
        const on = intensity > 0;
        const k = on ? (1.2 + intensity / 300) : 0.05;
        if (isBackup) lens.material.color.setRGB(k, k * 0.88, k * 0.7);
        else lens.material.color.setScalar(k);
        spillMat.color.setRGB(on ? 0.24 : 0.015, on ? 0.30 : 0.02, on ? 0.32 : 0.025);
        switchRing.rotation.z = on ? -0.18 : 0.14;
      };

      handLight.userData.setGripTension = (t) => {
        const pull = clampVal(t, 0, 1);
        for (const h of fingerHandles) {
          h.fRig.updatePose(h.baseCurl[0] + pull * 0.04, h.baseCurl[1] + pull * 0.05, h.baseCurl[2] + pull * 0.04);
        }
      };

      handLight.userData.setSwitchPulse = (p) => {
        const k = clampVal(p, 0, 1);
        thumb.updatePose(0.16 + k * 0.15, 0.32 + k * 0.22);
      };

      handLight.traverse(o => { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; });
      return handLight;
    }


    return buildPrimaryHandLightRig;
  })();

  // ---------- 模式 2：水下推进器 DPV 双手（真手性柔和哑光左右手） ----------
  function buildDpvHandRig({ side, gripFrame, dpvRig }) {
    const T = _THREE;
    const { mats } = buildSharedAssets();
    const handGroup = new T.Group();
    gripFrame.add(handGroup);

    const grip = makeGlove(handGroup, mats, true, side);

    // 前臂与腕口 + 潜水衣前臂袖筒
    gripFrame.updateMatrix();
    const wristLocal = new T.Vector3(side * 0.028, -0.018, 0.064);
    const wPosInDpv = wristLocal.clone().applyMatrix4(gripFrame.matrix);
    const ePosInDpv = new T.Vector3(side * 0.355, -0.16, 0.45);
    const wristUpHint = new T.Vector3(side * -0.35, 0.90, 0.22).normalize();

    const forearm = buildForearmAssembly({
      parent: dpvRig,
      side,
      wPos: wPosInDpv,
      ePos: ePosInDpv,
      wristRx: 0.032,
      wristRy: 0.025,
      wristUpHint,
      mats,
    });

    // 右前臂 OLED 潜水电脑 & 左前臂腕表指北针
    const instDist = 0.079;
    const instAt = forearm.pointAtDist(instDist);
    const instDir = forearm.tanAtDist(instDist);
    const sleeveR = forearm.sleeveRadiusAt(instDist / forearm.totalLen);
    let diveCompMount = null;
    let compassMount = null;

    if (side === 1) {
      const upR = new T.Vector3(-0.42, 0.88, 0.22).normalize();
      diveCompMount = buildDiveComputerMount(forearm.group, instAt, instDir, upR, sleeveR, mats);
    } else {
      const upL = new T.Vector3(0.42, 0.88, 0.22).normalize();
      compassMount = buildWristCompassMount(forearm.group, instAt, instDir, upL, sleeveR, mats);
    }

    handGroup.traverse(o => { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; });
    forearm.group.traverse(o => { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; });

    return {
      side,
      handGroup,
      forearmGroup: forearm.group,
      setTriggerPull: grip.setGrip,
      setSwitchPulse: grip.setSwitch,
      wristScreen: diveCompMount ? diveCompMount.screenMesh : null,
      diveComp: diveCompMount ? diveCompMount.diveComp : null,
      compass: compassMount,
    };
  }

  return {
    init,
    buildPrimaryHandLightRig,
    buildDpvHandRig,
  };
})();

// 主角右手：柔和哑光氯丁橡胶潜水手套、实时 OLED 潜水电脑与技术主灯（挂载于相机，使用独立 Layer 1 避免穿模）
const handLight = DiverHands.buildPrimaryHandLightRig();
handLight.traverse(o => { o.layers.set(1); });
camera.add(handLight);
