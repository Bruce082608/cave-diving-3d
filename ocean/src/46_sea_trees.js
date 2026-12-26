// =====================================================================
//  帕劳 · 岸上的植被：海滩上的椰子树、崖顶的树木、灌丛、礁石
//  位置由高度图和遮罩一次定好，任何距离都是同一棵。只有头露出水面时才画。
// =====================================================================
const SeaTrees = (() => {
  const cells = new Map(), kinds = new Map(), items = [], frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), last = new THREE.Vector3(1e9, 0, 0), look = new THREE.Vector3(), aim = new THREE.Vector3(), ball = new THREE.Sphere();
  const group = new THREE.Group(); group.matrixAutoUpdate = false;
  let on = false;
  const hash = (i, j, k) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  async function load() {
    const names = ['jungle_a', 'jungle_b', 'palm_a', 'palm_b', 'tree_a', 'tree_b', 'bush_a', 'bush_b', 'grass_a', 'morning', 'driftwood', 'kelpwrack', 'shore_rock_a', 'shore_rock_b', 'creeper'].filter(n => SeaModels.has(n));
    if (!names.length) return;
    const has = n => names.includes(n), add = (m, x, y, z, s, yaw, far, lean = 0, up = null) => { const c = Math.cos(yaw / 2), n = Math.sin(yaw / 2); let q = [0, n, 0, c]; if (up) { const t = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up).multiply(new THREE.Quaternion(...q)); q = t.toArray(); } items.push({ m, x, y, z, s, q, far, r: hash(x * 7 | 0, z * 7 | 0, 5) }); };
    const S = 5;
    for (let j = -255; j < 255; j++) for (let i = -255; i < 255; i++) {
      const x = (i + hash(i, j, 1)) * S, z = (j + hash(i, j, 2)) * S, h = WF.heightFast(x, z); if (h < .7) continue;
      const m = WF.masks(x, z), a = hash(i, j, 3), b = hash(i, j, 4), g = WF.ground(x, z), slope = Math.hypot(g[1], g[2]), yaw = hash(i, j, 6) * 6.283, near = WF.heightFast(x, z + 60) < 0 || WF.heightFast(x + 45, z) < 0 || WF.heightFast(x - 45, z) < 0;
      const hx = x - SEA_HOME.x, hz = z - SEA_HOME.z; if (Math.hypot(hx, hz + 900) < 9 || Math.abs(hx - 33) < 34 && hz > -958 && hz < -880 && h < 2.2) continue;      // 栈桥和栈道让开
      // 沙滩后缘：椰树成排，往里渐密
      if (m[2] > .25 && h > 1.7 && h < 6.5) {
        if (a < .30 && has('palm_a')) add(b < .55 ? 'palm_a' : has('palm_b') ? 'palm_b' : 'palm_a', x, h - .08, z, .8 + .45 * hash(i, j, 7), yaw, 420);
        else if (a < .42 && has('bush_a')) add('bush_a', x, h - .05, z, .7 + .8 * b, yaw, 120);
        else if (a < .58 && has('grass_a')) add('grass_a', x, h - .02, z, .8 + .8 * b, yaw, 46); else if (a < .64 && has('morning')) add('morning', x, h, z, .8 + .7 * b, yaw, 60);
        continue;
      }
      // 高潮线上一条条冲上来的海藻，顺着岸线躺
      if (m[2] > .4 && h < 1.15 && slope < .5 && has('kelpwrack')) { if (a > .82) { const l = Math.hypot(g[1], 1, g[2]); add('kelpwrack', x, h + .004, z, .75 + .6 * b, -Math.atan2(g[1], -g[2]) + (b - .5) * .5, 70, 0, new THREE.Vector3(-g[1] / l, 1 / l, -g[2] / l)); } continue; }
      if (m[2] > .4 && h < 1.7) { if (a < .012 && has('driftwood')) add('driftwood', x, h + .02, z, .8 + .5 * b, yaw, 90); else if (a < .03 && has('shore_rock_b')) add('shore_rock_b', x, h - .1, z, .5 + b, yaw, 90); continue; }
      // 岩峰和岩岛：坡越陡，同一格里往下多铺几丛，把石头披满；树从丛里探出来
      if (m[1] > .30 && has('jungle_a') && (slope > .55 || h > 13)) {
        const n = Math.min(4, 1 + Math.floor(slope * .85)), l = Math.hypot(g[1], 1, g[2]);
        for (let k = 0; k < n; k++) {
          const u = hash(i * 7 + k, j, 21), v = hash(i, j * 7 + k, 22), X = x + (u - .5) * S * 1.1, Z = z + (v - .5) * S * 1.1, H = WF.heightFast(X, Z); if (H < 3.2 || WF.masks(X, Z)[1] < .26) continue;
          const up = new THREE.Vector3(-g[1] / l, 1 / l, -g[2] / l).lerp(new THREE.Vector3(0, 1, 0), .5).normalize();
          add(hash(i + k, j, 23) < .55 ? 'jungle_a' : 'jungle_b', X, H - .9 - .25 * slope, Z, .62 + .62 * hash(i, j + k, 24), u * 6.283, 620, 0, up);
        }
        if (slope < 2.2 && a < .22) add(b < .6 ? 'tree_a' : b < .85 ? 'tree_b' : 'palm_b', x, h - .2, z, .7 + .6 * hash(i, j, 8), yaw, 480);
        continue;
      }
      if (m[1] > .35 && slope < 1.5) {
        const dense = near ? 1 : .55;
        if (a < .34 * dense) add(has('tree_a') && b < .6 ? 'tree_a' : has('tree_b') ? 'tree_b' : 'palm_b', x, h - .25, z, .75 + .7 * hash(i, j, 8), yaw, 480);
        else if (a < .5 * dense && has('bush_a')) add(b < .3 && has('bush_b') ? 'bush_b' : 'bush_a', x, h - .1, z, .8 + 1.1 * b, yaw, near ? 150 : 90);
        else if (a < .54 && near && has('palm_b') && h < 24) add('palm_b', x, h - .1, z, .8 + .4 * b, yaw, 420);
      } else if (slope > 1.2 && near && a < .3) {
        const l = Math.hypot(g[1], 1, g[2]), up = new THREE.Vector3(-g[1] / l, 1 / l, -g[2] / l);
        if (h > 3 && b < .55 && has('creeper')) { const face = Math.atan2(-g[1], -g[2]); add('creeper', x - g[1] / slope * .15, h + .3, z - g[2] / slope * .15, .8 + .9 * b, face, 130); }
        else if (has('tree_b') && h > 6 && b > .8) add('tree_b', x, h - .3, z, .4 + .4 * b, yaw, 260, 0, up.lerp(new THREE.Vector3(0, 1, 0), .75).normalize());
      }
      if (h < 2.2 && slope > .4 && near && a > .93 && has('shore_rock_a')) add(b < .5 ? 'shore_rock_a' : 'shore_rock_b', x, h - .35, z, .7 + 1.4 * b, yaw, 120);
    }
    for (const n of names) {
      const model = await SeaModels.get(n), mat = seaMaterial(model, { rig: model.meta.rig === 'plant' ? 'plant' : 'static', length: model.meta.length, sway: .035, soft: /palm|tree|bush|grass|morning|creeper|jungle/.test(n) ? .5 : 0, tints: /palm|tree|bush|creeper|jungle/.test(n) ? [[.82, .95, .72], [1.12, 1.06, .82]] : null });
      kinds.set(n, { model, lod: model.lods.map(g => { const b = new SeaBatch(g, mat, 32); b.mesh.userData.sun = true; group.add(b.mesh); return b; }) });
    }
    for (const t of items) { const id = Math.floor(t.x / 48) * 4096 + Math.floor(t.z / 48); let c = cells.get(id); if (!c) cells.set(id, c = { list: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], far: 0 }); c.list.push(t); c.far = Math.max(c.far, t.far); [t.x, t.y, t.z].forEach((v, i) => { c.lo[i] = Math.min(c.lo[i], v); c.hi[i] = Math.max(c.hi[i], v); }); }
    for (const c of cells.values()) { c.x = (c.lo[0] + c.hi[0]) / 2; c.y = (c.lo[1] + c.hi[1]) / 2; c.z = (c.lo[2] + c.hi[2]) / 2; c.r = Math.hypot(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]) / 2 + 12; }
    scene.add(group); on = true;
  }
  // 这一格连树梢都被前面的山挡住了
  function behind(p, c) {
    const top = c.hi[1] + 7;
    for (let i = 3; i < 15; i++) { const t = i / 16; if (WF.heightFast(lerp(p.x, c.x, t), lerp(p.z, c.z, t)) > lerp(p.y, top, t) + 1.5) return true; }
    return false;
  }
  function update(p) {
    if (!on) return;
    const show = p.y > -.6; group.visible = show; if (!show) { last.x = 1e9; return; }
    aim.set(0, 0, -1).applyQuaternion(camera.quaternion);
    if (last.distanceToSquared(p) < 1.2 && aim.dot(look) > .9985) return;
    last.copy(p); look.copy(aim); camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const k = adaptive.detail * ({ low: .5, medium: .75, high: 1, ultra: 1.2, extreme: 1.4 }[SETTINGS.quality] || 1);
    for (const q of kinds.values()) for (const b of q.lod) b.begin();
    const seen = (x, y, z, r) => { ball.center.set(x, y, z); ball.radius = r; if (frustum.intersectsSphere(ball)) return true; ball.center.y = -y; return frustum.intersectsSphere(ball); };      // 只在倒影里看得见的也要画
    for (const c of cells.values()) {
      const D = Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z) - c.r; if (D > c.far || !seen(c.x, c.y, c.z, c.r) || D > 45 && behind(p, c)) continue;
      const inside = D > 60;      // 远处整格一起画，不再一棵棵查
      for (const t of c.list) {
        const d = Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z); if (d > t.far * Math.min(1.15, k + .2)) continue;
        const thick = t.m[0] === 'j', thin = thick ? 230 : 170; if (d > thin && t.r > .5) continue;       // 远处隔一棵画一棵
        const q = kinds.get(t.m), r = q.model.radius * t.s; if (!inside && !seen(t.x, t.y + r * .7, t.z, r + 3)) continue;
        const near = Math.max(9, r * 3.2) * k, b = q.lod[d < near ? 0 : d < near * (thick ? 3.4 : 4.5) ? 1 : 2], o = b.slot(), a = b.data;
        a[o] = t.x; a[o + 1] = t.y; a[o + 2] = t.z; a[o + 3] = t.s * (d > thin ? thick ? 1.36 : 1.22 : 1); a[o + 4] = t.q[0]; a[o + 5] = t.q[1]; a[o + 6] = t.q[2]; a[o + 7] = t.q[3]; a[o + 8] = t.r; a[o + 9] = 1; a[o + 10] = t.r * 9 % 1; a[o + 11] = 0;
      }
    }
    for (const q of kinds.values()) for (const b of q.lod) b.end();
  }
  // 给太阳阴影用：不管镜头朝哪，把一圈以内的树都填进去；拍完再按镜头重填
  function fill(c, R, coarse) {
    if (!on) return; group.visible = true;
    for (const q of kinds.values()) for (const b of q.lod) b.begin();
    for (const C of cells.values()) if (Math.hypot(C.x - c.x, C.z - c.z) - C.r < R) for (const t of C.list) {
      const d = Math.hypot(t.x - c.x, t.z - c.z); if (d > R || t.far < 100 && coarse) continue;
      const q = kinds.get(t.m), b = q.lod[coarse ? 2 : d < 22 ? 1 : 2], o = b.slot(), a = b.data;
      a[o] = t.x; a[o + 1] = t.y; a[o + 2] = t.z; a[o + 3] = t.s; a[o + 4] = t.q[0]; a[o + 5] = t.q[1]; a[o + 6] = t.q[2]; a[o + 7] = t.q[3]; a[o + 8] = t.r; a[o + 9] = 1; a[o + 10] = 0; a[o + 11] = 0;
    }
    for (const q of kinds.values()) for (const b of q.lod) b.end();
  }
  function refresh() { last.x = 1e9; update(camera.position); }
  return { load, update, fill, refresh, items, group };
})();
