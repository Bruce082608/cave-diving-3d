// =====================================================================
//  世界场函数（SDF）与网格化 —— 这个函数完全自包含，
//  既在主线程用于碰撞，也被序列化后放进 Web Worker 并行生成网格。
//  约定：field(x,y,z) > 0 为水（离岩壁的近似距离），< 0 为岩石。
// =====================================================================
function WORLD_CODE() {
  'use strict';
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ---------- Simplex 噪声 (3D) ----------
  let perm = new Uint8Array(512), pm12 = new Uint8Array(512);
  const grad3 = new Float32Array([1,1,0,-1,1,0,1,-1,0,-1,-1,0,1,0,1,-1,0,1,1,0,-1,-1,0,-1,0,1,1,0,-1,1,0,1,-1,0,-1,-1]);
  function seedNoise(seed) {
    let a = seed | 0;
    const rnd = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm12[i] = perm[i] % 12; }
  }
  const F3 = 1 / 3, G3 = 1 / 6;
  function N3(xin, yin, zin) {
    let n0 = 0, n1 = 0, n2 = 0, n3 = 0;
    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s), j = Math.floor(yin + s), k = Math.floor(zin + s);
    const t = (i + j + k) * G3;
    const x0 = xin - (i - t), y0 = yin - (j - t), z0 = zin - (k - t);
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else {
      if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
      else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
      else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    }
    const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
    const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;
    const ii = i & 255, jj = j & 255, kk = k & 255;
    let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
    if (t0 > 0) { const g = pm12[ii + perm[jj + perm[kk]]] * 3; t0 *= t0; n0 = t0 * t0 * (grad3[g] * x0 + grad3[g + 1] * y0 + grad3[g + 2] * z0); }
    let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (t1 > 0) { const g = pm12[ii + i1 + perm[jj + j1 + perm[kk + k1]]] * 3; t1 *= t1; n1 = t1 * t1 * (grad3[g] * x1 + grad3[g + 1] * y1 + grad3[g + 2] * z1); }
    let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
    if (t2 > 0) { const g = pm12[ii + i2 + perm[jj + j2 + perm[kk + k2]]] * 3; t2 *= t2; n2 = t2 * t2 * (grad3[g] * x2 + grad3[g + 1] * y2 + grad3[g + 2] * z2); }
    let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
    if (t3 > 0) { const g = pm12[ii + 1 + perm[jj + 1 + perm[kk + 1]]] * 3; t3 *= t3; n3 = t3 * t3 * (grad3[g] * x3 + grad3[g + 1] * y3 + grad3[g + 2] * z3); }
    return 32 * (n0 + n1 + n2 + n3);
  }

  // ---------- 图元 ----------
  // 每个图元 12 个 float：
  // 0 type | 1..3 a | 4..6 b | 7 r0 | 8 r1 | 9 hs | 10 floorK | 11 extra
  // type 0 隧道胶囊段：a→b，半径 r0→r1，竖向压扁 hs，平底比例 floorK
  // type 1 椭球洞厅：中心 a，半径 b，平底 floorK
  // type 2 天坑：a=(cx,底部y,cz)，r0=上口半径，r1=钟形外扩，hs=中心碎石堆高度
  const STRIDE = 12;
  let P = null, nPrim = 0, abL = null;
  let B0x = 0, B0y = 0, B0z = 0, CS = 12, GX = 1, GY = 1, GZ = 1, cellStart = null, cellItems = null;
  const MARGIN = 5.5;

  function primBox(i, out) {
    const o = i * STRIDE, t = P[o];
    if (t === 0) {
      const r = Math.max(P[o + 7], P[o + 8]);
      out[0] = Math.min(P[o + 1], P[o + 4]) - r; out[1] = Math.min(P[o + 2], P[o + 5]) - r; out[2] = Math.min(P[o + 3], P[o + 6]) - r;
      out[3] = Math.max(P[o + 1], P[o + 4]) + r; out[4] = Math.max(P[o + 2], P[o + 5]) + r; out[5] = Math.max(P[o + 3], P[o + 6]) + r;
    } else if (t === 1) {
      out[0] = P[o + 1] - P[o + 4]; out[1] = P[o + 2] - P[o + 5]; out[2] = P[o + 3] - P[o + 6];
      out[3] = P[o + 1] + P[o + 4]; out[4] = P[o + 2] + P[o + 5]; out[5] = P[o + 3] + P[o + 6];
    } else {
      const R = P[o + 7] + P[o + 8] + 64;   // 地面向外延伸
      out[0] = P[o + 1] - R; out[1] = P[o + 2] - 2; out[2] = P[o + 3] - R;
      out[3] = P[o + 1] + R; out[4] = 56; out[5] = P[o + 3] + R;
    }
  }

  // 孤立石块清掉以后，碰撞场也要一起变成水。每块记一张 0.4 m 的占位格，按空间网格索引。
  let hollow = null;
  const HOLLOW = .4;
  function clearRocks(list) {
    hollow = list.length ? new Map() : null;
    for (const r of list) {
      const lo = [B0x, B0y, B0z].map((b, a) => Math.floor((r.o[a] - 1 - b) / CS));
      const hi = [B0x, B0y, B0z].map((b, a) => Math.floor((r.o[a] + r.n[a] * HOLLOW + 1 - b) / CS));
      for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) {
        const c = x + GX * (y + GY * z), a = hollow.get(c);
        if (a) a.push(r); else hollow.set(c, [r]);
      }
    }
  }
  function cleared(x, y, z) {
    const a = hollow.get(Math.floor((x - B0x) / CS) + GX * (Math.floor((y - B0y) / CS) + GY * Math.floor((z - B0z) / CS)));
    if (a) for (const { o, n, bits } of a) {
      const i = Math.round((x - o[0]) / HOLLOW), j = Math.round((y - o[1]) / HOLLOW), k = Math.round((z - o[2]) / HOLLOW);
      if (i >= 0 && j >= 0 && k >= 0 && i < n[0] && j < n[1] && k < n[2] && bits[i + n[0] * (j + n[1] * k)]) return true;
    }
    return false;
  }

  function setup(prims, seed, bounds) {
    hollow = null;
    P = prims; nPrim = (prims.length / STRIDE) | 0;
    seedNoise(seed);
    abL = new Float32Array(nPrim);
    for (let i = 0; i < nPrim; i++) {
      const o = i * STRIDE;
      if (P[o] === 0) {
        const dx = P[o + 4] - P[o + 1], dy = P[o + 5] - P[o + 2], dz = P[o + 6] - P[o + 3];
        const l2 = dx * dx + dy * dy + dz * dz;
        abL[i] = l2 > 1e-9 ? 1 / l2 : 0;
      }
    }
    B0x = bounds[0]; B0y = bounds[1]; B0z = bounds[2];
    GX = Math.ceil((bounds[3] - B0x) / CS) + 1; GY = Math.ceil((bounds[4] - B0y) / CS) + 1; GZ = Math.ceil((bounds[5] - B0z) / CS) + 1;
    const ncell = GX * GY * GZ;
    const counts = new Int32Array(ncell + 1);
    const box = new Float32Array(6);
    const ranges = new Int32Array(nPrim * 6);
    for (let i = 0; i < nPrim; i++) {
      primBox(i, box);
      const x0 = clamp(Math.floor((box[0] - MARGIN - B0x) / CS), 0, GX - 1), x1 = clamp(Math.floor((box[3] + MARGIN - B0x) / CS), 0, GX - 1);
      const y0 = clamp(Math.floor((box[1] - MARGIN - B0y) / CS), 0, GY - 1), y1 = clamp(Math.floor((box[4] + MARGIN - B0y) / CS), 0, GY - 1);
      const z0 = clamp(Math.floor((box[2] - MARGIN - B0z) / CS), 0, GZ - 1), z1 = clamp(Math.floor((box[5] + MARGIN - B0z) / CS), 0, GZ - 1);
      ranges.set([x0, y0, z0, x1, y1, z1], i * 6);
      for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) counts[x + GX * (y + GY * z)]++;
    }
    cellStart = new Int32Array(ncell + 1);
    for (let c = 0; c < ncell; c++) cellStart[c + 1] = cellStart[c] + counts[c];
    cellItems = new Int32Array(cellStart[ncell]);
    const fill = new Int32Array(ncell);
    for (let i = 0; i < nPrim; i++) {
      const r = i * 6;
      for (let z = ranges[r + 2]; z <= ranges[r + 5]; z++) for (let y = ranges[r + 1]; y <= ranges[r + 4]; y++) for (let x = ranges[r]; x <= ranges[r + 3]; x++) {
        const c = x + GX * (y + GY * z);
        cellItems[cellStart[c] + fill[c]++] = i;
      }
    }
  }

  // 深渊专用负形。u 横穿盆地、v 指向裂隙，h 是离原床面的高度（米）。
  // 与水域做平滑交集：石拱和岩台都是实际岩面，而非玩家能穿过的装饰网格。
  function rockMin(a,b,k) {
    const d = Math.max(0, k - Math.abs(a-b));
    return Math.min(a,b) - .25*d*d/k;
  }
  function abyssField(wall,u,v,h) {
    if (wall < -4 || h < -4) return Math.min(wall,h);
    const r = Math.sqrt(u*u + v*v);
    if (wall < 22 && r > 16) {
      // 倾斜层理被纵向冲沟截断，沿壁下潜时有突出岩棚、凹湾和扇形石帘。
      const a = Math.atan2(v,u), seam = h + .16*u - .09*v + 2*Math.sin(3*a);
      const flute = .5 + .5*Math.cos(13*a + .035*h + 1.4*Math.sin(5*a));
      const terrace = clamp(2.6*Math.sin(seam*.205) + .6, 0, 1);
      const bank = 2.7 + 2.3*Math.sin(4*a+.04*h) + flute*flute*6 + terrace*(3+2*Math.cos(3*a));
      wall -= bank * clamp((r-16)/17,0,1) * clamp((22-wall)/7,0,1);
    }
    // 穹顶垂下两道斜向石帘，中段连接为悬桥。入口一侧留空，中央保持贯通。
    if (h > 21 && Math.abs(u) < 25 && v < 4 && v > -26) {
      const spread = clamp((111-h)/22,0,1);
      const x = u + 1.65*Math.sin(h*.105), z = v + 5.9 + 4.3*spread + .13*u + 1.15*Math.sin(h*.14);
      const reach = Math.abs(x) - (4.2 + 7.4*spread);
      const rib = Math.sqrt(reach*reach + z*z*.78) - (2.4 + spread*(1.9 + .8*Math.sin(h*.27+u*.3)));
      const foot = (u < 0 ? 33 : 43) - h;
      const pillar = Math.max(rib,foot);
      const bridgeY = h - 55 + .061*x*x;
      const bridge = Math.max(Math.sqrt(z*z + bridgeY*bridgeY*.72)-3.3, Math.abs(x)-12);
      wall = rockMin(wall,rockMin(pillar,bridge,4),3);
    }
    if (h > 23) return Math.min(wall,h-10);
    const bank = r + 2.6*Math.sin(.19*u+.08*v) + 1.7*Math.sin(.34*v);
    const rise = 3.7*clamp((bank-22)/5,0,1) + 6.2*clamp((bank-32)/7,0,1);
    wall = rockMin(wall,h-rise,3);
    // 盆地背后的双孔石拱，拱脚一直埋到阶地下面。
    const x = u + .2*v, z = v + 18.6 + 1.8*Math.sin(.22*u) + .16*h;
    const arch = Math.sqrt((Math.abs(x)-8.6)**2 + (h-1.1)**2) - 8.7;
    return rockMin(wall,Math.max(Math.abs(arch)-2.65,Math.abs(z)-3.1),2.2);
  }

  // 以各厅的水平半径和半高归一化。仅切削本洞厅的水域，后续与洞道
  // 做并集，保留原有洞网和竖井。下切的沟床仍在原图元包围盒之内。
  function hallField(wall,u,v,y,ry,span,fk,kind,phase) {
    const h=y/ry, r=Math.sqrt(u*u+v*v);
    const fold=u+.105*Math.sin(v*5.3+phase)+.04*Math.sin(11*v+phase*.4);
    const seam=h+.13*u-.08*v+.055*Math.sin(v*7+phase);
    const full=clamp((ry-3)/5,0,1);
    // 断谷、阶地和深盆，三者都留出高滩与下层水道。
    let bed;
    if(kind===1) {
      bed=.24*clamp((Math.abs(fold)-.2)*6,0,1)
         -.35*clamp((.23-Math.abs(fold))*8,0,1)+.07*v;
    } else if(kind===2) {
      bed=.22*clamp(1+7*(fold-.25),0,1)-.23*clamp(1-8*(fold+.25),0,1)
         +.13*clamp((v+.05)*7,0,1)-.05;
    } else {
      const d=Math.sqrt(fold*fold+v*v);
      bed=.22*clamp((d-.48)*9,0,1)-.34*clamp((.42-d)*9,0,1)+.08*u;
    }
    wall=rockMin(wall,y+ry*(fk-bed*(.52+.48*full)),Math.min(1.65,.22*ry));
    // 水平层理被两组斜交节理截断，形成深浅交替的岩棚和悬挑檐口。
    const rib=.5+.5*Math.sin(14*u+6*v+phase+1.3*Math.sin(7*v+seam));
    const shelf=clamp(.57+1.46*Math.sin(seam*14+phase),0,1);
    const bay=.5+.5*Math.sin(8*u-6*v+phase+.84*Math.sin(seam*6));
    const edge=clamp((r-.43)*3,0,1);
    wall-=ry*(.48+.52*full)*edge*(.04+.14*bay+.065*rib+.18*shelf*(.33+.67*bay));
    // 从顶板垂下的脊，在断谷上方留下高窗。
    const vault=clamp((h-.16)*2.2,0,1);
    wall-=ry*vault*(.07+.21*rib*rib+.12*bay)*clamp(Math.abs(fold)*2.8,.26,1);
    if(ry<5 || wall < -3) return wall;

    // 大教堂的双拱、巨人厅的错列支墩、永夜殿的环状石桥。
    // 岩柱向上下两头散开并没入顶板、坡脚，近水面留有侧洞。
    const x=fold+.036*Math.sin(6*h+phase), z=v+.07*Math.sin(5*u+phase)+.04*h;
    const flare=Math.min(.13,.29*(h+.025)*(h+.025));
    let pier;
    if(kind===1) {
      const dx=Math.abs(x)-.354-.065*z, dz=Math.abs(z)-.31;
      pier=span*(Math.sqrt(dx*dx+dz*dz*.77)-(.081+flare+.015*rib));
      const arch=h-.54+2.12*x*x+.08*z;
      const lintel=Math.max((dz-.125)*span,Math.abs(arch)*ry-.14*ry,(Math.abs(x)-.4)*span);
      pier=rockMin(pier,lintel,ry*.19);
    } else if(kind===2) {
      const dx=Math.abs(x)-.398+.082*z, dz=z-.56*x+.05;
      pier=span*(Math.sqrt(dx*dx+dz*dz*.64)-(.118+flare+.024*bay));
      const ledge=Math.max((.33+x)*span,(Math.abs(z-.28)-.33)*span,(Math.abs(seam+.09)-.123)*ry);
      pier=rockMin(pier,ledge,ry*.17);
    } else {
      const d=Math.sqrt(x*x+z*z), arc=h-.27+.18*x;
      const bridge=Math.max((Math.abs(d-.56)-.116)*span,(Math.abs(arc)-.131)*ry,(z-.19)*span);
      const leg=span*(Math.sqrt((Math.abs(x)-.43)**2+(z+.36)**2)-(.11+flare));
      pier=rockMin(bridge,leg,ry*.19);
    }
    return rockMin(wall,pier,Math.min(2.1,ry*.17));
  }

  // 只用图元（不含噪声）的基础场，返回 [值]，同时写入 domR / core
  // 隧道段 extra：1 = 极限窄洞窄段（噪声很小、并集过渡很硬，保证真的只有一人宽），2 = 窄洞喇叭口
  let _domR = 4, _core = -1e9, _domSq = false;
  function baseField(x, y, z) {
    const ix = Math.floor((x - B0x) / CS), iy = Math.floor((y - B0y) / CS), iz = Math.floor((z - B0z) / CS);
    _core = -1e9; _domR = 4; _domSq = false;
    if (ix < 0 || iy < 0 || iz < 0 || ix >= GX || iy >= GY || iz >= GZ) return -20;
    const c = ix + GX * (iy + GY * iz);
    const s = cellStart[c], e = cellStart[c + 1];
    if (s === e) return -20;
    let best = -1e9, domR = 4, core = -1e9, domSq = false;
    for (let q = s; q < e; q++) {
      const i = cellItems[q], o = i * STRIDE, t = P[o];
      const ex = t === 0 ? P[o + 11] : 0;
      let ins, rr;
      if (t === 0) {
        const ax = P[o + 1], ay = P[o + 2], az = P[o + 3];
        const abx = P[o + 4] - ax, aby = P[o + 5] - ay, abz = P[o + 6] - az;
        const px = x - ax, py = y - ay, pz = z - az;
        let tt = (px * abx + py * aby + pz * abz) * abL[i];
        tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
        const cx = ax + abx * tt, cy = ay + aby * tt, cz = az + abz * tt;
        rr = P[o + 7] + (P[o + 8] - P[o + 7]) * tt;
        const hs = P[o + 9];
        const dx = x - cx, dy = y - cy, dz = z - cz;
        const dU = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const dyS = dy / hs;
        ins = rr - Math.sqrt(dx * dx + dyS * dyS + dz * dz) * (hs < 1 ? 0.5 + 0.5 * hs : 1);
        const fk = P[o + 10];
        if (fk > 0) {
          const fy = y - (cy - rr * hs * fk);
          // 平底（淤泥床）：smooth min
          const k = 0.9, h = Math.max(k - Math.abs(ins - fy), 0) / k;
          ins = Math.min(ins, fy) - h * h * k * 0.25;
        }
        // 深井窄缝的噪声尖角不能吃掉中央通路。给低画质网格的插值留出余量，
        // 网格化和碰撞共同使用同一个距离场，洞道中心、分支和种子保持原位。
        const coreR = ex === 1 ? Math.max(cy < -100 ? .54 : 0, rr * Math.min(1, hs) * .8)
          : Math.min(rr, 1.7) * .7;
        const cd = coreR - dU;
        if (cd > core) core = cd;
      } else if (t === 1) {
        const rx = P[o + 4], ry = P[o + 5], rz = P[o + 6];
        const dx = x - P[o + 1], dy = y - P[o + 2], dz = z - P[o + 3];
        const k0 = Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2 + (dz / rz) ** 2);
        const k1 = Math.sqrt((dx / (rx * rx)) ** 2 + (dy / (ry * ry)) ** 2 + (dz / (rz * rz)) ** 2);
        ins = k1 > 1e-6 ? -(k0 * (k0 - 1) / k1) : Math.min(rx, ry, rz);
        rr = Math.min(rx, ry * 1.6, rz);
        const fk = P[o + 10];
        if (P[o+11] === 1) {
          const ax = P[o+7], az = P[o+8];
          ins = abyssField(ins,dx*az-dz*ax,dx*ax+dz*az,dy+ry*fk);
        } else if (fk > 0) {
          const kind=P[o+7], phase=P[o+8];
          if(kind && k0<1.45) {
            const u=phase<0 ? dz/rz : dx/rx, v=phase<0 ? dx/rx : dz/rz;
            ins=hallField(ins,u,v,dy,ry,Math.min(rx,rz),fk,kind,Math.abs(phase));
          } else ins=rockMin(ins,dy+ry*fk,2);
        }
      } else {
        const cx = P[o + 1], by = P[o + 2], cz = P[o + 3];
        const h = Math.sqrt((x - cx) ** 2 + (z - cz) ** 2);
        const yy = Math.min(y, 0);
        const bellT = clamp(-yy / 14, 0, 1);
        const R = P[o + 7] + P[o + 8] * bellT * bellT * (3 - 2 * bellT);
        ins = R - h;
        const bot = by + P[o + 9] * Math.exp(-(h * h) / (P[o + 7] * P[o + 7] * 0.35));
        const fy = y - bot;
        const k = 3.0, hh = Math.max(k - Math.abs(ins - fy), 0) / k;
        ins = Math.min(ins, fy) - hh * hh * k * 0.25;
        // 水面以上：井口敞开，四周是高出水面约 7.5 m 的地面（与井壁平滑相接）
        { const gnd = y - 7.5, kk = 1.6, h2 = Math.max(kk - Math.abs(ins - gnd), 0) / kk; ins = Math.max(ins, gnd) + h2 * h2 * kk * 0.25; }
        rr = 12;
      }
      if (best === -1e9) { best = ins; domR = rr; domSq = ex === 1; }
      else {
        const k = ex === 1 ? 0.45 : ex === 2 ? 1.0 : 2.4, h = Math.max(k - Math.abs(ins - best), 0) / k;
        if (ins > best) { domR = rr; domSq = ex === 1; }
        best = Math.max(best, ins) + h * h * k * 0.25;
      }
    }
    _domR = domR; _core = core; _domSq = domSq;
    return best;
  }

  function field(x, y, z) {
    const v = rockField(x, y, z);
    return hollow && v < 1 && cleared(x, y, z) ? 1 : v;
  }
  function rockField(x, y, z) {
    const base = baseField(x, y, z);
    const core = _core;
    if (base < -3.8) return base > core ? base : core;
    const amp = _domSq ? 0.07 : clamp((_domR - 0.9) / 3.0, 0.15, 1.0);
    const wx = x + 3.0 * N3(x * 0.031, y * 0.045, z * 0.031);
    const wz = z + 3.0 * N3(x * 0.031 + 17.3, y * 0.045, z * 0.031 - 9.1);
    let n = 1.55 * N3(wx * 0.085, y * 0.13, wz * 0.085)
          + 0.62 * N3(wx * 0.21, y * 0.31, wz * 0.21)
          + 0.26 * N3(x * 0.55, y * 0.72, z * 0.55);
    const bed = Math.sin(y * 1.35 + 2.2 * N3(x * 0.02, 5.1, z * 0.02));
    n += 0.4 * bed * bed * bed;
    // 最底层的粉砂填平尖锐噪声，保留缓坡和细小波纹。
    if (y < -297) n *= .18 + .82*clamp((y+300)/3,0,1);
    let v = base + amp * n;
    // 窄洞：米级的凸起和棱角，免得像根下水管（中心线由 core 保证能挤过去）
    if (_domSq) v += 0.17 * N3(x * 1.05 + 3.1, y * 1.35, z * 1.05) + 0.08 * N3(x * 2.6 - 7.7, y * 3.1, z * 2.6);
    return v > core ? v : core;
  }

  // 梯度（指向水，即法线方向；支持窄洞传入更小的采样步长 e 以避免跨对侧岩壁采样）
  function grad(x, y, z, out, e = 0.25) {
    const a = field(x + e, y - e, z - e), b = field(x - e, y - e, z + e), c = field(x - e, y + e, z - e), d = field(x + e, y + e, z + e);
    let gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d;
    const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    out[0] = gx / l; out[1] = gy / l; out[2] = gz / l;
    return out;
  }

  // ---------- Surface Nets 网格化 ----------
  const CORNER = [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]];
  const EDGES = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  // 仅细分洞厅附近的 Surface Nets。按世界坐标判定每条边，两块网格的公共边
  // 会做完全相同的切分。新顶点沿局部法向投影回碰撞面，限制修正幅度以免薄壁翻折。
  function refineRooms(pos,idx,h) {
    if (h < .5 || h > 1.01) return;
    const inside = new Uint8Array(pos.length/3);
    let count = 0;
    for(let j=0;j<pos.length;j+=3) {
      const x=pos[j], y=pos[j+1], z=pos[j+2];
      const c=Math.floor((x-B0x)/CS)+GX*(Math.floor((y-B0y)/CS)+GY*Math.floor((z-B0z)/CS));
      for(let k=cellStart[c];k<cellStart[c+1];k++) {
        const o=cellItems[k]*STRIDE;
        if(P[o]!==1 || !P[o+7] || P[o+11]===1) continue;
        const d=((x-P[o+1])/(P[o+4]+2))**2+((y-P[o+2])/(P[o+5]+2))**2+((z-P[o+3])/(P[o+6]+2))**2;
        if(d<1.06) { inside[j/3]=1; count++; break; }
      }
    }
    if(!count) return;
    const edges=new Map(), g=[0,0,0], n=inside.length;
    function split(a,b) {
      if(!inside[a] || !inside[b]) return -1;
      const key=Math.min(a,b)*n+Math.max(a,b);
      if(edges.has(key)) return edges.get(key);
      const x=(pos[3*a]+pos[3*b])*.5, y=(pos[3*a+1]+pos[3*b+1])*.5, z=(pos[3*a+2]+pos[3*b+2])*.5;
      grad(x,y,z,g,.15);
      const d=clamp(field(x,y,z)*.56,-.19*h,.19*h);
      const i=pos.length/3;
      pos.push(x-g[0]*d,y-g[1]*d,z-g[2]*d);
      edges.set(key,i);
      return i;
    }
    const original=idx.slice();
    idx.length=0;
    for(let i=0;i<original.length;i+=3){
      let a=original[i],b=original[i+1],c=original[i+2];
      if(inside[a]+inside[b]+inside[c]<2){ idx.push(a,b,c); continue; }
      if(!inside[a]) [a,b,c]=[b,c,a];
      else if(!inside[b]) [a,b,c]=[c,a,b];
      const ab=split(a,b);
      if(!inside[c]) idx.push(a,ab,c,ab,b,c);
      else {
        const bc=split(b,c),ca=split(c,a);
        idx.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);
      }
    }
  }

  // nx/ny/nz：各轴格数（相邻块之间重叠一格，无缝拼接）
  // ex：粗网格块里要挖掉的盒子（那里改由精细网格负责）；pre：先隔 pre 格粗采样，确定全是岩石/全是水就跳过
  function meshChunk(ox, oy, oz, NX, NY, NZ, h, ex, pre, water) {
    const SX = NX + 2, SY = NY + 2, SZ = NZ + 2, SXY = SX * SY;
    if (pre) {
      const thr = pre * h * 1.35;
      let lo = false, hi = false, amb = false;
      for (let k = 0; k < SZ && !amb; k += k === SZ - 1 ? 1 : Math.min(pre, SZ - 1 - k))
        for (let j = 0; j < SY && !amb; j += j === SY - 1 ? 1 : Math.min(pre, SY - 1 - j))
          for (let i = 0; i < SX; i += i === SX - 1 ? 1 : Math.min(pre, SX - 1 - i)) {
            const v = field(ox + i * h, oy + j * h, oz + k * h);
            if (v > thr) hi = true; else if (v < -thr) lo = true; else { amb = true; break; }
            if (lo && hi) { amb = true; break; }
          }
      if (!amb) { if (water && hi) water.fill(1); return null; }
    }
    const vals = new Float32Array(SX * SY * SZ);
    let anyPos = false, anyNeg = false;
    for (let k = 0; k < SZ; k++) for (let j = 0; j < SY; j++) for (let i = 0; i < SX; i++) {
      const v = field(ox + i * h, oy + j * h, oz + k * h);
      vals[i + SX * j + SXY * k] = v;
      if (v > 0) anyPos = true; else anyNeg = true;
    }
    // 复用采样场。每 4³ 格合成一个连通单元，含边界和一圈容差，保留细洞入口。
    if (water) {
      if (!anyNeg) water.fill(1);
      else for (let z=0;z<7;z++) for (let y=0;y<7;y++) for (let x=0;x<7;x++) {
        scan: for (let k=z*4;k<=z*4+5;k++) for (let j=y*4;j<=y*4+5;j++) {
          let q=x*4+SX*j+SXY*k;
          for (let i=0;i<=5;i++) if (vals[q+i] > -h) {
            water[x+7*y+49*z]=1; break scan;
          }
        }
      }
    }
    if (!anyPos || !anyNeg) return null;
    const CX = NX + 1, CY = NY + 1, CZ = NZ + 1, CXY = CX * CY;
    const cellV = new Int32Array(CX * CY * CZ).fill(-1);
    const pos = [];
    const cv = new Float32Array(8);
    const cOff = CORNER.map(c => c[0] + SX * c[1] + SXY * c[2]);
    const inEx = (x, y, z) => {
      for (let b = 0; b < ex.length; b += 6)
        if (x >= ex[b] && x <= ex[b + 3] && y >= ex[b + 1] && y <= ex[b + 4] && z >= ex[b + 2] && z <= ex[b + 5]) return true;
      return false;
    };
    for (let k = 0; k < CZ; k++) for (let j = 0; j < CY; j++) for (let i = 0; i < CX; i++) {
      const base = i + SX * j + SXY * k;
      let mask = 0;
      for (let q = 0; q < 8; q++) { const v = vals[base + cOff[q]]; cv[q] = v; if (v > 0) mask |= 1 << q; }
      if (mask === 0 || mask === 255) continue;
      if (ex) {
        let all = true;
        for (let q = 0; q < 8 && all; q++) { const C = CORNER[q]; all = inEx(ox + (i + C[0]) * h, oy + (j + C[1]) * h, oz + (k + C[2]) * h); }
        if (all) continue;
      }
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (let q = 0; q < 12; q++) {
        const e0 = EDGES[q][0], e1 = EDGES[q][1];
        const v0 = cv[e0], v1 = cv[e1];
        if ((v0 > 0) === (v1 > 0)) continue;
        const t = v0 / (v0 - v1);
        const A = CORNER[e0], B = CORNER[e1];
        sx += A[0] + (B[0] - A[0]) * t; sy += A[1] + (B[1] - A[1]) * t; sz += A[2] + (B[2] - A[2]) * t; n++;
      }
      cellV[i + CX * j + CXY * k] = pos.length / 3;
      pos.push(ox + (i + sx / n) * h, oy + (j + sy / n) * h, oz + (k + sz / n) * h);
    }
    const idx = [];
    const cell = (i, j, k) => cellV[i + CX * j + CXY * k];
    const quad = (a, b, c, d, flip) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (!flip) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
    };
    for (let k = 0; k <= NZ; k++) for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const v0 = vals[i + SX * j + SXY * k];
      const s0 = v0 > 0;
      // x 方向边
      if (i <= NX - 1 && j >= 1 && k >= 1) {
        const s1 = vals[i + 1 + SX * j + SXY * k] > 0;
        if (s0 !== s1) quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), s0);
      }
      // y 方向边  (b=z, c=x)
      if (j <= NY - 1 && i >= 1 && k >= 1) {
        const s1 = vals[i + SX * (j + 1) + SXY * k] > 0;
        if (s0 !== s1) quad(cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1), s0);
      }
      // z 方向边  (b=x, c=y)
      if (k <= NZ - 1 && i >= 1 && j >= 1) {
        const s1 = vals[i + SX * j + SXY * (k + 1)] > 0;
        if (s0 !== s1) quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), s0);
      }
    }
    if (idx.length === 0) return null;
    // 远景只换索引。块交界的一圈顶点（包括细分后的中点）不合并。
    refineRooms(pos,idx,h);
    const nv = pos.length / 3;
    const P32 = new Float32Array(pos), NOR = new Int8Array(nv * 3), COL = new Uint8Array(nv * 3);
    const g = [0, 0, 0];
    for (let v = 0; v < nv; v++) {
      const x = P32[v * 3], y = P32[v * 3 + 1], z = P32[v * 3 + 2];
      grad(x, y, z, g);
      NOR[v * 3] = Math.round(g[0] * 127); NOR[v * 3 + 1] = Math.round(g[1] * 127); NOR[v * 3 + 2] = Math.round(g[2] * 127);
      // 环境光遮蔽（沿法线采样场值）
      const d1 = field(x + g[0] * 0.9, y + g[1] * 0.9, z + g[2] * 0.9);
      const d2 = field(x + g[0] * 2.6, y + g[1] * 2.6, z + g[2] * 2.6);
      let occ = Math.max(0, 0.9 - d1) * 0.9 + Math.max(0, 2.6 - d2) * 0.3;
      const ao = clamp(1 - occ * 0.55, 0.22, 1);
      // 岩石色调：低频变化（奶白石灰岩 / 灰 / 黄褐 / 深褐锰斑）
      const r1 = N3(x * 0.012 + 3.3, y * 0.03, z * 0.012), r2 = N3(x * 0.05, y * 0.09 + 7.7, z * 0.05);
      let cr = 0.86, cg = 0.82, cb = 0.73;
      const tg = clamp(r1 * 0.9 + 0.2, 0, 1);         // 灰
      cr -= 0.2 * tg; cg -= 0.17 * tg; cb -= 0.1 * tg;
      const tb = clamp(r2 * 1.4 - 0.3, 0, 1);         // 黄褐铁锈
      cr -= 0.02 * tb; cg -= 0.14 * tb; cb -= 0.26 * tb;
      if (y < -24) { const dk = clamp((-24 - y) / 18, 0, 0.45); cr *= 1 - dk * 0.6; cg *= 1 - dk * 0.62; cb *= 1 - dk * 0.6; } // 盐跃层以下岩壁更暗
      if (y < -85) { const abk = clamp((-85 - y) / 40, 0, 0.55); cr *= 1 - abk * 0.45; cg *= 1 - abk * 0.48; cb *= 1 - abk * 0.30; } // 百米禁区深暗玄武岩色调
      if (y > -0.4) {
        // 水线附近一圈深色水渍；往上井壁有青苔、蕨类留下的绿色；顶上地面是泥土和草
        const wl = Math.exp(-Math.pow((y - 0.15) / 0.45, 2));
        cr *= 1 - 0.45 * wl; cg *= 1 - 0.4 * wl; cb *= 1 - 0.35 * wl;
        // 水面以上的井壁：风化后更灰暗，雨水顺壁流下留下竖直的黑色水痕
        const ab = clamp((y - 0.2) / 1.2, 0, 1);
        const streak = clamp(N3(x * 0.7 + z * 0.13, y * 0.045, z * 0.7 - x * 0.11) * 1.6 + 0.15, 0, 1);
        const dim = 1 - ab * (0.38 + 0.4 * streak);
        cr *= dim; cg *= dim * 0.98; cb *= dim * 0.94;
        const moss = clamp((y - 1.2) / 5, 0, 1) * clamp(N3(x * 0.15, y * 0.25 + 3.1, z * 0.15) * 1.3 + 0.35, 0, 1);
        cr = cr * (1 - moss * 0.55) + 0.12 * moss; cg = cg * (1 - moss * 0.45) + 0.2 * moss; cb = cb * (1 - moss * 0.6) + 0.06 * moss;
        if (g[1] > 0.55 && y > 4.5) {
          const gr = clamp((g[1] - 0.55) / 0.3, 0, 1), nn = clamp(N3(x * 0.2 + 9, 2.2, z * 0.2) * 1.2 + 0.5, 0, 1);
          const tr = 0.2 + 0.12 * nn, tg2 = 0.28 + 0.08 * (1 - nn), tb2 = 0.1 + 0.05 * nn;
          cr = cr * (1 - gr) + tr * gr; cg = cg * (1 - gr) + tg2 * gr; cb = cb * (1 - gr) + tb2 * gr;
        }
      }
      COL[v * 3] = Math.round(cr * ao * 255); COL[v * 3 + 1] = Math.round(cg * ao * 255); COL[v * 3 + 2] = Math.round(cb * ao * 255);
    }
    const IDX = nv < 65536 ? new Uint16Array(idx) : new Uint32Array(idx);
    let far = null;
    if (water && !ex && nv > 128) {
      const map = new Map(), ids = new Uint32Array(nv);
      for (let v=0;v<nv;v++) {
        ids[v]=v;
        const x=(P32[3*v]-ox)/h, y=(P32[3*v+1]-oy)/h, z=(P32[3*v+2]-oz)/h;
        if (Math.min(x,y,z,NX+1-x,NY+1-y,NZ+1-z)<1.4) continue;
        // 只合并朝向相近的顶点，保留薄岩壁的两面。
        const key=Math.floor(x/2)+32*Math.floor(y/2)+1024*Math.floor(z/2);
        const a=map.get(key);
        if (a===undefined) map.set(key,v);
        else if (NOR[3*a]*NOR[3*v]+NOR[3*a+1]*NOR[3*v+1]+NOR[3*a+2]*NOR[3*v+2]>11500) ids[v]=a;
      }
      const reduced=[];
      for (let i=0;i<idx.length;i+=3) {
        const a=ids[idx[i]], b=ids[idx[i+1]], c=ids[idx[i+2]];
        if (a!==b && a!==c && b!==c) reduced.push(a,b,c);
      }
      if (reduced.length && reduced.length<idx.length*.8) far=new IDX.constructor(reduced);
    }
    return { pos: P32, nor: NOR, col: COL, idx: IDX, far };
  }

  return { setup, clearRocks, field, baseField, grad, meshChunk, N3, seedNoise,
    core: () => _core, domR: () => _domR, tight: () => _domSq };   // 最近一次 baseField 的中心线余量、洞径、是否窄洞
}
