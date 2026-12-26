// =====================================================================
//  帕劳 · 距离场、网格、植被散布、天光体积
//  自包含：主线程用来碰撞和寻路，整段文本再放进 Worker 生成网格。base 是 WORLD_CODE() 的实例，
//  借用它的噪声和洞穴图元。约定与洞穴相同：field > 0 是水或空气，< 0 是岩石和沙。
//  大地形来自烘焙好的高度图（ocean/tools/bake_terrain.py），洞穴是图元，两者取平滑并集。
// =====================================================================
function SEA_CODE(base) {
  'use strict';
  const N = 1280, HALF = 1280, NN = N * N, C = 24;
  const N3 = base.N3;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  let T = null, M = null, species = [];

  function load(heights, masks) { T = heights; M = masks; }
  function setup(prims, seed, bounds) { base.setup(prims, seed, bounds); }

  // ---------- 高度图：三次 B 样条，顺带给出坡度 ----------
  let gH = 0, gX = 0, gZ = 0;
  function ground(x, z) {
    let u = (x + HALF) * .5, v = (z + HALF) * .5;
    u = u < 1 ? 1 : u > N - 3 ? N - 3 : u; v = v < 1 ? 1 : v > N - 3 ? N - 3 : v;
    const i = u | 0, j = v | 0, f = u - i, g = v - j, f2 = f * f, f3 = f2 * f, g2 = g * g, g3 = g2 * g;
    const a0 = (1 - 3 * f + 3 * f2 - f3) / 6, a1 = (4 - 6 * f2 + 3 * f3) / 6, a2 = (1 + 3 * f + 3 * f2 - 3 * f3) / 6, a3 = f3 / 6;
    const d0 = -(1 - 2 * f + f2) * .5, d1 = 1.5 * f2 - 2 * f, d2 = -1.5 * f2 + f + .5, d3 = .5 * f2;
    let k = (j - 1) * N + i - 1, h = 0, hx = 0, hz = 0;
    let t0 = T[k], t1 = T[k + 1], t2 = T[k + 2], t3 = T[k + 3], p = a0 * t0 + a1 * t1 + a2 * t2 + a3 * t3, q = d0 * t0 + d1 * t1 + d2 * t2 + d3 * t3;
    let b = (1 - 3 * g + 3 * g2 - g3) / 6, e = -(1 - 2 * g + g2) * .5;
    h += b * p; hx += b * q; hz += e * p;
    k += N; t0 = T[k]; t1 = T[k + 1]; t2 = T[k + 2]; t3 = T[k + 3]; p = a0 * t0 + a1 * t1 + a2 * t2 + a3 * t3; q = d0 * t0 + d1 * t1 + d2 * t2 + d3 * t3;
    b = (4 - 6 * g2 + 3 * g3) / 6; e = 1.5 * g2 - 2 * g;
    h += b * p; hx += b * q; hz += e * p;
    k += N; t0 = T[k]; t1 = T[k + 1]; t2 = T[k + 2]; t3 = T[k + 3]; p = a0 * t0 + a1 * t1 + a2 * t2 + a3 * t3; q = d0 * t0 + d1 * t1 + d2 * t2 + d3 * t3;
    b = (1 + 3 * g + 3 * g2 - 3 * g3) / 6; e = -1.5 * g2 + g + .5;
    h += b * p; hx += b * q; hz += e * p;
    k += N; t0 = T[k]; t1 = T[k + 1]; t2 = T[k + 2]; t3 = T[k + 3]; p = a0 * t0 + a1 * t1 + a2 * t2 + a3 * t3; q = d0 * t0 + d1 * t1 + d2 * t2 + d3 * t3;
    b = g3 / 6; e = .5 * g2;
    h += b * p; hx += b * q; hz += e * p;
    gH = h * .01; gX = hx * .005; gZ = hz * .005;
  }
  function height(x, z) { ground(x, z); return gH; }
  // 双线性，只用来粗略试探
  function heightFast(x, z) {
    let u = (x + HALF) * .5, v = (z + HALF) * .5;
    u = u < 0 ? 0 : u > N - 1.001 ? N - 1.001 : u; v = v < 0 ? 0 : v > N - 1.001 ? N - 1.001 : v;
    const i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * N + i;
    return ((T[k] * (1 - f) + T[k + 1] * f) * (1 - g) + (T[k + N] * (1 - f) + T[k + N + 1] * f) * g) * .01;
  }
  // 遮罩 0..1：岩、珊瑚（陆上为植被）、海草（陆上为沙滩）、沙纹
  let mR = 0, mC = 0, mG = 0, mS = 0;
  function masks(x, z) {
    let u = (x + HALF) * .5, v = (z + HALF) * .5;
    u = u < 0 ? 0 : u > N - 1.001 ? N - 1.001 : u; v = v < 0 ? 0 : v > N - 1.001 ? N - 1.001 : v;
    const i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * N + i;
    const a = (1 - f) * (1 - g) / 255, b = f * (1 - g) / 255, c = (1 - f) * g / 255, d = f * g / 255;
    mR = M[k] * a + M[k + 1] * b + M[k + N] * c + M[k + N + 1] * d;
    let o = k + NN; mC = M[o] * a + M[o + 1] * b + M[o + N] * c + M[o + N + 1] * d;
    o += NN; mG = M[o] * a + M[o + 1] * b + M[o + N] * c + M[o + N + 1] * d;
    o += NN; mS = M[o] * a + M[o + 1] * b + M[o + N] * c + M[o + N + 1] * d;
  }

  // ---------- 岩面起伏 ----------
  // 各级振幅乘频率之和小于 1，起伏不会凭空长出悬在水里的石块。
  function rough(x, y, z, rock, coral, steep) {
    let n = .05 * N3(x * .19, 3.7, z * .19);
    if (rock > .03) {
      const wx = x + 3 * N3(x * .031, y * .045, z * .031), wz = z + 3 * N3(x * .031 + 17.3, y * .045, z * .031 - 9.1);
      const bed = Math.sin(y * 1.22 + 2.4 * N3(x * .019, 5.1, z * .019));
      n += rock * (1.3 * N3(wx * .083, y * .115, wz * .083) + .56 * N3(wx * .2, y * .27, wz * .2) + .22 * N3(x * .52, y * .62, z * .52)
        + steep * .34 * bed * bed * bed);
    }
    // 珊瑚生长出来的疙瘩
    if (coral > .05 && y < 0) n += coral * (.2 * N3(x * .8 + 5, y * .8, z * .8) + .085 * N3(x * 1.9, y * 1.9, z * 1.9 + 7));
    // 潮线处被海水啃出的凹槽，石峰因此像蘑菇
    if (steep > .2 && y > -2.6 && y < 3.6) n += steep * rock * 1.9 * Math.exp(-((y - .25) * (y - .25)) / 1.15);
    return n;
  }
  function smax(a, b, k) { const h = k - Math.abs(a - b); return (a > b ? a : b) + (h > 0 ? h * h / k * .25 : 0); }

  // 洞穴：图元形体 + 与洞径相称的起伏，中心线始终留得出人
  function cave(x, y, z) {
    const b = base.baseField(x, y, z), c = base.core();
    if (b < -3.6 || b > 3.6) return b > c ? b : c;
    return caveSkin(x, y, z, b, c, base.domR());
  }
  function caveSkin(x, y, z, b, c, r) {
    const amp = clamp((r - .9) / 3, .15, 1);
    const wx = x + 3 * N3(x * .031, y * .045, z * .031), wz = z + 3 * N3(x * .031 + 17.3, y * .045, z * .031 - 9.1);
    const bed = Math.sin(y * 1.35 + 2.2 * N3(x * .02, 5.1, z * .02));
    let n = 1.12 * N3(wx * .085, y * .13, wz * .085) + .46 * N3(wx * .21, y * .31, wz * .21) + .2 * N3(x * .55, y * .72, z * .55) + .22 * bed * bed * bed;
    const v = b + amp * n;
    return v > c ? v : c;
  }

  // 八个方向由近到远试探，估出到海床、崖壁的真实距离。只看脚下会漏掉侧面的崖壁。
  const RX = [], RZ = [];
  for (let i = 0; i < 8; i++) { RX.push(Math.cos(i * Math.PI / 4 + .2)); RZ.push(Math.sin(i * Math.PI / 4 + .2)); }
  const RR = [1.5, 3.2, 6, 10.5];
  function clearance(x, y, z, v) {
    let best = v;
    for (let a = 0; a < 8; a++) {
      let r0 = 0, h0 = y - v;
      for (let k = 0; k < 4; k++) {
        const r = RR[k];
        if (r0 >= best) break;
        const h = heightFast(x + RX[a] * r, z + RZ[a] * r);
        if (h >= y) { const q = r0 + (r - r0) * (y - h0) / (h - h0); if (q < best) best = q; break; }
        const q = Math.sqrt(r * r + (y - h) * (y - h));
        if (q < best) best = q;
        r0 = r; h0 = h;
      }
    }
    return best;
  }
  function field(x, y, z) {
    ground(x, z);
    const v = y - gH, s2 = gX * gX + gZ * gZ, L = Math.sqrt(1 + s2);
    let t = v / L;
    if (v > .5) { const k = smooth(.5, 1.6, v); if (k > 0) t += (clearance(x, y, z, v) - t) * k; }
    if (t < 4.5 && v / L > -4.5) { masks(x, z); t += rough(x, y, z, mR, mC, smooth(.7, 1.7, Math.sqrt(s2))); }
    const c = cave(x, y, z);
    return c < -8 ? t : smax(t, c, 1.5);
  }
  function grad(x, y, z, out, e = .25) {
    const a = field(x + e, y - e, z - e), b = field(x - e, y - e, z + e), c = field(x - e, y + e, z - e), d = field(x + e, y + e, z + e);
    const gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d, l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    out[0] = gx / l; out[1] = gy / l; out[2] = gz / l;
    return out;
  }
  // 只求等值面附近的值，省掉周围试探
  function near(x, y, z, hasCave) {
    ground(x, z);
    const s2 = gX * gX + gZ * gZ;
    let t = (y - gH) / Math.sqrt(1 + s2);
    if (t < 4.5 && t > -4.5) { masks(x, z); t += rough(x, y, z, mR, mC, smooth(.7, 1.7, Math.sqrt(s2))); }
    if (!hasCave) return t;
    const c = lattice ? soft(x, y, z) : cave(x, y, z);
    return c < -8 ? t : smax(t, c, 1.5);
  }
  // 洞穴形体的粗格缓存：每格记距离、中心线余量、洞径。格点按世界坐标对齐，相邻网格块插出的值一致。
  let lattice = null;
  function buildLattice(x0, y0, z0, d, m) {
    const a = new Float32Array(m * m * m * 3);
    for (let k = 0, o = 0; k < m; k++) for (let j = 0; j < m; j++) for (let i = 0; i < m; i++, o += 3) {
      a[o] = base.baseField(x0 + i * d, y0 + j * d, z0 + k * d); a[o + 1] = Math.max(-30, base.core()); a[o + 2] = base.domR();
    }
    return { a, x0, y0, z0, d, m };
  }
  function soft(x, y, z) {
    const { a, x0, y0, z0, d, m } = lattice;
    let u = (x - x0) / d, v = (y - y0) / d, w = (z - z0) / d;
    if (u < 0 || v < 0 || w < 0 || u > m - 1.001 || v > m - 1.001 || w > m - 1.001) return cave(x, y, z);
    const i = u | 0, j = v | 0, k = w | 0; u -= i; v -= j; w -= k;
    const o = (i + m * (j + m * k)) * 3, X = 3, Y = 3 * m, Z = 3 * m * m, u1 = 1 - u, v1 = 1 - v, w1 = 1 - w;
    const k0 = u1 * v1 * w1, k1 = u * v1 * w1, k2 = u1 * v * w1, k3 = u * v * w1, k4 = u1 * v1 * w, k5 = u * v1 * w, k6 = u1 * v * w, k7 = u * v * w;
    const b = a[o] * k0 + a[o + X] * k1 + a[o + Y] * k2 + a[o + X + Y] * k3 + a[o + Z] * k4 + a[o + X + Z] * k5 + a[o + Y + Z] * k6 + a[o + X + Y + Z] * k7;
    const p = o + 1, c = a[p] * k0 + a[p + X] * k1 + a[p + Y] * k2 + a[p + X + Y] * k3 + a[p + Z] * k4 + a[p + X + Z] * k5 + a[p + Y + Z] * k6 + a[p + X + Y + Z] * k7;
    if (b < -3.6 || b > 3.6) return b > c ? b : c;
    return caveSkin(x, y, z, b, c, a[o + 2] * k0 + a[o + 2 + X] * k1 + a[o + 2 + Y] * k2 + a[o + 2 + X + Y] * k3 + a[o + 2 + Z] * k4 + a[o + 2 + X + Z] * k5 + a[o + 2 + Y + Z] * k6 + a[o + 2 + X + Y + Z] * k7);
  }

  // ---------- 网格：Surface Nets，24 m 一块，按全局格点取样，块与块天然无缝 ----------
  const CORNER = [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]];
  const EDGES = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  function hash(a, b, c) { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return (h ^ h >>> 16) >>> 0; }
  function chunk(ci, cj, ck, n, hasCave, fine) {
    const h = C / n, ox = ci * C, oy = cj * C, oz = ck * C, S = n + 2, SS = S * S, vals = new Float32Array(S * SS);
    let pos = false, neg = false, wide = null;
    lattice = null;
    if (hasCave) {
      // 窄道附近按网格边长求值，其余地方隔一格。另备一份更疏的，供环境遮蔽往远处探。
      const d = fine ? h : 2 * h, m = Math.round(C / d) + 5;
      lattice = buildLattice(ox - 2 * d, oy - 2 * d, oz - 2 * d, d, m);
      wide = buildLattice(ox - 9, oy - 9, oz - 9, 3, 15);
    }
    for (let k = 0; k < S; k++) for (let i = 0; i < S; i++) {
      const x = ox + (i - 1) * h, z = oz + (k - 1) * h;
      ground(x, z); masks(x, z);
      const H = gH, il = 1 / Math.sqrt(1 + gX * gX + gZ * gZ), st = smooth(.7, 1.7, Math.sqrt(gX * gX + gZ * gZ)), R = mR, K = mC;
      for (let j = 0; j < S; j++) {
        const y = oy + (j - 1) * h;
        let t = (y - H) * il;
        if (t < 4.5 && t > -4.5) t += rough(x, y, z, R, K, st);
        if (hasCave) { const c = soft(x, y, z); if (c > -8) t = smax(t, c, 1.5); }
        vals[i + S * j + SS * k] = t;
        if (t > 0) pos = true; else neg = true;
      }
    }
    if (!pos || !neg) return null;
    const D = n + 1, DD = D * D, cells = new Int32Array(D * DD).fill(-1), P = [], cv = new Float32Array(8);
    const off = CORNER.map(c => c[0] + S * c[1] + SS * c[2]);
    for (let k = 0; k < D; k++) for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) {
      const b = i + S * j + SS * k;
      let mask = 0;
      for (let q = 0; q < 8; q++) { const v = vals[b + off[q]]; cv[q] = v; if (v > 0) mask |= 1 << q; }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, m = 0;
      for (let q = 0; q < 12; q++) {
        const e0 = EDGES[q][0], e1 = EDGES[q][1], v0 = cv[e0], v1 = cv[e1];
        if ((v0 > 0) === (v1 > 0)) continue;
        const t = v0 / (v0 - v1), A = CORNER[e0], B = CORNER[e1];
        sx += A[0] + (B[0] - A[0]) * t; sy += A[1] + (B[1] - A[1]) * t; sz += A[2] + (B[2] - A[2]) * t; m++;
      }
      cells[i + D * j + DD * k] = P.length / 3;
      P.push(ox + (i - 1 + sx / m) * h, oy + (j - 1 + sy / m) * h, oz + (k - 1 + sz / m) * h);
    }
    const I = [], at = (i, j, k) => cells[i + D * j + DD * k];
    const quad = (a, b, c, d, flip) => { if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
    for (let k = 1; k <= n; k++) for (let j = 1; j <= n; j++) for (let i = 1; i <= n; i++) {
      const b = i + S * j + SS * k, s0 = vals[b] > 0;
      if (i < S - 1 && s0 !== vals[b + 1] > 0) quad(at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k), s0);
      if (j < S - 1 && s0 !== vals[b + S] > 0) quad(at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1), s0);
      if (k < S - 1 && s0 !== vals[b + SS] > 0) quad(at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k), s0);
    }
    if (!I.length) return null;
    return dress(ci, cj, ck, n, h, P, I, hasCave, wide);
  }
  // 顶点的法线、遮蔽、底质；远景索引；附着的生物
  const g3 = [0, 0, 0];
  function far3(x, y, z, wide) {      // 不带起伏，只求大概
    let t = y - heightFast(x, z);
    if (t > 0) t = Math.min(t, clearance(x, y, z, t));
    if (!wide) return t;
    const { a, x0, y0, z0, d, m } = wide, i = clamp(Math.round((x - x0) / d), 0, m - 1), j = clamp(Math.round((y - y0) / d), 0, m - 1), k = clamp(Math.round((z - z0) / d), 0, m - 1);
    return Math.max(t, a[(i + m * (j + m * k)) * 3]);
  }
  function dress(ci, cj, ck, n, h, P, I, hasCave, wide) {
    const nv = P.length / 3, cx = ci * C + C / 2, cy = cj * C + C / 2, cz = ck * C + C / 2;
    const pos = new Int16Array(nv * 4), nor = new Int8Array(nv * 4), col = new Uint8Array(nv * 4), mat = new Uint8Array(nv * 4), e = .22;
    for (let v = 0; v < nv; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      const a = near(x + e, y - e, z - e, hasCave), b = near(x - e, y - e, z + e, hasCave), c = near(x - e, y + e, z - e, hasCave), d = near(x + e, y + e, z + e, hasCave);
      let nx = a - b - c + d, ny = -a - b + c + d, nz = -a + b - c + d; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
      const o1 = near(x + nx * .8, y + ny * .8, z + nz * .8, hasCave), o2 = near(x + nx * 2.2, y + ny * 2.2, z + nz * 2.2, hasCave), o3 = far3(x + nx * 6, y + ny * 6, z + nz * 6, wide);
      const ao = clamp(1 - .42 * Math.max(0, .8 - o1) - .17 * Math.max(0, 2.4 - o2) - .035 * Math.max(0, 6 - o3), .2, 1);
      ground(x, z); masks(x, z);
      const under = gH - y, inside = smooth(1.2, 5, under);          // 比海床低得多，就是在洞里
      const slope = Math.sqrt(gX * gX + gZ * gZ);
      let sand, live, green;
      if (inside > 0) {
        sand = smooth(.55, .88, ny) * inside; live = (1 - inside) * mC; green = 0;
      } else { sand = 0; live = mC; green = 0; }
      const out = 1 - inside;
      if (y > .15) {      // 陆上：沙滩、草木、裸岩
        green = out * clamp(mC * smooth(.45, .8, ny) * 1.2, 0, 1); sand = Math.max(sand, out * mG * smooth(.5, .8, ny)); live = 0;
      } else {
        const flat = smooth(.62, .9, ny);
        sand = Math.max(sand, out * flat * clamp(mS * 1.15 + .25 - mR * .7, 0, 1));
        green = out * mG * flat;
        live = clamp(live * 1.1 + out * mR * .35 * smooth(-95, -30, y), 0, 1);
      }
      const t1 = N3(x * .023 + 3.3, y * .05, z * .023), t2 = N3(x * .071, y * .1 + 7.7, z * .071), k = .93 + .11 * t1;
      const warm = .035 * t2;
      const q = v * 4;
      pos[q] = Math.round((x - cx) * 1024); pos[q + 1] = Math.round((y - cy) * 1024); pos[q + 2] = Math.round((z - cz) * 1024);
      nor[q] = Math.round(nx * 127); nor[q + 1] = Math.round(ny * 127); nor[q + 2] = Math.round(nz * 127);
      col[q] = 255 * clamp(k + warm, 0, 1); col[q + 1] = 255 * clamp(k, 0, 1); col[q + 2] = 255 * clamp(k - warm, 0, 1); col[q + 3] = 255 * ao;
      mat[q] = 255 * clamp(sand, 0, 1); mat[q + 1] = 255 * live; mat[q + 2] = 255 * green; mat[q + 3] = 255 * inside;
    }
    const idx = nv < 65536 ? new Uint16Array(I) : new Uint32Array(I);
    // 远景：两格合一，块边缘一圈顶点不动，免得和邻块裂开
    let far = null;
    if (nv > 200) {
      const map = new Map(), ids = new Uint32Array(nv), ox = ci * C, oy = cj * C, oz = ck * C;
      for (let v = 0; v < nv; v++) {
        ids[v] = v;
        const x = (P[v * 3] - ox) / h, y = (P[v * 3 + 1] - oy) / h, z = (P[v * 3 + 2] - oz) / h;
        if (Math.min(x, y, z, n - x, n - y, n - z) < 1.4) continue;
        const key = (x / 2.4 | 0) + 64 * (y / 2.4 | 0) + 4096 * (z / 2.4 | 0), a = map.get(key);
        if (a === undefined) map.set(key, v);
        else if (nor[4 * a] * nor[4 * v] + nor[4 * a + 1] * nor[4 * v + 1] + nor[4 * a + 2] * nor[4 * v + 2] > 9000) ids[v] = a;
      }
      const r = [];
      for (let i = 0; i < I.length; i += 3) { const a = ids[I[i]], b = ids[I[i + 1]], c = ids[I[i + 2]]; if (a !== b && a !== c && b !== c) r.push(a, b, c); }
      if (r.length && r.length < I.length * .8) far = new idx.constructor(r);
    }
    return { center: [cx, cy, cz], pos, nor, col, mat, idx, far, flora: scatter(ci, cj, ck, P, nor, col, mat, I) };
  }

  // ---------- 珊瑚、海绵、海草：按面积在网格上撒点，按生境挑物种 ----------
  function plant(list) { species = list; }
  function scatter(ci, cj, ck, P, nor, col, mat, I) {
    if (!species.length) return null;
    let s = hash(ci, cj, ck) | 1;
    const rnd = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const out = species.map(() => null), w = new Float32Array(species.length);
    let carry = rnd();
    const taken = new Map(), near2 = (x, y, z, r) => {
      const i = Math.floor(x / 1.5), j = Math.floor(y / 1.5), k = Math.floor(z / 1.5);
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) {
        const l = taken.get((i + a) * 73856093 ^ (j + b) * 19349663 ^ (k + c) * 83492791);
        if (l) for (const q of l) { const d = Math.hypot(q[0] - x, q[1] - y, q[2] - z); if (d < (q[3] + r) * .8) return true; }
      }
      return false;
    };
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az, vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
      const area = .5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      carry += area * 7;        // 每平方米最多试 7 次，物种自己的密度决定留不留
      while (carry > 1) {
        carry--;
        let p = rnd(), q = rnd(); if (p + q > 1) { p = 1 - p; q = 1 - q; }
        const x = ax + ux * p + vx * q, y = ay + uy * p + vy * q, z = az + uz * p + vz * q, r = 1 - p - q;
        const f = (arr, o) => (arr[a * 4 + o] * r + arr[b * 4 + o] * p + arr[c * 4 + o] * q);
        const nx = f(nor, 0) / 127, ny = f(nor, 1) / 127, nz = f(nor, 2) / 127;
        const sand = f(mat, 0) / 255, live = f(mat, 1) / 255, green = f(mat, 2) / 255, inside = f(mat, 3) / 255, ao = f(col, 3) / 255;
        let sum = 0;
        for (let k = 0; k < species.length; k++) {
          const e = species[k];
          let d = 0;
          if (y < e.top && y > e.bottom && ny > e.ny0 && ny < e.ny1 && inside >= e.in0 && inside <= e.in1) {
            d = e.density * Math.min(1, (e.top - y) / e.soft, (y - e.bottom) / e.soft);
            if (e.live) d *= smooth(e.live[0], e.live[1], live);
            if (e.sand) d *= smooth(e.sand[0], e.sand[1], sand);
            if (e.green) d *= smooth(e.green[0], e.green[1], green);
            if (e.clump) d *= smooth(e.clump[1], e.clump[2], N3(x * e.clump[0] + k * 9.7, y * e.clump[0], z * e.clump[0] - k * 5.3));
            if (e.dim) d *= smooth(1, .5, ao);
          }
          sum += w[k] = d;
        }
        if (sum <= 0) continue;
        let pick = rnd() * Math.max(sum, 7);
        if (pick >= sum) continue;
        let k = 0; while (k < species.length - 1 && (pick -= w[k]) >= 0) k++;
        const e = species[k], u = rnd(), size = e.s0 + (e.s1 - e.s0) * u * u * (e.big ? 1 : u * .4 + .6), rad = e.r * size;
        if (e.r && near2(x, y, z, rad)) continue;
        const key = Math.floor(x / 1.5) * 73856093 ^ Math.floor(y / 1.5) * 19349663 ^ Math.floor(z / 1.5) * 83492791;
        if (e.r) { const l = taken.get(key); if (l) l.push([x, y, z, rad]); else taken.set(key, [[x, y, z, rad]]); }
        // 朝向：竖直与法线之间按物种混合，再随机转一圈
        let tx = nx * e.align, ty = ny * e.align + (1 - e.align) * (e.hang ? -1 : 1), tz = nz * e.align; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
        tx += (rnd() - .5) * e.lean; tz += (rnd() - .5) * e.lean; const t2 = Math.hypot(tx, ty, tz); tx /= t2; ty /= t2; tz /= t2;
        // 由 +Y 转到 (tx,ty,tz) 的四元数，再绕自身轴转 yaw
        let qx, qy, qz, qw;
        if (ty < -.9999) { qx = 1; qy = 0; qz = 0; qw = 0; }
        else { const m = Math.sqrt((1 + ty) * 2); qx = tz / m; qy = 0; qz = -tx / m; qw = m / 2; }
        const yaw = rnd() * Math.PI, sy = Math.sin(yaw), cyw = Math.cos(yaw);
        const rx = qx * cyw - qz * sy, ry = qw * sy + qy * cyw, rz = qz * cyw + qx * sy, rw = qw * cyw - qy * sy;
        (out[k] || (out[k] = [])).push(x - nx * e.sink * size, y - ny * e.sink * size, z - nz * e.sink * size, size, rx, ry, rz, rw, rnd(), .45 + .55 * ao, rnd(), 0);
      }
    }
    return out.map((l, k) => l && {k, data: new Float32Array(l)}).filter(Boolean);
  }

  // ---------- 天光体积 ----------
  // 每格记：天光可见度、太阳可见度、来光方向 x、z。逐个方向从上往下推，岩石挡住就是暗的；
  // 再让光在相通的水里漫开几步，拐角后面不会一刀切黑。
  const DIRS = [[0, 1, 0, 1.6]];
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + .3; DIRS.push([Math.cos(a) * .55, .835, Math.sin(a) * .55, .9]); }
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + .8; DIRS.push([Math.cos(a) * .9, .436, Math.sin(a) * .9, .34]); }
  function light(x0, y0, z0, nx, ny, nz, s, sun) {
    const skyY = y0 + (ny - .5) * s > 2;
    const L = nx * ny, n = L * nz, open = new Uint8Array(n), sky = new Float32Array(n), dx = new Float32Array(n), dz = new Float32Array(n), dy = new Float32Array(n);
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const x = x0 + (i + .5) * s, z = z0 + (k + .5) * s;
      ground(x, z);
      const H = gH, il = 1 / Math.sqrt(1 + gX * gX + gZ * gZ);
      for (let j = 0; j < ny; j++) { const y = y0 + (j + .5) * s, t = (y - H) * il; open[i + nx * j + L * k] = t > -.25 * s ? 2 : cave(x, y, z) > -.2 * s ? 1 : 0; }
    }
    const V = new Float32Array(n);
    const sweep = (ux, uy, uz) => {
      // 顶层之上视为开阔。每层从上一层沿光线方向插值取值。
      const sx = ux / uy, sz = uz / uy, steps = Math.max(1, Math.ceil(Math.max(Math.abs(sx), Math.abs(sz)))), fx = sx / steps, fz = sz / steps;
      for (let j = ny - 1; j >= 0; j--) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
        const c = i + nx * j + L * k;
        if (!open[c]) { V[c] = 0; continue; }
        if (j === ny - 1) { V[c] = open[c] === 2 || skyY ? 1 : 0; continue; }     // 顶层只有开阔水域见天，洞里的不算。高出海面的洞腔是通到地面的天窗
        let u = i + sx, w = k + sz;
        // 斜得厉害时，中途经过的格子也要看
        let pass = 1;
        for (let q = 1; q < steps; q++) { const a = Math.round(i + fx * q), b = Math.round(k + fz * q); if (a >= 0 && b >= 0 && a < nx && b < nz && !open[a + nx * (q * 2 > steps ? j + 1 : j) + L * b]) { pass = 0; break; } }
        if (!pass) { V[c] = 0; continue; }
        u = u < 0 ? 0 : u > nx - 1.001 ? nx - 1.001 : u; w = w < 0 ? 0 : w > nz - 1.001 ? nz - 1.001 : w;
        const a = u | 0, b = w | 0, f = u - a, g = w - b, o = a + nx * (j + 1) + L * b;
        V[c] = (V[o] * (1 - f) + V[o + 1] * f) * (1 - g) + (V[o + L] * (1 - f) + V[o + L + 1] * f) * g;
      }
    };
    let W = 0;
    for (const [ux, uy, uz, w] of DIRS) {
      sweep(ux, uy, uz); W += w;
      for (let c = 0; c < n; c++) if (V[c]) { const a = V[c] * w; sky[c] += a; dx[c] += a * ux; dy[c] += a * uy; dz[c] += a * uz; }
    }
    for (let c = 0; c < n; c++) sky[c] /= W;
    sweep(sun[0], sun[1], sun[2]);
    const lit = Float32Array.from(V);
    // 漫开：每步取六邻中最亮者打折，和平均值混合
    let A = Float32Array.from(sky), B = new Float32Array(n);
    const keep = Math.exp(-.052 * s);
    for (let it = 0; it < 18; it++) {
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const c = i + nx * j + L * k;
        if (!open[c]) { B[c] = 0; continue; }
        const e = i < nx - 1 ? A[c + 1] : 0, w = i ? A[c - 1] : 0, u = j < ny - 1 ? A[c + nx] : 0, d = j ? A[c - nx] : 0, f = k < nz - 1 ? A[c + L] : 0, b = k ? A[c - L] : 0;
        const m = Math.max(e, w, u, d, f, b), v = keep * (.46 * m + .54 * (e + w + u + d + f + b) / 6);
        B[c] = v > sky[c] ? v : sky[c];
      }
      const t = A; A = B; B = t;
    }
    const out = new Uint8Array(n * 4);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const c = i + nx * j + L * k;
      if (!open[c]) {
        // 岩石格子取邻格的光，插值时表面不会发黑
        let m = 0, q = 0;
        for (const [o, ok] of [[1, i < nx - 1], [-1, i > 0], [nx, j < ny - 1], [-nx, j > 0], [L, k < nz - 1], [-L, k > 0]]) if (ok && open[c + o]) { if (A[c + o] > m) m = A[c + o]; if (lit[c + o] > q) q = lit[c + o]; }
        out[c * 4] = 255 * Math.min(1, m); out[c * 4 + 1] = 255 * q * .8; out[c * 4 + 2] = out[c * 4 + 3] = 128; continue;
      }
      // 天光照不到的地方，用亮度梯度指向洞口
      const gx = (i < nx - 1 ? A[c + 1] : A[c]) - (i ? A[c - 1] : A[c]), gz = (k < nz - 1 ? A[c + L] : A[c]) - (k ? A[c - L] : A[c]), gy = (j < ny - 1 ? A[c + nx] : A[c]) - (j ? A[c - nx] : A[c]);
      const g = 2.2 / (A[c] + .02), ax = dx[c] + gx * g, az = dz[c] + gz * g, ay = Math.max(.02, dy[c] + Math.abs(gy) * g * .5), l = Math.hypot(ax, ay, az) || 1;
      out[c * 4] = 255 * Math.min(1, A[c]); out[c * 4 + 1] = 255 * lit[c]; out[c * 4 + 2] = 127.5 + 127 * ax / l; out[c * 4 + 3] = 127.5 + 127 * az / l;
    }
    return out;
  }

  return { load, setup, plant, field, grad, near, height, heightFast, ground: (x, z) => { ground(x, z); return [gH, gX, gZ]; }, masks: (x, z) => { masks(x, z); return [mR, mC, mG, mS]; },
    cave, chunk, light, N3, C, seedNoise: base.seedNoise, baseField: base.baseField, clearRocks() {}, meshChunk() { return null; } };
}

// Worker 里只有这段文本。高度图和遮罩每个 Worker 各留一份。
function seaWorkerSource() {
  return `const W=(${SEA_CODE.toString()})((${WORLD_CODE.toString()})());
onmessage=e=>{const d=e.data;
 if(d.type==='init'){W.load(d.heights,d.masks);W.setup(d.prims,d.seed,d.bounds);W.plant(d.species);postMessage({type:'ready'});return;}
 let r=null,tr=[];
 if(d.type==='chunk'){r=W.chunk(d.i,d.j,d.k,d.n,d.cave,d.fine);
  if(r){for(const v of Object.values(r))if(ArrayBuffer.isView(v))tr.push(v.buffer);for(const f of r.flora||[])tr.push(f.data.buffer);}}
 else if(d.type==='light'){r=W.light(d.x,d.y,d.z,d.nx,d.ny,d.nz,d.s,d.sun);tr.push(r.buffer);}
 postMessage({type:'done',id:d.id,r},tr);};`;
}
// 解开烘焙好的地形
async function seaTerrain() {
  const raw = await SeaPack.bytes('terrain.bin'), head = new Int32Array(raw.buffer, 0, 4), n = head[0];
  if (n !== 1280 || head[3] !== 1) throw new Error('地形数据版本不符');
  const d = new Int16Array(raw.buffer, 16, n * n), h = new Int16Array(n * n);
  for (let j = 0, o = 0; j < n; j++) { let v = 0; for (let i = 0; i < n; i++, o++) { v = v + d[o] << 16 >> 16; h[o] = v; } }
  return { heights: h, masks: raw.slice(16 + n * n * 2) };
}
