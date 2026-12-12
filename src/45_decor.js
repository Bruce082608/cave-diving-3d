// =====================================================================
//  场景装饰：钟乳石/石笋/石柱、落石、引导绳与箭头、天坑水面、光柱、
//  悬浮微粒、气泡、淤泥云、鱼、荧光棒、警示牌
// =====================================================================

// ---------- 碰撞体（胶囊/球）空间哈希 ----------
const Colliders = {
  list: [], cell: 6, map: new Map(),
  key(ix, iy, iz) { return ix + ',' + iy + ',' + iz; },
  add(ax, ay, az, bx, by, bz, r) {
    const c = { ax, ay, az, bx, by, bz, r };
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

// ---------- 钟乳石几何 ----------
function jitterGeo(geo, amt, freq, seed) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-4) continue;
    const n = WF.N3(x * freq + seed, y * freq * 1.7, z * freq);
    const k = 1 + n * amt;
    p.setXYZ(i, x * k, y, z * k);
  }
  geo.computeVertexNormals();
  return geo;
}
function stalactiteGeo(low) {
  const pts = [];
  const rings = low ? 6 : 12;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const r = Math.pow(1 - t, 1.5) * (1 + 0.1 * Math.sin(t * 19)) + 0.025 * (1 - t) + 0.012;
    pts.push(new THREE.Vector2(r, -t));
  }
  pts.push(new THREE.Vector2(0.0001, -1.01));
  pts.unshift(new THREE.Vector2(0.0001, 0.15), new THREE.Vector2(1.25, 0.05));
  return jitterGeo(new THREE.LatheGeometry(pts, low ? 6 : 10), 0.22, 3.1, 1.7);
}
function stalagmiteGeo(low) {
  const pts = [new THREE.Vector2(0.0001, -0.2), new THREE.Vector2(1.3, -0.15)];
  const rings = low ? 5 : 10;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const r = (1 - Math.pow(t, 2.2) * 0.7) * (1 + 0.08 * Math.sin(t * 13)) * (t > 0.85 ? Math.sqrt(Math.max(0, 1 - (t - 0.85) / 0.17)) : 1);
    pts.push(new THREE.Vector2(Math.max(0.0001, r * 0.9), t));
  }
  pts.push(new THREE.Vector2(0.0001, 1.02));
  return jitterGeo(new THREE.LatheGeometry(pts, low ? 6 : 10), 0.25, 2.3, 5.1);
}
function columnGeo(low) {
  const pts = [new THREE.Vector2(0.0001, -0.05)];
  const rings = low ? 8 : 16;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const flare = 1 + 1.4 * Math.pow(Math.max(0, 1 - t * 6), 2) + 1.2 * Math.pow(Math.max(0, t * 6 - 5), 2);
    pts.push(new THREE.Vector2((0.55 + 0.12 * Math.sin(t * 23) + 0.08 * Math.sin(t * 51)) * flare, t));
  }
  pts.push(new THREE.Vector2(0.0001, 1.05));
  return jitterGeo(new THREE.LatheGeometry(pts, low ? 8 : 12), 0.2, 1.8, 9.3);
}
function boulderGeo(low) {
  const g = new THREE.IcosahedronGeometry(1, low ? 1 : 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.28 * WF.N3(x * 1.3, y * 1.3, z * 1.3) + 0.1 * WF.N3(x * 3.7, y * 3.7, z * 3.7);
    p.setXYZ(i, x * k, y * k * 0.7, z * k);
  }
  g.computeVertexNormals();
  return g;
}

function buildDecor(world, rockMat, specMat, group) {
  const rnd = mulberry32(world.seed + 99);
  const R = (a, b) => a + (b - a) * rnd();
  const low = SETTINGS.quality === 'low';
  const geos = { tite: stalactiteGeo(low), mite: stalagmiteGeo(low), col: columnGeo(low), rock: boulderGeo(low) };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), tilt = new THREE.Quaternion();
  const s = new THREE.Vector3(), v = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0), xAxis = new THREE.Vector3(1, 0, 0);
  // 横跨多个洞室的实例批次无法有效剔除，改成按位置分批。
  const batches = new Map(), cellSize = 26;
  const collect = (lists) => {
    for (const [type, items] of Object.entries(lists)) for (const it of items) {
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
      if (it.tilt) q.multiply(tilt.setFromAxisAngle(xAxis, it.tilt));
      m4.compose(v.set(it.x, it.y, it.z), q, s.set(it.sx, it.sy, it.sz));
      im.setMatrixAt(i, m4);
      color.setRGB(it.c, it.c * 0.97, it.c * 0.9);
      im.setColorAt(i, color);
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.matrixAutoUpdate = false;
    im.castShadow = true; im.receiveShadow = true;
    group.add(im);
    total += list.length;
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
            L.col.push({ x, y: floor - 0.2, z, sx: rad, sy: gap + 0.35, sz: rad, rot: R(0, 6.3), c: R(0.85, 1) });
            Colliders.add(x, floor, z, x, ceil, z, rad * 0.75);
          } else {
            const len = Math.min(gap * 0.42, Math.pow(rnd(), 2.2) * 3.8 + 0.18);
            const rad = len * R(0.06, 0.14) + 0.025;
            L.tite.push({ x, y: ceil + 0.06, z, sx: rad, sy: len, sz: rad, rot: R(0, 6.3), c: R(0.8, 1), tilt: R(-0.08, 0.08) });
            if (rad > 0.09) Colliders.add(x, ceil, z, x, ceil - len * 0.8, z, rad * 0.7);
          }
        }
      }
      if (floor != null && rnd() < 0.55 * density) {
        WF.grad(x, floor + 0.25, z, _g3);
        if (_g3[1] > 0.6) {
          const len = Math.min(gap * 0.35, Math.pow(rnd(), 1.6) * 2.4 + 0.15);
          const rad = len * R(0.16, 0.3) + 0.04;
          L.mite.push({ x, y: floor - 0.05, z, sx: rad, sy: len, sz: rad, rot: R(0, 6.3), c: R(0.78, 0.98) });
          if (rad > 0.12) Colliders.add(x, floor, z, x, floor + len * 0.85, z, rad * 0.7);
        }
      }
    }
    return L;
  };
  const merge = (A, B) => { for (const k in B) A[k].push(...B[k]); return A; };
  for (const n of world.nodes) {
    if (n.type === 'cenote') continue;
    const cnt = n.type === 'hall' ? 520 : n.type === 'chamber' ? 170 : n.type === 'abyss' ? 120 : n.type === 'grotto' ? 150 : 26;
    const L = decorate(n.x, n.y, n.z, n.rx * 0.95, n.rz * 0.95, n.ry, cnt, 1);
    // 落石堆
    const nr = n.type === 'hall' ? 45 : n.type === 'chamber' ? 14 : n.type === 'grotto' ? 1 : 3;
    for (let k = 0; k < nr; k++) {
      const a = rnd() * 6.283, rr = Math.sqrt(rnd()) * 0.8;
      const x = n.x + Math.cos(a) * n.rx * rr, z = n.z + Math.sin(a) * n.rz * rr;
      const fl = marchY(x, n.y, z, -1, 25);
      if (fl == null) continue;
      const sz = Math.pow(rnd(), 1.8) * 2.6 + 0.35;
      L.rock.push({ x, y: fl + sz * 0.25, z, sx: sz * R(0.8, 1.3), sy: sz, sz: sz * R(0.8, 1.3), rot: R(0, 6.3), c: R(0.7, 0.95), tilt: R(-0.3, 0.3) });
      Colliders.add(x, fl + sz * 0.25, z, x, fl + sz * 0.25, z, sz * 0.75);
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
      merge(sideL, decorate(pk.x, pk.y, pk.z, pk.rx * 0.85, pk.rz * 0.85, pk.ry, 18, 0.9));
    }
  }
  collect(sideL);
  for (const { type, items } of batches.values()) makeInst(geos[type], type === 'rock' ? rockMat : specMat, items);
  return total;
}

// ---------- 引导绳渲染 ----------
const LINE_VS = 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const LINE_FS = `
varying vec3 vW; uniform vec3 uColor;
void main(){
  vec3 lv = vW - uLPos; float ld = length(lv) + 1e-3;
  float sp = smoothstep(uLCone.x - 0.03, uLCone.y, dot(lv / ld, uLDir));
  vec3 lit = uColor * (uLCol * (sp * 0.9 + 0.015) / (ld * ld + 0.5) + uDayCol * cdDay(vW) * 0.4 + 0.002 + cdFloodL(vec3(0.0, 1.0, 0.0), vW) * 0.8);
  for (int i = 0; i < 4; i++) { vec4 g = uGlow[i]; if (g.w > 0.0) { float d = length(g.xyz - vW); lit += uColor * uGlowCol * g.w / (d * d + 0.5) * 0.3; } }
  gl_FragColor = vec4(cdWater(lit, vW), 1.0);
}`;
function lineMaterial(col) {
  return waterShader({ vertexShader: LINE_VS, fragmentShader: LINE_FS, uniforms: { uColor: { value: new THREE.Color(col) } } });
}
function polylinesToSegments(lines) {
  const arr = [];
  for (const l of lines) for (let i = 0; i < l.pts.length - 1; i++) { const a = l.pts[i], b = l.pts[i + 1]; arr.push(a.x, a.y, a.z, b.x, b.y, b.z); }
  return new Float32Array(arr);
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
  nearest(p, maxD, out) {
    const cs = this.cell;
    const arr = this.map.get(Math.floor(p.x / cs) + ',' + Math.floor(p.y / cs) + ',' + Math.floor(p.z / cs));
    if (!arr) return null;
    let best = null, bd = maxD;
    for (const idx of arr) {
      const s = this.segs[idx];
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
function buildSurfaces(world, group) {
  const mat = waterShader({
    side: THREE.DoubleSide, transparent: true,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      varying vec3 vW;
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
          vec3 wallC = vec3(0.07, 0.075, 0.06) * (0.4 + 1.2 * cdOpen(vW + vec3(0.0, 2.0, 0.0), CD_SUN));
          vec3 refl = mix(wallC, cdSky(R), op);
          float sv = cdOpen(vW, CD_SUN);
          vec3 body = vec3(0.01, 0.06, 0.07) + vec3(0.03, 0.2, 0.2) * sv * (0.5 + 1.4 * cdCaustic(vW.xz * 0.8, t));
          float a = F + (1.0 - F) * 0.42;
          vec3 col = (refl * F + body * (1.0 - F) * 0.42) / a;
          // 太阳在水面上的碎光：用更细的波纹法线，避免一整块光斑
          vec3 nG = normalize(nU + vec3(sin(p.x * 13.0 + p.y * 4.0 + t * 3.1) + sin(p.x * 23.0 - t * 4.3), 0.0, cos(p.y * 11.0 - p.x * 3.0 - t * 2.6) + cos(p.y * 19.0 + t * 3.7)) * 0.035);
          col += vec3(1.0, 0.95, 0.85) * pow(max(dot(reflect(rd, nG), CD_SUN), 0.0), 1200.0) * 8.0 * sv / a;
          gl_FragColor = vec4(cdWater(col, vW), a);
          return;
        }
        vec3 n = normalize(vec3(g.x, -1.0, g.y));
        vec3 T = refract(rd, n, 1.333);
        vec3 col;
        if (dot(T, T) > 0.0) {
          float cosI = clamp(dot(rd, -n), 0.0, 1.0);
          float elev = clamp(T.y, 0.0, 1.0);
          vec3 sky = mix(vec3(0.85, 0.92, 0.95) * 2.4, vec3(0.45, 0.68, 1.0) * 3.4, smoothstep(0.1, 0.9, elev));
          float ang = atan(T.z, T.x);
          float cl = 0.36 + 0.1 * sin(ang * 7.0 + 1.3) + 0.06 * sin(ang * 23.0 + 0.4) + 0.03 * sin(ang * 61.0);
          float canopy = smoothstep(cl + 0.06, cl - 0.06, elev);
          sky = mix(sky, vec3(0.025, 0.05, 0.025), canopy * 0.92);
          vec3 sunD = normalize(vec3(0.35, 0.88, 0.3));
          float sd = max(dot(T, sunD), 0.0);
          sky += vec3(1.0, 0.95, 0.85) * (pow(sd, 400.0) * 40.0 + pow(sd, 18.0) * 1.2) * (1.0 - canopy);
          float F = mix(0.02, 1.0, pow(1.0 - cosI, 5.0));
          float edge = smoothstep(0.0, 0.12, elev);
          col = mix(vec3(0.02, 0.07, 0.08), sky, (1.0 - F) * edge);
        } else {
          col = vec3(0.012, 0.045, 0.055) * (0.8 + 0.4 * g.x * 5.0);
        }
        gl_FragColor = vec4(cdWater(col, vW), 1.0);
      }`,
  });
  for (const c of world.cenotes) {
    const geo = new THREE.CircleGeometry(c.R + c.bell + 8, 72);
    geo.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(c.x, 0, c.z);
    group.add(m);
  }
}

// ---------- 光柱 ----------
function buildGodRays(world, group) {
  const mat = waterShader({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'attribute float aSeed; varying vec2 vUv; varying vec3 vW; varying float vSeed; void main(){ vUv = uv; vSeed = aSeed; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      varying vec2 vUv; varying vec3 vW; varying float vSeed;
      void main(){
        float u = clamp(vUv.x, 0.0, 1.0);
        float v = clamp(vUv.y, 0.0, 1.0);
        float s = sin(3.14159265 * u);
        float edge = s * s;
        float fall = v > 0.0 ? pow(v, 1.6) : 0.0;
        float fl = 0.55 + 0.45 * sin(uTime * (0.6 + vSeed * 0.5) + vSeed * 17.0) * sin(uTime * 0.37 + vSeed * 5.0);
        float d = length(vW - cameraPosition);
        vec3 col = vec3(0.6, 0.95, 1.0) * edge * fall * fl * 0.055 * smoothstep(0.5, 4.0, d);
        col *= exp(-uAbsorb * d) * (cameraPosition.y > 0.0 ? 0.35 : 1.0);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const rnd = mulberry32(world.seed + 7);
  const sun = new THREE.Vector3(0.35, 0.88, 0.3).normalize();
  for (const c of world.cenotes) {
    const geos = [];
    for (let i = 0; i < 14; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * c.R * 0.85;
      const len = (-c.bottom + 6) / sun.y;
      const w = 1 + rnd() * 3.5;
      const g = new THREE.PlaneGeometry(w, len, 1, 1);
      g.translate(0, -len / 2, 0);
      const seed = rnd();
      g.setAttribute('aSeed', new THREE.Float32BufferAttribute([seed, seed, seed, seed], 1));
      const g2 = g.clone(); g2.rotateY(Math.PI / 2);
      const m = new THREE.Matrix4();
      const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), sun);
      m.compose(new THREE.Vector3(c.x + Math.cos(a) * r, -0.2, c.z + Math.sin(a) * r), tilt.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 3)), new THREE.Vector3(1, 1, 1));
      g.applyMatrix4(m); g2.applyMatrix4(m);
      geos.push(g, g2);
    }
    const merged = mergeGeos(geos);
    const mesh = new THREE.Mesh(merged, mat);
    mesh.renderOrder = 5;
    group.add(mesh);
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
      attribute float aSeed; uniform vec3 uDrift; uniform float uSilt; uniform float uPx; uniform float uTurb; uniform float uAbyssDark;
      uniform vec3 uLPos; uniform vec3 uLDir; uniform vec2 uLCone; uniform vec3 uLCol; uniform vec4 uCen[6]; uniform vec3 uDayCol; uniform float uTime;
      varying vec3 vCol; varying float vA;
      float dayV(vec3 p){ float d = 0.0; for (int i = 0; i < 6; i++) { vec4 c = uCen[i]; if (c.z <= 0.0) continue; float o = max(length(p.xz - c.xy) - c.z, 0.0); d = max(d, exp(-o * 0.13) * exp(min(p.y, 0.0) * 0.028)); } return d; }
      void main(){
        vec3 p = mod(position * 0.6 + uDrift + vec3(sin(uTime * 0.3 + aSeed * 40.0), cos(uTime * 0.23 + aSeed * 31.0), sin(uTime * 0.27 + aSeed * 13.0)) * 0.15 - cameraPosition + 9.0, 18.0) - 9.0 + cameraPosition;
        vec3 lv = p - uLPos; float ld = length(lv) + 1e-3;
        float sp = smoothstep(uLCone.x - 0.01, uLCone.y, dot(lv / ld, uLDir));
        // 光束里的微粒最亮；灯头附近一圈也会被照到（不在光锥里也能看到闪烁的悬浮物）
        float beam = sp * mix(0.036, 0.048, uAbyssDark) / (ld * ld + 0.3);
        vec3 lit = uLCol * (beam + 0.0035 / (ld * ld + 0.15)) + uDayCol * dayV(p) * 0.07;
        float d = length(p - cameraPosition);
        vA = smoothstep(0.15, 0.5, d) * (1.0 - smoothstep(6.5, 9.0, d)) * (aSeed < 0.7 + uSilt * 0.3 ? 1.0 : 0.0) * step(p.y, -0.05);
        vCol = lit * exp(-vec3(0.2, 0.055, 0.042) * d * 2.0 - uTurb * (d + ld)) * (0.6 + aSeed);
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
          vec3 L = uLCol * (sp + 0.04) / (ld * ld + 0.4) * 0.05 + uDayCol * cdDay(vW) * 0.9 + 0.01;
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
    this.mat = waterShader({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uPx: { value: 1 }, uTanHalf: { value: 0.75 } },
      // 面向相机的实例化公告板 + 逐像素打光：硬件按三角形裁剪，杜绝 GL_POINTS 出屏整团闪灭
      vertexShader: `
        attribute vec3 aCenter; attribute float aSize; attribute float aAlpha; attribute float aSeed; attribute vec2 aRB;
        uniform vec4 uCen[6]; uniform vec3 uDayCol; uniform vec4 uGlow[4]; uniform vec3 uGlowCol;
        varying vec2 vUv; varying vec3 vW; varying vec3 vAmb; varying float vDay; varying float vA; varying float vSeed; varying float vBoil;
        float dayV(vec3 p){ float d = 0.0; for (int i = 0; i < 6; i++) { vec4 c = uCen[i]; if (c.z <= 0.0) continue; float o = max(length(p.xz - c.xy) - c.z, 0.0); d = max(d, exp(-o * 0.13) * exp(min(p.y, 0.0) * 0.028)); } return d; }
        void main(){
          vUv = position.xy;
          vec4 mvCenter = viewMatrix * vec4(aCenter, 1.0);
          float depth = -mvCenter.z;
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
          float dv = dayV(aCenter);
          vDay = dv;
          vec3 amb = uDayCol * dv * 0.55 + 0.003;
          for (int i = 0; i < 4; i++) { vec4 g = uGlow[i]; if (g.w > 0.0) { float gd = length(g.xyz - aCenter); amb += uGlowCol * g.w / (gd * gd + 1.0) * 0.28; } }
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
        varying vec2 vUv; varying vec3 vW; varying vec3 vAmb; varying float vDay; varying float vA; varying float vSeed; varying float vBoil;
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
          // 直接使用插值后的精确世界坐标，分别计算手电直射光与环境日光/水体雾散射
          vec3 P = vW;
          vec3 lv = P - uLPos; float ld = length(lv) + 1e-3;
          float cs = dot(lv / ld, uLDir);
          float sp = smoothstep(uLCone.x - 0.05, uLCone.y, cs);
          float halo = smoothstep(uLCone.x - 0.35, uLCone.x - 0.02, cs);
          float dc = length(P - cameraPosition);
          vec3 flashLit = uLCol * (sp * 0.15 / (ld * ld + 0.8) * exp(-uTurb * ld * 0.55) + halo * 0.014 / (ld + 0.6) * exp(-uTurb * ld * 0.45) + 0.0018 / (ld * ld + 0.25));
          vec3 flashCol = flashLit * CD_SILT_TINT * exp(-vec3(0.2, 0.055, 0.042) * (dc + ld) * 0.75 - uTurb * dc * 0.35);
          // 环境日光只受视线距离吸收，不受手电距离 ld 或自身浑浊度把泥团压成纯黑
          vec3 ambCol = vAmb * mix(vec3(0.76, 0.84, 0.82), CD_SILT_TINT, 0.45) * exp(-uAbsorb * dc * 0.7);
          vec3 col = flashCol + ambCol;
          // 与水体环境雾融合，保证透光水域中的泥云呈浑浊青褐色而非纯黑墨团
          float day = mix(cdDay(cameraPosition), vDay, 0.65);
          vec3 fogC = uDayCol * day * vec3(0.08, 0.14, 0.16);
          float f = 1.0 - exp(-dc * max(uFogDen, 0.03));
          col = mix(col, max(col, fogC), f * 0.85);
          col = max(col, fogC * 0.55);
          gl_FragColor = vec4(col, a * 0.34);
        }`,
    });
    this.points = new THREE.Mesh(g, this.mat);
    this.points.frustumCulled = false; this.points.renderOrder = 10;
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
        attribute float aSeed;
        uniform sampler2D uGTex; uniform vec3 uGO; uniform float uPx; uniform vec3 uGDrift;
        uniform float uTime; uniform float uTurb; uniform vec3 uAbsorb;
        uniform vec3 uLPos; uniform vec3 uLDir; uniform vec2 uLCone; uniform vec3 uLCol; uniform vec4 uCen[6]; uniform vec3 uDayCol;
        uniform vec4 uGlow[4]; uniform vec3 uGlowCol;
        varying vec3 vCol; varying float vA;
        const float GN = ${SILT_GN.toFixed(1)};
        const float GC = ${SILT_GC.toFixed(3)};
        float dayV(vec3 p){ float d = 0.0; for (int i = 0; i < 6; i++) { vec4 c = uCen[i]; if (c.z <= 0.0) continue; float o = max(length(p.xz - c.xy) - c.z, 0.0); d = max(d, exp(-o * 0.13) * exp(min(p.y, 0.0) * 0.028)); } return d; }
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
          vec3 lit = uLCol * (sp * 0.05 / (ld * ld + 0.35) + halo * 0.0035 / (ld + 0.5) + 0.0022 / (ld * ld + 0.2)) + uDayCol * dayV(p) * 0.05;
          for (int i = 0; i < 4; i++) { vec4 gl = uGlow[i]; if (gl.w > 0.0) { float gd = length(gl.xyz - p); lit += uGlowCol * gl.w / (gd * gd + 0.6) * 0.05; } }
          vCol = lit * mix(vec3(1.0), vec3(0.95, 0.74, 0.5), 0.55) * exp(-uAbsorb * (d + ld) * 0.8 - uTurb * (d + ld) * 0.55) * (0.5 + s2 * 0.9);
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
        life: 0, ttl: o && o.ttl ? o.ttl * (0.75 + Math.random() * 0.5) : 50 + Math.random() * 60,
        turb: o && o.turb != null ? o.turb : 0.6, vw: o && o.vw != null ? o.vw : 1,
        rot: Math.random() * 6.2832, spin: (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.6), boil: Math.random() * 20,
        nx: 0, ny: 1, nz: 0, nT: 0,
        seed: Math.random(), _d2: 0, _a: 0 });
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
    let fp = null, ff = null, fv = null, spd = 0, vdx = 0, vdy = 0, vdz = 0, kick = 0, jet = 0, tight = 0;
    let finX = 0, finY = 0, finZ = 0, jX = 0, jY = 0, jZ = 0;
    if (fl) {
      fp = fl.p; ff = fl.f; fv = fl.v; kick = fl.kick || 0; jet = fl.dpv || 0; tight = fl.tight || 0;
      spd = fv.length();
      if (spd > 1e-3) { vdx = fv.x / spd; vdy = fv.y / spd; vdz = fv.z / spd; }
      finX = fp.x - ff.x * 1.3; finY = fp.y - ff.y * 1.3 - 0.5; finZ = fp.z - ff.z * 1.3;   // 脚蹼
      jX = fp.x + ff.x * 0.6; jY = fp.y + ff.y * 0.6 - 0.1; jZ = fp.z + ff.z * 0.6;           // 推进器桨叶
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
      if (fp) {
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
      const interval = MOBILE_RENDER ? 1 / 15 : SETTINGS.quality === 'high' ? 0 : 1 / 30;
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

// ---------- 鱼 ----------
function fishGeo() {
  const body = new THREE.SphereGeometry(1, 10, 6);
  body.scale(0.5, 0.18, 0.08);
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([-0.45, 0, 0, -0.75, 0.14, 0, -0.75, -0.14, 0, -0.45, 0, 0, -0.75, -0.14, 0, -0.75, 0.14, 0], 3));
  tail.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1], 3));
  tail.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2));
  const b2 = body.toNonIndexed();
  return mergeGeos([b2, tail]);
}
class Fish {
  constructor(world) {
    this.f = [];
    const rnd = mulberry32(world.seed + 31);
    for (const c of world.cenotes) {
      const n = 26;
      for (let i = 0; i < n; i++) this.f.push({ home: new THREE.Vector3(c.x, -6, c.z), rad: c.R * 0.7, a: rnd() * 6.28, h: -3 - rnd() * 9, sp: 0.25 + rnd() * 0.2, r: c.R * (0.3 + rnd() * 0.5),
        p: new THREE.Vector3(c.x, -6, c.z), v: new THREE.Vector3(), cave: false, size: 0.07 + rnd() * 0.05, ph: rnd() * 6.28, c: 0.9 });
    }
    for (const n of world.nodes) {
      if (n.type === 'chamber' && rnd() < 0.5) {
        for (let i = 0; i < 3; i++) this.f.push({ home: new THREE.Vector3(n.x, n.y - n.ry * 0.3, n.z), rad: n.rx * 0.5, a: rnd() * 6.28, h: n.y - n.ry * 0.4 + rnd() * 2, sp: 0.08 + rnd() * 0.06,
          r: n.rx * (0.2 + rnd() * 0.4), p: new THREE.Vector3(n.x, n.y, n.z), v: new THREE.Vector3(), cave: true, size: 0.05 + rnd() * 0.03, ph: rnd() * 6.28, c: 1.4 });
      }
    }
    // 预留几条“路过”的小鱼：潜水中偶尔从前方横穿光束，然后离开
    this.visitors = [];
    for (let i = 0; i < 8; i++) { const f = { visitor: true, on: false, p: new THREE.Vector3(0, -500, 0), v: new THREE.Vector3(), q: new THREE.Quaternion(), size: 0.07, ph: rnd() * 6.28, k: 0, t: 0, ttl: 0 }; this.f.push(f); this.visitors.push(f); }
    this.nextVisit = 25 + rnd() * 25;
    this.mat = waterShader({
      vertexShader: `attribute float aPh; varying vec3 vW; varying vec3 vN; uniform float uTime;
        void main(){ vec3 p = position; p.z += sin(uTime * 9.0 + aPh + p.x * 5.0) * 0.08 * smoothstep(0.3, -0.7, p.x);
          vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 vW; varying vec3 vN;
        void main(){ vec3 n = normalize(vN); vec3 v = normalize(cameraPosition - vW);
          vec3 lv = vW - uLPos; float ld = length(lv) + 1e-3; float sp = smoothstep(uLCone.x - 0.03, uLCone.y, dot(lv / ld, uLDir));
          float lam = max(dot(n, -lv / ld), 0.0) * 0.7 + 0.3;
          vec3 L = uLCol * (sp + 0.02) / (ld * ld + 0.5) * lam * 0.5 + uDayCol * cdDay(vW) * (0.4 + 0.6 * max(n.y, 0.0)) + cdFloodL(n, vW);
          float spec = pow(max(dot(reflect(lv / ld, n), v), 0.0), 30.0) * sp;
          vec3 col = vec3(0.75, 0.78, 0.8) * L + uLCol * spec / (ld * ld + 0.5) * 0.5;
          gl_FragColor = vec4(cdWater(col, vW), 1.0); }`,
    });
    const g = fishGeo();
    g.setAttribute('aPh', new THREE.InstancedBufferAttribute(new Float32Array(this.f.map(f => f.ph)), 1));
    this.mesh = new THREE.InstancedMesh(g, this.mat, this.f.length);
    this.mesh.frustumCulled = false;
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.tmp = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
    this.look = new THREE.Matrix4();
    // 远处（未更新）的鱼先放在各自的位置上，否则默认的单位矩阵会把它们都堆在原点（第一个天坑的水面中央）
    this.f.forEach((f, i) => this.mesh.setMatrixAt(i, this.m4.compose(f.p, this.q, this.s.setScalar(f.visitor ? 0 : f.size))));
  }
  updateVisitors(dt, player, fwd) {
    this.nextVisit -= dt;
    if (this.nextVisit <= 0) {
      this.nextVisit = 35 + Math.random() * 55;
      const side = this.tmp.set(-fwd.z, 0, fwd.x).normalize().clone(), sgn = Math.random() < 0.5 ? -1 : 1;
      const fh = fwd.clone().setY(0); if (fh.lengthSq() < 1e-4) fh.set(1, 0, 0); fh.normalize();
      // 随机找一条从视线前方 2~5 m 处穿过的路线（横穿光束、迎面游来或从身旁超过），整条路线都要在水里
      const ok = (S, E) => { for (let i = 0; i <= 10; i++) { const t = i / 10; if (WF.field(S.x + (E.x - S.x) * t, S.y + (E.y - S.y) * t, S.z + (E.z - S.z) * t) < 0.4) return false; } return true; };
      let S = null, E = null;
      for (let i = 0; i < 16 && !S; i++) {
        const M = player.clone().addScaledVector(fh, 2 + Math.random() * 2.5).addScaledVector(side, (Math.random() - 0.5) * 1.2);
        M.y += (Math.random() - 0.5) * 0.8;
        if (WF.field(M.x, M.y, M.z) < 0.7) continue;
        const ang = i % 3 === 2 ? (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.5 : sgn * (Math.PI / 2 + (Math.random() - 0.5) * 1.2);
        const dir = fh.clone().multiplyScalar(Math.cos(ang)).addScaledVector(side, Math.sin(ang));
        dir.y = (Math.random() - 0.5) * 0.25; dir.normalize();
        for (const L of [6, 4, 2.6]) {
          const a = M.clone().addScaledVector(dir, -L), b = M.clone().addScaledVector(dir, L);
          if (ok(a, b)) { S = a; E = b; break; }
        }
      }
      if (player.y < -2 && S) {
        const n = 1 + ((Math.random() * 4) | 0); let k = 0;
        for (const f of this.visitors) {
          if (f.on || k >= n) continue; k++;
          f.on = true; f.t = 0; f.k = 0; f.size = 0.075 + Math.random() * 0.06; f.sp = 0.55 + Math.random() * 0.35;
          f.p.copy(S).add(new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.9));
          f.goal = E.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 1.2));
          f.ttl = S.distanceTo(E) / f.sp + 2; f.v.copy(f.goal).sub(f.p).setLength(f.sp);
        }
      } else this.nextVisit = 6;   // 这里太窄，过一会儿再试
    }
    for (const f of this.visitors) {
      if (!f.on) continue;
      f.t += dt;
      const want = this.tmp.copy(f.goal).sub(f.p); const dist = want.length();
      want.setLength(f.sp); want.y += Math.sin(f.t * 2.3 + f.ph) * 0.12; want.x += Math.sin(f.t * 1.7 + f.ph * 2) * 0.1;
      const dp = f.p.distanceTo(player);
      if (dp < 1.6) want.add(f.p.clone().sub(player).setLength((1.6 - dp) * 2.2));
      f.v.lerp(want, 1 - Math.exp(-dt * 2));
      f.p.addScaledVector(f.v, dt);
      if (WF.field(f.p.x, f.p.y, f.p.z) < 0.4) { WF.grad(f.p.x, f.p.y, f.p.z, _g3); f.p.x += _g3[0] * 0.15; f.p.y += _g3[1] * 0.15; f.p.z += _g3[2] * 0.15; }
      f.k = Math.min(1, f.t / 0.8, (f.ttl - f.t) / 0.8);
      if (dist < 0.4 && f.ttl - f.t > 0.8) f.ttl = f.t + 0.8;   // 到终点后淡出，不要一下子消失
      if (f.t >= f.ttl) { f.on = false; f.k = 0; }
      if (f.v.lengthSq() > 1e-5) {
        this.look.lookAt(this.tmp.set(0, 0, 0), f.v, this.up);
        f.q.setFromRotationMatrix(this.look).multiply(new THREE.Quaternion().setFromAxisAngle(this.up, Math.PI / 2));
      }
    }
  }
  update(dt, player, fwd) {
    const t = performance.now() / 1000;
    if (fwd) this.updateVisitors(dt, player, fwd);
    else for (const f of this.visitors) { f.on = false; f.k = 0; }
    this.f.forEach((f, i) => {
      if (f.visitor) { this.m4.compose(f.p, f.q, this.s.setScalar(f.on ? f.size * Math.max(f.k, 0) : 0)); this.mesh.setMatrixAt(i, this.m4); return; }
      if (f.p.distanceToSquared(player) > 90 * 90) return;
      f.a += f.sp * dt / Math.max(2, f.r) * 2;
      const tx = f.home.x + Math.cos(f.a) * f.r, tz = f.home.z + Math.sin(f.a) * f.r;
      const ty = f.h + Math.sin(f.a * 3 + f.ph) * 0.8;
      this.tmp.set(tx - f.p.x, ty - f.p.y, tz - f.p.z);
      const d = f.p.distanceTo(player);
      if (d < 4) { const away = f.p.clone().sub(player).normalize().multiplyScalar((4 - d) * 2.5); this.tmp.add(away); }
      f.v.lerp(this.tmp.clampLength(0, f.cave ? 0.4 : 1.6), 1 - Math.exp(-dt * 1.5));
      f.p.addScaledVector(f.v, dt);
      if (WF.field(f.p.x, f.p.y, f.p.z) < 0.4) { WF.grad(f.p.x, f.p.y, f.p.z, _g3); f.p.x += _g3[0] * 0.2; f.p.y += _g3[1] * 0.2; f.p.z += _g3[2] * 0.2; }
      if (f.p.y > -0.5) f.p.y = -0.5;
      if (f.v.lengthSq() > 1e-5) {
        this.look.lookAt(this.tmp.set(0, 0, 0), f.v, this.up);
        this.q.setFromRotationMatrix(this.look);
        this.q.multiply(new THREE.Quaternion().setFromAxisAngle(this.up, Math.PI / 2));
      }
      this.m4.compose(f.p, this.q, this.s.setScalar(f.size * (f.cave ? 1 : 1)));
      this.mesh.setMatrixAt(i, this.m4);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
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
  const postGeo = new THREE.CylinderGeometry(0.045, 0.055, 1.67, 8);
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
      post.position.set(0, -0.9, -0.065);
      board.position.copy(pos);
      board.rotation.y = Math.atan2(facing.x, facing.z);
      group.add(board);
      signs.push({ pos, facing, text: `告示牌 · ${copy.join(' · ')}` });
      break;
    }
  }
  return signs;
}
