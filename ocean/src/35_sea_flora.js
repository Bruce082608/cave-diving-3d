// =====================================================================
//  帕劳 · 珊瑚、海绵、海草：物种与生境表，近中远三级实例
//  位置由 Worker 在网格上撒好（21_sea_world 的 scatter），这里按距离分级、按视野剔除后交给显卡。
// =====================================================================
// density 每平方米株数的上限；top/bottom 生长深度；ny0..ny1 坡面朝向（1 平地 0 直壁 -1 顶板）；
// live/sand/green 需要的底质范围；in0..in1 洞内程度；clump [频率,低,高] 成片；align 0 直立 1 贴法线
const seaKind = (o) => ({ top: -1.6, bottom: -60, soft: 4, ny0: .2, ny1: 1.01, in0: 0, in1: .25, density: .1, s0: .7, s1: 1.4, r: .3, align: .6, lean: .16, sink: .06, hang: 0, big: 0, far: 34, solid: 0, ...o });
const SEA_FLORA = [
  // —— 造礁珊瑚 ——
  seaKind({ m: 'coral_staghorn_a', density: .5, live: [.35, .8], bottom: -26, clump: [.09, .1, .4], r: .34, s0: .8, s1: 1.9, sway: 0, tints: [[1.05, .96, .8], [.86, .92, 1.15]] }),
  seaKind({ m: 'coral_staghorn_b', density: .32, live: [.35, .8], bottom: -24, clump: [.07, .15, .45], r: .5, s0: .8, s1: 1.8, tints: [[.9, .92, 1.2], [1.1, 1, .8]] }),
  seaKind({ m: 'coral_table_a', density: .2, live: [.4, .85], top: -3, bottom: -30, ny0: .05, r: .75, s0: .6, s1: 1.5, align: .25, lean: .14, big: 1, far: 60, solid: .5, tints: [[1, .97, .85], [.85, 1, .92]] }),
  seaKind({ m: 'coral_table_b', density: .1, live: [.45, .85], top: -4, bottom: -32, ny0: .1, r: 1.1, s0: .6, s1: 1.5, align: .2, lean: .12, big: 1, far: 80, solid: .7, tints: [[.92, 1, .86], [1.05, .92, .86]] }),
  seaKind({ m: 'coral_brain_a', density: .22, live: [.3, .75], bottom: -38, r: .32, s0: .5, s1: 2.1, align: .75, far: 44, solid: .34, tints: [[.95, 1.05, .8], [1.12, .95, .8]] }),
  seaKind({ m: 'coral_brain_b', density: .2, live: [.3, .75], bottom: -40, r: .2, s0: .7, s1: 1.7, align: .8, tints: [[1, .9, .95], [.85, 1.1, .85]] }),
  seaKind({ m: 'coral_plate', density: .3, live: [.3, .75], top: -7, bottom: -52, ny0: -.1, ny1: .95, clump: [.1, .1, .4], r: .5, s0: .6, s1: 1.7, align: .65, far: 44, tints: [[1, .95, .78], [.82, .95, 1.1]] }),
  seaKind({ m: 'coral_lettuce', density: .34, live: [.3, .75], top: -4, bottom: -45, clump: [.12, .15, .45], r: .28, s0: .7, s1: 1.8, tints: [[1.05, .98, .75], [.9, 1.05, .85]] }),
  seaKind({ m: 'coral_porites', density: .07, live: [.2, .6], bottom: -34, ny0: .5, r: .75, s0: .6, s1: 2.2, align: .4, big: 1, far: 80, solid: .62, tints: [[1.05, 1, .78], [.95, .92, 1.08]] }),
  seaKind({ m: 'coral_finger', density: .4, live: [.25, .7], bottom: -24, clump: [.11, .1, .4], r: .26, s0: .7, s1: 1.8, tints: [[1, .98, .8], [.98, .85, 1.1]] }),
  seaKind({ m: 'coral_fire', density: .16, live: [.3, .75], bottom: -18, r: .3, s0: .7, s1: 1.6, align: .35, tints: [[1, 1, .9], [1.08, .96, .8]] }),
  seaKind({ m: 'coral_bubble', density: .1, live: [.3, .7], top: -9, bottom: -45, ny0: -.2, ny1: .8, r: .18, s0: .8, s1: 1.5, align: .8 }),
  seaKind({ m: 'coral_dead', density: .5, live: [.12, .4], bottom: -40, ny0: .6, r: .3, s0: .7, s1: 1.6, align: .95, sink: .02, tints: [[1, .98, .94], [1.06, .9, .92]] }),
  // —— 软珊瑚、海绵、海葵 ——
  seaKind({ m: 'softcoral_a', density: .26, live: [.25, .7], top: -9, bottom: -70, ny0: -.7, ny1: .8, in1: .6, clump: [.13, .15, .45], r: .22, s0: .6, s1: 1.7, align: .8, sway: .12, thin: 1, tints: [[1.15, .72, .78], [1, .82, 1.15]] }),
  seaKind({ m: 'softcoral_b', density: .24, live: [.25, .7], top: -9, bottom: -70, ny0: -.7, ny1: .8, in1: .6, clump: [.12, .2, .5], r: .24, s0: .6, s1: 1.6, align: .75, sway: .12, thin: 1, tints: [[1.15, .95, .6], [1.1, .7, 1]] }),
  seaKind({ m: 'seafan_a', density: .2, live: [.2, .65], top: -12, bottom: -85, ny0: -.4, ny1: .7, in1: .5, r: .4, s0: .6, s1: 1.9, align: .8, sway: .1, thin: .8, far: 48, tints: [[1.1, .8, .74], [1.05, 1, .68]] }),
  seaKind({ m: 'seafan_b', density: .16, live: [.2, .65], top: -14, bottom: -90, ny0: -.4, ny1: .6, in1: .5, r: .5, s0: .6, s1: 2, align: .8, sway: .1, thin: .8, far: 55, tints: [[.96, .74, 1.1], [1.12, .86, .7]] }),
  seaKind({ m: 'whip', density: .16, live: [.2, .6], top: -14, bottom: -90, ny0: -.2, ny1: .8, clump: [.09, .2, .5], r: .2, s0: .6, s1: 1.7, align: .7, sway: .16, far: 40 }),
  seaKind({ m: 'leather', density: .22, live: [.2, .6], bottom: -30, r: .3, s0: .6, s1: 1.7, sway: .06, thin: .4, tints: [[1, .98, .85], [.9, 1.02, .92]] }),
  seaKind({ m: 'anemone', density: .06, live: [.35, .75], top: -3, bottom: -28, ny0: .4, r: .4, s0: .8, s1: 1.5, sway: .3, thin: .8, tints: [[1, 1, .92], [1.05, .88, 1.08]], tag: 'anemone' }),
  seaKind({ m: 'sponge_barrel', density: .06, live: [.2, .6], top: -10, bottom: -65, ny0: .15, r: .6, s0: .5, s1: 1.5, align: .35, big: 1, far: 60, solid: .5, tints: [[1.05, .82, .78], [1, .92, .74]] }),
  seaKind({ m: 'sponge_tube', density: .18, live: [.2, .6], top: -8, bottom: -75, ny0: -.5, ny1: .8, in1: .7, r: .28, s0: .6, s1: 1.6, align: .6, tints: [[1.15, 1, .6], [.85, .8, 1.2]] }),
  seaKind({ m: 'cupcoral', density: 1.1, live: [0, .1], top: -3, bottom: -70, ny0: -1.01, ny1: -.1, in0: .1, in1: 1, clump: [.2, .1, .4], r: .12, s0: .7, s1: 1.5, align: 1, thin: .5, dim: 1 }),
  // —— 底栖动物 ——
  seaKind({ m: 'clam', density: .05, live: [.2, .6], top: -2, bottom: -18, ny0: .6, r: .4, s0: .6, s1: 1.4, tints: [[.8, 1, 1.2], [1.1, .85, 1.2]] }),
  seaKind({ m: 'urchin', density: .12, live: [.1, .4], top: -2, bottom: -30, r: .16, s0: .7, s1: 1.3, align: .9, in1: .5 }),
  seaKind({ m: 'starfish', density: .016, sand: [.2, .6], top: -2, bottom: -30, ny0: .6, r: .16, s0: .7, s1: 1.4, align: 1, sink: 0, tints: [[.9, 1, 1.08], [1.12, .95, 1]] }),
  seaKind({ m: 'crinoid', density: .1, live: [.3, .7], top: -8, bottom: -60, ny0: -.2, r: .18, s0: .7, s1: 1.4, sway: .2, thin: .5, tints: [[1.3, 1.05, .5], [.8, .7, .75]] }),
  seaKind({ m: 'cucumber', density: .014, sand: [.4, .8], top: -2, bottom: -45, ny0: .75, r: .2, s0: .8, s1: 1.4, align: 1, sink: .02 }),
  seaKind({ m: 'seagrass_a', density: 5, green: [.18, .6], top: -1.4, bottom: -22, ny0: .7, clump: [.06, -.5, .1], r: 0, s0: .7, s1: 1.4, sway: .5, thin: .7, far: 40, tints: [[.9, 1, .8], [1.1, 1.08, .8]] }),
  seaKind({ m: 'seagrass_b', density: 3, green: [.18, .6], top: -1.4, bottom: -22, ny0: .7, clump: [.09, -.3, .2], r: 0, s0: .7, s1: 1.3, sway: .5, thin: .7, far: 36 }),
];
const SeaFlora = (() => {
  const lists = new Map(), pools = [], frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), last = new THREE.Vector3(1e9, 0, 0), look = new THREE.Vector3(), aim = new THREE.Vector3(), box = new THREE.Sphere();
  let kinds = [], dirty = false, timer = 0, group = new THREE.Group(), drawn = 0;
  group.matrixAutoUpdate = false;
  function table() {
    kinds = SEA_FLORA.filter(e => SeaModels.has(e.m));
    return kinds.map(({m, tints, ...e}) => e);
  }
  async function load() {
    const low = SETTINGS.quality === 'low';
    await Promise.all(kinds.map(async (e, k) => {
      const model = await SeaModels.get(e.m);
      const mat = seaMaterial(model, { rig: model.meta.rig === 'plant' ? 'plant' : 'static', length: model.meta.length, sway: e.sway, soft: e.thin, tints: e.tints });
      pools[k] = { e, model, size: model.radius, lod: model.lods.map((g, l) => { const b = new SeaBatch(g, mat, 32, l === 0 && !low); group.add(b.mesh); return b; }) };
    }));
    scene.add(group);
    dirty = true;
  }
  function add(id, chunk, flora) { lists.set(id, { sphere: chunk.sphere, flora }); dirty = true; }
  function remove(id) { if (lists.delete(id)) dirty = true; }
  function update(dt, p) {
    timer -= dt;
    aim.set(0, 0, -1).applyQuaternion(camera.quaternion);
    if (timer > 0 && !dirty && last.distanceToSquared(p) < 1 && aim.dot(look) > .994) return;
    if (timer > .28 && !dirty) return;      // 连续转动时每秒最多重排几次
    timer = .4; dirty = false; last.copy(p); look.copy(aim);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const detail = adaptive.detail * ({ low: .55, medium: .75, high: 1, ultra: 1.15, extreme: 1.3 }[SETTINGS.quality] || 1);
    for (const q of pools) for (const b of q.lod) b.begin();
    drawn = 0;
    for (const { sphere, flora } of lists.values()) {
      const cd = sphere.center.distanceTo(p) - sphere.radius;
      if (cd > 100) continue;
      box.center.copy(sphere.center); box.radius = sphere.radius + 5;
      if (!frustum.intersectsSphere(box)) continue;
      for (const { k, data } of flora) {
        const q = pools[k]; if (!q) continue;
        const far = q.e.far * detail; if (cd > far * q.e.s1) continue;
        const near = Math.max(5, q.size * 9) * detail, mid = near * 3;
        for (let o = 0; o < data.length; o += 12) {
          const dx = data[o] - p.x, dy = data[o + 1] - p.y, dz = data[o + 2] - p.z, s = data[o + 3], d = Math.sqrt(dx * dx + dy * dy + dz * dz), lim = far * (.55 + .45 * s);
          if (d > lim) continue;
          const l = d < near * s ? 0 : d < mid * s ? 1 : 2, b = q.lod[Math.min(l, q.lod.length - 1)], w = b.slot(), a = b.data;
          a[w] = data[o]; a[w + 1] = data[o + 1]; a[w + 2] = data[o + 2];
          a[w + 3] = s * Math.min(1, (lim - d) / (lim * .14));        // 边缘处由小长大，不会突然冒出来
          a[w + 4] = data[o + 4]; a[w + 5] = data[o + 5]; a[w + 6] = data[o + 6]; a[w + 7] = data[o + 7];
          a[w + 8] = data[o + 8]; a[w + 9] = data[o + 9]; a[w + 10] = data[o + 10]; a[w + 11] = 0;
          drawn++;
        }
      }
    }
    for (const q of pools) for (const b of q.lod) b.end();
  }
  // 大个的珊瑚和海绵挡人
  const hit = new THREE.Vector3();
  function collide(p, rad) {
    let any = null;
    for (const { sphere, flora } of lists.values()) {
      if (sphere.center.distanceTo(p) > sphere.radius + 4) continue;
      for (const { k, data } of flora) {
        const q = kinds[k]; if (!q.solid) continue;
        for (let o = 0; o < data.length; o += 12) {
          const s = data[o + 3], r = q.solid * s, dx = p.x - data[o], dz = p.z - data[o + 2], dy = p.y - (data[o + 1] + r * .7);
          if (Math.abs(dx) > r + rad || Math.abs(dz) > r + rad) continue;
          const d = Math.hypot(dx, dy, dz), m = r + rad;
          if (d < m && d > 1e-4) { const f = (m - d) / d; p.x += dx * f; p.y += dy * f; p.z += dz * f; any = hit.set(dx / d, dy / d, dz / d); }
        }
      }
    }
    return any;
  }
  // 灯光或视线落点附近最近的一株，图鉴用
  function* around(p, radius) {
    for (const { sphere, flora } of lists.values()) {
      if (sphere.center.distanceTo(p) > sphere.radius + radius) continue;
      for (const { k, data } of flora) for (let o = 0; o < data.length; o += 12) {
        const dx = data[o] - p.x, dy = data[o + 1] - p.y, dz = data[o + 2] - p.z;
        if (dx * dx + dy * dy + dz * dz < radius * radius) yield { kind: kinds[k], data, o };
      }
    }
  }
  // 投阴影的只取近、中两级
  function casters(list) { for (const q of pools) for (const b of q.lod.slice(0, 2)) if (b.mesh.visible) list.push(b.mesh); }
  return { group, casters, table, load, add, remove, update, collide, around, lists, kindOf: k => kinds[k], get drawn() { return drawn; }, touch() { dirty = true; } };
})();
