// 教练的备用二级头和它的黄色长管。平时扣在教练胸前，学员接过去以后，软管一头还连着教练背上的一级头，
// 另一头咬在学员嘴里：两人靠近时垂下一个弯，拉开距离就绷直。
const SchoolHose = (() => {
  const RINGS = 44, SIDES = 7, R = .0075, LENGTH = 2.1;
  const pts = Array.from({ length: RINGS }, () => new THREE.Vector3());
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3(), g = [0, 0, 0];
  const ta = new THREE.Vector3(), tb = new THREE.Vector3(), side = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), w = new THREE.Vector3();
  // 躯干坐标：右侧瓶阀的一级头，绕过右腋下，到胸前的扣环
  const VALVE = [.1, -.135, .262], RIB = [.232, -.27, .13], ARMPIT = [.236, -.33, -.02], CLIP = [.075, -.3, -.168];
  let hose, reg;
  function build() {
    const geo = new THREE.BufferGeometry(), index = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < RINGS - 1; i++) for (let k = 0; k < SIDES; k++) {
      const p = i * SIDES + k, q = i * SIDES + (k + 1) % SIDES;
      index.push(p, q, p + SIDES, q, q + SIDES, p + SIDES);
    }
    geo.setIndex(index);
    const paint = (color, rough) => patchMaterial(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: .02 }), { caustic: false });
    const yellow = paint(0xf0b90f, .52), black = paint(0x14181b, .6);
    hose = new THREE.Mesh(geo, yellow); hose.name = 'SchoolHose'; hose.frustumCulled = false;
    // 二级头：黑色外壳，黄色排气盖
    reg = new THREE.Group(); reg.name = 'SchoolOcto';
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(.034, .037, .036, 20), black);
    const cover = new THREE.Mesh(new THREE.CylinderGeometry(.026, .032, .012, 20), yellow); cover.position.y = .023;
    const mouth = new THREE.Mesh(new THREE.CylinderGeometry(.013, .016, .03, 12), black); mouth.position.y = -.032;
    reg.add(shell, cover, mouth);
    scene.add(hose, reg);
  }
  // 从 a 到 b 的三次曲线，ta、tb 是两端的走向；s 是中段往下垂、往外撑的幅度
  function span(from, s, bow) {
    let len = 0;
    const count = RINGS - from, d = a.distanceTo(b), h = Math.min(.42, .12 + d * .3);
    for (let i = 0; i < count; i++) {
      const k = i / (count - 1), m = 1 - k, p = pts[from + i], lift = Math.sin(Math.PI * k) * s;
      p.set(0, 0, 0).addScaledVector(a, m * m * m + 3 * m * m * k).addScaledVector(b, k * k * k + 3 * m * k * k)
        .addScaledVector(ta, 3 * m * m * k * h).addScaledVector(tb, 3 * m * k * k * h).addScaledVector(bow, lift);
      if (i) len += p.distanceTo(pts[from + i - 1]);
    }
    return len;
  }
  const put = (v, body, at) => body.localToWorld(v.set(at[0], at[1], at[2]));
  function curve(body, held, out) {
    // 绕过躯干的一段
    const wrap = held ? 12 : RINGS, way = held ? [VALVE, RIB, ARMPIT] : [VALVE, RIB, ARMPIT, CLIP];
    const line = new THREE.CatmullRomCurve3(way.map(p => put(new THREE.Vector3(), body, p)));
    for (let i = 0; i < wrap; i++) line.getPoint(i / (wrap - 1), pts[i]);
    if (!held) return;
    line.getTangent(1, ta); a.copy(pts[wrap - 1]);
    // 学员嘴边：软管从二级头右侧出来，先往右前方走
    b.set(.045, -.115, -.1).applyMatrix4(camera.matrixWorld);
    tb.set(.92, -.12, -.36).normalize().transformDirection(camera.matrixWorld);
    // 余下的管子往下垂，也朝没有人的一侧撑开一点
    side.subVectors(b, a).cross(w.set(0, 1, 0));
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize(); if (side.dot(tb) < 0) side.negate();
    side.multiplyScalar(.45).setY(-.9).normalize();
    let lo = 0, hi = 1.1;
    if (span(wrap - 1, 0, side) < out) { for (let i = 0; i < 9; i++) { const s = (lo + hi) / 2; if (span(wrap - 1, s, side) < out) lo = s; else hi = s; } span(wrap - 1, lo, side); }
    // 不穿进岩石
    for (let i = wrap; i < RINGS - 1; i++) {
      const p = pts[i], f = WF.field(p.x, p.y, p.z);
      if (f < .05) { WF.grad(p.x, p.y, p.z, g); p.x += g[0] * (.05 - f); p.y += g[1] * (.05 - f); p.z += g[2] * (.05 - f); }
    }
  }
  function skin() {
    const pos = hose.geometry.attributes.position, nor = hose.geometry.attributes.normal;
    n.set(0, 1, 0);
    for (let i = 0; i < RINGS; i++) {
      t.subVectors(pts[Math.min(RINGS - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      n.addScaledVector(t, -n.dot(t));
      if (n.lengthSq() < 1e-4) n.set(1, .3, .2).addScaledVector(t, -t.x - t.y * .3 - t.z * .2);
      n.normalize(); w.crossVectors(t, n);
      for (let k = 0; k < SIDES; k++) {
        const q = k / SIDES * Math.PI * 2, x = Math.cos(q), y = Math.sin(q), o = i * SIDES + k;
        c.set(0, 0, 0).addScaledVector(n, x).addScaledVector(w, y);
        nor.setXYZ(o, c.x, c.y, c.z);
        pos.setXYZ(o, pts[i].x + c.x * R, pts[i].y + c.y * R, pts[i].z + c.z * R);
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }
  // coach 是教练模型的骨骼，held 为真表示备用二级头已经在学员嘴里
  function update(coach, held) {
    if (!coach) { if (hose) hose.visible = reg.visible = false; return; }
    if (!hose) build();
    curve(coach.body, held, LENGTH - .42);
    skin();
    hose.visible = true; reg.visible = !held;
    if (held) return;
    reg.position.copy(pts[RINGS - 1]);
    e.set(.12, -.1, -1).normalize().transformDirection(coach.body.matrixWorld);
    reg.quaternion.setFromUnitVectors(w.set(0, 1, 0), e);
  }
  return { update, get length() { let s = 0; for (let i = 1; i < RINGS; i++) s += pts[i].distanceTo(pts[i - 1]); return s; }, get ends() { return [pts[0], pts[RINGS - 1]]; }, get visible() { return !!hose?.visible; } };
})();
