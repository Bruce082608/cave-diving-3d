// =====================================================================
//  场景装饰：钟乳石/石笋/石柱、落石、引导绳与箭头、天坑水面、光柱、
//  悬浮微粒、气泡、淤泥云、鱼、荧光棒、警示牌
// =====================================================================

// ---------- 碰撞体（胶囊/球）空间哈希 ----------
const Colliders = {
  list: [], cell: 6, map: new Map(),
  key(ix, iy, iz) { return ix + ',' + iy + ',' + iz; },
  add(ax, ay, az, bx, by, bz, r, atlas = null) {
    const c = { ax, ay, az, bx, by, bz, r, atlas };
    const i = this.list.push(c) - 1;
    const cs = this.cell;
    for (let x = Math.floor((Math.min(ax, bx) - r) / cs); x <= Math.floor((Math.max(ax, bx) + r) / cs); x++)
      for (let y = Math.floor((Math.min(ay, by) - r) / cs); y <= Math.floor((Math.max(ay, by) + r) / cs); y++)
        for (let z = Math.floor((Math.min(az, bz) - r) / cs); z <= Math.floor((Math.max(az, bz) + r) / cs); z++) {
          const k = this.key(x, y, z);
          let arr = this.map.get(k); if (!arr) this.map.set(k, arr = []); arr.push(i);
        }
  },
  // 把点推出所有胶囊，返回推出的法线（或 null）
  resolve(p, rad) {
    const cs = this.cell;
    const arr = this.map.get(this.key(Math.floor(p.x / cs), Math.floor(p.y / cs), Math.floor(p.z / cs)));
    if (!arr) return null;
    let hit = null;
    for (const i of arr) {
      const c = this.list[i];
      const abx = c.bx - c.ax, aby = c.by - c.ay, abz = c.bz - c.az;
      const l2 = abx * abx + aby * aby + abz * abz;
      let t = l2 > 0 ? ((p.x - c.ax) * abx + (p.y - c.ay) * aby + (p.z - c.az) * abz) / l2 : 0;
      t = clamp(t, 0, 1);
      const dx = p.x - (c.ax + abx * t), dy = p.y - (c.ay + aby * t), dz = p.z - (c.az + abz * t);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz), m = c.r + rad;
      if (d < m && d > 1e-5) {
        const k = (m - d) / d;
        p.x += dx * k; p.y += dy * k; p.z += dz * k;
        hit = hit || new THREE.Vector3();
        hit.set(dx / d, dy / d, dz / d);
      }
    }
    return hit;
  },
};

// 沿竖直方向找天花板 / 地面
function marchY(x, y, z, dir, maxD) {
  if (WF.field(x, y, z) < 0.5) return null;
  for (let d = 0.5; d < maxD; d += 0.5) {
    if (WF.field(x, y + dir * d, z) < 0.03) {
      let lo = d - 0.5, hi = d;
      for (let k = 0; k < 6; k++) { const mid = (lo + hi) / 2; if (WF.field(x, y + dir * mid, z) < 0.03) hi = mid; else lo = mid; }
      return y + dir * hi;
    }
  }
  return null;
}
const _g3 = [0, 0, 0];

// 一圈根部要埋多深才处处碰到岩面。dir：-1 地面，1 顶板。跨过陡坎或悬空处时返回 null。
function rootDepth(x, y, z, dir, r, limit) {
  // 比网格还薄的岩片画不出来，长在上面就成了悬空。
  if (WF.field(x, y + dir * .8, z) > -.2) return null;
  let deepest = 0;
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    let d = 0;
    for (let v; (v = WF.field(px, y + dir * d, pz)) > -.03;) {
      d += Math.max(.05, v * .7);
      if (d > limit) return null;
    }
    if (d > deepest) deepest = d;
  }
  return deepest;
}

// ---------- 钟乳石几何 ----------
// 自下而上的一叠截面，首尾相接不留接缝。at(t, 角度) 给出高度、半径和截面中心的偏移。
function spireGeo(rows, sides, at) {
  const pos = [], idx = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j < sides; j++) {
    const a = j / sides * Math.PI * 2, [y, r, dx = 0, dz = 0] = at(i / rows, a);
    pos.push(dx + r * Math.cos(a), y, dz + r * Math.sin(a));
    if (!i) continue;
    const k = i * sides + j, n = i * sides + (j + 1) % sides;
    idx.push(k - sides, k, n - sides, n - sides, k, n);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// 根部向岩面张开，竖向浅沟顺着水流方向。高度 0 是岩面，1 是尖端，负值埋在岩石里。
const SPIRE_ROOT = -.12;
function calciteWall(seed, flutes, depth) {
  return (h, a) => 1 + depth * Math.cos(flutes * a + 1.3 * Math.sin(h * 2.2 + seed)) + depth * .7 * Math.sin(2 * a + seed * 2 + h * 1.7)
    + .16 * WF.N3(Math.cos(a) * .9 + seed, h * 2.6, Math.sin(a) * .9);
}
function stalactiteGeo(low, seed, slim, bend) {
  const wall = calciteWall(seed, 5, .07);
  return spireGeo(low ? 8 : 14, low ? 6 : 10, (t, a) => {
    // 从尖端往根部排，截面仍是自下而上。
    const h = 1 - t * (1 - SPIRE_ROOT), up = Math.max(0, h);
    const body = slim * Math.pow(1 - up, .8) + .85 * Math.exp(-up * 7) + .035;
    const r = t ? body * wall(h, a) : .001;
    return [-h, r, bend * up * up, -bend * .6 * up * up];
  });
}
function stalagmiteGeo(low, seed, top, bend) {
  const wall = calciteWall(seed, 4, .06);
  return spireGeo(low ? 7 : 13, low ? 7 : 12, (t, a) => {
    const h = t === 1 ? 1 : SPIRE_ROOT + (.985 - SPIRE_ROOT) * (1 - (1 - t) ** 1.25), up = Math.max(0, h);
    // 滴水打圆的顶端，下半截逐渐变粗并向地面张开。
    const cap = Math.sqrt(Math.max(0, 1 - up ** 7));
    const body = (top + (.72 - top) * (1 - up) ** 1.2) * cap + .62 * Math.exp(-up * 7.5);
    return [h, t === 1 ? .001 : body * wall(h, a), bend * up, bend * .5 * up * up];
  });
}
function columnGeo(low, seed, waist) {
  const wall = calciteWall(seed, 6, .06);
  return spireGeo(low ? 10 : 18, low ? 8 : 13, (t, a) => {
    const r = waist + 1.2 * Math.exp(-t * 5) + 1.6 * Math.exp(-(1 - t) * 4.5);
    return [t, r * wall(t * 3, a), .1 * Math.sin(t * 5 + seed) * t * (1 - t) * 4];
  });
}
// 从母岩上崩落的石块：几刀随机的节理面切出棱面，再被水磨圆。
function boulderGeo(low, seed, flat) {
  const rnd = mulberry32(seed), cuts = [];
  for (let i = 0; i < 9; i++) {
    const y = rnd() * 2 - 1, a = rnd() * 6.283, r = Math.sqrt(1 - y * y);
    cuts.push([r * Math.cos(a), y, r * Math.sin(a), .62 + .26 * rnd()]);
  }
  const src = new THREE.IcosahedronGeometry(1, low ? 2 : 4).attributes.position;
  const ids = new Map(), pos = [], idx = [];
  for (let i = 0; i < src.count; i++) {
    let x = src.getX(i), y = src.getY(i), z = src.getZ(i);
    const key = [x, y, z].map(v => Math.round(v * 1e4)).join();
    let id = ids.get(key);
    if (id === undefined) {
      ids.set(key, id = pos.length / 3);
      let k = 1;
      for (const [cx, cy, cz, d] of cuts) {
        const dot = x * cx + y * cy + z * cz;
        if (dot > d) k = Math.min(k, d / dot);
      }
      k *= 1 + .07 * WF.N3(x * 1.7 + seed, y * 1.7, z * 1.7) + .025 * WF.N3(x * 5, y * 5 + seed, z * 5);
      pos.push(x * k, y * k * flat, z * k);
    }
    idx.push(id);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 每个空间批次复用一套剖面，轮廓随沉积区改变，不增加实例批次数。
function karstVariants(low) {
  return {
    tite:[stalactiteGeo(low, 1.7, .62, .25), stalactiteGeo(low, 4.2, .42, -.5), stalactiteGeo(low, 7.9, .8, .12)],
    mite:[stalagmiteGeo(low, 5.1, .42, .12), stalagmiteGeo(low, 9.4, .24, -.2), stalagmiteGeo(low, 3.3, .55, .06)],
    col:[columnGeo(low, 9.3, .5), columnGeo(low, 4.6, .38)],
    rock:[boulderGeo(low, 11, .72), boulderGeo(low, 26, .5), boulderGeo(low, 58, .86)],
  };
}

function buildDecor(world, rockMat, specMat, group, lines, laid) {
  const rnd = mulberry32(world.seed + 99);
  const R = (a, b) => a + (b - a) * rnd();
  const detail = Q().geo, low = detail === 0;
  const geos = karstVariants(low);
  const clear = karstClearance(world,lines,laid);
  const landmarks = buildKarst(world,group,clear,detail) + buildFlowstones(world,group,clear,detail);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), tilt = new THREE.Quaternion();
  const s = new THREE.Vector3(), v = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0), xAxis = new THREE.Vector3(1, 0, 0);
  // 横跨多个洞室的实例批次无法有效剔除，改成按位置分批。
  const batches = new Map(), cellSize = 26;
  const collect = (lists) => {
    for (const [type, items] of Object.entries(lists)) for (const it of items) {
      // 清掉可能穿过绳路的散石和尖柱，也给洞珠、化石留出空隙。
      a.set(it.x,it.y,it.z); b.copy(a);
      if (type !== 'rock') b.y += it.sy * (type === 'tite' ? -1 : 1);
      const width = Math.max(it.sx,it.sz);
      if (!clear(a,b,width+it.sy*Math.abs(it.tilt||0))) continue;
      if (Colliders.resolve(a.clone(),Math.min(width,.55))) continue;
      if (type === 'rock') Colliders.add(it.x,it.y,it.z,it.x,it.y,it.z,it.sy*.75,type);
      else if (type === 'col' || width > (type === 'mite' ? .12 : .09)) {
        b.lerp(a,type==='col'?0:.16);
        Colliders.add(a.x,a.y,a.z,b.x,b.y,b.z,width*.72,type);
      }
      const key = type + ',' + Math.floor(it.x / cellSize) + ',' + Math.floor(it.y / cellSize) + ',' + Math.floor(it.z / cellSize);
      let batch = batches.get(key);
      if (!batch) { batch = { type, items: [] }; batches.set(key, batch); }
      batch.items.push(it);
    }
  };
  let total = 0;
  const color = new THREE.Color();
  const makeInst = (geo, mat, list) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => {
      q.setFromAxisAngle(yAxis, it.rot);
      if (it.lean) q.premultiply(it.lean);
      if (it.tilt) q.multiply(tilt.setFromAxisAngle(xAxis, it.tilt));
      m4.compose(v.set(it.x, it.y, it.z), q, s.set(it.sx, it.sy, it.sz));
      im.setMatrixAt(i, m4);
      const vein = WF.N3(it.x*.042,it.y*.09,it.z*.042);
      const rust = Math.max(0,vein), blue = Math.max(0,-vein);
      color.setRGB(it.c*(1-.25*blue),it.c*(.97-.25*rust),it.c*(.91-.48*rust+.2*blue));
      im.setColorAt(i, color);
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.matrixAutoUpdate = false;
    im.castShadow = true; im.receiveShadow = true;
    group.add(im);
    total += list.length;
  };
  // 根部按最低（顶板按最高）的一侧加深，露在水里的长度不变。立不稳的位置放弃。

  const seat = (it, root, dir, r) => {
    const need = rootDepth(it.x, root, it.z, dir, r, Math.min(1.1, .25 + it.sy * .45));
    if (need == null) return false;
    const len = it.sy;
    it.sy = (len + need + .22) / (1 - SPIRE_ROOT);
    it.y = root - dir * (len - it.sy);
    return true;
  };
  const decorate = (cx, cy, cz, rx, rz, ry, count, density) => {
    const L = { tite: [], mite: [], col: [], rock: [] };
    for (let k = 0; k < count; k++) {
      const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd());
      const x = cx + Math.cos(a) * rx * rr, z = cz + Math.sin(a) * rz * rr;
      const y = cy + R(-ry * 0.2, ry * 0.3);
      if (WF.field(x, y, z) < 0.8) continue;
      const ceil = marchY(x, y, z, 1, 28), floor = marchY(x, y, z, -1, 28);
      const gap = (ceil != null && floor != null) ? ceil - floor : 99;
      if (ceil != null) {
        WF.grad(x, ceil - 0.25, z, _g3);
        if (_g3[1] < -0.45) {
          if (gap < 5.5 && floor != null && rnd() < 0.22 * density) {
            const rad = R(0.25, 0.9) * Math.min(1, gap / 3);
            const it = { x, y: floor, z, sx: rad, sy: gap, sz: rad, rot: R(0, 6.3), c: R(0.85, 1) };
            const lo = rootDepth(x, floor, z, -1, rad * 1.6, .9), hi = rootDepth(x, ceil, z, 1, rad * 1.9, 1);
            if (lo != null && hi != null) { it.y = floor - lo - .22; it.sy = gap + lo + hi + .44; L.col.push(it); }
          } else {
            const len = Math.min(gap * 0.42, Math.pow(rnd(), 2.2) * 3.8 + 0.18);
            const rad = len * R(0.06, 0.14) + 0.025;
            const it = { x, y: ceil, z, sx: rad, sy: len, sz: rad, rot: R(0, 6.3), c: R(0.8, 1), tilt: R(-0.08, 0.08) };
            if (seat(it, ceil, 1, rad * 1.5)) L.tite.push(it);
          }
        }
      }
      if (floor != null && rnd() < 0.55 * density) {
        WF.grad(x, floor + 0.25, z, _g3);
        if (_g3[1] > 0.6) {
          const len = Math.min(gap * 0.35, Math.pow(rnd(), 1.6) * 2.4 + 0.15);
          const rad = len * R(0.16, 0.3) + 0.04;
          const it = { x, y: floor, z, sx: rad, sy: len, sz: rad, rot: R(0, 6.3), c: R(0.78, 0.98) };
          if (seat(it, floor, -1, rad * 1.45)) L.mite.push(it);
        }
      }
    }
    return L;
  };
  const merge = (A, B) => { for (const k in B) A[k].push(...B[k]); return A; };
  for (const n of world.nodes) {
    if (n.type === 'cenote') continue;
    const cnt = n.type === 'hall' ? 340 : n.type === 'chamber' ? 105 : n.type === 'abyss' ? 120 : n.type === 'grotto' ? 39 : 26;
    const L = decorate(n.x, n.y, n.z, n.rx * 0.95, n.rz * 0.95, n.ry, cnt, 1);
    // 落石堆
    const nr = n.type === 'hall' ? 45 : n.type === 'chamber' ? 14 : n.type === 'grotto' ? 1 : 3;
    for (let k = 0; k < nr; k++) {
      const a = rnd() * 6.283, rr = Math.sqrt(rnd()) * 0.8;
      const x = n.x + Math.cos(a) * n.rx * rr, z = n.z + Math.sin(a) * n.rz * rr;
      const fl = marchY(x, n.y, z, -1, 25);
      if (fl == null) continue;
      const sz = Math.pow(rnd(),1.8) * (n.type==='hall'?1.6:n.type==='chamber'?1.28:.75) + .26;
      const it = { x, y: fl, z, sx: sz * R(0.8, 1.3), sy: sz, sz: sz * R(0.8, 1.3), rot: R(0, 6.3), c: R(0.7, 0.95), tilt: R(-0.3, 0.3) };
      // 石块躺在坡面上，下半截埋进沉积。太陡的地方留不住落石。
      WF.grad(x, fl + .1, z, _g3, .5);
      if (_g3[1] < .72) continue;
      it.tilt *= .4;
      const wide = Math.max(it.sx, it.sz), up = new THREE.Vector3(..._g3);
      it.lean = new THREE.Quaternion().setFromUnitVectors(yAxis, up);
      const low = rootDepth(x, fl, z, -1, wide * .8, wide * 1.5);
      if (low == null) continue;
      // 坡面本身的落差由倾斜抵消，剩下的是凹凸不平，再往下沉一点。
      const rough = Math.max(0, low - wide * .8 * Math.hypot(up.x, up.z) / up.y);
      if (rough > sz * .5) continue;
      it.y = fl + sz * .12 - rough * .6;
      L.rock.push(it);
    }
    collect(L);
  }
  for (const t of world.tunnels) {
    if (!t.decorated || t.style === 'shaft') continue;
    const L = { tite: [], mite: [], col: [], rock: [] };
    for (let i = 1; i < t.pts.length - 1; i += 1) {
      const p = t.pts[i];
      merge(L, decorate(p.x, p.y, p.z, p.r * 0.9, p.r * 0.9, p.r * 0.5, 6, 0.6));
    }
    collect(L);
  }
  // 旁路连通小洞与死胡同终端洞龛里的少量钟乳石/石笋（增加探索惊喜）
  const sideL = { tite: [], mite: [], col: [], rock: [] };
  for (const bp of world.bypasses || []) {
    if (bp.kind === 'vert_bypass' || rnd() > 0.45) continue;
    for (let i = 2; i < bp.pts.length - 2; i += 2) {
      const p = bp.pts[i];
      merge(sideL, decorate(p.x, p.y, p.z, p.r * 0.85, p.r * 0.85, p.r * 0.5, 3, 0.55));
    }
  }
  for (const sp of world.spurs || []) {
    if (sp.pocket) {
      const pk = sp.pocket;
      merge(sideL, decorate(pk.x, pk.y, pk.z, pk.rx * 0.85, pk.rz * 0.85, pk.ry, 8, 0.65));
    }
  }
  collect(sideL);
  const choose = mulberry32(world.seed ^ 0x3ace);
  for (const { type, items } of batches.values()) {
    const pool = geos[type];
    makeInst(pool[Math.floor(choose()*pool.length)],type==='rock'?rockMat:specMat,items);
  }
  return total + landmarks;
}

// ---------- 引导绳渲染（三股编织 3D 圆柱丝带 + 岩钉锚点与系结） ----------
const _ropeMeshes = [];
let _ropeOrder = 1;
function syncRopeOrder(camY) {
  const ro = camY > 0.05 ? -1 : 1;
  if (ro === _ropeOrder) return;
  _ropeOrder = ro;
  for (const m of _ropeMeshes) m.renderOrder = ro;
}
function registerRopeMesh(m) {
  m.renderOrder = _ropeOrder;
  _ropeMeshes.push(m);
  return m;
}
const ROPE_VS = /* glsl */`
attribute vec3 aTan;
attribute vec3 aRef;
attribute vec3 aParam;
varying vec3 vW, vSide, vTan, vRef;
varying float vV, vAa, vS, vCov, vClose;
uniform float uPxScale;
void main(){
  vec3 c = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 vp = (viewMatrix * vec4(c, 1.0)).xyz;
  float depth = max(-vp.z, 0.05);
  vec3 toCam = normalize(cameraPosition - c);
  vec3 tanW = normalize(mat3(modelMatrix) * aTan);
  vec3 refW = normalize(mat3(modelMatrix) * aRef);
  vec3 sideW = cross(tanW, toCam);
  float sl = length(sideW);
  sideW = sl > 1e-4 ? sideW / sl : refW;
  float px = depth * uPxScale;
  float baseR = aParam.z;
  float minR = px * 0.65;
  float coreR = max(baseR, minR);
  float pad = px * 0.80;
  float expandR = coreR + pad;
  vCov = pow(clamp(baseR / minR, 0.0, 1.0), 0.62);
  vClose = smoothstep(px * 1.1, px * 3.8, baseR);
  vec3 wp = c + sideW * (aParam.x * expandR);
  vW = wp; vSide = sideW; vTan = tanW; vRef = refW;
  vV = aParam.x * (expandR / coreR);
  vAa = pad / coreR;
  vS = aParam.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const ROPE_FS = /* glsl */`
varying vec3 vW, vSide, vTan, vRef;
varying float vV, vAa, vS, vCov, vClose;
uniform vec3 uColor;
uniform float uWear;
void main(){
  float edge = 1.0 - smoothstep(1.0 - vAa * 0.30, 1.0 + vAa * 0.85, abs(vV));
  float alpha = edge * vCov;
  if (alpha < 0.015) discard;
  float u = clamp(vV, -1.0, 1.0);
  vec3 toCam = normalize(cameraPosition - vW);
  vec3 T = normalize(vTan);
  vec3 S = normalize(vSide);
  vec3 F = normalize(cross(S, T));
  if (dot(F, toCam) < 0.0) F = -F;
  float nz = sqrt(max(1e-4, 1.0 - u * u));
  vec3 N = normalize(S * u + F * nz);
  float groove = 0.7;
  if (vClose > 0.01) {
    vec3 R0 = normalize(vRef - T * dot(vRef, T) + vec3(1e-5, 0.0, 0.0));
    vec3 B0 = cross(T, R0);
    float phi = atan(dot(N, B0), dot(N, R0));
    float phase = 3.0 * (phi + vS * 118.0);
    float strand = 0.5 + 0.5 * sin(phase);
    groove = smoothstep(0.02, 0.52, strand);
    vec3 tangPhi = normalize(cross(T, N));
    vec3 helDir = normalize(tangPhi * 0.82 - T * 0.57);
    N = normalize(N + helDir * (cos(phase) * 0.38 * vClose));
  }
  vec3 baseCol = uColor * mix(1.0, 0.74 + 0.28 * groove, vClose);
  baseCol *= mix(0.86, 1.0, nz);
  baseCol *= 1.0 - uWear * 0.08 * (0.5 + 0.5 * sin(vS * 0.67 + sin(vS * 0.17) * 2.3));
  vec3 lv = vW - uLPos; float ld = length(lv) + 1e-3; vec3 L = -lv / ld;
  float sp = smoothstep(uLCone.x - 0.04, uLCone.y, dot(-L, uLDir));
  float cor = smoothstep(0.54, 0.96, dot(-L, uLDir)) * 0.22;
  float att = 1.0 / (pow(ld, 1.7) + 0.42) * exp(-uBeamLoss * max(ld - 2.0, 0.0));
  float nk = clamp(ld * ld / 5.5, 0.09, 1.0);
  float ndl = clamp(dot(N, L) * 0.64 + 0.36, 0.0, 1.0);
  float spec = pow(max(dot(N, normalize(L + toCam)), 0.0), 22.0) * (0.055 + 0.075 * groove * vClose);
  vec3 lit = (baseCol * ndl + vec3(spec)) * uLCol * (sp * 0.46 + cor + 0.014) * att * nk;
  for (int i = 0; i < 3; i++) {
    if (i >= uPeerCount) break;
    vec3 pv = vW - uPeerLamp[i].xyz; float pd = length(pv) + 1e-3;
    float slope = uPeerAxis[i].w;
    float ce = inversesqrt(1.0 + slope * slope);
    float psp = smoothstep(ce - 0.05, min(0.999, ce + 0.08), dot(pv / pd, uPeerAxis[i].xyz));
    float pndl = clamp(dot(N, -pv / pd) * 0.66 + 0.34, 0.0, 1.0);
    float patt = (1.0 - smoothstep(0.85, 1.0, pd / max(uPeerLamp[i].w, 1.0))) / (pd * pd + 0.45);
    lit += baseCol * uPeerRGB[i] * psp * pndl * patt * 0.6;
  }
  float day = cdDay(vW);
  if (day > 0.002) {
    float dlam = 0.38 + 0.62 * max(dot(N, cdDayDir(vW)), 0.0);
    lit += baseCol * uDayCol * day * dlam * 0.68;
  }
  if (vW.y > -2.0) lit += baseCol * cdLampFill(vW, N) * 0.5;
  if (uFlood > 0.0) lit += baseCol * cdFloodL(N, vW) * 0.85;
  for (int i = 0; i < uGlowCount; i++) {
    vec4 g = cdGlow(i);
    if (g.w > 0.0) {
      vec3 gv = g.xyz - vW; float gd = length(gv) + 1e-3;
      float gl = clamp(dot(N, gv / gd) * 0.6 + 0.4, 0.0, 1.0);
      lit += baseCol * uGlowCol * g.w * gl / (gd * gd + 0.45) * 0.38;
    }
  }
  lit += baseCol * 0.0028;
  gl_FragColor = vec4(cdWater(lit, vW, day), alpha);
}`;
function ropeMaterial(col, wear = 0.5) {
  const m = waterShader({
    vertexShader: ROPE_VS, fragmentShader: ROPE_FS,
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(col) }, uWear: { value: wear } },
  });
  ALL_PATCHED.push(m);
  return m;
}
function fillRopeStrip(pts, radius, s0, pos, tan, ref, par, idx, vBase, iBase) {
  const n = pts.length;
  let px = 0, py = 1, pz = 0, rx = 1, ry = 0, rz = 0, s = s0;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (i > 0) s += p.distanceTo(pts[i - 1]);
    let tx, ty, tz;
    if (i === 0) { tx = pts[1].x - p.x; ty = pts[1].y - p.y; tz = pts[1].z - p.z; }
    else if (i === n - 1) { tx = p.x - pts[n - 2].x; ty = p.y - pts[n - 2].y; tz = p.z - pts[n - 2].z; }
    else { tx = pts[i + 1].x - pts[i - 1].x; ty = pts[i + 1].y - pts[i - 1].y; tz = pts[i + 1].z - pts[i - 1].z; }
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    if (i === 0) {
      const ax = Math.abs(ty) < 0.9 ? 0 : 1, ay = Math.abs(ty) < 0.9 ? 1 : 0, az = 0;
      rx = ty * az - tz * ay; ry = tz * ax - tx * az; rz = tx * ay - ty * ax;
    } else {
      // 平行传输参考法向，避免竖井转向时编织纹理翻转
      const dot = rx * tx + ry * ty + rz * tz;
      rx -= tx * dot; ry -= ty * dot; rz -= tz * dot;
    }
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;
    px = tx; py = ty; pz = tz;
    const o = (vBase + i * 2) * 3;
    pos[o] = p.x; pos[o + 1] = p.y; pos[o + 2] = p.z;
    pos[o + 3] = p.x; pos[o + 4] = p.y; pos[o + 5] = p.z;
    tan[o] = px; tan[o + 1] = py; tan[o + 2] = pz;
    tan[o + 3] = px; tan[o + 4] = py; tan[o + 5] = pz;
    ref[o] = rx; ref[o + 1] = ry; ref[o + 2] = rz;
    ref[o + 3] = rx; ref[o + 4] = ry; ref[o + 5] = rz;
    par[o] = -1; par[o + 1] = s; par[o + 2] = radius;
    par[o + 3] = 1; par[o + 4] = s; par[o + 5] = radius;
    if (i < n - 1 && idx) {
      const v0 = vBase + i * 2, io = iBase + i * 6;
      idx[io] = v0; idx[io + 1] = v0 + 1; idx[io + 2] = v0 + 2;
      idx[io + 3] = v0 + 2; idx[io + 4] = v0 + 1; idx[io + 5] = v0 + 3;
    }
  }
  return s;
}
function buildRopeGeometry(strips) {
  let nVert = 0, nIdx = 0;
  for (const st of strips) {
    if (st.pts.length < 2) continue;
    nVert += st.pts.length * 2;
    nIdx += (st.pts.length - 1) * 6;
  }
  const g = new THREE.BufferGeometry();
  if (!nVert) {
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
    g.setAttribute('aTan', new THREE.BufferAttribute(new Float32Array(0), 3));
    g.setAttribute('aRef', new THREE.BufferAttribute(new Float32Array(0), 3));
    g.setAttribute('aParam', new THREE.BufferAttribute(new Float32Array(0), 3));
    g.setIndex([]);
    return g;
  }
  const pos = new Float32Array(nVert * 3), tan = new Float32Array(nVert * 3);
  const ref = new Float32Array(nVert * 3), par = new Float32Array(nVert * 3);
  const idx = nVert > 65535 ? new Uint32Array(nIdx) : new Uint16Array(nIdx);
  let vb = 0, ib = 0;
  for (const st of strips) {
    if (st.pts.length < 2) continue;
    fillRopeStrip(st.pts, st.radius, st.s0 || 0, pos, tan, ref, par, idx, vb, ib);
    vb += st.pts.length * 2;
    ib += (st.pts.length - 1) * 6;
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aTan', new THREE.BufferAttribute(tan, 3));
  g.setAttribute('aRef', new THREE.BufferAttribute(ref, 3));
  g.setAttribute('aParam', new THREE.BufferAttribute(par, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  if (g.boundingSphere) g.boundingSphere.radius += 0.8;
  return g;
}
function createReelRopeMesh(mat) {
  const rings = 9, nv = rings * 2, ni = (rings - 1) * 6;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  g.setAttribute('aTan', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  g.setAttribute('aRef', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  g.setAttribute('aParam', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  const idx = new Uint16Array(ni);
  for (let i = 0; i < rings - 1; i++) {
    const v0 = i * 2, io = i * 6;
    idx[io] = v0; idx[io + 1] = v0 + 1; idx[io + 2] = v0 + 2;
    idx[io + 3] = v0 + 2; idx[io + 4] = v0 + 1; idx[io + 5] = v0 + 3;
  }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const m = registerRopeMesh(new THREE.Mesh(g, mat));
  m.frustumCulled = false; m.visible = false;
  m.userData.pts = Array.from({ length: rings }, () => new THREE.Vector3());
  return m;
}
function updateReelRopeMesh(mesh, a, b, rad = 0.0065) {
  const L = a.distanceTo(b);
  if (L < 0.01) { mesh.visible = false; return; }
  const pts = mesh.userData.pts, n = pts.length;
  const horiz = Math.hypot(b.x - a.x, b.z - a.z) / Math.max(L, 0.01);
  const sag = Math.min(0.05, 0.0022 * L * L * horiz);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    pts[i].lerpVectors(a, b, t);
    pts[i].y -= 4 * t * (1 - t) * sag;
  }
  const at = mesh.geometry.attributes;
  fillRopeStrip(pts, rad, 0, at.position.array, at.aTan.array, at.aRef.array, at.aParam.array, null, 0, 0);
  at.position.needsUpdate = at.aTan.needsUpdate = at.aRef.needsUpdate = at.aParam.needsUpdate = true;
  mesh.visible = true;
}
// 局部射线命中实际渲染的洞穴三角网格，确保岩钉垫片严丝合缝贴在肉眼可见的岩面上
function rayChunkMeshes(origin, dir, maxD, meshes) {
  if (!meshes || !meshes.length) return null;
  const ox = origin.x, oy = origin.y, oz = origin.z;
  const dx = dir.x, dy = dir.y, dz = dir.z;
  const mx = ox + dx * maxD * 0.5, my = oy + dy * maxD * 0.5, mz = oz + dz * maxD * 0.5;
  const half = maxD * 0.5 + 0.15;
  const x0 = Math.min(ox, ox + dx * maxD) - 0.03, x1 = Math.max(ox, ox + dx * maxD) + 0.03;
  const y0 = Math.min(oy, oy + dy * maxD) - 0.03, y1 = Math.max(oy, oy + dy * maxD) + 0.03;
  const z0 = Math.min(oz, oz + dz * maxD) - 0.03, z1 = Math.max(oz, oz + dz * maxD) + 0.03;
  let bestT = maxD, bnx = 0, bny = 1, bnz = 0;
  for (let mi = 0; mi < meshes.length; mi++) {
    const bs = meshes[mi].worldSphere || meshes[mi].geometry.boundingSphere;
    if (!bs) continue;
    const cx = bs.center.x - mx, cy = bs.center.y - my, cz = bs.center.z - mz;
    const rr = bs.radius + half;
    if (cx * cx + cy * cy + cz * cz > rr * rr) continue;
    const {pos,idx} = rayData(meshes[mi]);
    for (let i = 0; i < idx.length; i += 3) {
      const i0 = idx[i] * 3, i1 = idx[i + 1] * 3, i2 = idx[i + 2] * 3;
      const ax = pos[i0], ay = pos[i0 + 1], az = pos[i0 + 2];
      const bx = pos[i1], by = pos[i1 + 1], bz = pos[i1 + 2];
      const cx2 = pos[i2], cy2 = pos[i2 + 1], cz2 = pos[i2 + 2];
      if ((ax < x0 && bx < x0 && cx2 < x0) || (ax > x1 && bx > x1 && cx2 > x1)) continue;
      if ((ay < y0 && by < y0 && cy2 < y0) || (ay > y1 && by > y1 && cy2 > y1)) continue;
      if ((az < z0 && bz < z0 && cz2 < z0) || (az > z1 && bz > z1 && cz2 > z1)) continue;
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx2 - ax, e2y = cy2 - ay, e2z = cz2 - az;
      const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
      const a = e1x * hx + e1y * hy + e1z * hz;
      if (a > -1e-6 && a < 1e-6) continue;
      const f = 1 / a;
      const sx = ox - ax, sy = oy - ay, sz = oz - az;
      const u = f * (sx * hx + sy * hy + sz * hz);
      if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
      const v = f * (dx * qx + dy * qy + dz * qz);
      if (v < 0 || u + v > 1) continue;
      const t = f * (e2x * qx + e2y * qy + e2z * qz);
      if (t > 0.01 && t < bestT) {
        bestT = t;
        let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        if (nx * dx + ny * dy + nz * dz > 0) { nx = -nx; ny = -ny; nz = -nz; }
        bnx = nx; bny = ny; bnz = nz;
      }
    }
  }
  return bestT < maxD ? {
    pos: new THREE.Vector3(ox + dx * bestT, oy + dy * bestT, oz + dz * bestT),
    norm: new THREE.Vector3(bnx, bny, bnz),
    dist: bestT,
  } : null;
}
function probeRockSurface(p, maxD = 2.4, meshes = null) {
  let best = null, bestSc = Infinity;
  const dirs = [[0, -1, 0, 0.88]];
  WF.grad(p.x, p.y, p.z, _g3, 0.22);
  dirs.push([-_g3[0], -_g3[1], -_g3[2], 0.92]);
  for (let k = 0; k < 6; k++) dirs.push([Math.cos(k * Math.PI / 3) * 0.78, -0.62, Math.sin(k * Math.PI / 3) * 0.78, 0.98]);
  for (let k = 0; k < 6; k++) dirs.push([Math.cos(k * Math.PI / 3), 0, Math.sin(k * Math.PI / 3), 1.04]);
  const d = new THREE.Vector3();
  for (const [dx, dy, dz, w] of dirs) {
    d.set(dx, dy, dz).normalize();
    let hit = meshes ? rayChunkMeshes(p, d, Math.min(maxD, bestSc / w), meshes) : null;
    if (!hit) {
      let lo = 0, t = 0, f = WF.field(p.x, p.y, p.z);
      const cap = Math.min(maxD, bestSc / w);
      while (t < cap && f > 0.03) {
        t = Math.min(cap, t + Math.max(0.12, Math.min(0.45, f * 0.55)));
        f = WF.field(p.x + d.x * t, p.y + d.y * t, p.z + d.z * t);
        if (f <= 0.03) {
          let hi = t;
          for (let k = 0; k < 4; k++) { const m = (lo + hi) * 0.5; if (WF.field(p.x + d.x * m, p.y + d.y * m, p.z + d.z * m) <= 0.03) hi = m; else lo = m; }
          const hp = p.clone().addScaledVector(d, hi);
          WF.grad(hp.x, hp.y, hp.z, _g3, 0.2);
          hit = { pos: hp, norm: new THREE.Vector3(_g3[0], _g3[1], _g3[2]), dist: hi };
          break;
        }
        lo = t;
      }
    }
    if (hit && hit.dist * w < bestSc) { bestSc = hit.dist * w; best = hit; }
    if (best && best.dist < 0.72) break;
  }
  return best;
}
let _ropeHW = null;
function ropeHardwareAssets() {
  if (_ropeHW) return _ropeHW;
  const pm = (o) => { const m = patchMaterial(new THREE.MeshStandardMaterial(o), { caustic: false, near: true }); ALL_PATCHED.push(m); return m; };
  // 岩面垫片 + 可伸缩刚性不锈钢岩桩 + 顶部吊环（低距直接扎在桩头，不出现反重力的细绳顶起）
  const washerGeo = new THREE.CylinderGeometry(0.024, 0.032, 0.013, 9); washerGeo.translate(0, 0.003, 0);
  const stakeGeo = new THREE.CylinderGeometry(0.0072, 0.0102, 1.0, 7); stakeGeo.translate(0, 0.5, 0);
  const eyeGeo = new THREE.TorusGeometry(0.016, 0.0048, 6, 12);
  const core = new THREE.SphereGeometry(0.0115, 7, 5);
  const k1 = new THREE.TorusGeometry(0.0115, 0.0062, 6, 10); k1.rotateX(0.65); k1.rotateZ(0.45);
  const k2 = new THREE.TorusGeometry(0.0115, 0.0062, 6, 10); k2.rotateX(-0.72); k2.rotateY(1.1);
  const k3 = new THREE.TorusGeometry(0.0105, 0.0056, 5, 9); k3.rotateY(0.4); k3.rotateZ(-0.95);
  const knotGeo = mergeGeos([core, k1, k2, k3]);
  const eyeWrapGeo = new THREE.TorusGeometry(0.0072, 0.0038, 5, 8);
  const buoyGeo = new THREE.SphereGeometry(0.062, 10, 8); buoyGeo.scale(1, 1.35, 1);
  const weightGeo = new THREE.CylinderGeometry(0.034, 0.046, 0.14, 10);
  _ropeHW = {
    washerGeo, stakeGeo, eyeGeo, knotGeo, eyeWrapGeo, buoyGeo, weightGeo,
    pitonMat: pm({ color: 0x6f777c, roughness: 0.42, metalness: 0.55 }),
    permKnotMat: pm({ color: 0xd4cfc2, roughness: 0.88, metalness: 0 }),
    laidKnotMat: pm({ color: 0xd99626, roughness: 0.86, metalness: 0 }),
    buoyMat: pm({ color: 0xd46a1c, roughness: 0.55, metalness: 0 }),
    weightMat: pm({ color: 0x24282c, roughness: 0.72, metalness: 0.35 }),
  };
  return _ropeHW;
}
function addInstancedHW(items, geo, mat, parent, cellSize = 48) {
  if (!items.length) return [];
  const groups = new Map();
  if (cellSize > 0) {
    for (const it of items) {
      const k = Math.floor(it.pos.x / cellSize) + ',' + Math.floor(it.pos.y / cellSize) + ',' + Math.floor(it.pos.z / cellSize);
      let a = groups.get(k); if (!a) groups.set(k, a = []); a.push(it);
    }
  } else groups.set('0', items);
  const out = [], m4 = new THREE.Matrix4(), sc = new THREE.Vector3();
  for (const list of groups.values()) {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (it.sv) sc.copy(it.sv); else sc.setScalar(it.scale || 1);
      m4.compose(it.pos, it.quat, sc);
      im.setMatrixAt(i, m4);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    if (im.boundingSphere) im.boundingSphere.radius += 0.45;
    im.matrixAutoUpdate = false;
    im.castShadow = false; im.receiveShadow = true;
    parent.add(im);
    out.push(im);
  }
  return out;
}
// 在未锚定的平缓折点处做轻微圆角，避免悬空尖角；在已锚定系点或交汇处断开并用实体绳结衔接
function splitAndSmoothLine(pts, breakSet, radius, sStart = 0, sagLaid = false) {
  const strips = [], n = pts.length;
  if (n < 2) return strips;
  let cur = [pts[0]], s = sStart;
  const flush = () => {
    if (cur.length < 2) return;
    let out = cur;
    if (cur.length >= 3) {
      out = [cur[0]];
      for (let i = 1; i < cur.length - 1; i++) {
        const a = cur[i - 1], b = cur[i], c = cur[i + 1];
        const v1 = a.clone().sub(b), v2 = c.clone().sub(b);
        const l1 = v1.length(), l2 = v2.length();
        if (l1 > 0.25 && l2 > 0.25) {
          const cos = v1.dot(v2) / (l1 * l2);
          if (cos > -0.985 && cos < 0.72) {
            const d = Math.min(0.26, l1 * 0.24, l2 * 0.24);
            const p1 = b.clone().addScaledVector(v1, d / l1);
            const p2 = b.clone().addScaledVector(v2, d / l2);
            const mid = p1.clone().lerp(p2, 0.5).lerp(b, 0.25);
            if (WF.field(mid.x, mid.y, mid.z) >= 0.22) { out.push(p1, mid, p2); continue; }
          }
        }
        out.push(b);
      }
      out.push(cur[cur.length - 1]);
    }
    if (sagLaid) {
      const sub = [out[0]];
      for (let i = 0; i < out.length - 1; i++) {
        const a = out[i], b = out[i + 1], L = a.distanceTo(b);
        if (L > 1.8) {
          const horiz = Math.hypot(b.x - a.x, b.z - a.z) / L;
          const sag = Math.min(0.036, 0.0009 * L * L * horiz);
          const m = a.clone().lerp(b, 0.5);
          if (sag > 0.004 && WF.field(m.x, m.y - sag, m.z) >= 0.22) m.y -= sag;
          sub.push(m);
        }
        sub.push(b);
      }
      out = sub;
    }
    strips.push({ pts: out, radius, s0: s });
    for (let i = 1; i < out.length; i++) s += out[i].distanceTo(out[i - 1]);
  };
  for (let i = 1; i < n; i++) {
    cur.push(pts[i]);
    if (i < n - 1 && breakSet.has(i)) { flush(); cur = [pts[i]]; }
  }
  flush();
  return strips;
}
function segMeshClear(a, b, meshes) {
  const d = b.clone().sub(a), L = d.length();
  if (L <= 0.24) return true;
  d.multiplyScalar(1 / L);
  return !rayChunkMeshes(a, d, L - 0.12, meshes);
}
// 将永久主线的系点尽量贴低到实际渲染的岩面上（约 0.18 m），消除“高脚晾衣绳”感；
// 同时先统一落位所有共享交汇节点并同步到各条边，严格保持零断连。
function seatGuidelinesOnMesh(world, perm, meshes) {
  if (!meshes || !meshes.length || !world.lineNodes) return;
  const hitRock = (p, rock) => {
    if (!rock) return null;
    const dir = rock.pos.clone().sub(p), dist = dir.length();
    if (dist < 0.02 || dist > 3.2) return null;
    dir.multiplyScalar(1 / dist);
    return rayChunkMeshes(p, dir, dist + 1.4, meshes);
  };
  const incFirst = new Map();
  for (const l of perm) {
    const ties = l.ties || [];
    if (ties.length < 2) continue;
    (incFirst.get(l.edge.a) || (incFirst.set(l.edge.a, []), incFirst.get(l.edge.a))).push(l.pts[ties[1].idx]);
    (incFirst.get(l.edge.b) || (incFirst.set(l.edge.b, []), incFirst.get(l.edge.b))).push(l.pts[ties[ties.length - 2].idx]);
  }
  for (const hub of world.lineNodes.values()) {
    const hit = hitRock(hub.pos, hub.rock);
    if (!hit) continue;
    hub.surfHit = hit;
    const dir = hub.pos.clone().sub(hit.pos), curD = dir.length();
    if (curD <= 0.24) continue;
    dir.multiplyScalar(1 / curD);
    const upDir = hit.norm.clone().addScaledVector(dir, 0.5).normalize();
    const goal = hit.pos.clone().addScaledVector(upDir, 0.20);
    const nbrs = incFirst.get(hub.nodeId) || [];
    for (const frac of [1.0, 0.72, 0.45]) {
      const cand = hub.pos.clone().lerp(goal, frac);
      if (WF.field(cand.x, cand.y, cand.z) < 0.09) continue;
      if (!segMeshClear(hub.pos, cand, meshes)) continue;
      if (nbrs.some(nb => !segMeshClear(cand, nb, meshes))) continue;
      hub.pos.copy(cand);
      break;
    }
  }
  const refitSpan = (pts, i0, i1) => {
    if (i1 - i0 <= 1) return;
    const a = pts[i0], b = pts[i1], L = a.distanceTo(b);
    const horiz = Math.hypot(b.x - a.x, b.z - a.z) / Math.max(L, 0.01);
    const sag = Math.min(0.045, 0.0007 * L * L * horiz);
    for (let s = 1; s < i1 - i0; s++) {
      const t = s / (i1 - i0), p = pts[i0 + s];
      p.lerpVectors(a, b, t);
      if (sag > 0.004) {
        const drop = 4 * t * (1 - t) * sag;
        if (WF.field(p.x, p.y - drop, p.z) >= 0.14) p.y -= drop;
      }
    }
  };
  for (const l of perm) {
    const nA = world.lineNodes.get(l.edge.a), nB = world.lineNodes.get(l.edge.b);
    const ties = l.ties || [];
    if (nA) { l.pts[0].copy(nA.pos); if (ties[0]) ties[0].surfHit = nA.surfHit; }
    if (nB) { l.pts[l.pts.length - 1].copy(nB.pos); if (ties.length > 1) ties[ties.length - 1].surfHit = nB.surfHit; }
    for (let k = 1; k < ties.length - 1; k++) {
      const ti = ties[k], p = l.pts[ti.idx];
      const hit = hitRock(p, ti.rock);
      if (!hit) continue;
      ti.surfHit = hit;
      const prevP = l.pts[ties[k - 1].idx], nextP = l.pts[ties[k + 1].idx];
      const dir = p.clone().sub(hit.pos), curD = dir.length();
      if (curD <= 0.22) continue;
      dir.multiplyScalar(1 / curD);
      const upDir = hit.norm.clone().addScaledVector(dir, 0.5).normalize();
      const goal = hit.pos.clone().addScaledVector(upDir, 0.18);
      for (const frac of [1.0, 0.72, 0.45]) {
        const cand = p.clone().lerp(goal, frac);
        if (WF.field(cand.x, cand.y, cand.z) < 0.10) continue;
        if (!segMeshClear(prevP, cand, meshes) || !segMeshClear(cand, nextP, meshes)) continue;
        const m1 = prevP.clone().lerp(cand, 0.5), m2 = cand.clone().lerp(nextP, 0.5);
        if (WF.field(m1.x, m1.y, m1.z) < 0.08 || WF.field(m2.x, m2.y, m2.z) < 0.08) continue;
        p.copy(cand);
        break;
      }
    }
    for (let k = 0; k < ties.length - 1; k++) refitSpan(l.pts, ties[k].idx, ties[k + 1].idx);
  }
}
function pushAnchorHardware(knotPos, rock, surfHit, scale, meshes, hwLists, tethers, tetherRad, maxTether = 2.6) {
  const up = new THREE.Vector3(0, 1, 0);
  const qK = new THREE.Quaternion().setFromEuler(new THREE.Euler(knotPos.x * 3.1, knotPos.y * 5.7, knotPos.z * 2.3));
  hwLists.knots.push({ pos: knotPos.clone(), quat: qK, scale });
  const hit = surfHit || (() => {
    if (!rock) return null;
    const d = rock.pos.clone().sub(knotPos), dist = d.length();
    if (dist < 0.02 || dist > maxTether + 0.6) return null;
    d.multiplyScalar(1 / dist);
    return rayChunkMeshes(knotPos, d, dist + 1.15, meshes) || rock;
  })();
  if (!hit) return;
  const surf = hit.pos.clone();
  const delta = knotPos.clone().sub(surf);
  const tLen = delta.length();
  if (tLen < 0.015 || tLen > maxTether) return;
  const dir = delta.multiplyScalar(1 / tLen);
  const qW = new THREE.Quaternion().setFromUnitVectors(up, hit.norm.clone().addScaledVector(dir, 0.25).normalize());
  hwLists.washers.push({ pos: surf, quat: qW, scale });
  const bury = 0.28;
  const qTwist = new THREE.Quaternion().setFromAxisAngle(up, (knotPos.x * 1.7 + knotPos.z * 2.9) % 6.283);
  if (tLen <= 0.56) {
    // 近岩面：刚性不锈钢岩桩直插岩体，绳结直接绑在桩头吊环上
    const qS = new THREE.Quaternion().setFromUnitVectors(up, dir).multiply(qTwist);
    hwLists.stakes.push({ pos: surf.clone().addScaledVector(dir, -bury), quat: qS, sv: new THREE.Vector3(scale, tLen + bury, scale) });
    hwLists.eyes.push({ pos: knotPos.clone().addScaledVector(dir, -0.008 * scale), quat: qS.clone(), scale });
  } else {
    // 较深跨空：岩面打入短岩钉，由细锚绳绷紧系到主线绳结
    const pinDir = hit.norm.clone().addScaledVector(dir, 0.45).normalize();
    const qS = new THREE.Quaternion().setFromUnitVectors(up, pinDir).multiply(qTwist);
    const pinH = 0.072 * scale;
    hwLists.stakes.push({ pos: surf.clone().addScaledVector(pinDir, -bury), quat: qS, sv: new THREE.Vector3(scale, pinH + bury, scale) });
    const eye = surf.clone().addScaledVector(pinDir, pinH);
    hwLists.eyes.push({ pos: eye, quat: qS.clone(), scale });
    const mid = knotPos.clone().lerp(eye, 0.5);
    tethers.push({ pts: [knotPos.clone(), mid, eye], radius: tetherRad, s0: (knotPos.x + knotPos.z) * 0.7 });
    const qWrap = new THREE.Quaternion().setFromUnitVectors(up, knotPos.clone().sub(eye).normalize());
    hwLists.wraps.push({ pos: eye.clone().addScaledVector(knotPos.clone().sub(eye).normalize(), 0.014 * scale), quat: qWrap, scale: scale * 0.95 });
  }
}
function flushHardwareLists(hwLists, hw, knotMat, parent, cellSize) {
  addInstancedHW(hwLists.washers, hw.washerGeo, hw.pitonMat, parent, cellSize);
  addInstancedHW(hwLists.stakes, hw.stakeGeo, hw.pitonMat, parent, cellSize);
  addInstancedHW(hwLists.eyes, hw.eyeGeo, hw.pitonMat, parent, cellSize);
  addInstancedHW(hwLists.knots, hw.knotGeo, knotMat, parent, cellSize);
  addInstancedHW(hwLists.wraps, hw.eyeWrapGeo, knotMat, parent, cellSize);
}
function buildPermanentGuidelines(world, perm, meshes, parent) {
  const group = new THREE.Group();
  const mat = ropeMaterial(0xdad5c6, 0.75);
  const hw = ropeHardwareAssets();
  const hwLists = { washers: [], stakes: [], eyes: [], knots: [], wraps: [] };
  const seenNodes = new Set();
  for (const l of perm) {
    const breaks = new Set(), tethers = [];
    for (const ti of l.ties || []) {
      const p = l.pts[ti.idx];
      if (!p) continue;
      if (ti.rock || ti.kind !== 'tie') breaks.add(ti.idx);
      if (ti.nodeId >= 0) {
        if (seenNodes.has(ti.nodeId)) continue;
        seenNodes.add(ti.nodeId);
      }
      if (ti.kind === 'junction') pushAnchorHardware(p, ti.rock, ti.surfHit, 1.32, meshes, hwLists, tethers, 0.0052, 2.6);
      else if (ti.kind === 'end') pushAnchorHardware(p, ti.rock, ti.surfHit, 1.22, meshes, hwLists, tethers, 0.0050, 2.6);
      else if (ti.rock) pushAnchorHardware(p, ti.rock, ti.surfHit, 0.98, meshes, hwLists, tethers, 0.0046, 2.4);
    }
    const strips = splitAndSmoothLine(l.pts, breaks, 0.0072, (l.edge ? l.edge.a * 7.3 + l.edge.b * 3.1 : 0), false);
    for (const t of tethers) strips.push(t);
    const mesh = registerRopeMesh(new THREE.Mesh(buildRopeGeometry(strips), mat));
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  flushHardwareLists(hwLists, hw, hw.permKnotMat, group, 48);
  parent.add(group);
  return { group, mat };
}
function buildLaidGuidelines(laid, activeLine, meshes, ropeMesh, hwGroup) {
  while (hwGroup.children.length) {
    const ch = hwGroup.children[hwGroup.children.length - 1];
    hwGroup.remove(ch);
    if (ch.dispose) ch.dispose();
  }
  const allStrips = [];
  const hwLists = { washers: [], stakes: [], eyes: [], knots: [], wraps: [] };
  const hw = ropeHardwareAssets();
  const np = new THREE.Vector3();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  for (let li = 0; li < laid.length; li++) {
    const l = laid[li], pts = l.pts, n = pts.length;
    if (n < 1) continue;
    const cache = l._rockCache || (l._rockCache = new Map());
    const breaks = new Set(), tethers = [];
    let sinceTie = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      if (i > 0) sinceTie += p.distanceTo(pts[i - 1]);
      const isStart = i === 0, isEnd = i === n - 1 && l !== activeLine && n >= 2;
      let sharp = false;
      if (i > 0 && i < n - 1) {
        v1.subVectors(pts[i - 1], p); v2.subVectors(pts[i + 1], p);
        const l1 = v1.length(), l2 = v2.length();
        if (l1 > 0.12 && l2 > 0.12) sharp = (v1.dot(v2) / (l1 * l2)) > -0.89;
      }
      if (!(isStart || isEnd || sharp || sinceTie >= 8.5)) continue;
      const onOther = LineIndex.nearest(p, 0.09, np, l);
      if (onOther) {
        breaks.add(i);
        pushAnchorHardware(p, null, null, isStart || isEnd ? 1.15 : 0.94, meshes, hwLists, tethers, 0.0040, 0);
        sinceTie = 0;
        continue;
      }
      const ck = i + ':' + Math.round(p.x * 20) + ',' + Math.round(p.y * 20) + ',' + Math.round(p.z * 20);
      let rk = cache.get(ck);
      if (rk === undefined) {
        rk = probeRockSurface(p, isStart || isEnd ? 1.5 : 0.95, meshes) || null;
        cache.set(ck, rk);
      }
      if (rk) {
        breaks.add(i);
        pushAnchorHardware(p, rk, rk, isStart || isEnd ? 1.05 : 0.86, meshes, hwLists, tethers, 0.0040, 1.5);
        sinceTie = 0;
      } else if (isStart || isEnd) {
        breaks.add(i);
        pushAnchorHardware(p, null, null, 1.02, meshes, hwLists, tethers, 0.0040, 0);
        sinceTie = 0;
      }
    }
    if (n >= 2) {
      const strips = splitAndSmoothLine(pts, breaks, 0.0056, li * 13.7, true);
      for (const st of strips) allStrips.push(st);
    }
    for (const t of tethers) allStrips.push(t);
  }
  ropeMesh.geometry.dispose();
  ropeMesh.geometry = buildRopeGeometry(allStrips);
  ropeMesh.visible = allStrips.length > 0;
  flushHardwareLists(hwLists, hw, hw.laidKnotMat, hwGroup, 0);
}

// 引导绳空间索引（找最近的绳段）
const LineIndex = {
  segs: [], cell: 8, map: new Map(),
  clear() { this.segs = []; this.map.clear(); },
  addLine(line) { for (let i = 0; i < line.pts.length - 1; i++) this.addSeg(line, i); },
  addSeg(line, i) {
    const a = line.pts[i], b = line.pts[i + 1];
    const s = { line, i, a, b };
    const idx = this.segs.push(s) - 1;
    const cs = this.cell, margin = 2.5; // 覆盖系瓶和抓绳的交互范围
    for (let x = Math.floor((Math.min(a.x, b.x) - margin) / cs); x <= Math.floor((Math.max(a.x, b.x) + margin) / cs); x++)
      for (let y = Math.floor((Math.min(a.y, b.y) - margin) / cs); y <= Math.floor((Math.max(a.y, b.y) + margin) / cs); y++)
        for (let z = Math.floor((Math.min(a.z, b.z) - margin) / cs); z <= Math.floor((Math.max(a.z, b.z) + margin) / cs); z++) {
          const k = x + ',' + y + ',' + z;
          let arr = this.map.get(k); if (!arr) this.map.set(k, arr = []); arr.push(idx);
        }
  },
  removeLine(line) {
    for (const [k, arr] of this.map) {
      const left = arr.filter(i => this.segs[i].line !== line);
      if (left.length === arr.length) continue;
      if (left.length) this.map.set(k, left); else this.map.delete(k);
    }
  },
  nearest(p, maxD, out, skip = null) {
    const cs = this.cell;
    const arr = this.map.get(Math.floor(p.x / cs) + ',' + Math.floor(p.y / cs) + ',' + Math.floor(p.z / cs));
    if (!arr) return null;
    let best = null, bd = maxD;
    for (const idx of arr) {
      const s = this.segs[idx];
      if (skip && s.line === skip) continue;
      const abx = s.b.x - s.a.x, aby = s.b.y - s.a.y, abz = s.b.z - s.a.z;
      const l2 = abx * abx + aby * aby + abz * abz || 1e-6;
      const t = clamp(((p.x - s.a.x) * abx + (p.y - s.a.y) * aby + (p.z - s.a.z) * abz) / l2, 0, 1);
      const cx = s.a.x + abx * t, cy = s.a.y + aby * t, cz = s.a.z + abz * t;
      const d = Math.hypot(p.x - cx, p.y - cy, p.z - cz);
      if (d < bd) { bd = d; best = s; out.set(cx, cy, cz); }
    }
    return best ? { seg: best, dist: bd } : null;
  },
};

// ---------- 天坑水面（水下仰视：斯涅尔窗） ----------
function buildSurfaces(world, group, shores) {
  const mat = waterShader({
    side: THREE.DoubleSide, transparent: true,
    vertexShader: `
      varying vec3 vW;
      varying vec2 vDeck, vAxis;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vDeck = position.xz;
        vAxis = modelMatrix[0].xz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      varying vec3 vW;
      varying vec2 vDeck, vAxis;
      void main(){
        vec3 rd = normalize(vW - cameraPosition);
        vec2 p = vW.xz; float t = uTime;
        vec2 g = vec2(cos(p.x * 0.9 + t * 1.1), cos(p.y * 0.8 - t * 0.9)) * 0.07;
        g += vec2(cos(p.x * 2.3 - p.y * 1.7 + t * 1.9), cos(p.y * 2.1 + p.x * 1.3 + t * 1.6)) * 0.04;
        g += vec2(cos(p.x * 5.1 + p.y * 3.9 - t * 2.7), cos(p.y * 4.7 - p.x * 3.3 + t * 2.9)) * 0.02;
        if (cameraPosition.y > 0.0) {
          // 从水面上方看：反射天空/井壁 + 透下去的碧绿水色 + 太阳高光
          vec3 nU = normalize(vec3(-g.x * 0.6, 1.0, -g.y * 0.6));
          float cosI = clamp(dot(-rd, nU), 0.0, 1.0);
          float F = 0.02 + 0.98 * pow(1.0 - cosI, 5.0);
          vec3 R = reflect(rd, nU); R.y = abs(R.y);
          float op = cdOpen(vW, R);
          vec3 key = cdKeyDir();
          float sv = cdOpen(vW, key);
          vec3 wallC = vec3(.07, .075, .06) * (uSkyLight + .85 * uKeyLight * sv);
          vec3 refl = mix(wallC, cdSky(R, false), op);
          vec3 body = vec3(.018, .048, .052) * uDayCol + .016 * uHorizon;
          if (sv * uSolar.x > 0.) body += vec3(.03, .2, .2) * sv * uSolar.x * (.5 + 1.4 * cdCaustic(vW.xz * .8, t));
          float a = F + (1.0 - F) * 0.42;
          vec3 col = (refl * F + body * (1.0 - F) * 0.42) / a;
          // 太阳在水面上的碎光：用更细的波纹法线，避免一整块光斑
          vec3 nG = normalize(nU + vec3(sin(p.x * 13.0 + p.y * 4.0 + t * 3.1) + sin(p.x * 23.0 - t * 4.3), 0.0, cos(p.y * 11.0 - p.x * 3.0 - t * 2.6) + cos(p.y * 19.0 + t * 3.7)) * 0.035);
          vec3 fineR = reflect(rd, nG);
          col += uKeyLight * pow(max(dot(fineR, key), 0.), 1200.) * 5.2 * sv / a;
          // 近处两盏入水灯的暖色碎影，水波扰动镜面方向，无需额外反射贴图。
          if (uSolar.w > 0.) for (int i = 0; i < 2; i++) {
            vec3 l = uDockLights[i] - vW;
            float d2 = dot(l,l);
            float shine = pow(max(0., dot(fineR, l * inversesqrt(d2))), 128.);
            col += CD_LAMP * (uSolar.w * (.12 + 6. * shine) / ((1. + d2) * a));
          }
          gl_FragColor = vec4(cdWater(col, vW), a);
          return;
        }
        vec3 n = normalize(vec3(g.x, -1.0, g.y));
        vec3 T = refract(rd, n, 1.333);
        vec3 col;
        if (dot(T, T) > 0.0) {
          float cosI = clamp(dot(rd, -n), 0.0, 1.0);
          float elev = clamp(T.y, 0.0, 1.0);
          vec3 sky = cdSkyBand(T) * (1.25 + 1.85 * uSolar.x) + cdDiscs(T);
          float ang = atan(T.z, T.x);
          float cl = 0.36 + 0.1 * sin(ang * 7.0 + 1.3) + 0.06 * sin(ang * 23.0 + 0.4) + 0.03 * sin(ang * 61.0);
          float canopy = 1. - smoothstep(cl - .06, cl + .06, elev);
          sky = mix(sky, vec3(.08, .125, .05) * uSkyLight, canopy * .92);
          float F = mix(0.02, 1.0, pow(1.0 - cosI, 5.0));
          float edge = smoothstep(0.0, 0.12, elev);
          col = mix(vec3(.036, .056, .06) * uDayCol, sky, (1.0 - F) * edge);
        } else {
          col = vec3(.022, .036, .041) * uDayCol * (.8 + 2. * g.x);
        }
        // 水下向上看，保留入水梯旁的暖光方向；深层按相机所在岩层遮光。
        col += cdLampFill(vW, vec3(0., 1., 0.)) * .52;
        // 斯涅尔窗内让真实的板底和梯架透过水面。只在甲板投影内混合，保留窗外全反射。
        vec2 ray = vec2(dot(rd.xz,vAxis),dot(rd.xz,vec2(-vAxis.y,vAxis.x)));
        vec2 hit = abs(vDeck + ray * (.50 / max(rd.y,.01)) + g * .16);
        vec2 edgeDist = vec2(${DOCK_BOARDS*DOCK_PITCH/2},1.7) - hit;
        float deck = smoothstep(-.035,.045,min(edgeDist.x,edgeDist.y)) * smoothstep(.0,.22,T.y);
        col *= 1. - .92 * deck;
        gl_FragColor = vec4(cdWater(col * cdDayFade(cameraPosition.y), vW), 1. - .83 * deck);
      }`,
  });
  for (const c of world.cenotes) {
    const geo = new THREE.CircleGeometry(c.R + c.bell + 8, 72);
    geo.rotateX(Math.PI / 2);
    // 圆盘仍以井口为中心，局部坐标原点放在甲板正下方。
    const sh=shores[c.id], center=sh.origin.clone().addScaledVector(sh.u,sh.front+DOCK_BOARDS*DOCK_PITCH/2);
    const offset=sh.center.clone().sub(center);
    geo.translate(offset.dot(sh.u),0,offset.dot(sh.v));
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(center);
    m.rotation.y=Math.atan2(-sh.u.z,sh.u.x);
    group.add(m);
  }
}

function mergeGeos(geos) {
  let n = 0, ni = 0;
  for (const g of geos) { n += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  const names = Object.keys(geos[0].attributes);
  for (const name of names) {
    const sz = geos[0].attributes[name].itemSize;
    const arr = new Float32Array(n * sz);
    let o = 0;
    for (const g of geos) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, sz));
  }
  const idx = new Uint32Array(ni);
  let base = 0, io = 0;
  for (const g of geos) {
    const c = g.attributes.position.count;
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.array[i] + base;
    else for (let i = 0; i < c; i++) idx[io++] = i + base;
    base += c;
  }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

// ---------- 悬浮微粒 ----------
function buildParticles(count) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3), sd = new Float32Array(count);
  const r = mulberry32(5);
  for (let i = 0; i < count; i++) { pos[i * 3] = r() * 30; pos[i * 3 + 1] = r() * 30; pos[i * 3 + 2] = r() * 30; sd[i] = r(); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
  const mat = waterShader({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uDrift: { value: new THREE.Vector3() }, uSilt: { value: 0 }, uPx: { value: 1 } },
    vertexShader: `
      ${SILT_LIGHT_GLSL}
      attribute float aSeed; uniform vec3 uDrift; uniform float uSilt; uniform float uPx; uniform float uTurb; uniform float uAbyssDark;
      uniform vec3 uLPos; uniform vec3 uLDir; uniform vec2 uLCone; uniform vec3 uLCol; uniform vec4 uCen[6]; uniform vec3 uDayCol; uniform float uTime;
      varying vec3 vCol; varying float vA;
      ${DAYLIGHT_GLSL}
      void main(){
        vec3 p = mod(position * 0.6 + uDrift + vec3(sin(uTime * 0.3 + aSeed * 40.0), cos(uTime * 0.23 + aSeed * 31.0), sin(uTime * 0.27 + aSeed * 13.0)) * 0.15 - cameraPosition + 9.0, 18.0) - 9.0 + cameraPosition;
        vec3 lv = p - uLPos; float ld = length(lv) + 1e-3;
        float sp = smoothstep(uLCone.x - 0.01, uLCone.y, dot(lv / ld, uLDir));
        // 光束里的微粒最亮；灯头附近一圈也会被照到（不在光锥里也能看到闪烁的悬浮物）
        float beam = sp * mix(0.036, 0.048, uAbyssDark) / (ld * ld + 0.3);
        vec3 flash = uLCol * (beam + 0.0035 / (ld * ld + 0.15));
        vec3 ambient = uDayCol * cdDay(p) * 0.07;
        float d = length(p - cameraPosition);
        vA = smoothstep(0.15, 0.5, d) * (1.0 - smoothstep(6.5, 9.0, d)) * (aSeed < 0.7 + uSilt * 0.3 ? 1.0 : 0.0) * step(p.y, -0.05);
        vec3 trans = exp(-vec3(0.2, 0.055, 0.042) * d * 2.0 - uTurb * (d + ld)) * (0.6 + aSeed);
        // 只有扬沙时额外出现的微粒使用泥沙色，普通水中悬浮物保留原色。
        vCol = aSeed >= .7 ? cdLitSand(flash * trans, ambient * trans, sp) : (flash + ambient) * trans;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((0.022 + aSeed * 0.03) * uPx / -mv.z, 1.0, 6.0);
      }`,
    fragmentShader: `
      varying vec3 vCol; varying float vA;
      void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.1, length(c)) * vA; gl_FragColor = vec4(vCol * a, 1.0); }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 8;
  return pts;
}

// ---------- 气泡 ----------
class Bubbles {
  constructor(max = 360) {
    this.max = max;
    this.geo = new THREE.IcosahedronGeometry(1, SETTINGS.quality === 'low' ? 1 : 2);
    this.mat = waterShader({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 vN; varying vec3 vW; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `
        varying vec3 vN; varying vec3 vW;
        void main(){
          vec3 v = normalize(cameraPosition - vW); vec3 n = normalize(vN);
          float ndv = clamp(1.0 - abs(dot(n, v)), 0.0, 1.0);
          float rim = ndv > 0.0 ? pow(ndv, 2.2) : 0.0;
          vec3 lv = vW - uLPos; float ld = length(lv) + 1e-3;
          float sp = smoothstep(uLCone.x - 0.05, uLCone.y, dot(lv / ld, uLDir));
          vec3 L = uLCol * (sp + 0.04) / (ld * ld + 0.4) * 0.05 + uDayCol * cdDay(vW) * 0.9 + 0.01 * cdDayFade(vW.y);
          vec3 h = normalize(-lv / ld + v);
          float spec = pow(max(dot(n, h), 0.0), 60.0) * sp;
          vec3 col = L * (rim * 0.9 + 0.05) + uLCol * spec / (ld * ld + 0.4) * 0.08;
          float a = clamp(rim * 0.85 + 0.06 + spec, 0.0, 1.0);
          gl_FragColor = vec4(cdWater(col, vW), a);
        }`,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 9;
    this.b = [];
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.v = new THREE.Vector3();
  }
  spawn(p, n, spread = 0.12) {
    for (let i = 0; i < n; i++) {
      if (this.b.length >= this.max) this.b.shift();
      const r0 = 0.006 + Math.random() * Math.random() * 0.028;
      this.b.push({ x: p.x + (Math.random() - 0.5) * spread, y: p.y + (Math.random() - 0.5) * spread * 0.5, z: p.z + (Math.random() - 0.5) * spread,
        r0, vy: 0.25 + Math.random() * 0.5 + r0 * 15, ph: Math.random() * 6.28, stuck: 0, life: 0, d0: Math.max(1, 1 - p.y / 10) });
    }
  }
  update(dt) {
    let n = 0;
    const list = this.b;
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i];
      b.life += dt;
      if (b.stuck > 0) {
        b.stuck += dt;
        if (b.stuck > 18) { list.splice(i, 1); continue; }
      } else {
        b.ph += dt * 9;
        const P = Math.max(1, 1 - b.y / 10);
        b.r = b.r0 * Math.cbrt(b.d0 / P);
        b.y += b.vy * dt * (1 + b.r * 6);
        b.x += Math.sin(b.ph) * 0.12 * dt; b.z += Math.cos(b.ph * 0.8) * 0.12 * dt;
        if (b.y > -0.05) { list.splice(i, 1); continue; }
        if (WF.field(b.x, b.y + b.r, b.z) < 0.02) b.stuck = 0.001;
        if (b.life > 40) { list.splice(i, 1); continue; }
      }
    }
    for (const b of list) {
      if (n >= this.max) break;
      const r = b.r || b.r0;
      const sq = b.stuck > 0 ? 0.35 : 0.85 + 0.15 * Math.sin(b.ph * 2);
      const grow = b.stuck > 0 ? 2.2 : 1;
      this.m4.compose(this.v.set(b.x, b.y, b.z), this.q, this.s.set(r * grow, r * sq * grow, r * grow));
      this.mesh.setMatrixAt(n++, this.m4);
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n > 0) {
      this.mesh.instanceMatrix.addUpdateRange(0, n * 16);
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

// ---------- 淤泥云 ----------
// 泥团（大号公告板）随水流平流：洞内缓慢暗流 + ABC 湍流（无散度，会把泥卷着翻滚）、
// 潜水员身体尾流 / 船首压力波、蹼蹬出的水流、推进器喷流。刚被搅起的泥带着“湍动能”（turb），
// 旋转、内部翻涌、扩散都更快，随后慢慢平息。
// 另外把泥团溅射进相机周围 16³ 的密度/速度网格（打包成 64×64 贴图），驱动一层细小的泥沙颗粒：
// 泥越浓颗粒越多，颗粒顺着当地水流流走 —— 钻进泥里时眼前满是被灯照亮的悬浮物。
const SILT_GN = 16, SILT_GC = 0.8;
const SILT_GRID_REACH_SQ = (Math.sqrt(3) * (SILT_GN / 2 + 1) * SILT_GC + 2.6) ** 2;
const _siltN = [0, 0, 0];
class Silt {
  constructor(max = 640, grains = 2800) {
    this.max = max;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      -0.5, -0.5, 0,  0.5, -0.5, 0,  0.5, 0.5, 0,  -0.5, 0.5, 0,
    ]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.seed = new Float32Array(max);
    this.rb = new Float32Array(max * 2);   // x = 旋转角，y = 内部翻涌相位
    g.setAttribute('aCenter', new THREE.InstancedBufferAttribute(this.pos, 3));
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(this.size, 1));
    g.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(this.alpha, 1));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(this.seed, 1));
    g.setAttribute('aRB', new THREE.InstancedBufferAttribute(this.rb, 2));
    g.instanceCount = 0;
    this.geo = g;
    // 团块在后期的半分辨率缓冲里单独绘制（Post.silt）：按预乘透明度叠加，再整体盖到场景上。
    // 那张缓冲没有深度，改为读场景深度图自行遮挡，离岩面 0.35 m 内渐隐，不再在岩面上切出硬边。
    this.mat = waterShader({
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uPx: { value: 1 }, uTanHalf: { value: 0.75 }, tDepth: { value: null },
        uInvSize: { value: new THREE.Vector2(1, 1) }, uNF: { value: new THREE.Vector2(0.05, 160) } },
      // 面向相机的实例化公告板 + 逐像素打光：硬件按三角形裁剪，杜绝 GL_POINTS 出屏整团闪灭
      vertexShader: `
        attribute vec3 aCenter; attribute float aSize; attribute float aAlpha; attribute float aSeed; attribute vec2 aRB;
        uniform vec4 uCen[6]; uniform vec3 uDayCol; ${GLOW_GLSL}
        varying vec2 vUv; varying vec3 vW; varying vec3 vAmb; varying float vDay; varying float vA; varying float vSeed; varying float vBoil; varying float vViewZ;
        ${DAYLIGHT_GLSL}
        void main(){
          vUv = position.xy;
          vec4 mvCenter = viewMatrix * vec4(aCenter, 1.0);
          float depth = -mvCenter.z;
          vViewZ = depth;
          float dist = length(aCenter - cameraPosition);
          // 靠近相机近裁剪面时平滑淡出，避免侧方或近处泥团跨过 near 平面突然闪烁
          float nearFade = smoothstep(0.28, 1.15, depth) * smoothstep(0.25, 0.95, dist);
          vA = aAlpha * nearFade;
          vSeed = aSeed; vBoil = aRB.y;
          if (vA < 0.002 || aSize <= 0.0) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            vW = aCenter; vAmb = vec3(0.0); vDay = 0.0;
            return;
          }
          float dv = cdDay(aCenter);
          vDay = dv;
          vec3 amb = uDayCol * dv * 0.55 + 0.003 * cdDayFade(aCenter.y);
          for (int i = 0; i < uGlowCount; i++) { vec4 g = cdGlow(i); if (g.w > 0.0) { float gd = length(g.xyz - aCenter); amb += uGlowCol * g.w / (gd * gd + 1.0) * 0.28; } }
          vAmb = amb;
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          // 旋转角由 CPU 累积：刚扬起的泥团翻滚得快，静置后几乎不转
          float ang = aRB.x;
          float ca = cos(ang), sa = sin(ang);
          vec2 rot = vec2(position.x * ca - position.y * sa, position.x * sa + position.y * ca);
          vec3 worldPos = aCenter + (right * rot.x + up * rot.y) * aSize;
          vW = worldPos;
          vec4 mv = mvCenter + vec4(rot * aSize, 0.0, 0.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec2 vUv; varying vec3 vW; varying vec3 vAmb; varying float vDay; varying float vA; varying float vSeed; varying float vBoil; varying float vViewZ;
        uniform sampler2D tDepth; uniform vec2 uInvSize, uNF;
        void main(){
          vec2 c = vUv;
          float r = length(c);
          // 团块轮廓随翻涌相位缓慢变形（泥云内部在“沸腾”）
          float b = vBoil;
          float n = sin(c.x * 9.0 + vSeed * 20.0 + b) * sin(c.y * 8.0 - vSeed * 13.0 - b * 0.7) * 0.16
                  + sin((c.x + c.y) * 17.0 + vSeed * 7.0 + b * 1.3) * 0.08
                  + cos((c.x * 13.0 - c.y * 15.0) + vSeed * 31.0 - b * 1.1) * 0.06;
          float a = smoothstep(0.48, 0.03, r + n * 0.45) * smoothstep(0.50, 0.36, r) * vA;
          if (a < 0.004) discard;
          float zs = texture2D(tDepth, gl_FragCoord.xy * uInvSize).r;
          float sceneZ = uNF.x * uNF.y / (uNF.y - zs * (uNF.y - uNF.x));
          a *= clamp((sceneZ - vViewZ) / 0.35, 0.0, 1.0);
          if (a < 0.004) discard;
          // 直接使用插值后的精确世界坐标，分别计算手电直射光与环境日光/水体雾散射
          vec3 P = vW;
          vec3 lv = P - uLPos; float ld = length(lv) + 1e-3;
          float cs = dot(lv / ld, uLDir);
          float sp = smoothstep(uLCone.x - 0.05, uLCone.y, cs);
          float halo = smoothstep(uLCone.x - 0.35, uLCone.x - 0.02, cs);
          float dc = length(P - cameraPosition);
          vec3 flashLit = uLCol * (sp * 0.15 / (ld * ld + 0.8) * exp(-uTurb * ld * 0.55) + halo * 0.014 / (ld + 0.6) * exp(-uTurb * ld * 0.45) + 0.0018 / (ld * ld + 0.25));
          vec3 flashCol = flashLit * exp(-vec3(.2,.055,.042) * (dc + ld) * .75 - uTurb * dc * .35);
          // 环境和荧光棒仍保留水下色，只在灯照到的泥团上逐渐转为沙黄色。
          vec3 ambCol = vAmb * vec3(.84,.78,.65) * exp(-uAbsorb * dc * .7);
          float day = mix(cdDay(cameraPosition), vDay, 0.65);
          vec3 fogC = uDayCol * day * vec3(0.08, 0.14, 0.16);
          float f = 1.0 - exp(-dc * max(uFogDen, 0.03));
          ambCol = max(mix(ambCol, max(ambCol, fogC), f * .85), fogC * .55);
          vec3 col = cdLitSand(flashCol, ambCol, sp);
          gl_FragColor = vec4(col * (a * 0.34), a * 0.34);
        }`,
    });
    this.points = new THREE.Mesh(g, this.mat);
    this.points.frustumCulled = false; this.points.renderOrder = 10;
    this.points.layers.set(2);
    this.p = [];
    this._order = [];
    this.vis = 0;
    this.t = 0;
    // ---- 相机周围的泥沙密度 / 流速网格（16 个 z 切片排成 4×4，拼进 64×64 的 RGBA 贴图） ----
    const N = SILT_GN, N3 = N * N * N;
    this.gAcc = new Float32Array(N3 * 4);    // 本帧溅射累加：密度、密度加权流速 xyz
    this.gS = new Float32Array(N3 * 4);      // 时间平滑后的网格（密度、流速 xyz）
    this.gTmp = new Float32Array(N3 * 4);
    this.gCell = [1e9, 1e9, 1e9];            // 网格原点所在的整数格坐标
    this.gData = new Uint8Array(64 * 64 * 4);
    for (let i = 0; i < 64 * 64; i++) { this.gData[i * 4 + 1] = this.gData[i * 4 + 2] = this.gData[i * 4 + 3] = 128; }
    this.gTex = new THREE.DataTexture(this.gData, 64, 64, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.gTex.magFilter = this.gTex.minFilter = THREE.LinearFilter;
    this.gTex.generateMipmaps = false;
    this.gTex.needsUpdate = true;
    this.gOrigin = new THREE.Vector3();
    this._sdt = 0; this.gridActive = false;
    this.grains = this._buildGrains(grains);
  }

  // 细泥沙颗粒：分三层循环体积（±1.6 m / ±2.8 m / ±4.8 m）铺在相机周围，越近越密；只在泥沙密度高的地方显形
  _buildGrains(count) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3), sd = new Float32Array(count);
    const r = mulberry32(11);
    for (let i = 0; i < count; i++) { pos[i * 3] = r(); pos[i * 3 + 1] = r(); pos[i * 3 + 2] = r(); sd[i] = r(); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
    this.gmat = waterShader({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uGTex: { value: this.gTex }, uGO: { value: this.gOrigin }, uPx: { value: 1 }, uGDrift: { value: new THREE.Vector3() } },
      vertexShader: `
        ${SILT_LIGHT_GLSL}
        attribute float aSeed;
        uniform sampler2D uGTex; uniform vec3 uGO; uniform float uPx; uniform vec3 uGDrift;
        uniform float uTime; uniform float uTurb; uniform vec3 uAbsorb;
        uniform vec3 uLPos; uniform vec3 uLDir; uniform vec2 uLCone; uniform vec3 uLCol; uniform vec4 uCen[6]; uniform vec3 uDayCol;
        ${GLOW_GLSL}
        varying vec3 vCol; varying float vA;
        const float GN = ${SILT_GN.toFixed(1)};
        const float GC = ${SILT_GC.toFixed(3)};
        ${DAYLIGHT_GLSL}
        // 网格三线性采样：切片内硬件双线性，切片间手动插值
        vec4 gridAt(vec3 p){
          vec3 g = clamp((p - uGO) / GC - 0.5, vec3(0.0), vec3(GN - 1.0));
          float z0 = floor(g.z), fz = g.z - z0, z1 = min(z0 + 1.0, GN - 1.0);
          vec2 uv = g.xy + 0.5;
          vec2 t0 = vec2(mod(z0, 4.0), floor(z0 / 4.0)) * GN, t1 = vec2(mod(z1, 4.0), floor(z1 / 4.0)) * GN;
          return mix(texture2D(uGTex, (t0 + uv) / 64.0), texture2D(uGTex, (t1 + uv) / 64.0), fz);
        }
        void main(){
          float s1 = fract(aSeed * 13.731), s2 = fract(aSeed * 7.137 + 0.31), s3 = fract(aSeed * 3.917 + 0.57);
          // 近层最密：钻进泥里时眼前一片“雪花”，远处稀疏一些
          float Wt = aSeed < 0.45 ? 3.2 : (aSeed < 0.8 ? 5.6 : 9.6);
          vec3 base = position * Wt;
          // 每粒沙自己的小幅打旋（细颗粒跟着微湍流抖动）
          float ph = uTime * (0.45 + s1 * 0.7) + aSeed * 60.0;
          vec3 orbit = vec3(sin(ph + base.y * 1.3), sin(ph * 0.77 + base.z * 1.1 + 1.7), cos(ph * 1.13 + base.x * 0.9)) * (0.05 + s2 * 0.11);
          vec3 p = mod(base + uGDrift + orbit - cameraPosition + Wt * 0.5, Wt) - Wt * 0.5 + cameraPosition;
          // 顺着当地流速“流动”：每粒沙在一个周期内沿流速走一段，周期首尾淡入淡出，看上去是连续的颗粒流
          vec3 vel = (gridAt(p).gba - 0.5) * 6.0;
          float cyc = fract(uTime * 0.55 + s3 * 7.0 + s1);
          p += vel * (cyc - 0.5) / 0.55;
          float dens = gridAt(p).r;
          float d = length(p - cameraPosition);
          // 泥越浓，显形的颗粒越多（而不是所有颗粒一起变亮）
          float th = s1 * 0.8 + 0.04;
          float show = smoothstep(th, th + 0.1, dens * 1.25);
          float cycA = smoothstep(0.0, 0.18, cyc) * smoothstep(1.0, 0.82, cyc);
          vA = show * cycA * smoothstep(0.1, 0.3, d) * (1.0 - smoothstep(Wt * 0.34, Wt * 0.5, d)) * step(p.y, -0.05);
          vec3 lv = p - uLPos; float ld = length(lv) + 1e-3;
          float cs = dot(lv / ld, uLDir);
          float sp = smoothstep(uLCone.x - 0.03, uLCone.y, cs);
          float halo = smoothstep(uLCone.x - 0.32, uLCone.x, cs);
          vec3 flash = uLCol * (sp * .05 / (ld * ld + .35) + halo * .0035 / (ld + .5) + .0022 / (ld * ld + .2));
          vec3 lit = uDayCol * cdDay(p) * .05;
          for (int i = 0; i < uGlowCount; i++) { vec4 gl = cdGlow(i); if (gl.w > 0.0) { float gd = length(gl.xyz - p); lit += uGlowCol * gl.w / (gd * gd + 0.6) * 0.05; } }
          vec3 trans = exp(-uAbsorb * (d + ld) * .8 - uTurb * (d + ld) * .55);
          vCol = cdLitSand(flash * trans, lit * trans * vec3(.97,.86,.73), sp) * (.5 + s2 * .9);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float big = step(0.93, s2);   // 少量较大的絮团
          float ps = (0.007 + s3 * 0.011 + big * 0.03) * uPx / max(-mv.z, 0.05);
          vA *= min(1.0, ps);           // 远处不到 1 像素的颗粒按面积变暗，不会都亮成同样大的点
          gl_PointSize = clamp(ps, 1.0, 3.5 + big * 4.0);
        }`,
      fragmentShader: `
        varying vec3 vCol; varying float vA;
        void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.12, length(c)) * vA; if (a < 0.003) discard; gl_FragColor = vec4(vCol * a, 1.0); }`,
    });
    const pts = new THREE.Points(g, this.gmat);
    pts.frustumCulled = false;
    pts.renderOrder = 11;
    return pts;
  }

  // o（可选）：{ amax 浓度, s0 初始大小, maxS 最大大小, ttl 寿命, turb 初始湍动, vw 对能见度的权重 }
  spawn(x, y, z, amount, vx = 0, vy = 0.15, vz = 0, spread = 0.6, sizeBoost = 1, o = null) {
    const vSpread = 0.4 * Math.max(1, spread / 0.75);
    const ySpread = 0.2 * Math.max(1, spread / 0.6);
    for (let k = 0; k < amount; k++) {
      if (this.p.length >= this.max) {
        // 满池时优先回收最淡、最远或将近消散的老泥团，保护刚生成正在淡入的新泥团
        let dropIdx = 0, bestScore = Infinity;
        for (let i = 0; i < this.p.length; i++) {
          const s = this.p[i];
          const score = s.life < 1.5
            ? 10 + (1.5 - s.life)
            : (s.a || 0) * (0.4 + 0.6 * s.vw) / (1 + (s._d2 || 0) * 0.04) - (s.life / s.ttl) * 0.35;
          if (score < bestScore) { bestScore = score; dropIdx = i; }
        }
        this.p.splice(dropIdx, 1);
      }
      const svx = vx + (Math.random() - 0.5) * vSpread, svy = vy + Math.random() * 0.25 * Math.max(1, sizeBoost * 0.85), svz = vz + (Math.random() - 0.5) * vSpread;
      this.p.push({ x: x + (Math.random() - 0.5) * spread, y: y + Math.random() * ySpread, z: z + (Math.random() - 0.5) * spread,
        vx: svx, vy: svy, vz: svz, fx: svx, fy: svy, fz: svz,
        s: o && o.s0 ? o.s0 * (0.8 + Math.random() * 0.4) : (0.4 + Math.random() * 0.5) * sizeBoost,
        maxS: o && o.maxS ? o.maxS : 2.0 * Math.max(1, sizeBoost * 0.9),
        a: 0, amax: o && o.amax != null ? o.amax * (0.8 + Math.random() * 0.4) : 0.5 + Math.random() * 0.4,
        // 只放慢消散，保留初始浓度、淡入、扩散与流速。
        life: 0, ttl: (o && o.ttl ? o.ttl * (0.75 + Math.random() * 0.5) : 50 + Math.random() * 60) / .7,
        turb: o && o.turb != null ? o.turb : 0.6, vw: o && o.vw != null ? o.vw : 1,
        rot: Math.random() * 6.2832, spin: (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.6), boil: Math.random() * 20,
        nx: 0, ny: 1, nz: 0, nT: 0,
        seed: Math.random(), _d2: 0, _a: 0 });
      if (game.coop?.started && game.state==='diving' && !o?.remote) DiverWash.record(this.p[this.p.length-1]);
    }
  }

  // fl（潜水中才有）：{ p 位置, v 速度, f 朝向, kick 蹬蹼强度 0..1, dpv 推进器喷流强度 0..1 }
  update(dt, cam, fl) {
    this.t += dt;
    const T = this.t * 0.21;
    let visSum = 0;
    let grainsNearby = false;
    // 能见度按视线方向与包围距离加权：身后的泥云不会导致前方视野突然起雾
    const fw = this.p.length ? camera.getWorldDirection(this._fw || (this._fw = new THREE.Vector3())) : null;
    const crowd = Math.max(0, this.p.length - Math.floor(this.max * 0.8));
    // 潜水员带动的水流
    const flows = this._flows ||= [];
    flows.length = 0;
    if (fl && this.p.length) {
      flows.push(fl);
      if (game.coop?.started) DiverWash.addFlows(flows, cam);
    }
    // 每个水流源每帧只算一次蹼尖、桨叶和速度方向，不在逐粒子循环内分配对象。
    for (const flow of flows) {
      const {p, f, v} = flow;
      flow.spd = v.length();
      const inv = flow.spd > 1e-3 ? 1 / flow.spd : 0;
      flow.vdx = v.x * inv; flow.vdy = v.y * inv; flow.vdz = v.z * inv;
      flow.finX = p.x - f.x * 1.3; flow.finY = p.y - f.y * 1.3 - .5; flow.finZ = p.z - f.z * 1.3;
      flow.jX = p.x + f.x * .6; flow.jY = p.y + f.y * .6 - .1; flow.jZ = p.z + f.z * .6;
    }
    for (let i = this.p.length - 1; i >= 0; i--) {
      const s = this.p[i];
      const ageMul = i < crowd ? 1 + (crowd - i) * 0.15 : 1;
      s.life += dt * ageMul;
      if (s.life > s.ttl) { this.p.splice(i, 1); continue; }
      // 1) 洞里的缓慢暗流 + 湍流（ABC 流）：被扬起的泥越“新鲜”，卷得越厉害
      const X = s.x * 0.33, Y = s.y * 0.41, Z = s.z * 0.29;
      const amp = 0.022 + s.turb * 0.3;
      const ux = (Math.sin(Z + T) + Math.cos(Y * 1.3 - T * 0.7)) * amp;
      const uy = (Math.sin(X * 1.1 + T * 0.8) + Math.cos(Z * 0.9 - T * 0.6)) * amp * 0.55;
      const uz = (Math.sin(Y + T * 0.9) + Math.cos(X - T * 0.5)) * amp;
      // 2) 潜水员搅动的水：泥团速度向当地水流速度弛豫
      for (let k = 0; k < flows.length; k++) {
        const {p:fp, f:ff, v:fv, kick, dpv:jet, tight, spd, vdx, vdy, vdz, finX, finY, finZ, jX, jY, jZ} = flows[k];
        const rx = s.x - fp.x, ry = s.y - fp.y, rz = s.z - fp.z, r2 = rx * rx + ry * ry + rz * rz;
        if (r2 < 100) {
          const r = Math.sqrt(r2) + 1e-4;
          let wx = 0, wy = 0, wz = 0, ws = 0;
          // 身体尾流：贴身 2.4 m 内的泥被身体拖着走（窄洞里水没处躲，带得更远更猛）
          const wk = 1 - r / (2.4 + 1.4 * tight);
          if (wk > 0 && spd > 0.05) {
            const w = wk * wk * 1.6 * (1 + tight);
            wx += fv.x * 0.6 * w; wy += fv.y * 0.6 * w; wz += fv.z * 0.6 * w; ws += w;
            s.turb = Math.max(s.turb, wk * spd * 0.3);
          }
          // 船首压力波：身前和两侧的泥被向外排开
          if (spd > 0.15) {
            const al = rx * vdx + ry * vdy + rz * vdz;
            const bw = (1 - r / 2.0) * smooth(-1.2, 0.4, al);
            if (bw > 0) {
              const px = rx - vdx * al, py = ry - vdy * al, pz = rz - vdz * al, pl = Math.sqrt(px * px + py * py + pz * pz) + 0.05;
              const w = bw * bw * 1.4, out = spd * 0.75;
              wx += (px / pl * out + fv.x * 0.25) * w; wy += (py / pl * out + fv.y * 0.25) * w; wz += (pz / pl * out + fv.z * 0.25) * w; ws += w;
              s.turb = Math.max(s.turb, bw * spd * 0.35);
            }
          }
          // 蹼：把水往身后偏下的方向蹬出去，碰到底再翻上来
          if (kick > 0) {
            const kx = s.x - finX, ky = s.y - finY, kz = s.z - finZ;
            const kw = 1 - Math.sqrt(kx * kx + ky * ky + kz * kz) / 2.3;
            if (kw > 0) {
              const w = kw * kw * 2 * kick;
              wx -= ff.x * 1.1 * kick * w; wy += (-ff.y * 1.1 - 0.2) * kick * w; wz -= ff.z * 1.1 * kick * w; ws += w;
              s.turb = Math.max(s.turb, kw * kick * 0.75);
            }
          }
          // 推进器喷流：沿身体向后、逐渐张开的锥形高速水柱（约 9 m）
          if (jet > 0) {
            const qx = s.x - jX, qy = s.y - jY, qz = s.z - jZ;
            const back = -(qx * ff.x + qy * ff.y + qz * ff.z);
            if (back > -0.4 && back < 9) {
              const ax = qx + ff.x * back, ay = qy + ff.y * back, az = qz + ff.z * back;
              const rad = Math.sqrt(ax * ax + ay * ay + az * az) + 1e-3;
              const cr = 0.38 + Math.max(0, back) * 0.2;
              const prof = Math.exp(-(rad * rad) / (cr * cr));
              if (prof > 0.03) {
                const v = 2.8 * jet * Math.exp(-Math.max(0, back) / 3.6);
                const w = prof * 3;
                wx += (-ff.x * v + ax / rad * v * 0.22) * w; wy += (-ff.y * v + ay / rad * v * 0.22) * w; wz += (-ff.z * v + az / rad * v * 0.22) * w; ws += w;
                s.turb = Math.max(s.turb, prof * jet * Math.exp(-Math.max(0, back) / 5));
              }
            }
          }
          if (ws > 0) {
            const k = 1 - Math.exp(-ws * 2.2 * dt);
            s.vx += (wx / ws - s.vx) * k; s.vy += (wy / ws - s.vy) * k; s.vz += (wz / ws - s.vz) * k;
          }
        }
      }
      s.turb = Math.min(1.2, s.turb) * Math.exp(-dt * 0.16);
      s.fx = s.vx + ux; s.fy = s.vy + uy; s.fz = s.vz + uz;
      s.x += s.fx * dt; s.y += s.fy * dt; s.z += s.fz * dt;
      const dr = Math.exp(-dt * 0.6);
      s.vx *= dr; s.vz *= dr; s.vy = s.vy * dr - 0.008 * dt;
      // 翻滚：旋转和内部翻涌都随湍动能加快
      s.rot += s.spin * (0.1 + s.turb * 1.3) * dt;
      s.boil += (0.1 + s.turb * 1.7) * dt;
      s.s = Math.min(s.s + dt * (0.5 / (1 + s.life * 0.3)) * (1 + s.turb * 1.2), s.maxS || 2.0);
      s.a = Math.min(s.amax, s.life * 1.5) * (1 - smooth(s.ttl * 0.6, s.ttl, s.life));
      // 碰到岩壁 / 底面：顺着壁面滑开（法线缓存一会儿，不必每帧求梯度）
      const fd = WF.field(s.x, s.y, s.z);
      if (s.nT > 0) s.nT -= dt;
      if (fd < 0.3) {
        if (s.nT <= 0) { WF.grad(s.x, s.y, s.z, _siltN); s.nx = _siltN[0]; s.ny = _siltN[1]; s.nz = _siltN[2]; s.nT = 0.6; }
        const vn = s.vx * s.nx + s.vy * s.ny + s.vz * s.nz;
        if (vn < 0) { s.vx -= s.nx * vn * 1.25; s.vy -= s.ny * vn * 1.25; s.vz -= s.nz * vn * 1.25; }
        if (fd < 0.1) { const pu = 0.1 - fd; s.x += s.nx * pu; s.y += s.ny * pu; s.z += s.nz * pu; }
      }
      const dx = s.x - cam.x, dy = s.y - cam.y, dz = s.z - cam.z, d2 = dx * dx + dy * dy + dz * dz;
      s._d2 = d2;
      const a = s.a * clamp(1.1 / s.s, 0.4, 1);   // 泥团扩散后变稀
      s._a = a;
      if (d2 < SILT_GRID_REACH_SQ && a >= 0.012) grainsNearby = true;
      const d = Math.sqrt(d2);
      const cf = (dx * fw.x + dy * fw.y + dz * fw.z) / (d + 1e-4);
      // 仅当相机真正被泥团包裹，或泥团位于正前方近处光束/视线内时才提高全局浑浊度
      const inCloud = smooth(s.s * 0.7, s.s * 0.15, d);
      const nearFwd = smooth(0.25, 0.8, cf) * smooth(3.6, 0.8, d);
      const wDir = Math.max(inCloud, nearFwd * 0.65);
      if (wDir > 0) {
        const r = Math.min(s.s, 1.8), r2 = r * r;
        visSum += a * (r2 / (d2 + r2 * 1.8)) * wDir * s.vw;
      }
    }
    const n = Math.min(this.p.length, this.max);
    const order = this._order;
    order.length = n;
    for (let i = 0; i < n; i++) order[i] = this.p[i];
    order.sort((a, b) => b._d2 - a._d2);
    for (let i = 0; i < n; i++) {
      const s = order[i];
      this.pos[i * 3] = s.x; this.pos[i * 3 + 1] = s.y; this.pos[i * 3 + 2] = s.z;
      this.size[i] = s.s * 2.8;
      this.alpha[i] = s._a;
      this.seed[i] = s.seed;
      this.rb[i * 2] = s.rot; this.rb[i * 2 + 1] = s.boil;
    }
    this.geo.instanceCount = n;
    this.points.visible = n > 0;
    if (n > 0) {
      for (const attr of Object.values(this.geo.attributes)) {
        if (!attr.isInstancedBufferAttribute) continue;
        attr.addUpdateRange(0, n * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
    const targetVis = 1.35 * (1 - Math.exp(-visSum * 0.42));
    this.vis = damp(this.vis, targetVis, 1.8, dt);
    const hasGrains = grainsNearby && cam.y < 0.05;
    this.grains.visible = hasGrains;
    if (hasGrains) {
      this._sdt += dt;
      const interval = MOBILE_RENDER ? 1 / 15 : Q().splat;
      if (!this.gridActive || this._sdt >= interval - 0.001) {
        this._splat(this._sdt, cam);
        this.gridActive = true; this._sdt = 0;
      }
      this.gmat.uniforms.uGDrift.value.set(this.t * 0.011, -this.t * 0.006, this.t * 0.008);
    } else if (this.gridActive) {
      this.gS.fill(0);
      this.gridActive = false; this._sdt = 0;
    }
  }

  // 把泥团溅射进相机周围的网格，平滑后写进贴图（细颗粒层据此决定在哪里显形、往哪儿流）
  _splat(dt, cam) {
    const N = SILT_GN, C = SILT_GC, N3 = N * N * N;
    const cx = Math.floor(cam.x / C) - N / 2, cy = Math.floor(cam.y / C) - N / 2, cz = Math.floor(cam.z / C) - N / 2;
    const S = this.gS;
    const sx = cx - this.gCell[0], sy = cy - this.gCell[1], sz = cz - this.gCell[2];
    if (sx || sy || sz) {
      // 相机跨过格子：把平滑状态平移到新原点，移出去的丢掉，新进来的从零开始
      const tmp = this.gTmp; tmp.fill(0);
      if (Math.abs(sx) < N && Math.abs(sy) < N && Math.abs(sz) < N) {
        for (let z = 0; z < N; z++) { const oz = z + sz; if (oz < 0 || oz >= N) continue;
          for (let y = 0; y < N; y++) { const oy = y + sy; if (oy < 0 || oy >= N) continue;
            for (let x = 0; x < N; x++) { const ox = x + sx; if (ox < 0 || ox >= N) continue;
              const ni = (x + N * (y + N * z)) * 4, oi = (ox + N * (oy + N * oz)) * 4;
              tmp[ni] = S[oi]; tmp[ni + 1] = S[oi + 1]; tmp[ni + 2] = S[oi + 2]; tmp[ni + 3] = S[oi + 3];
            } } }
      }
      S.set(tmp);
      this.gCell[0] = cx; this.gCell[1] = cy; this.gCell[2] = cz;
    }
    const ox = cx * C, oy = cy * C, oz = cz * C;
    this.gOrigin.set(ox, oy, oz);
    const acc = this.gAcc; acc.fill(0);
    for (const s of this.p) {
      const a = s._a;
      if (a < 0.012) continue;
      const rc = (Math.min(s.s, 2) * 1.15 + 0.3) / C;
      const gx = (s.x - ox) / C - 0.5, gy = (s.y - oy) / C - 0.5, gz = (s.z - oz) / C - 0.5;
      const x0 = Math.max(0, Math.ceil(gx - rc)), x1 = Math.min(N - 1, Math.floor(gx + rc));
      const y0 = Math.max(0, Math.ceil(gy - rc)), y1 = Math.min(N - 1, Math.floor(gy + rc));
      const z0 = Math.max(0, Math.ceil(gz - rc)), z1 = Math.min(N - 1, Math.floor(gz + rc));
      if (x0 > x1 || y0 > y1 || z0 > z1) continue;
      const iR2 = 1 / (rc * rc);
      for (let z = z0; z <= z1; z++) {
        const ddz = (z - gz) * (z - gz);
        for (let y = y0; y <= y1; y++) {
          const ddy = ddz + (y - gy) * (y - gy);
          if (ddy * iR2 >= 1) continue;
          for (let x = x0; x <= x1; x++) {
            const q = (ddy + (x - gx) * (x - gx)) * iR2;
            if (q >= 1) continue;
            const w = a * (1 - q) * (1 - q);
            const i = (x + N * (y + N * z)) * 4;
            acc[i] += w; acc[i + 1] += s.fx * w; acc[i + 2] += s.fy * w; acc[i + 3] += s.fz * w;
          }
        }
      }
    }
    const kD = 1 - Math.exp(-dt * 7), kV = 1 - Math.exp(-dt * 4);
    const data = this.gData;
    for (let z = 0; z < N; z++) {
      const tx = (z % 4) * N, ty = Math.floor(z / 4) * N;
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const i = (x + N * (y + N * z)) * 4;
          const w = acc[i];
          const den = Math.min(1, w * 1.7);
          S[i] += (den - S[i]) * kD;
          if (w > 1e-4) {
            const kk = kV * Math.min(1, w * 4);
            S[i + 1] += (acc[i + 1] / w - S[i + 1]) * kk; S[i + 2] += (acc[i + 2] / w - S[i + 2]) * kk; S[i + 3] += (acc[i + 3] / w - S[i + 3]) * kk;
          } else { S[i + 1] *= 1 - kV; S[i + 2] *= 1 - kV; S[i + 3] *= 1 - kV; }
          const ti = ((ty + y) * 64 + tx + x) * 4;
          data[ti] = S[i] * 255 + 0.5 | 0;
          data[ti + 1] = clamp(S[i + 1] / 6 + 0.5, 0, 1) * 255 + 0.5 | 0;
          data[ti + 2] = clamp(S[i + 2] / 6 + 0.5, 0, 1) * 255 + 0.5 | 0;
          data[ti + 3] = clamp(S[i + 3] / 6 + 0.5, 0, 1) * 255 + 0.5 | 0;
        }
      }
    }
    this.gTex.needsUpdate = true;
  }
}

// ---------- 洞口与主线大厅的警示牌 ----------
const CENOTE_WARNINGS = [
  ['停！前方是洞穴', '此处无法直接上浮', '未受过洞潜训练，请止步'],
  ['别让泥底吞掉你的灯', '一脚踢起的泥', '能抹掉整条回去的路'],
  ['出发前看一眼压力表', '洞穴不会给你留气', '返程只能靠你自己'],
  ['窄缝不会为你让路', '进得去之前', '先想好怎么退回来'],
  ['别追逐远处的光', '看不清路的时候', '手里的绳比眼睛可靠'],
];
const HALL_WARNINGS = {
  巨人厅: ['巨人厅 · 留意返程', '开阔的大厅也会让人迷路', '离开主线前，系好你的线'],
  大教堂: ['大教堂 · 深水警告', '灯照得见的地方', '也可能超出气体的适用深度'],
  永夜殿: ['永夜殿 · 禁止深入', '休想将我们拒之门外！', '—— 有人把这句刻在了牌上'],
};
const WARNING_SIGN_WIDTH = 2.2, WARNING_SIGN_HEIGHT = 1.65;

function signTexture([title, ...lines], danger) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 384;
  const g = c.getContext('2d');
  const ink = danger ? '#93261d' : '#664019';
  g.fillStyle = '#e9e4d2'; g.fillRect(0, 0, 512, 384);
  g.strokeStyle = ink; g.lineWidth = 14; g.strokeRect(12, 12, 488, 360);
  g.fillStyle = ink; g.beginPath(); g.moveTo(256, 35); g.lineTo(294, 98); g.lineTo(218, 98); g.closePath(); g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#e9e4d2'; g.font = 'bold 45px sans-serif'; g.fillText('!', 256, 78);
  g.fillStyle = ink; g.font = 'bold 46px "Microsoft YaHei","PingFang SC",sans-serif';
  g.fillText(title, 256, 148, 446);
  g.fillRect(55, 188, 402, 3);
  g.fillStyle = '#23201a'; g.font = 'bold 34px "Microsoft YaHei","PingFang SC",sans-serif';
  lines.forEach((line, i) => g.fillText(line, 256, 237 + i * 61, 446));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function findWarningSignSite(node, edge) {
  const cen = node.cen;
  const pts = edge.a === node.id ? edge.tun.pts : edge.tun.pts.slice().reverse();
  // 沿隧道取离井壁或大厅边缘最近的横断面，再在主绳两侧找稳固的落脚处。
  const samples = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z;
    const span = Math.hypot(dx, dz);
    if (span < 0.15) continue;
    const facing = new THREE.Vector3(dx / span, 0, dz / span).multiplyScalar(cen ? -1 : 1);
    for (const t of [0.25, 0.5, 0.75]) {
      const path = new THREE.Vector3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
      const x = path.x - node.x, z = path.z - node.z;
      const radius = Math.hypot(x, z);
      if (cen && (radius < cen.R - 5 || radius > cen.R + cen.bell + 10)) continue;
      if (!cen && (radius > 38 || Math.abs(path.y - node.y) > node.ry + 3)) continue;
      const lip = cen
        ? cen.R + cen.bell * smooth(0, 14, -path.y)
        : 0.64 * Math.hypot(node.rx * facing.x, node.rz * facing.z);
      samples.push({ path, facing, score: Math.abs(radius - lip) });
    }
  }
  samples.sort((a, b) => a.score - b.score);
  if (cen) {
    // 洞口太矮或被钟乳石挡住时，在同一入口前的井底内侧立牌。
    const y = cen.bottom + 5.5, rim = cen.R + cen.bell * smooth(0, 14, -y);
    const center = new THREE.Vector3(cen.x, y, cen.z);
    const headings = samples.slice(0, 3).map(s => s.path);
    headings.push(pts[pts.length - 1]);
    const drop = pts.find(p => p.y < cen.bottom + 2);
    if (drop && Math.hypot(drop.x - cen.x, drop.z - cen.z) < rim - 5) {
      // 向下穿过井底的洞口不会经过井壁，沿下潜通道自身的方位找位置。
      const end = pts[pts.length - 1];
      const facing = new THREE.Vector3(cen.x - end.x, 0, cen.z - end.z).normalize();
      if (facing.lengthSq() < 0.01) facing.set(0, 0, 1);
      for (const inset of [0, 3, 6, -3]) {
        samples.push({ path: new THREE.Vector3(drop.x, y, drop.z).addScaledVector(facing, inset), facing });
      }
    }
    for (const path of headings) {
      const facing = new THREE.Vector3(cen.x - path.x, 0, cen.z - path.z).normalize();
      if (facing.lengthSq() < 0.01) facing.set(0, 0, 1);
      for (const inset of [3, 5, 8, 11]) {
        samples.push({ path: center.clone().addScaledVector(facing, inset - rim), facing });
      }
    }
  } else {
    // 从陡井进入的大厅，主绳可能高悬在厅顶。把牌面朝向来路，落在大厅内部的地面上。
    const end = pts[pts.length - 1];
    const facing = new THREE.Vector3(end.x - node.x, 0, end.z - node.z).normalize();
    if (facing.lengthSq() < 0.01) facing.set(0, 0, 1);
    for (const distance of [12, 7, 16, 2]) {
      const path = new THREE.Vector3(node.x, node.y, node.z).addScaledVector(facing, distance);
      samples.push({ path, facing });
    }
  }
  for (const { path, facing } of samples) {
    const side = new THREE.Vector3(-facing.z, 0, facing.x);
    for (const offset of [2.4, -2.4, 3.1, -3.1, 1.8, -1.8]) {
      const pos = path.clone().addScaledVector(side, offset);
      const floor = marchY(pos.x, pos.y, pos.z, -1, cen ? 14 : 23);
      if (floor == null) continue;
      pos.y = floor + 1.65;
      // 给牌面、网格误差和读牌位置留出空间。
      const edgeClear = [-1, 0, 1].every(x => [-1, 0, 1].every(y => {
        const p = pos.clone().addScaledVector(side, x * WARNING_SIGN_WIDTH / 2);
        p.y += y * WARNING_SIGN_HEIGHT / 2;
        return WF.field(p.x, p.y, p.z) > 0.6 && !Colliders.resolve(p, 0.14);
      }));
      if (!edgeClear) continue;
      const approach = path.clone().addScaledVector(facing, 4);
      approach.y = clamp(path.y, pos.y - 1, pos.y + 1.5);
      if ([0.25, 0.5, 0.75, 1].every(t => {
        const p = pos.clone().lerp(approach, t);
        return WF.field(p.x, p.y, p.z) > 0.5;
      })) return { pos, facing };
    }
  }
  return null;
}

function buildWarningSigns(world, group, supportMat) {
  const faceGeo = new THREE.PlaneGeometry(WARNING_SIGN_WIDTH, WARNING_SIGN_HEIGHT);
  const plateGeo = new THREE.BoxGeometry(WARNING_SIGN_WIDTH, WARNING_SIGN_HEIGHT, 0.06);
  const postGeo = new THREE.CylinderGeometry(0.045, 0.055, 2.17, 8);
  const signs = [];
  for (const node of world.nodes) {
    const copy = node.type === 'cenote' ? CENOTE_WARNINGS[node.id % CENOTE_WARNINGS.length]
      : node.type === 'hall' ? HALL_WARNINGS[node.name] : null;
    if (!copy) continue;
    const edges = node.adj.filter(e => world.linedEdges.has(e));
    edges.sort((a, b) => (a.len - b.len) + (node.cen ? 0 : world.exitDist[a.other(node.id)] - world.exitDist[b.other(node.id)]));
    for (const edge of edges) {
      const site = findWarningSignSite(node, edge);
      if (!site) continue;
      const { pos, facing } = site;
      const mat = patchMaterial(new THREE.MeshStandardMaterial({
        map: signTexture(copy, !!node.cen || node.tier === 3), color: 0xbfbfbf, roughness: 0.93,
      }), { caustic: false });
      ALL_PATCHED.push(mat);
      const board = new THREE.Mesh(plateGeo, supportMat);
      const face = new THREE.Mesh(faceGeo, mat);
      const post = new THREE.Mesh(postGeo, supportMat);
      board.add(face, post);
      face.position.z = 0.031;
      post.position.set(0, -1.15, -0.065);
      board.position.copy(pos);
      board.rotation.y = Math.atan2(facing.x, facing.z);
      group.add(board);
      signs.push({ pos, facing, text: `告示牌 · ${copy.join(' · ')}` });
      break;
    }
  }
  return signs;
}
