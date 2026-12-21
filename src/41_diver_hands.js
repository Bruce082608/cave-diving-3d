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

  // ---------- 程序纹理：颜色使用 sRGB，凹凸贴图保留线性高度 ----------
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

  function buildSharedAssets() {
    if (_assets) return _assets;
    ensureEnv();
    const T = _THREE;

    // 氯丁橡胶表面的尼龙针织层。用同一组线圈生成明暗和起伏，底色由各裁片决定。
    function knit(g, w, h, heightMap = false) {
      g.fillStyle = heightMap ? '#626262' : '#c2c2c2';
      g.fillRect(0, 0, w, h);
      g.beginPath();
      for (let y = -8; y < h; y += 8) {
        for (let x = 0; x < w; x += 8) {
          g.moveTo(x + 1, y);
          g.quadraticCurveTo(x + 2, y + 5, x + 4, y + 8);
          g.quadraticCurveTo(x + 6, y + 5, x + 7, y);
        }
      }
      g.strokeStyle = heightMap ? '#a4a4a4' : '#e9e9e9';
      g.lineWidth = 2.5;
      g.stroke();
    }
    const fabricMap = makeCanvasTex(256, 256, knit, 5, 2);
    const fabricBump = makeCanvasTex(256, 256, (g,w,h) => knit(g,w,h,true), 5, 2, false);

    // 每根手指独立展开 UV。背面有分段橡胶护片，两侧是双线缝边，指尖是斜纹防滑层。
    const fingerMap = makeCanvasTex(512, 768, (g, w, h) => {
      knit(g, w, h);
      g.translate(0, h); g.scale(1, -1);
      g.fillStyle = '#c2c2c2'; g.fillRect(0, h * .8, w, h * .2);
      g.strokeStyle = '#e0e0e0'; g.lineWidth = 3;
      for (let x = -26; x < w + 26; x += 23) {
        g.beginPath(); g.moveTo(x - 13, h * .84); g.lineTo(x, h * .9); g.lineTo(x - 13, h * .98); g.stroke();
      }
      // 指背位于展开图宽度的 1/4 处。
      for (const [y, end] of [[.21,.387], [.42,.49], [.515,.664]]) {
        g.beginPath();
        if (g.roundRect) g.roundRect(59, y * h, 138, (end - y) * h, 22);
        else g.rect(59, y * h, 138, (end - y) * h);
        g.fillStyle = '#aaaaaa'; g.fill();
        g.strokeStyle = '#777777'; g.lineWidth = 6; g.stroke();
        g.strokeStyle = '#d0d0d0'; g.lineWidth = 4;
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

    // 2. 深炭灰潜水服，低对比织纹保留袖筒褶皱。
    const sleeveMap = makeCanvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#181c21';
      g.fillRect(0, 0, w, h);
      const grid = 14;
      g.strokeStyle = '#20252a';
      g.lineWidth = 2;
      for (let i = 0; i <= w; i += grid) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
        g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke();
      }
      g.strokeStyle = '#111519';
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
      // 掌背为哑光布面，指腹防滑胶保留少量柔光。
      gloveOrganic: pm({
        color: 0xffffff,
        vertexColors: true,
        map: fabricMap,
        bumpMap: fabricBump,
        bumpScale: 0.0014,
        roughness: 0.98,
        metalness: 0.0,
      }),
      finger: pm({ vertexColors: true, map: fingerMap, bumpMap: fingerMap, bumpScale: .0007, roughness: .95, metalness: 0 }),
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
      cuffStrap: pm({ color: 0x20252b, bumpMap: fabricBump, bumpScale: 0.0015, roughness: 0.93, metalness: 0.0 }),
      cuffTrim: pm({ color: 0x171c21, roughness: 0.90, metalness: 0.0 }),
      amberTab: pm({ color: 0xc48b32, roughness: 0.88, metalness: 0.0 }),
      seamLine: pm({ color: 0x3e4952, roughness: 0.94, metalness: 0.0 }),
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

  // ---------- 通用网格构建：支持逐顶点布料着色 ----------
  const LIN_BACK = new _THREE.Color(0x222a31);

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
  const LIGHT_GRIP_RADIUS = .0183, SWITCH_ANGLE = .53, SWITCH_TRAVEL_MM = 1.6;
  const goodmanWrist = { wristRx: .040, wristRy: .032, cuffOverlap: .010 };
  const goodmanRoll = 1.14;
  function makeGlove(parent, mats, side, cuff = null, open = false) {
    const lamp = !!cuff;
    const T = _THREE, V = T.Vector3;
    const glove = new T.Group();
    glove.scale.set(side, 1, 1);
    parent.add(glove);
    const shell = new T.Color(0x303437), suede = new T.Color(0x393c3d);
    const rubber = new T.Color(0x35393b), thread = new T.Color(0x45494a);
    const bell = (x, w) => Math.exp(-Math.pow(x / w, 2));
    const signedPow = x => Math.sign(x) * Math.pow(Math.abs(x), 0.83);

    const palm = [], colors = [];
    if (open) {
      // 手架内的掌背贴近桥板。划水手掌沿掌骨展开，拇指根部和小指侧向掌心合拢。
      const swim = open === true;
      const sections = !swim
        ? [[-101,32,10],[-95,42,17],[-81,46,22],[-61,45,23],
          [-41,43,26],[-22,39,29],[0,37,29],[16,34,26]]
        : [[-95,32,10],[-90,41,15],[-84,45,19],[-78,46,21],
          [-70,46,22],[-62,45,22],[-48,43,24],[-32,40,26],[-16,36,26],[0,32,24],[14,29,20]];
      for (const [z,rx,ry] of sections) {
        const ring=[], shades=[];
        for (let j=0;j<32;j++) {
          const a=j*Math.PI/16, x=signedPow(Math.cos(a)), y=signedPow(Math.sin(a));
          const knuckle=swim ? -Math.cos(x*12.5)*bell(z+79,21) : Math.cos(x*12.5)*bell(z+83,22);
          const ridge=(swim ? 3 : 1.4)*knuckle*Math.max(0,y);
          const arch=swim ? bell(z+69,47) : 0;
          const thenar=swim ? bell(x+.68,.37)*bell(z+43,25)*Math.max(0,-y) : 0;
          ring.push(new V(rx*x-9*thenar,ry*y+ridge-5*x*x+arch*(4-10*x*x)-10*thenar,
            z+9*Math.max(x,0)**2).multiplyScalar(.001));
          const shade = shell.clone().lerp(suede,smoothStep(0,-.6,y));
          if (swim && y > 0) shade.multiplyScalar(1 + .22*knuckle*y);
          shades.push(j===2||j===14 ? thread : shade);
        }
        palm.push(ring); colors.push(shades);
      }
    } else if (lamp) {
      // 灯筒沿手套局部 Y 轴指向食指，+X 为手背，+Z 为虎口。
      // 从食指侧沿灯轴向腕口放样，末圈逐点接到袖口前沿。
      const toHand = parent.quaternion.clone().invert();
      const rim = cuff.map(p => p.clone().applyQuaternion(toHand));
      const sections = [
        // 轴向距离，掌心横向位置、高度，厚度和半宽，掌缘弧度
        [-44, 29, 5, 4, 10, 2], [-40, 31, 6, 10, 17, 5], [-32, 33, 7, 14, 22, 9],
        [-21, 34, 8, 15, 25, 11], [-10, 35, 8, 16, 27, 12], [1, 36, 7, 17, 29, 12],
        [12, 37, 5, 18, 31, 11], [22, 38, 3, 19, 32, 10], [33, 39, 0, 20, 33, 8],
        [43, 41, -4, 21, 33, 6], [54, 45, -10, 22, 32, 4], [64, 49, -15, 23, 30, 1]
      ];
      for (const [d, x, z, rx, rz, bend] of sections) {
        const ring = [], shades = [];
        for (let j = 0; j < rim.length; j++) {
          const a = j * 2 * Math.PI / rim.length;
          const c = signedPow(Math.cos(a)), s = signedPow(Math.sin(a));
          const ridge = (1.6 + 1.6 * Math.cos((d - 12) * .28)) * Math.max(0,c) * bell(d, 44);
          const pt = new V(x + rx*c - bend*s*s + ridge, -d, z + rz*s).multiplyScalar(.001);
          ring.push(pt.lerp(rim[j], smoothStep(26, 76, d)));
          const color = shell.clone().lerp(suede, .42 * smoothStep(0, -.4, c));
          if (j === 4 || j === rim.length - 4) color.copy(thread);
          shades.push(color.multiplyScalar(.8 + .18*c));
        }
        palm.push(ring); colors.push(shades);
      }
      palm.push(rim); colors.push(rim.map(() => shell));
    } else {
      // 掌骨向指根扇形展开，虎口沿握把内侧收拢，掌根过渡到袖口椭圆。
      // z, 中心 x/y, 半厚/半宽, 沿掌缘的弯曲量
      const sections = [
        [-14, 29, 3, 3, 31, 0], [-8, 30, 0, 11, 41, 0], [2, 31, -1, 14, 45, 0],
        [14, 31, -3, 17, 46, 2], [26, 28, -6, 22, 44, 5], [38, 24, -10, 26, 38, 5],
        [48, 26, -14, 20, 26, 3], [56, 27, -16, 17, 19, 1], [65, 28, -18, 12, 14, 0]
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
    }
    function fitGrip(attr) {
      if (!lamp) return;
      for (let i = 0; i < attr.count; i++) {
        const x = attr.getX(i), z = attr.getZ(i), r = Math.hypot(x, z);
        if (r < LIGHT_GRIP_RADIUS && r > 1e-6) attr.setXYZ(i, x * LIGHT_GRIP_RADIUS / r, attr.getY(i), z * LIGHT_GRIP_RADIUS / r);
      }
    }
    const palmGeo = buildLoftedGeometry(palm, { capStart: true, capEnd: !lamp, ringColors: colors });
    fitGrip(palmGeo.attributes.position);
    if (lamp) palmGeo.computeVertexNormals();
    addM(glove, palmGeo, mats.gloveOrganic);

    function digit(path, up, radius, thumb, squeeze) {
      const rows = 44, sides = 24;
      const frames = makeCurveFrames(new T.CatmullRomCurve3(path.map(p => new V(...p))).getSpacedPoints(rows), new V(...up));
      const rings = [], colors = [], offsets = [];
      for (let i = 0; i <= rows; i++) {
        const f = i / rows, fr = frames[i];
        const pad = Math.sqrt(Math.max(.0001, 1 - Math.pow(Math.max(0, (f - .88) / .12), 2)));
        const joint = bell(f - .46, .075) + (thumb ? 0 : .75 * bell(f - .72, .056));
        const flex = bell(f - .40, .019) + bell(f - .50, .018) + (thumb ? 0 : bell(f - .68, .016));
        // 伸掌时让指根的封口藏在掌内，侧看食指和小指时也不露出平切面。
        const root = thumb || open === true ? .32 + .68 * smoothStep(0, .16, f) : 1;
        const r = radius * root * pad * (1.06 - .24 * f + .07 * joint + .06 * bell(f - .83, .1)
          + (thumb ? .51 : .14) * bell(f, .26));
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
      if (lamp) geo.computeVertexNormals();
      // 法线也跟随形变，按压开关时高光沿着指背移动。
      const pressed = new T.BufferGeometry().setIndex(geo.index).setAttribute('position', target);
      pressed.computeVertexNormals();
      geo.morphAttributes.position = [target];
      geo.morphAttributes.normal = [pressed.attributes.normal];
      return addM(glove, geo, mats.finger);
    }

    if (open) {
      const goodman = open === 'goodman';
      const fingers = [];
      for (let i = 0; i < 4; i++) {
        const x = [-32, -10, 12, 32][i], z = [-87, -89, -86, -79][i];
        if (goodman) {
          // 横杆中心 (y=-30, z=-64)。近节下弯，中节绕过杆底，指腹回扣向掌心。
          const reach = [0, 3, 1, -5][i];
          const path = [[x, 4, z+6], [x, -3, -99-reach], [x, -25, -102-reach],
            [x, -44, -94-reach], [x*.99, -53-reach*.4, -76], [x*.97, -52-reach*.4, -59+reach],
            [x*.94, -44, -46+reach], [x*.92, -31, -42+reach]];
          fingers.push(digit(path, [0, 1, 0], [12, 12.4, 11.8, 10.6][i], false,
            f => new V(-x*.025, 3, -2).multiplyScalar(smoothStep(.32, 1, f))));
        } else {
          // 食指领水，小指收得更深。弯曲集中在两道指关节，指根埋入掌背。
          const length = [95, 102, 96, 81][i], drop = [10, 14, 19, 24][i];
          const y = [4, 9, 7, 0][i], spread = [-7, -2, 3, 7][i];
          const path = [0, .18, .45, .72, 1].map(t => {
            const curl = .18*t + .88*Math.max(0,t-.38) + .98*Math.max(0,t-.72);
            const baseX = x * (.88 + .12*smoothStep(0, .18, t));
            return [baseX + spread*t, y + 2*Math.sin(t*Math.PI) - drop*curl, z + 6 - length*t + drop*.22*curl];
          });
          fingers.push(digit(path, [0, 1, 0], [11.8, 12, 11.4, 10.3][i], false,
            f => new V(-x*.18*f, -(14+i)*f*f, (6+i)*f*f)));
        }
      }
      const thumbPath = goodman
        ? [[-14, -8, -11], [-32, -17, -20], [-44, -32, -37], [-46, -50, -52], [-34, -63, -63], [-17, -66, -71]]
        : [[-18, -8, -19], [-35, -14, -37], [-49, -21, -56], [-57, -28, -76], [-60, -33, -96], [-58, -35, -113]];
      const thumb = digit(thumbPath, [0, 1, 0], 14, true,
        f => goodman ? new V(4 * f, 2 * f, -2 * f) : new V(13*f*f, -8*f, 5*f*f));
      if (!goodman) fingers.push(thumb);
      return {
        setGrip(t) { const v = clampVal(t, 0, 1); for (const m of fingers) m.morphTargetInfluences[0] = v; },
        setSwitch(t) { if (goodman) thumb.morphTargetInfluences[0] = clampVal(t, 0, 1); }
      };
    }
    const curl = lamp ? [3.89, 4.04, 3.97, 3.74] : [3.47, 4.42, 4.25, 3.95];
    const fingers = [];
    for (let i = 0; i < 4; i++) {
      const radius = [11.5, 11.9, 11.2, 9.9][i];
      const trigger = !lamp && i === 0, path = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10, a = .28 - t * curl[i];
        const r = 18 + radius * (.88 - .21 * t) + 2.5 * bell(t, .2);
        path.push([Math.cos(a) * r, [32, 9, -13, -34][i] + (i - 1.7) * t * 2 - (trigger ? 5 * t : 0),
          Math.sin(a) * r - (trigger ? 13.5 * bell(a + 1.57, .72) : 0)]);
      }
      fingers.push(digit(path, [1, 0, .28], radius, false,
        (f, fr) => trigger ? new V(0, -1.1, 4.4).multiplyScalar(bell(f - .58, .24))
          : fr.v.clone().multiplyScalar(-1.45 * smoothStep(.13, .85, f))));
    }
    const thumbPath = lamp
      ? [[42, -49, 2], [32, -37, 14], [22, -26, 25], [10, -14, 33], [-3, -2, 35], [-13, 12, 32], [-18, 30, 26]]
      : [[22, -12, 51], [18, 6, 43], [15, 20, 36], [4, 32, 30], [-14, 38, 28], [-28, 36, 20], [-34, 24, 11]];
    const press = lamp
      ? new V(Math.sin(SWITCH_ANGLE), 0, -Math.cos(SWITCH_ANGLE)).multiplyScalar(SWITCH_TRAVEL_MM)
      : new V(-3, 4, 3);
    const thumb = digit(thumbPath, lamp ? [-.35, .1, .95] : [0, .6, .8], 14, true, f => press.clone().multiplyScalar(smoothStep(.15, .9, f)));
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
      const ndl = data.ndl===undefined ? 28 : data.ndl;
      const ceil = data.ceil ?? 0;
      const bat = clampVal(data.bat ?? 84, 0, 100);
      const po2 = data.po2 ?? 0.73;
      const gas = data.gas || 'AIR 21%';
      // 初始贴图早于游戏状态创建；推进器传入潜时后也跟随远征时钟。
      const clock = data.diveTime == null ? '--:--' : clockHHMM(data.clockMinutes ?? game.clockMinutes);
      const key = `${depth.toFixed(1)}|${timeSec}|${clock}|${bar}|${Math.round(ndl)}|${ceil.toFixed(1)}|${Math.round(bat)}|${po2.toFixed(2)}|${gas}`;
      if (key === lastKey) return;
      lastKey = key;

      const w = 256, h = 192;
      ctx.fillStyle = '#040b0e';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#153a44';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, w - 8, h - 8);

      ctx.fillStyle = '#72eaff';
      ctx.font = 'bold 15px Consolas, monospace';
      ctx.fillText('CLOCK', 16, 25);
      ctx.font = 'bold 19px Consolas, monospace';
      ctx.fillText(clock, 68, 26, 72);
      ctx.fillStyle = '#6ec2d0';
      ctx.font = 'bold 13px Consolas, monospace';
      ctx.fillText('DEPTH', 16, 45);
      ctx.fillText('DIVE TIME', 132, 45);

      const bx = 216, by = 14;
      ctx.strokeStyle = bat > 20 ? '#3ee6a8' : '#ff4c42';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, 24, 12);
      ctx.fillStyle = bat > 20 ? '#3ee6a8' : '#ff4c42';
      ctx.fillRect(bx + 24, by + 3, 3, 6);
      ctx.fillRect(bx + 2, by + 2, Math.max(1, (bat / 100) * 20), 8);

      ctx.fillStyle = '#d7fbff';
      ctx.font = 'bold 38px Consolas, monospace';
      ctx.fillText(depth.toFixed(1), 14, 80, 94);
      ctx.fillStyle = '#6ec2d0';
      ctx.font = 'bold 18px Consolas, monospace';
      ctx.fillText('m', 112, 80);

      const mm = String(Math.floor(timeSec / 60)).padStart(2, '0');
      const ss = String(timeSec % 60).padStart(2, '0');
      ctx.fillStyle = '#9ce6f0';
      ctx.font = 'bold 34px Consolas, monospace';
      ctx.fillText(`${mm}:${ss}`, 132, 80, 110);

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
        ctx.fillText(ndl==null?'—':ndl >= 99 ? '99+' : `${Math.max(0, Math.round(ndl))}`, 16, 142);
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
      ctx.fillText(`${gas.toUpperCase()}  PO2 ${po2.toFixed(2)}`, 21, 171, 214);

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
  function buildForearmAssembly({ parent, side, wPos, ePos, wristRx = 0.035, wristRy = 0.027, wristUpHint, cuffOverlap = .026, joinPalm = false, sag = null, mats }) {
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
    addM(grp, buildLoftedGeometry(cuffRings, { capStart: !joinPalm, capEnd: true, ringColors: cuffColors }), mats.gloveOrganic);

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

    return { group: grp, curve, totalLen, armDir, pointAtDist, tanAtDist, sleeveRadiusAt, cuff: cuffRings[0] };
  }

  // ---------- 手电与推进器共用手套、腕口和袖筒 ----------
  function buildSwimArm(side) {
    const {mats}=buildSharedAssets(), V=_THREE.Vector3;
    const root=new _THREE.Group(), hand=new _THREE.Group();
    root.name=side<0?'SwimLeft':'SwimRight';
    root.add(hand);
    const {setGrip}=makeGlove(hand,mats,side,null,true);
    const forearm=buildForearmAssembly({parent:root,side,wPos:new V(),ePos:new V(0,0,.43),
      sag:new V(),wristRx:.036,wristRy:.029,cuffOverlap:.014,mats});
    root.traverse(o=>{ o.layers.set(1); o.frustumCulled=false; });
    root.visible=false;
    camera.add(root);
    return {side,root,hand,sleeve:forearm.group,setGrip};
  }

  // DIR 硬质 CNC 铝合金古德曼手架 + 主罐灯灯头（左手腕骨原点：+X 拇指侧，+Y 手背，-Z 朝前）
  function buildGoodmanLamp(mats = buildSharedAssets().mats) {
    const T = _THREE;
    const group = new T.Group();
    const bracket = new T.Group();
    const head = new T.Group();
    group.add(bracket, head);

    // 1. 掌底横板与滚花防滑横杆
    addM(bracket, new T.BoxGeometry(0.104, 0.0055, 0.028), mats.lightAnod, m => {
      m.position.set(-0.0005, -0.029, -0.064);
    });
    addM(bracket, new T.CylinderGeometry(0.0098, 0.0098, 0.078, 18), mats.lightKnurl, m => {
      m.rotation.z = Math.PI / 2;
      m.position.set(-0.0005, -0.030, -0.064);
    });
    for (const sx of [-0.041, 0.040]) {
      addM(bracket, new T.CylinderGeometry(0.0112, 0.0112, 0.005, 16), mats.lightHead, m => {
        m.rotation.z = Math.PI / 2;
        m.position.set(sx, -0.030, -0.064);
      });
    }

    // 2. 两侧 CNC 铝合金立柱（外侧贴小指缘，内侧穿过虎口）+ 不锈钢内六角螺栓
    const boltGeo = new T.CylinderGeometry(0.0032, 0.0032, 0.0036, 6);
    boltGeo.rotateZ(Math.PI / 2);
    for (const [sx, sz, sd, side] of [[-0.0495, -0.064, 0.026, -1], [0.0485, -0.066, 0.024, 1]]) {
      addM(bracket, new T.BoxGeometry(0.0056, 0.063, sd), mats.lightHead, m => {
        m.position.set(sx, 0.0, sz);
      });
      // 立柱镂空减重槽装饰条
      addM(bracket, new T.BoxGeometry(0.0064, 0.020, 0.0065), mats.cuffTrim, m => {
        m.position.set(sx, 0.0, sz);
      });
      for (const by of [-0.019, 0.019]) {
        addM(bracket, boltGeo, mats.steel, m => {
          m.position.set(sx + side * 0.0034, by, sz);
        });
      }
    }
    // 内侧厚手套高度调节滚花旋钮
    addM(bracket, new T.CylinderGeometry(0.0052, 0.0052, 0.006, 12), mats.steel, m => {
      m.rotation.z = Math.PI / 2;
      m.position.set(0.0535, 0.019, -0.066);
    });

    // 3. 手背顶部圆角倒角 CNC 安装桥板 + 四角沉头螺钉 + 后端双头钩挂环 (D-ring)
    {
      const pw = 0.102, pd = 0.050, pr = 0.007;
      const sh = new T.Shape();
      sh.moveTo(-pw / 2 + pr, -pd / 2);
      sh.lineTo(pw / 2 - pr, -pd / 2);
      sh.quadraticCurveTo(pw / 2, -pd / 2, pw / 2, -pd / 2 + pr);
      sh.lineTo(pw / 2, pd / 2 - pr);
      sh.quadraticCurveTo(pw / 2, pd / 2, pw / 2 - pr, pd / 2);
      sh.lineTo(-pw / 2 + pr, pd / 2);
      sh.quadraticCurveTo(-pw / 2, pd / 2, -pw / 2, pd / 2 - pr);
      sh.lineTo(-pw / 2, -pd / 2 + pr);
      sh.quadraticCurveTo(-pw / 2, -pd / 2, -pw / 2 + pr, -pd / 2);
      const plateGeo = new T.ExtrudeGeometry(sh, { depth: 0.0046, bevelEnabled: true, bevelThickness: 0.0014, bevelSize: 0.0014, bevelSegments: 2 });
      plateGeo.rotateX(Math.PI / 2);
      addM(bracket, plateGeo, mats.lightHead, m => {
        m.position.set(-0.0005, 0.0320, -0.062);
      });
    }
    const topBoltGeo = new T.CylinderGeometry(0.0028, 0.0028, 0.0026, 6);
    for (const bx of [-0.041, 0.040]) for (const bz of [-0.080, -0.044]) {
      addM(bracket, topBoltGeo, mats.steel, m => { m.position.set(bx, 0.0332, bz); });
    }
    // 桥板后缘不锈钢双头钩挂环（收灯挂胸前 D 环用）
    addM(bracket, new T.TorusGeometry(0.0105, 0.0021, 8, 16), mats.steel, m => {
      m.rotation.x = Math.PI / 2 - 0.18;
      m.position.set(-0.032, 0.028, -0.029);
    });

    // 4. 背部马鞍形灯座夹具
    addM(bracket, new T.BoxGeometry(0.036, 0.014, 0.046), mats.lightAnod, m => {
      m.position.set(0, 0.0385, -0.062);
    });
    for (const sx of [-0.0195, 0.0195]) {
      addM(bracket, boltGeo, mats.steel, m => { m.position.set(sx, 0.039, -0.062); });
    }

    // 5. 紧凑型技术罐灯灯头（固定在手背正上方，朝 -Z 照射）
    head.position.set(0, 0.067, -0.072);
    const bodyPts = [
      new T.Vector2(0.0001, 0.058),
      new T.Vector2(0.018, 0.056),
      new T.Vector2(0.022, 0.046),
      new T.Vector2(0.024, 0.016),
      new T.Vector2(0.028, -0.008),
      new T.Vector2(0.034, -0.036),
      new T.Vector2(0.037, -0.062),
      new T.Vector2(0.0375, -0.082),
      new T.Vector2(0.030, -0.082),
      new T.Vector2(0.028, -0.065),
    ].reverse();
    const bodyGeo = new T.LatheGeometry(bodyPts, 32);
    bodyGeo.rotateX(Math.PI / 2);
    addM(head, bodyGeo, mats.lightAnod);

    addM(head, new T.CylinderGeometry(0.0245, 0.0245, 0.034, 28, 1, true), mats.lightKnurl, m => {
      m.rotation.x = Math.PI / 2;
      m.position.z = 0.024;
    });
    for (let i = 0; i < 5; i++) {
      addM(head, new T.TorusGeometry(0.0315 + (i > 1 ? 0.004 : 0), 0.0019, 6, 30), mats.lightHead, m => {
        m.position.z = -0.018 - i * 0.011;
      });
    }
    addM(head, new T.TorusGeometry(0.0365, 0.0029, 8, 30), mats.steel, m => { m.position.z = -0.082; });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addM(head, new T.BoxGeometry(0.0078, 0.0044, 0.008), mats.steel, m => {
        m.position.set(Math.cos(a) * 0.0355, Math.sin(a) * 0.0355, -0.086);
        m.rotation.z = a;
      });
    }
    addM(head, new T.CylinderGeometry(0.029, 0.013, 0.022, 24, 1, true), mats.reflector, m => {
      m.rotation.x = Math.PI / 2;
      m.position.z = -0.070;
    });
    const lensMat = new T.MeshBasicMaterial({ color: 0xffffff });
    const lens = addM(head, new T.CircleGeometry(0.0305, 24), lensMat, m => {
      m.position.z = -0.081;
      m.rotation.y = Math.PI;
    });
    const spillMat = new T.MeshBasicMaterial({ color: 0x35484e });
    const spillRing = addM(head, new T.TorusGeometry(0.0365, 0.0021, 6, 28), spillMat, m => {
      m.position.z = -0.068;
    });

    // 尾部右侧磁控/压电拨动开关（第一人称可见反馈）
    const switchRing = new T.Group();
    switchRing.position.set(0.017, 0.013, 0.038);
    switchRing.rotation.z = -0.82;
    addM(switchRing, new T.CylinderGeometry(0.0072, 0.0082, 0.004, 20), mats.cuffTrim, m => { m.position.y = 0.004; });
    const switchLug = addM(switchRing, new T.CylinderGeometry(0.0048, 0.0056, 0.0032, 20), mats.orangePip, m => { m.position.y = 0.0068; });
    head.add(switchRing);

    // 尾线从小指侧绕回腕带下方，转腕时不露出线头。
    addM(head, new T.CylinderGeometry(0.0085, 0.0105, 0.018, 12), mats.brass, m => {
      m.rotation.x = Math.PI / 2;
      m.position.z = 0.066;
    });
    const cordCurve = new T.CatmullRomCurve3([
      new T.Vector3(0, 0.067, 0.002),
      new T.Vector3(-0.016, 0.060, 0.026),
      new T.Vector3(-0.041, 0.033, 0.037),
      new T.Vector3(-0.044, 0.007, 0.048),
      new T.Vector3(-0.018, 0.002, 0.059),
    ]);
    addM(bracket, new T.TubeGeometry(cordCurve, 16, 0.0044, 8, false), mats.cord);

    const setLightState = (intensity, isBackup = false) => {
      const on = intensity > 0;
      const k = on ? (1.2 + intensity / 300) : 0.05;
      if (isBackup) lensMat.color.setRGB(k, k * 0.88, k * 0.7);
      else lensMat.color.setScalar(k);
      spillMat.color.setRGB(on ? 0.24 : 0.015, on ? 0.30 : 0.02, on ? 0.32 : 0.025);
    };
    const setSwitchPulse = t => {
      const v = clampVal(t, 0, 1);
      switchLug.position.y = 0.0068 - SWITCH_TRAVEL_MM * 0.001 * v;
    };
    return {
      group, bracket, head, lens, spillRing, switchRing, switchLug,
      lensLocal: new T.Vector3(0, 0.067, -0.153),
      setLightState, setSwitchPulse,
    };
  }

  function buildPrimaryHandLightRig() {
    const T = _THREE;
    const { mats } = buildSharedAssets();
    const handLight = new T.Group();
    const handGroup = new T.Group();
    // 拇指朝上，手套和手架一起转动，露出横杆下方的指节。
    handGroup.rotation.set(.12, -.14, goodmanRoll);
    handLight.add(handGroup);

    const goodman = buildGoodmanLamp(mats);
    const lightGroup = goodman.group;
    lightGroup.rotation.copy(handGroup.rotation);
    handLight.add(lightGroup);

    const W = new T.Vector3(0, 0, 0);
    const E = new T.Vector3(-0.215, -0.155, 0.43);
    const forearm = buildForearmAssembly({
      parent: handLight,
      side: -1,
      wPos: W,
      ePos: E,
      ...goodmanWrist,
      wristUpHint: new T.Vector3(0, 1, 0).applyQuaternion(handGroup.quaternion),
      mats,
    });

    const grip = makeGlove(handGroup, mats, -1, null, 'goodman');
    const restCurl = 0.26;
    grip.setGrip(restCurl);
    const compDist = 0.072;
    const compMount = buildDiveComputerMount(
      forearm.group,
      forearm.pointAtDist(compDist),
      forearm.tanAtDist(compDist),
      new T.Vector3(0.42, 0.88, 0.22).normalize(),
      forearm.sleeveRadiusAt(compDist / forearm.totalLen),
      mats
    );

    const lensLocal = goodman.lensLocal.clone().applyEuler(lightGroup.rotation);
    handLight.scale.setScalar(0.93);
    handLight.position.set(-0.188, -0.192, -0.405);
    handLight.rotation.set(0.032, -0.105, 0);
    handLight.userData.base = handLight.position.clone();
    handLight.userData.glove = handGroup;
    handLight.userData.lightBody = lightGroup;
    handLight.userData.wrist = W;
    handLight.userData.forearm = forearm;
    handLight.userData.lens = goodman.lens;
    handLight.userData.lensLocal = lensLocal;
    handLight.userData.spillRing = goodman.spillRing;
    handLight.userData.computerMount = compMount.group;
    handLight.userData.screen = compMount.screenMesh;
    handLight.userData.diveComp = compMount.diveComp;
    handLight.userData.switchRing = goodman.switchRing;
    handLight.userData.switchLug = goodman.switchLug;

    handLight.userData.setLightState = goodman.setLightState;
    handLight.userData.setGripTension = t => grip.setGrip(restCurl + 0.52 * clampVal(t, 0, 1));
    handLight.userData.setSwitchPulse = t => {
      grip.setSwitch(t);
      goodman.setSwitchPulse(t);
    };
    handLight.traverse(o => { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; });
    return handLight;
  }


  // ---------- 模式 2：水下推进器 DPV 双手（真手性柔和哑光左右手） ----------
  function buildDpvHandRig({ side, gripFrame, dpvRig }) {
    const T = _THREE;
    const { mats } = buildSharedAssets();
    const handGroup = new T.Group();
    gripFrame.add(handGroup);

    const goodman = side < 0;
    const grip = makeGlove(handGroup, mats, side, null, goodman ? 'goodman' : false);
    const restCurl = goodman ? 0.26 : 0;
    if (goodman) grip.setGrip(restCurl);

    // 前臂与腕口 + 潜水衣前臂袖筒
    gripFrame.updateMatrix();
    const wristLocal = goodman ? new T.Vector3(0, 0, 0) : new T.Vector3(side * 0.028, -0.018, 0.064);
    const wPosInDpv = wristLocal.clone().applyMatrix4(gripFrame.matrix);
    const ePosInDpv = new T.Vector3(side * 0.355, -0.16, 0.45);
    const wristUpHint = goodman
      ? new T.Vector3(0, 1, 0).applyQuaternion(gripFrame.quaternion)
      : new T.Vector3(side * -0.35, 0.90, 0.22).normalize();

    const forearm = buildForearmAssembly({
      parent: dpvRig,
      side,
      wPos: wPosInDpv,
      ePos: ePosInDpv,
      ...(goodman ? goodmanWrist : { wristRx: .032, wristRy: .025 }),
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
      goodman,
      handGroup,
      forearmGroup: forearm.group,
      forearm, gripFrame, wPosInDpv, computerMount: diveCompMount?.group,
      setTriggerPull: goodman ? t => grip.setGrip(restCurl + 0.45 * clampVal(t, 0, 1)) : grip.setGrip,
      setSwitchPulse: grip.setSwitch,
      wristScreen: diveCompMount ? diveCompMount.screenMesh : null,
      diveComp: diveCompMount ? diveCompMount.diveComp : null,
      compass: compassMount,
    };
  }

  return {
    init,
    goodmanRoll,
    buildGoodmanLamp,
    buildPrimaryHandLightRig,
    buildSwimArm,
    buildDpvHandRig,
    wristMaterials: () => buildSharedAssets().mats,
  };
})();

// 主角左手：古德曼手架技术主灯、哑光氯丁橡胶潜水手套与前臂腕表（挂载于相机 Layer 1 避免穿模）
const handLight = DiverHands.buildPrimaryHandLightRig();
handLight.traverse(o => { o.layers.set(1); });
camera.add(handLight);
