// =====================================================================
//  帕劳 · 海床随人生成：以潜水员为中心，24 m 一块，在 Worker 里网格化，走远了释放
//  物理和寻路都用距离场，不等网格。网格只负责看得见，范围略大于水下能见度，边缘藏在蓝色里。
// =====================================================================
const SEA_TIER = {
  low: { n: 24, reach: 92 }, medium: { n: 30, reach: 108 }, high: { n: 40, reach: 128 }, ultra: { n: 48, reach: 140 }, extreme: { n: 56, reach: 150 },
};
const SeaStream = (() => {
  const C = 24, chunks = new Map(), columns = new Map(), caves = new Map(), group = new THREE.Group();
  group.matrixAutoUpdate = false;
  let workers = [], waiting = new Map(), serial = 1, queue = [], terrain, world, material, tier, last = new THREE.Vector3(1e9, 0, 0), timer = 0, tris = 0;
  const key = (i, j, k) => i + ',' + j + ',' + k;

  async function start(w, land) {
    world = w; terrain = land; tier = SEA_TIER[SETTINGS.quality] || SEA_TIER.high;
    // 洞穴图元压到哪些块上。窄道所在的块要细算
    const P = w.prims;
    for (let o = 0; o < P.length; o += 12) {
      const cap = P[o] === 0, r = cap ? Math.max(P[o + 7], P[o + 8]) + 2.2 : 2.2, fine = cap && Math.min(P[o + 7], P[o + 8]) < 1.75;
      const lo = [0, 1, 2].map(a => cap ? Math.min(P[o + 1 + a], P[o + 4 + a]) - r : P[o + 1 + a] - P[o + 4 + a] - r), hi = [0, 1, 2].map(a => cap ? Math.max(P[o + 1 + a], P[o + 4 + a]) + r : P[o + 1 + a] + P[o + 4 + a] + r);
      for (let i = Math.floor(lo[0] / C); i <= Math.floor(hi[0] / C); i++) for (let j = Math.floor(lo[1] / C); j <= Math.floor(hi[1] / C); j++) for (let k = Math.floor(lo[2] / C); k <= Math.floor(hi[2] / C); k++)
        caves.set(key(i, j, k), caves.get(key(i, j, k)) || fine);
    }
    const count = clamp((navigator.hardwareConcurrency || 4) - 2, 2, [10, 4, 2][SEA_LEAN.level]), url = URL.createObjectURL(new Blob([seaWorkerSource()], {type: 'text/javascript'}));
    await Promise.all(Array.from({length: count}, () => new Promise((res, rej) => {
      const wk = new Worker(url); wk.busy = 0;
      wk.onerror = e => rej(new Error('海床生成线程出错：' + e.message));
      wk.onmessage = e => {
        if (e.data.type === 'ready') { wk.onmessage = done; wk.onerror = e => console.error('海床线程', e.message); workers.push(wk); res(); }
      };
      const done = e => { wk.busy--; const cb = waiting.get(e.data.id); waiting.delete(e.data.id); cb?.(e.data.r); feed(); };
      wk.postMessage({ type: 'init', heights: land.heights, masks: land.masks, prims: w.prims, seed: w.seed, bounds: w.bounds, species: SeaFlora.table() });
    })));
    URL.revokeObjectURL(url);
    material = seaGroundMaterial();
    worldGroup.add(group);
  }
  function post(msg, cb, first) {
    const wk = workers.reduce((a, b) => b.busy < a.busy ? b : a);
    if (wk.busy > (first ? 2 : 1)) return false;
    msg.id = serial++; waiting.set(msg.id, cb); wk.busy++;
    wk.postMessage(msg);
    return true;
  }
  // 某一列里可能有表面的层
  function column(i, k) {
    const id = i * 4096 + k; let c = columns.get(id);
    if (c) return c;
    let lo = 1e9, hi = -1e9;
    for (let a = 0; a <= 14; a++) for (let b = 0; b <= 14; b++) { const h = WF.heightFast(i * C - 2 + a * 2, k * C - 2 + b * 2); if (h < lo) lo = h; if (h > hi) hi = h; }
    c = [];
    for (let j = Math.floor((lo - 2.6) / C); j <= Math.floor((hi + 2.6) / C); j++) c.push(j);
    for (let j = -12; j < 5; j++) if (!c.includes(j) && caves.has(key(i, j, k))) c.push(j);
    columns.set(id, c);
    return c;
  }
  const HALF = C * .5 * Math.sqrt(3);
  function plan(p, reach) {
    const list = [], ci = Math.floor(p.x / C), ck = Math.floor(p.z / C), m = Math.ceil(reach / C) + 1;
    for (let i = ci - m; i <= ci + m; i++) for (let k = ck - m; k <= ck + m; k++) {
      if (i < -53 || k < -53 || i > 52 || k > 52) continue;
      const dx = Math.max(Math.abs((i + .5) * C - p.x) - C / 2, 0), dz = Math.max(Math.abs((k + .5) * C - p.z) - C / 2, 0);
      if (dx * dx + dz * dz > reach * reach) continue;
      for (const j of column(i, k)) {
        const dy = Math.max(Math.abs((j + .5) * C - p.y) - C / 2, 0), d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < reach) list.push([d, i, j, k]);
      }
    }
    return list.sort((a, b) => a[0] - b[0]);
  }
  function feed() {
    while (queue.length) {
      const [, i, j, k] = queue[0], id = key(i, j, k);
      if (chunks.has(id)) { queue.shift(); continue; }
      const cave = caves.has(id);
      if (!post({ type: 'chunk', i, j, k, n: tier.n, cave, fine: !!caves.get(id) }, r => land(id, r))) return;
      chunks.set(id, { pending: true, i, j, k });
      queue.shift();
    }
  }
  function land(id, r) {
    const c = chunks.get(id);
    if (!c) return;
    c.pending = false;
    if (r) {
      const g = new THREE.BufferGeometry(), buf = (a, n, norm) => new THREE.BufferAttribute(a, n, norm).onUpload(function () { this.array = null; });
      g.setAttribute('position', new THREE.BufferAttribute(r.pos, 4)); g.computeBoundingSphere();
      g.attributes.position.onUpload(function () { this.array = null; });
      g.setAttribute('normal', buf(r.nor, 4, true)); g.setAttribute('tint', buf(r.col, 4, true)); g.setAttribute('ground', buf(r.mat, 4, true));
      g.setIndex(buf(r.idx, 1));
      const m = new THREE.Mesh(g, material);
      m.position.fromArray(r.center); m.scale.setScalar(1 / 1024); m.updateMatrix(); m.matrixWorld.copy(m.matrix);
      m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; m.receiveShadow = true;
      c.mesh = m; c.near = g; c.tris = r.idx.length / 3; tris += c.tris;
      if (r.far) { const f = c.far = new THREE.BufferGeometry(); f.attributes = {...g.attributes}; f.boundingSphere = g.boundingSphere; f.setIndex(buf(r.far, 1)); }
      c.sphere = g.boundingSphere.clone().applyMatrix4(m.matrixWorld);
      group.add(m);
      shadowCasters.push(c.caster = { mesh: m, center: c.sphere.center, radius: c.sphere.radius });
      shadowLast.dirty = true;
      if (r.flora?.length) SeaFlora.add(id, c, r.flora);
    }
    c.notify?.();
  }
  function drop(id, c) {
    chunks.delete(id);
    SeaFlora.remove(id);
    if (!c.mesh) return;
    tris -= c.tris; group.remove(c.mesh); c.near.dispose(); c.far?.dispose();
    const i = shadowCasters.indexOf(c.caster); if (i >= 0) shadowCasters.splice(i, 1);
  }
  function update(dt, p, force) {
    timer -= dt;
    if (!force && (timer > 0 && last.distanceToSquared(p) < 9)) return;
    timer = .5; last.copy(p);
    const reach = tier.reach;
    queue = plan(p, reach).filter(([, i, j, k]) => !chunks.has(key(i, j, k)));
    for (const [id, c] of chunks) {
      if (c.pending) continue;
      const d = Math.hypot((c.i + .5) * C - p.x, (c.j + .5) * C - p.y, (c.k + .5) * C - p.z) - HALF;
      if (d > reach + 26) { drop(id, c); continue; }
      if (c.far) { const g = d > 44 * adaptive.detail + (c.mesh.geometry === c.near ? 5 : 0) ? c.far : c.near; if (c.mesh.geometry !== g) { c.mesh.geometry = g; shadowLast.dirty = true; } }
    }
    feed();
  }
  // 周围一圈都生成好才算就绪，用在载入和换潜点时
  async function ready(p, radius, progress) {
    update(0, p, true);
    const want = plan(p, radius).map(([, i, j, k]) => key(i, j, k));
    for (;;) {
      const left = want.filter(id => !chunks.has(id) || chunks.get(id).pending).length;
      progress?.(1 - left / Math.max(1, want.length));
      if (!left) return;
      await new Promise(r => setTimeout(r, 30));
      feed();
    }
  }
  return { start, update, ready, post, group, chunks, column, get tris() { return tris; }, get pending() { return queue.length + waiting.size; }, get reach() { return tier.reach; }, get terrain() { return terrain; } };
})();

// ---------- 天光体积：随人移动，在后台重算后整块换上 ----------
const SeaLight = (() => {
  const S = 3, NX = 80, NY = 48, NZ = 80, o = new THREE.Vector3(1e6, 0, 0), at = new THREE.Vector3(1e9, 0, 0), sunAt = new THREE.Vector3();
  let data = null, tex = null, busy = false;
  function request(p) {
    if (busy) return null;
    const x = Math.round(p.x / S) * S - NX * S / 2, z = Math.round(p.z / S) * S - NZ * S / 2, top = Math.min(6, Math.ceil((p.y + NY * S / 2) / S) * S), y = top - NY * S;
    const sun = U.uSeaSunW.value.clone(), from = p.clone();
    return new Promise(res => {
      busy = SeaStream.post({ type: 'light', x, y, z, nx: NX, ny: NY, nz: NZ, s: S, sun: sun.toArray() }, r => {
        busy = false; data = r; o.set(x, y, z); at.copy(from); sunAt.copy(sun);
        if (!tex) {
          tex = new THREE.Data3DTexture(r, NX, NY, NZ);
          tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1;
          U.uSeaVol.value = tex;
        } else tex.image.data = r;
        tex.needsUpdate = true;
        U.uSeaVolO.value.copy(o); U.uSeaVolS.value.set(1 / (NX * S), 1 / (NY * S), 1 / (NZ * S));
        res();
      }, true);
      if (!busy) res();
    });
  }
  function update(p) {
    if (busy) return;
    if (Math.hypot(p.x - at.x, p.z - at.z) > 22 || Math.abs(p.y - at.y) > 24 && Math.min(p.y, at.y) < -60 || sunAt.dot(U.uSeaSunW.value) < .9975) request(p);
  }
  // 三线性取值：[天光, 太阳]
  const out = [1, 1];
  function sample(p) {
    out[0] = out[1] = 1;
    if (!data) return out;
    let u = (p.x - o.x) / S - .5, v = (p.y - o.y) / S - .5, w = (p.z - o.z) / S - .5;
    if (u < 0 || w < 0 || u >= NX - 1 || w >= NZ - 1 || v < 0) return out;
    v = Math.min(v, NY - 1.001);
    const i = u | 0, j = v | 0, k = w | 0; u -= i; v -= j; w -= k;
    for (let c = 0; c < 2; c++) {
      const g = (a, b, d) => data[(i + a + NX * (j + b + NY * (k + d))) * 4 + c];
      out[c] = (((g(0,0,0) * (1 - u) + g(1,0,0) * u) * (1 - v) + (g(0,1,0) * (1 - u) + g(1,1,0) * u) * v) * (1 - w) + ((g(0,0,1) * (1 - u) + g(1,0,1) * u) * (1 - v) + (g(0,1,1) * (1 - u) + g(1,1,1) * u) * v) * w) / 255;
    }
    return out;
  }
  return { request, update, sample, get ready() { return !!data; } };
})();
