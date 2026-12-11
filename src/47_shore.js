// =====================================================================
//  岸上：天空、天坑井口四周的树林与垂下的藤根、水边的木平台（起点）、
//  入水梯、沿井壁上去的木台阶、几件装备
// =====================================================================

// 天空穹顶：只在相机露出水面时显示
function buildSky() {
  const mat = waterShader({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 w = modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying vec3 vD; void main(){ gl_FragColor = vec4(cdSky(normalize(vD)), 1.0); }',
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(140, 32, 16), mat);
  m.frustumCulled = false; m.renderOrder = -10; m.visible = false;
  return m;
}

// 给几何体整体上色（顶点色），方便合并成一个网格
function tintGeo(g, r, gg, b) {
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

// 沿水平方向从井中心往外找井壁
function wallDist(cx, cz, dx, dz, y, r0) {
  for (let r = r0; r < r0 + 45; r += 0.2) if (WF.field(cx + dx * r, y, cz + dz * r) < 0.06) return r;
  return r0 + 45;
}
function groundAt(x, z) { return marchY(x, 15.5, z, -1, 15); }

function buildShore(world, group) {
  const rnd = mulberry32(world.seed + 4242);
  const pm = (o, caustic = true) => { const m = patchMaterial(new THREE.MeshStandardMaterial(o), { caustic }); ALL_PATCHED.push(m); return m; };
  const woodMat = pm({ vertexColors: true, roughness: 0.92 });
  const metalMat = pm({ color: 0xa9afb5, roughness: 0.32, metalness: 0.35 });
  const gearMat = pm({ vertexColors: true, roughness: 0.55, metalness: 0.15 }, false);
  const trunkMat = pm({ color: 0xffffff, roughness: 0.95 }, false);
  const leafMat = pm({ color: 0xffffff, roughness: 0.85, flatShading: true }, false);
  const vineMat = pm({ color: 0xffffff, roughness: 0.9 });
  const flagTex = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 86;
    const g = c.getContext('2d'); g.fillStyle = '#c8211b'; g.fillRect(0, 0, 128, 86);
    g.strokeStyle = '#f4f1ea'; g.lineWidth = 18; g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 86); g.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const flagMat = pm({ map: flagTex, roughness: 0.8, side: THREE.DoubleSide }, false);
  const shores = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (const c of world.cenotes) {
    const wood = [], metal = [], gear = [];
    // ---------- 选址：与主隧道方向相反的一侧井壁 ----------
    const node = world.nodes[c.id];
    const e = node.adj[0];
    let toT = 0;
    if (e) { const o = world.nodes[e.other(node.id)]; toT = Math.atan2(o.z - c.z, o.x - c.x); }
    const phi = toT + Math.PI;
    const u = new THREE.Vector3(Math.cos(phi), 0, Math.sin(phi));          // 指向井壁（向外）
    const v = new THREE.Vector3(-u.z, 0, u.x);                              // 沿井壁的切向（u × 上）
    const Rw = wallDist(c.x, c.z, u.x, u.z, 0.9, c.R * 0.35);
    const DC = new THREE.Vector3(c.x + u.x * (Rw - 1.35), 0, c.z + u.z * (Rw - 1.35));
    const TOP = 0.55;
    const basis = new THREE.Matrix4().makeBasis(u, up, v);
    const L = (lu, y, lv) => new THREE.Vector3(DC.x + u.x * lu + v.x * lv, y, DC.z + u.z * lu + v.z * lv);
    const box = (arr, w, h, d, p, col, b = basis) => {
      const g = tintGeo(new THREE.BoxGeometry(w, h, d), col[0], col[1], col[2]);
      g.applyMatrix4(b.clone().setPosition(p)); arr.push(g);
    };
    const cyl = (arr, r0, r1, a, b, col, seg = 10) => {
      const dir = b.clone().sub(a), len = dir.length();
      const g = tintGeo(new THREE.CylinderGeometry(r1, r0, len, seg), col[0], col[1], col[2]);
      const q = new THREE.Quaternion().setFromUnitVectors(up, dir.normalize());
      g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))); arr.push(g);
    };
    const woodCol = () => { const k = 0.78 + rnd() * 0.35; return [0.40 * k, 0.32 * k, 0.24 * k]; };
    // ---------- 木平台 ----------
    for (let lu = -1.25; lu <= 1.26; lu += 0.155) box(wood, 0.143, 0.045, 3.4, L(lu, TOP - 0.022, 0), woodCol());
    for (const lv of [-1.5, 0, 1.5]) box(wood, 2.6, 0.15, 0.09, L(0, TOP - 0.12, lv), [0.28, 0.22, 0.16]);
    for (const [lu, lv] of [[-1.2, -1.55], [1.2, -1.55], [-1.2, 1.55], [1.2, 1.55], [-1.2, 0], [1.2, 0]]) cyl(wood, 0.075, 0.07, L(lu, -2.6, lv), L(lu, TOP - 0.05, lv), [0.3, 0.25, 0.18]);
    // 两侧栏杆
    for (const lv of [-1.68]) {            // 另一侧（+v）是上岸台阶，不装栏杆
      for (const lu of [-1.2, 0, 1.2]) box(wood, 0.07, 1.0, 0.07, L(lu, TOP + 0.5, lv), [0.36, 0.28, 0.2]);
      box(wood, 2.5, 0.06, 0.05, L(0, TOP + 0.98, lv), woodCol());
      box(wood, 2.5, 0.05, 0.04, L(0, TOP + 0.55, lv), woodCol());
    }
    // ---------- 入水梯（不锈钢） ----------
    const LV = 0.7, LU = -1.36;
    for (const s of [-0.22, 0.22]) {
      cyl(metal, 0.022, 0.022, L(LU, -1.9, LV + s), L(LU, TOP + 0.55, LV + s), [1, 1, 1]);
      cyl(metal, 0.022, 0.022, L(LU, TOP + 0.55, LV + s), L(LU + 0.32, TOP + 0.75, LV + s), [1, 1, 1]);
      cyl(metal, 0.022, 0.022, L(LU + 0.32, TOP + 0.75, LV + s), L(LU + 0.42, TOP, LV + s), [1, 1, 1]);
    }
    for (let y = TOP - 0.3; y > -1.8; y -= 0.3) cyl(metal, 0.017, 0.017, L(LU, y, LV - 0.22), L(LU, y, LV + 0.22), [1, 1, 1]);
    // ---------- 平台上的装备：备用气瓶、装备箱、潜水旗 ----------
    cyl(gear, 0.09, 0.09, L(0.95, TOP, -1.15), L(0.95, TOP + 0.62, -1.15), [0.85, 0.66, 0.08], 14);
    cyl(gear, 0.035, 0.035, L(0.95, TOP + 0.62, -1.15), L(0.95, TOP + 0.72, -1.15), [0.55, 0.56, 0.58], 8);
    box(gear, 0.5, 0.34, 0.42, L(0.9, TOP + 0.17, -0.45), [0.16, 0.25, 0.2]);
    box(gear, 0.52, 0.04, 0.44, L(0.9, TOP + 0.35, -0.45), [0.1, 0.12, 0.12]);
    cyl(wood, 0.018, 0.015, L(1.15, TOP, 1.5), L(1.15, TOP + 1.9, 1.5), [0.5, 0.45, 0.38], 6);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.34), flagMat);
    flag.position.copy(L(1.15, TOP + 1.72, 1.25)); flag.quaternion.setFromRotationMatrix(basis); flag.rotateY(Math.PI / 2);
    // ---------- 沿井壁上到地面的木台阶 ----------
    let stairTop = null;
    {
      const rise = 0.19, run = 0.27, Rs = Rw - 0.55;
      let th = phi + (1.7 + 0.5) / Rs;
      let prevPost = null;
      for (let i = 0; i < 70; i++) {
        const y = TOP + rise * (i + 1);
        const dx = Math.cos(th), dz = Math.sin(th);
        const rw = wallDist(c.x, c.z, dx, dz, y + 0.35, c.R * 0.35);
        const rs = rw - 0.5;
        const P = new THREE.Vector3(c.x + dx * rs, y, c.z + dz * rs);
        const uu = new THREE.Vector3(dx, 0, dz), vv = new THREE.Vector3(-dz, 0, dx);
        const b = new THREE.Matrix4().makeBasis(uu, up, vv);
        box(wood, 0.85, 0.05, 0.3, P, woodCol(), b);
        box(wood, 0.06, 0.24, 0.32, P.clone().addScaledVector(uu, -0.4).add(new THREE.Vector3(0, -0.13, 0)), [0.3, 0.24, 0.17], b);
        if (i % 3 === 0) {
          const pp = P.clone().addScaledVector(uu, -0.4);
          box(wood, 0.06, 0.95, 0.06, pp.clone().add(new THREE.Vector3(0, 0.47, 0)), [0.34, 0.27, 0.19], b);
          const top = pp.clone().add(new THREE.Vector3(0, 0.95, 0));
          if (prevPost) cyl(wood, 0.025, 0.025, prevPost, top, [0.4, 0.31, 0.22], 6);
          prevPost = top;
        }
        const gh = groundAt(c.x + dx * (rw + 1.6), c.z + dz * (rw + 1.6));
        stairTop = P;
        if (gh != null && y > gh - 0.2) break;
        th += run / Rs;
      }
    }
    const mk = (arr, mat) => { if (!arr.length) return null; const m = new THREE.Mesh(mergeGeos(arr), mat); m.castShadow = false; m.receiveShadow = true; return m; };
    const shoreGroup = new THREE.Group();
    for (const m of [mk(wood, woodMat), mk(metal, metalMat), mk(gear, gearMat), flag]) if (m) shoreGroup.add(m);

    // ---------- 井口四周的树、灌木，垂入井中的藤根 ----------
    const icoG = new THREE.IcosahedronGeometry(1, 1);
    const trunkG = new THREE.CylinderGeometry(0.55, 1, 1, 7); trunkG.translate(0, 0.5, 0);
    const vineG = new THREE.CylinderGeometry(1, 1, 1, 5);
    const trunks = [], leaves = [], vines = [];
    const tmpQ = new THREE.Quaternion();
    for (let k = 0; k < 70; k++) {
      const a = rnd() * 6.283, r = c.R + 1.5 + Math.pow(rnd(), 0.8) * (c.bell + 11);
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      const gh = groundAt(x, z);
      if (gh == null || gh < 4 || WF.field(x, gh - 1.5, z) > 0) continue;
      if (stairTop && Math.hypot(x - stairTop.x, z - stairTop.z) < 2.5) continue;
      const H = 6 + rnd() * 9, tr = 0.13 + rnd() * 0.22;
      const lean = r < c.R + 7 ? 0.12 + rnd() * 0.25 : rnd() * 0.1;
      const ax = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));               // 朝井口方向倾斜
      tmpQ.setFromAxisAngle(ax, -lean);
      trunks.push({ p: new THREE.Vector3(x, gh - 0.3, z), q: tmpQ.clone(), s: new THREE.Vector3(tr, H, tr), col: [0.13 + rnd() * 0.05, 0.1 + rnd() * 0.03, 0.075] });
      const topP = new THREE.Vector3(0, H, 0).applyQuaternion(tmpQ).add(new THREE.Vector3(x, gh - 0.3, z));
      const nb = 3 + ((rnd() * 4) | 0);
      for (let j = 0; j < nb; j++) {
        const rad = 1.3 + rnd() * 1.9;
        const p = topP.clone().add(new THREE.Vector3((rnd() - 0.5) * 3, (rnd() - 0.65) * 2.2, (rnd() - 0.5) * 3));
        const gcol = 0.8 + rnd() * 0.4;
        leaves.push({ p, q: new THREE.Quaternion().setFromAxisAngle(up, rnd() * 6), s: new THREE.Vector3(rad, rad * (0.6 + rnd() * 0.25), rad), col: [0.1 * gcol, 0.2 * gcol + rnd() * 0.05, 0.06 * gcol] });
      }
    }
    for (let k = 0; k < 60; k++) {          // 井沿的灌木和蕨类
      const a = rnd() * 6.283;
      const rw = wallDist(c.x, c.z, Math.cos(a), Math.sin(a), 6.0, c.R * 0.35);
      const r = rw + 0.3 + rnd() * 3;
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      const gh = groundAt(x, z);
      if (gh == null || gh < 4) continue;
      const rad = 0.5 + rnd() * 0.9;
      leaves.push({ p: new THREE.Vector3(x, gh + rad * 0.3, z), q: new THREE.Quaternion().setFromAxisAngle(up, rnd() * 6), s: new THREE.Vector3(rad * 1.2, rad * 0.7, rad * 1.2), col: [0.12, 0.24 + rnd() * 0.08, 0.07] });
    }
    for (let k = 0; k < 42; k++) {          // 垂下的藤和树根（有的一直垂到水里）
      const a = rnd() * 6.283, dx = Math.cos(a), dz = Math.sin(a);
      const rw = wallDist(c.x, c.z, dx, dz, 5.5, c.R * 0.35);
      const gh = groundAt(c.x + dx * (rw + 1.2), c.z + dz * (rw + 1.2));
      if (gh == null) continue;
      if (Math.abs(Math.atan2(Math.sin(a - phi), Math.cos(a - phi))) < 0.25) continue;  // 平台上方留空
      const rr = rw - 0.2 - rnd() * 0.5;
      const yb = rnd() < 0.35 ? -0.8 - rnd() * 1.5 : 0.6 + rnd() * 5.5, yt = gh - 0.2;
      if (yt - yb < 1) continue;
      const rad = 0.01 + rnd() * 0.022;
      vines.push({ p: new THREE.Vector3(c.x + dx * rr, (yt + yb) / 2, c.z + dz * rr), q: new THREE.Quaternion(), s: new THREE.Vector3(rad, yt - yb, rad), col: [0.07 + rnd() * 0.05, 0.065 + rnd() * 0.05, 0.04] });
    }
    const inst = (geo, mat, list) => {
      if (!list.length) return;
      const m = new THREE.InstancedMesh(geo, mat, list.length), m4 = new THREE.Matrix4(), col = new THREE.Color();
      list.forEach((it, i) => { m.setMatrixAt(i, m4.compose(it.p, it.q, it.s)); m.setColorAt(i, col.setRGB(it.col[0], it.col[1], it.col[2])); });
      m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.computeBoundingSphere();
      shoreGroup.add(m);
    };
    inst(trunkG, trunkMat, trunks); inst(icoG, leafMat, leaves); inst(vineG, vineMat, vines);
    group.add(shoreGroup);

    // 过场用的关键位置
    const yaw = Math.atan2(u.x, u.z);                     // 面向水（-u 方向）
    shores[c.id] = {
      cen: c, group: shoreGroup, center: new THREE.Vector3(c.x, 0, c.z), u, v, yaw, deckTop: TOP,
      stand: L(-0.55, TOP + 1.6, 0.1), edge: L(-1.15, TOP + 1.6, 0.1), drop: L(-2.4, 0, 0.1),
      ladderWater: L(LU - 0.55, 0.15, LV), ladderTop: L(LU + 0.55, TOP + 1.6, LV),
    };
  }
  return shores;
}
