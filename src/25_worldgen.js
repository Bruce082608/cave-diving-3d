// =====================================================================
//  大地图生成：多天坑 + 三层立体洞穴水网 + 竖井/螺旋/阶梯上下连接
//             + 丰富旁路连通小洞 + 曲折/分叉/垂直死胡同支洞 + 极限窄洞
// =====================================================================
const HALO_Y = -24;          // 盐跃层深度（淡水/咸水分界）
const WORLD_HALF = 400;

const CENOTE_NAMES = ['始源天坑', '双眼天坑', '翠鸟天坑', '落叶天坑', '黑井天坑', '月亮天坑'];
const CHAMBER_NAMES = ['水晶厅', '风铃厅', '寂静厅', '白瓷厅', '月光厅', '冰柱厅', '长廊厅', '王座厅', '雪花厅', '灯笼厅',
  '象牙厅', '幽蓝厅', '石林厅', '回声厅', '琥珀厅', '银幕厅', '天幕厅', '石笋林', '钟楼厅', '蜂巢厅', '羽毛厅', '烛台厅',
  '迷雾厅', '珍珠厅', '骨白厅', '星空厅', '镜湖厅', '帷幔厅', '石瀑厅', '螺旋厅', '天窗厅', '叠水厅', '竖井厅', '云梯厅',
  '深潭厅', '悬崖厅', '叠石厅', '暗井厅', '穹顶厅', '回廊厅'];
const ABYSS_CHAMBER_NAMES = ['百米深渊厅', '黑曜裂谷', '沉没祭坛', '窒息回廊', '虚妄厅', '深海之喉', '幻影穹顶', '绝渊厅', '暗流厅', '迷失厅'];

// 轻量空间索引：加速旁路/死胡同/窄洞生成时的实心岩石距离检测
function makePrimSpatial(prims) {
  const CS = 24;
  const map = new Map();
  const add = (idx) => {
    const o = idx * 12, t = prims[o];
    let x0, y0, z0, x1, y1, z1;
    if (t === 0) {
      const r = Math.max(prims[o + 7], prims[o + 8]) + 6;
      x0 = Math.min(prims[o + 1], prims[o + 4]) - r; x1 = Math.max(prims[o + 1], prims[o + 4]) + r;
      y0 = Math.min(prims[o + 2], prims[o + 5]) - r; y1 = Math.max(prims[o + 2], prims[o + 5]) + r;
      z0 = Math.min(prims[o + 3], prims[o + 6]) - r; z1 = Math.max(prims[o + 3], prims[o + 6]) + r;
    } else if (t === 1) {
      const m = 6;
      x0 = prims[o + 1] - prims[o + 4] - m; x1 = prims[o + 1] + prims[o + 4] + m;
      y0 = prims[o + 2] - prims[o + 5] - m; y1 = prims[o + 2] + prims[o + 5] + m;
      z0 = prims[o + 3] - prims[o + 6] - m; z1 = prims[o + 3] + prims[o + 6] + m;
    } else {
      const R = prims[o + 7] + prims[o + 8] + 10;
      x0 = prims[o + 1] - R; x1 = prims[o + 1] + R;
      y0 = prims[o + 2] - 8; y1 = 12;
      z0 = prims[o + 3] - R; z1 = prims[o + 3] + R;
    }
    const ix0 = Math.floor(x0 / CS), ix1 = Math.floor(x1 / CS);
    const iy0 = Math.floor(y0 / CS), iy1 = Math.floor(y1 / CS);
    const iz0 = Math.floor(z0 / CS), iz1 = Math.floor(z1 / CS);
    for (let z = iz0; z <= iz1; z++) for (let y = iy0; y <= iy1; y++) for (let x = ix0; x <= ix1; x++) {
      const k = (x + 256) + (z + 256) * 512 + (y + 64) * 262144;
      let a = map.get(k); if (!a) { a = []; map.set(k, a); }
      a.push(idx);
    }
  };
  let indexed = 0;
  const sync = () => {
    const n = (prims.length / 12) | 0;
    while (indexed < n) add(indexed++);
  };
  sync();
  const openApprox = (x, y, z) => {
    sync();
    const k = (Math.floor(x / CS) + 256) + (Math.floor(z / CS) + 256) * 512 + (Math.floor(y / CS) + 64) * 262144;
    const arr = map.get(k);
    if (!arr) return -20;
    let best = -20;
    for (let q = 0; q < arr.length; q++) {
      const o = arr[q] * 12, t = prims[o];
      let ins;
      if (t === 0) {
        const ax = prims[o + 1], ay = prims[o + 2], az = prims[o + 3];
        const abx = prims[o + 4] - ax, aby = prims[o + 5] - ay, abz = prims[o + 6] - az;
        const px = x - ax, py = y - ay, pz = z - az;
        const l2 = abx * abx + aby * aby + abz * abz;
        const tt = l2 > 1e-9 ? clamp((px * abx + py * aby + pz * abz) / l2, 0, 1) : 0;
        ins = prims[o + 7] + (prims[o + 8] - prims[o + 7]) * tt - Math.hypot(px - abx * tt, py - aby * tt, pz - abz * tt);
      } else if (t === 1) {
        const rx = prims[o + 4], ry = prims[o + 5], rz = prims[o + 6];
        const k0 = Math.hypot((x - prims[o + 1]) / rx, (y - prims[o + 2]) / ry, (z - prims[o + 3]) / rz);
        ins = (1 - k0) * Math.min(rx, ry, rz);
      } else {
        ins = Math.min(prims[o + 7] + prims[o + 8] + 2 - Math.hypot(x - prims[o + 1], z - prims[o + 3]), y - prims[o + 2] + 3);
      }
      if (ins > best) best = ins;
    }
    return best;
  };
  return { openApprox, sync };
}

// 独立随机流，改变地貌时不会重排已有洞口、窄洞或存档中的地点编号。
function addRoomPrimitive(prims, n, seed) {
  const rand = mulberry32(seed ^ Math.imul(n.id + 1, 0x45d9f3b));
  let relief = 0, phase = 0;
  if (['hall', 'chamber', 'grotto'].includes(n.type)) {
    const name = n.name;
    n.formation = /大教堂|回廊|穹顶|长廊|钟楼/.test(name) ? 'remains'
      : /巨人|石林|黑曜|悬崖|王座|祭坛|叠石/.test(name) ? 'organ'
      : /永夜|水晶|冰柱|幽蓝|琥珀|雪花|星空|地心|琉璃|幽晶/.test(name) ? 'crystal'
      : /风铃|帷幔|天幕|银幕|石瀑|羽毛/.test(name) ? 'drape'
      : /珍珠|白瓷|叠水|镜湖|云梯|骨白/.test(name) ? 'pool'
      : ['drape','crystal','organ','pool','remains'][Math.floor(rand() * 5)];
    relief = { remains:1, organ:2, drape:1, pool:2, crystal:3 }[n.formation];
    phase = (rand() < .5 ? 1 : -1) * (.1 + rand() * 6);
    n.crosswise = phase < 0;
  }
  prims.push(1, n.x, n.y, n.z, n.rx, n.ry, n.rz, relief, phase, 1, n.fk, 0);
}

// shared：false 为单机；true 为不带房主存档的联机；数组为房主单机生成时记下的打乱结果。
function generateWorld(seed, W, shared = false) {
  const raw = mulberry32(seed * 7919 + 13);
  let draws = 0;
  const rnd = () => { draws++; return raw(); };
  const gen = [], replay = Array.isArray(shared) ? shared : null;
  const put = (list, order) => { const out = order.map(i => list[i]); list.splice(0, list.length, ...out); return list; };
  const isPerm = (p, n) => Array.isArray(p) && p.length === n && new Set(p).size === n && p.every(i => Number.isInteger(i) && i >= 0 && i < n);
  function shuffle(list) {
    // 联机复现房主的单机洞穴：照抄排列，并消耗同样多的随机数
    const g = replay?.[gen.length];
    if (g && isPerm(g.p, list.length) && Number.isInteger(g.n) && g.n >= 0 && g.n < 1e5) {
      for (let i = 0; i < g.n; i++) rnd();
      gen.push(g);
      return put(list, g.p);
    }
    // 旧存档保留浏览器排序的随机序列，并记下结果。比较函数不看元素，给下标排序和给原数组排序结果相同。
    if (!shared) {
      const before = draws, order = list.map((_, i) => i).sort(() => rnd() - .5);
      gen.push({ p: order, n: draws - before });
      return put(list, order);
    }
    // 不带房主存档的联机不能让各浏览器的排序算法决定随机数消耗量。
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    gen.push(null);
    return list;
  }
  const R = (a, b) => a + (b - a) * rnd();
  const pick = (arr) => arr[(rnd() * arr.length) | 0];
  W.seedNoise(seed);
  const N2 = (x, z) => W.N3(x, 0.5, z);

  // ---------- 天坑 ----------
  const cenotes = [];
  cenotes.push({ x: 0, z: 0, R: R(17, 21) });
  for (let t = 0; t < 4000 && cenotes.length < 5; t++) {
    const x = R(-WORLD_HALF + 65, WORLD_HALF - 65), z = R(-WORLD_HALF + 65, WORLD_HALF - 65);
    if (cenotes.every(c => Math.hypot(c.x - x, c.z - z) > 220)) cenotes.push({ x, z, R: R(11, 19) });
  }
  cenotes.forEach((c, i) => {
    c.id = i; c.name = CENOTE_NAMES[i];
    c.bottom = -R(15, 22); c.bell = R(3, 8.5); c.mound = R(3, 6);
  });

  const hitsCenoteCol = (x, y, z, pad = 10) => {
    for (const c of cenotes) {
      if (y > c.bottom - 5 && Math.hypot(x - c.x, z - c.z) < c.R + c.bell + pad) return true;
    }
    return false;
  };

  // ---------- 四层立体节点（上层浅洞 / 中层盐跃迷宫 / 深层暗渊 / 百米极渊禁区） ----------
  const nodes = [];
  for (const c of cenotes) nodes.push({ x: c.x, y: c.bottom + 5.5, z: c.z, type: 'cenote', tier: 0, cen: c });

  const distCen = (x, z) => Math.min(...cenotes.map(c => Math.hypot(c.x - x, c.z - z)));
  const nodeClear3D = (x, y, z, tier, minSame = 70, min3D = 56) => {
    for (const n of nodes) {
      const dh = Math.hypot(n.x - x, n.z - z);
      const dv = Math.abs(n.y - y);
      if (n.type === 'cenote') {
        if (tier === 0 && dh < 62) return false;
        if (y > n.cen.bottom - 6 && dh < n.cen.R + n.cen.bell + 20) return false;
      }
      if (n.tier === tier && dh < minSame) return false;
      // 垂直叠层允许水平很近，只要竖向间距 >= 17 m
      if (dv < 17 && dh < min3D) return false;
      if (Math.hypot(dh, dv * 1.45) < 28) return false;
    }
    return true;
  };

  // 1) 上层节点（-11 ~ -23 m）：先在始源天坑附近确保 2 个较近的入口接点
  for (let t = 0; t < 600 && nodes.length < cenotes.length + 2; t++) {
    const ang = R(0, 6.283), d = R(64, 102);
    const x = Math.cos(ang) * d, z = Math.sin(ang) * d;
    const y = clamp(-13 - R(0, 7) + 2.5 * N2(x * 0.01, z * 0.01), -21, -11.5);
    if (nodeClear3D(x, y, z, 0, 66, 54)) nodes.push({ x, y, z, type: 'junction', tier: 0 });
  }
  const TARGET_T0 = cenotes.length + 17;
  for (let t = 0; t < 4500 && nodes.length < TARGET_T0; t++) {
    const x = R(-WORLD_HALF + 20, WORLD_HALF - 20), z = R(-WORLD_HALF + 20, WORLD_HALF - 20);
    const y = clamp(-13 - 7 * smooth(30, 320, distCen(x, z)) + 4.5 * N2(x * 0.008, z * 0.008) + R(-2.5, 2.5), -23, -11);
    if (nodeClear3D(x, y, z, 0, 74, 56)) nodes.push({ x, y, z, type: 'junction', tier: 0 });
  }

  // 2) 中层节点（-32 ~ -54 m）：先在若干上层节点正下方生成"垂直叠层节点"
  const stackedPairs = [];
  const upperNodes = nodes.filter(n => n.type !== 'cenote' && n.tier === 0);
  upperNodes.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  const stackSeeds0 = [upperNodes[0], ...shuffle(upperNodes.slice(1))];
  let madeMidStack = 0;
  for (const up of stackSeeds0) {
    if (!up || madeMidStack >= 6) break;
    const ang = R(0, 6.283), off = R(7, 24);
    const x = clamp(up.x + Math.cos(ang) * off, -WORLD_HALF + 30, WORLD_HALF - 30);
    const z = clamp(up.z + Math.sin(ang) * off, -WORLD_HALF + 30, WORLD_HALF - 30);
    const y = clamp(up.y - R(20, 30), -52, -33);
    if (!nodeClear3D(x, y, z, 1, 66, 52)) continue;
    const n = { x, y, z, type: 'junction', tier: 1, stackParent: up };
    nodes.push(n);
    stackedPairs.push([up, n]);
    madeMidStack++;
  }
  const TARGET_T1 = TARGET_T0 + 21;
  for (let t = 0; t < 5000 && nodes.length < TARGET_T1; t++) {
    const x = R(-WORLD_HALF + 20, WORLD_HALF - 20), z = R(-WORLD_HALF + 20, WORLD_HALF - 20);
    const y = clamp(-36 - 14 * smooth(40, 350, distCen(x, z)) + 6 * N2(x * 0.007 + 7.1, z * 0.007) + R(-4, 4), -55, -32);
    if (nodeClear3D(x, y, z, 1, 72, 54)) nodes.push({ x, y, z, type: 'junction', tier: 1 });
  }

  // 3) 深层节点（-62 ~ -90 m）：重度氮醉与高气体密度区
  const midNodes = shuffle(nodes.filter(n => n.tier === 1));
  let madeDeepStack = 0;
  for (const mid of midNodes) {
    if (madeDeepStack >= 6) break;
    if (distCen(mid.x, mid.z) < 55) continue;
    const ang = R(0, 6.283), off = R(6, 22);
    const x = clamp(mid.x + Math.cos(ang) * off, -WORLD_HALF + 35, WORLD_HALF - 35);
    const z = clamp(mid.z + Math.sin(ang) * off, -WORLD_HALF + 35, WORLD_HALF - 35);
    const y = clamp(mid.y - R(24, 34), -88, -62);
    if (!nodeClear3D(x, y, z, 2, 68, 52)) continue;
    const n = { x, y, z, type: 'junction', tier: 2, stackParent: mid };
    nodes.push(n);
    stackedPairs.push([mid, n]);
    madeDeepStack++;
  }
  const TARGET_T2 = TARGET_T1 + 16;
  for (let t = 0; t < 4500 && nodes.length < TARGET_T2; t++) {
    const x = R(-WORLD_HALF + 35, WORLD_HALF - 35), z = R(-WORLD_HALF + 35, WORLD_HALF - 35);
    if (distCen(x, z) < 50) continue;
    const y = clamp(-65 - 20 * smooth(50, 360, distCen(x, z)) + 7 * N2(x * 0.007 - 5.3, z * 0.007 + 9.4) + R(-5, 5), -90, -61);
    if (nodeClear3D(x, y, z, 2, 72, 54)) nodes.push({ x, y, z, type: 'junction', tier: 2 });
  }

  // 4) 百米禁区 / 极深渊层（-98 ~ -132 m）：高难度极限深海洞系，强氮醉、强碳醉与幻觉区！
  const deepNodes = shuffle(nodes.filter(n => n.tier === 2));
  let madeAbyssStack = 0;
  for (const dn of deepNodes) {
    if (madeAbyssStack >= 6) break;
    const ang = R(0, 6.283), off = R(6, 22);
    const x = clamp(dn.x + Math.cos(ang) * off, -WORLD_HALF + 40, WORLD_HALF - 40);
    const z = clamp(dn.z + Math.sin(ang) * off, -WORLD_HALF + 40, WORLD_HALF - 40);
    const y = clamp(dn.y - R(26, 38), -130, -98);
    if (!nodeClear3D(x, y, z, 3, 68, 52)) continue;
    const n = { x, y, z, type: 'junction', tier: 3, stackParent: dn };
    nodes.push(n);
    stackedPairs.push([dn, n]);
    madeAbyssStack++;
  }
  const TARGET_T3 = TARGET_T2 + 12;
  for (let t = 0; t < 4000 && nodes.length < TARGET_T3; t++) {
    const x = R(-WORLD_HALF + 45, WORLD_HALF - 45), z = R(-WORLD_HALF + 45, WORLD_HALF - 45);
    const y = clamp(-102 - 24 * smooth(60, 340, distCen(x, z)) + 7 * N2(x * 0.008 + 11.2, z * 0.008 - 4.7) + R(-5, 5), -132, -98);
    if (nodeClear3D(x, y, z, 3, 72, 54)) nodes.push({ x, y, z, type: 'junction', tier: 3 });
  }

  // 洞厅类型分配
  const inner = nodes.filter(n => n.type !== 'cenote');
  const midPool = inner.filter(n => n.tier === 1).sort((a, b) => distCen(b.x, b.z) - distCen(a.x, a.z));
  const deepPool = inner.filter(n => n.tier === 2).sort((a, b) => distCen(b.x, b.z) - distCen(a.x, a.z));
  const abyssPool = inner.filter(n => n.tier === 3).sort((a, b) => a.y - b.y);
  const hall1 = deepPool[Math.min(1, deepPool.length - 1)] || inner[0];
  const hall2 = midPool[Math.min(Math.floor(midPool.length * 0.35), midPool.length - 1)] || inner[1];
  const hall3 = abyssPool[Math.min(Math.floor(abyssPool.length * 0.4), abyssPool.length - 1)] || null;
  const halls = [hall1, hall2, hall3].filter(Boolean);
  halls.forEach(n => { n.type = 'hall'; });
  const deep = inner.filter(n => n.type === 'junction' && n.tier === 3).sort((a, b) => b.y - a.y)[0]
    || inner.filter(n => n.type === 'junction' && n.tier === 2).sort((a, b) => a.y - b.y)[0];
  if (deep) deep.type = 'abyss';
  // 叠层节点与百米禁区节点更高概率是大洞厅
  for (const n of inner) {
    if (n.type !== 'junction') continue;
    const prob = n.tier === 3 ? 0.65 : (n.stackParent || stackedPairs.some(p => p[0] === n)) ? 0.56 : 0.36;
    if (rnd() < prob) n.type = 'chamber';
  }
  const names = CHAMBER_NAMES.slice();
  const abNames = ABYSS_CHAMBER_NAMES.slice();
  for (let i = names.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [names[i], names[j]] = [names[j], names[i]]; }
  for (let i = abNames.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [abNames[i], abNames[j]] = [abNames[j], abNames[i]]; }
  let ni = 0, ani = 0;
  nodes.forEach((n, i) => {
    n.id = i;
    if (n.type === 'junction') { n.rx = R(4.8, 7.6); n.ry = R(3.3, 4.8); n.rz = R(4.8, 7.6); n.fk = 0.52; }
    else if (n.type === 'chamber') {
      n.rx = R(10, 18.5); n.ry = R(5.8, 9.5); n.rz = R(10, 18.5); n.fk = 0.58;
      n.name = n.tier === 3 ? abNames[ani++ % abNames.length] : names[ni++ % names.length];
    }
    else if (n.type === 'hall') {
      n.rx = R(26, 35); n.ry = R(13, 18); n.rz = R(24, 33); n.fk = 0.6;
      if (n === hall3) { n.name = '永夜殿'; n.y = clamp(n.y, -124, -104); }
      else if (n === hall1) { n.name = '大教堂'; n.y = clamp(n.y, -84, -66); }
      else { n.name = '巨人厅'; n.y = clamp(n.y, -50, -34); }
    }
    else if (n.type === 'abyss') { n.rx = R(13, 16); n.ry = R(8.5, 11); n.rz = R(13, 16); n.fk = 0; n.name = '无底竖井'; n.y = clamp(n.y, -106, -86); }
    else { n.rx = n.cen.R; n.ry = 6; n.rz = n.cen.R; n.name = n.cen.name; }
    n.adj = [];
  });

  // ---------- 3D 边连接：叠层垂直竖井 + 3D 最小生成树 + 多层回路 ----------
  const edges = [];
  const edgeKey = (i, j) => i < j ? i + '_' + j : j + '_' + i;
  const edgeSet = new Set();
  const par = nodes.map((_, i) => i);
  const find = (i) => par[i] === i ? i : (par[i] = find(par[i]));

  // 3D 线段避障：允许上层隧道从下层洞厅上方安全掠过！
  const segClear3D = (a, b) => {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const l2 = abx * abx + aby * aby + abz * abz;
    if (l2 < 1e-4) return false;
    for (const n of nodes) {
      if (n === a || n === b) continue;
      const t = clamp(((n.x - a.x) * abx + (n.y - a.y) * aby + (n.z - a.z) * abz) / l2, 0, 1);
      const px = a.x + abx * t, py = a.y + aby * t, pz = a.z + abz * t;
      if (n.type === 'cenote') {
        if (py > n.cen.bottom - 5 && Math.hypot(px - n.x, pz - n.z) < n.cen.R + n.cen.bell + 8) return false;
      } else {
        const rx = n.rx + 10, ry = n.ry + 8, rz = n.rz + 10;
        if (Math.hypot((px - n.x) / rx, (py - n.y) / ry, (pz - n.z) / rz) < 1) return false;
      }
    }
    return true;
  };
  const angleOk3D = (a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / l, uy = dy / l, uz = dz / l;
    for (const e of a.adj) {
      const o = nodes[e.other(a.id)];
      const ox = o.x - a.x, oy = o.y - a.y, oz = o.z - a.z;
      const ol = Math.hypot(ox, oy, oz) || 1;
      const dot = (ux * ox + uy * oy + uz * oz) / ol;
      if (dot > 0.90) return false;   // 3D 夹角 > ~26°
    }
    return true;
  };
  const addEdge = (i, j, meta = null) => {
    const k = edgeKey(i, j);
    if (edgeSet.has(k)) return null;
    edgeSet.add(k);
    const e = Object.assign({ a: i, b: j, other(u) { return u === this.a ? this.b : this.a; } }, meta || {});
    edges.push(e); nodes[i].adj.push(e); nodes[j].adj.push(e);
    if (find(i) !== find(j)) par[find(i)] = find(j);
    return e;
  };

  // 先建立所有预设的垂直叠层连接（竖井 / 螺旋竖道）
  for (const [up, dn] of stackedPairs) {
    if (segClear3D(up, dn)) addEdge(up.id, dn.id, { vertical: true });
  }

  // 收集 3D 候选边（同层 + 跨层 + 少量跨两层深竖井）
  const cand = [];
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i], b = nodes[j];
    if (a.type === 'cenote' && b.type === 'cenote') continue;
    const dh = Math.hypot(a.x - b.x, a.z - b.z);
    const dv = Math.abs(a.y - b.y);
    const d3 = Math.hypot(dh, dv);
    const dt = Math.abs(a.tier - b.tier);
    if (dt === 0 && dh < 168) {
      cand.push([d3, i, j, false]);
    } else if (dt === 1 && dh < 130 && d3 < 138) {
      // 坡度较陡的跨层连接适当给一点权重优势，形成丰富的上下通道
      const w = dh < 55 ? d3 * 0.85 : d3 * 1.02;
      cand.push([w, i, j, dh < 58 && dv >= 14]);
    } else if (dt === 2 && a.type !== 'cenote' && b.type !== 'cenote' && dh < 42 && dv >= 32) {
      // 罕见但震撼的跨两层直通大竖井！
      cand.push([d3 * 0.95, i, j, true]);
    }
  }
  cand.sort((p, q) => p[0] - q[0]);

  // 最小生成树（先严格避障，再放宽确保全图连通）
  for (const [, i, j, isVert] of cand) {
    if (find(i) !== find(j) && segClear3D(nodes[i], nodes[j])) addEdge(i, j, isVert ? { vertical: true } : null);
  }
  for (const [, i, j, isVert] of cand) {
    if (find(i) !== find(j)) addEdge(i, j, isVert ? { vertical: true } : null);
  }
  // 如果仍有极远孤立节点，找最近的 3D 节点连上
  for (let i = 1; i < nodes.length; i++) {
    if (find(i) === find(0)) continue;
    let bestJ = 0, bestD = Infinity;
    for (let j = 0; j < nodes.length; j++) {
      if (find(j) !== find(0)) continue;
      const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y, nodes[i].z - nodes[j].z);
      if (d < bestD) { bestD = d; bestJ = j; }
    }
    addEdge(i, bestJ);
  }

  // 额外增加跨层立体竖井与同层回路
  let extraCross = 0;
  for (const [w, i, j, isVert] of cand) {
    if (edgeSet.has(edgeKey(i, j))) continue;
    const a = nodes[i], b = nodes[j];
    const maxDegA = (a.type === 'hall' || a.type === 'chamber') ? 6 : a.type === 'cenote' ? 3 : 5;
    const maxDegB = (b.type === 'hall' || b.type === 'chamber') ? 6 : b.type === 'cenote' ? 3 : 5;
    if (a.adj.length >= maxDegA || b.adj.length >= maxDegB) continue;
    const dt = Math.abs(a.tier - b.tier);
    const dh = Math.hypot(a.x - b.x, a.z - b.z);
    if (dt >= 1 && extraCross < 14 && dh < 105 && rnd() < (isVert ? 0.65 : 0.42)) {
      if (segClear3D(a, b) && angleOk3D(a, b) && angleOk3D(b, a)) {
        addEdge(i, j, isVert ? { vertical: true } : null);
        extraCross++;
      }
    } else if (dt === 0 && dh < 145 && rnd() < 0.36) {
      if (segClear3D(a, b) && angleOk3D(a, b) && angleOk3D(b, a)) addEdge(i, j);
    }
  }

  // ---------- 3D 隧道路径（垂直竖井 / 螺旋降道 / 阶梯跌水 / 立体曲廊） ----------
  const prims = [];
  const pushCap = (p, q, hs, fk, ex = 0) => prims.push(0, p.x, p.y, p.z, q.x, q.y, q.z, p.r, q.r, hs, fk, ex);
  const tunnels = [];
  for (const e of edges) {
    const A = nodes[e.a], B = nodes[e.b];
    const isCen = A.type === 'cenote' || B.type === 'cenote';
    const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
    const L = Math.hypot(dx, dz);
    const L3 = Math.hypot(dx, dy, dz);
    const slope = Math.abs(dy) / (L + 0.5);
    const sideX = L > 0.5 ? -dz / L : 1, sideZ = L > 0.5 ? dx / L : 0;

    let style = 'normal';
    if (!isCen && Math.abs(dy) >= 14 && (e.vertical || slope > 0.48)) {
      const sr = rnd();
      style = sr < 0.56 ? 'shaft' : sr < 0.88 ? 'spiral' : 'cascade';
    } else if (!isCen && Math.abs(dy) >= 11 && slope > 0.22 && rnd() < 0.55) {
      style = 'cascade';
    }

    const roll = rnd();
    let kind = roll < 0.28 ? 'wide' : roll < 0.78 ? 'medium' : 'narrow';
    if (isCen) kind = 'wide';
    if (style === 'shaft') kind = roll < 0.4 ? 'wide' : 'medium';

    const baseR = style === 'shaft' ? R(2.6, 4.1)
      : style === 'spiral' ? R(2.3, 3.4)
      : kind === 'wide' ? R(4.1, 6.0) : kind === 'medium' ? R(2.6, 3.8) : R(1.65, 2.25);
    const hs = (style === 'shaft' || style === 'spiral') ? R(0.88, 0.98) : kind === 'narrow' ? R(0.76, 0.9) : R(0.56, 0.74);
    const fk = style === 'shaft' ? 0 : style === 'spiral' ? 0.15 : kind === 'narrow' ? 0.22 : R(0.48, 0.68);

    const pts = [];
    let restr = null;

    if (style === 'shaft') {
      // 垂直/近垂直大竖井：带自然弯曲、凹凸岩壁和上下喇叭口
      const nSeg = Math.max(7, Math.round(L3 / 3.2));
      const wx = R(1.2, 3.6), wz = R(1.2, 3.6), phx = R(0, 6.28), phz = R(0, 6.28), wf = R(0.8, 1.8);
      for (let s = 0; s <= nSeg; s++) {
        const t = s / nSeg, env = Math.sin(Math.PI * t);
        const x = A.x + dx * t + wx * Math.sin(wf * 6.283 * t + phx) * env;
        const z = A.z + dz * t + wz * Math.sin(wf * 6.283 * t + phz) * env;
        let y = A.y + dy * t;
        if (!isCen) y = Math.min(y, -7.8);
        const flare = 1 + 0.36 * Math.pow(1 - env, 2.2);
        const r = baseR * flare * (0.82 + 0.38 * (0.5 + 0.5 * W.N3(t * 4.5 + e.a, e.b * 0.41, 3.7)));
        pts.push({ x, y, z, r });
      }
    } else if (style === 'spiral') {
      // 螺旋竖道：盘旋 210°~340° 下降/上升，极强 3D 纵深感
      const turns = R(0.62, 0.96) * (rnd() < 0.5 ? 1 : -1);
      const rad = R(6.5, 12.5);
      const ang0 = R(0, 6.283);
      const arcLen = Math.hypot(L3, Math.abs(turns) * 6.283 * rad * 0.65);
      const nSeg = Math.max(12, Math.round(arcLen / 3.8));
      for (let s = 0; s <= nSeg; s++) {
        const t = s / nSeg, env = Math.sin(Math.PI * t);
        const a = ang0 + turns * 6.283 * t;
        const ox = Math.cos(a) * rad * env, oz = Math.sin(a) * rad * env;
        const x = A.x + dx * t + ox;
        const z = A.z + dz * t + oz;
        let y = A.y + dy * t + 1.4 * Math.sin(6.283 * t) * env;
        if (!isCen) y = Math.min(y, -7.8);
        const r = baseR * (0.82 + 0.36 * (0.5 + 0.5 * W.N3(t * 5 + e.a, e.b * 0.33, 5.1)));
        pts.push({ x, y, z, r });
      }
    } else {
      // 阶梯跌水廊道 或 立体波浪主廊
      const nSeg = Math.max(6, Math.round(L3 / 4.4));
      const amp1 = R(4, 14) * Math.min(1.35, L / 105), f1 = R(0.7, 1.5), ph1 = R(0, 6.28);
      const amp2 = R(1.5, 4.5), f2 = R(2.2, 4.6), ph2 = R(0, 6.28);
      const vamp = style === 'cascade' ? R(0.6, 1.8) : R(1.8, 5.2), vf = R(0.9, 2.6), vph = R(0, 6.28);
      const stepCount = style === 'cascade' ? (Math.abs(dy) > 22 ? 3 : 2) : 1;
      const drop = R(0.32, 0.68);
      restr = (kind !== 'wide' && style === 'normal' && rnd() < 0.28) ? { t: R(0.25, 0.75), w: R(0.03, 0.065), r: R(1.18, 1.42) } : null;
      for (let s = 0; s <= nSeg; s++) {
        const t = s / nSeg, env = Math.sin(Math.PI * t);
        const lat = (amp1 * Math.sin(f1 * 6.283 * t + ph1) + amp2 * Math.sin(f2 * 6.283 * t + ph2)) * env;
        let ty = t;
        if (style === 'cascade') {
          // 多级台阶式陡降：每段陡降 + 平台过渡
          const u = t * stepCount;
          const k = Math.floor(u), frac = u - k;
          ty = (k + smooth(0.32, 0.68, frac)) / stepCount;
        } else if (slope > 0.3) {
          ty = smooth(drop - 0.1, drop + 0.1, t);
        }
        const vy = vamp * Math.sin(vf * 6.283 * t + vph) * env;
        let r = baseR * (0.78 + 0.44 * (0.5 + 0.5 * W.N3(t * 4 + e.a, e.b * 0.37, 2.2)));
        if (isCen) {
          const tc = A.type === 'cenote' ? t : 1 - t;
          r *= 1 + 0.65 * (1 - smooth(0.0, 0.3, tc));
        }
        if (restr) {
          const k = 1 - smooth(restr.w, restr.w * 2.2, Math.abs(t - restr.t));
          r = lerp(r, restr.r, k);
        }
        let py = A.y + dy * ty + vy;
        if (!isCen) py = Math.min(py, -7.8);
        pts.push({ x: A.x + dx * t + sideX * lat, y: py, z: A.z + dz * t + sideZ * lat, r });
      }
    }

    for (let s = 0; s < pts.length - 1; s++) {
      const p = pts[s], q = pts[s + 1];
      const sl = Math.abs(q.y - p.y) / (Math.hypot(q.x - p.x, q.z - p.z) + 0.01);
      pushCap(p, q, sl > 0.72 ? 0.96 : hs, sl > 0.72 ? 0 : fk);
    }
    const len = pts.reduce((s, p, i) => i ? s + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y, p.z - pts[i - 1].z) : 0, 0);
    const tun = { e, kind, style, pts, restr, decorated: rnd() < 0.42, len };
    e.tun = tun; e.len = len;
    tunnels.push(tun);
  }

  // ---------- 洞厅与天坑图元（提前写入，供旁路/死胡同/窄洞避障查询） ----------
  for (const n of nodes) {
    if (n.type === 'cenote') {
      const c = n.cen;
      prims.push(2, c.x, c.bottom, c.z, 0, 0, 0, c.R, c.bell, c.mound, 0, 0);
    } else {
      addRoomPrimitive(prims, n, seed);
    }
    if (n.type === 'abyss') {   // 无底竖井直插 -128 m 极渊井底
      n.shaftBottom = -128;
      let y = n.y - n.ry * 0.45, r = R(5.8, 7.4);
      let px = n.x, pz = n.z;
      const shaftPts = [{ x: px, y, z: pz, r }];
      while (y > n.shaftBottom) {
        const ny = Math.max(n.shaftBottom, y - 6);
        const qx = px + R(-1.6, 1.6), qz = pz + R(-1.6, 1.6);
        const nr = clamp(r * R(0.92, 1.06), 4.4, 7.8);
        prims.push(0, px, y, pz, qx, ny, qz, r, nr, 1, 0, 0);
        px = qx; pz = qz; y = ny; r = nr;
        shaftPts.push({ x: px, y, z: pz, r });
      }
      prims.push(1, px, n.shaftBottom - 2, pz, 9, 5, 9, 0, 0, 1, 0.5, 0);
      n.shaftX = px; n.shaftZ = pz; n.shaftPts = shaftPts;
    }
  }

  const sp = makePrimSpatial(prims);

  // ---------- 旁路连通小洞（通往主路 / 跨层穿洞 / 主路侧翼迂回） ----------
  const bypasses = [];
  const tpsAll = [];
  tunnels.forEach((t, ti) => {
    for (let i = 2; i <= t.pts.length - 3; i++) {
      const p = t.pts[i];
      if (p.y < -9.5 && !hitsCenoteCol(p.x, p.y, p.z, 8)) tpsAll.push({ p, ti, i, t });
    }
  });
  const pathClear = (pts, endSkip = 5.5, rockMargin = -1.35) => {
    let acc = 0;
    const ss = [0];
    for (let i = 1; i < pts.length; i++) {
      acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
      ss.push(acc);
    }
    if (acc < 12) return false;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      for (let k = 0; k < 2; k++) {
        const t = k * 0.5;
        const x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t), z = lerp(a.z, b.z, t);
        if (y > -7.2 || y < -136) return false;
        if (hitsCenoteCol(x, y, z, 7)) return false;
        const dEnd = Math.min(lerp(ss[i], ss[i + 1], t), acc - lerp(ss[i], ss[i + 1], t));
        if (dEnd > endSkip && sp.openApprox(x, y, z) > rockMargin) return false;
      }
    }
    return true;
  };
  const makeSideCurve = (A, B, opt) => {
    const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
    const Lh = Math.hypot(dx, dz), L3 = Math.hypot(dx, dy, dz);
    const sx = Lh > 0.5 ? -dz / Lh : Math.cos(opt.ang || 0);
    const sz = Lh > 0.5 ? dx / Lh : Math.sin(opt.ang || 0);
    const nSeg = Math.max(5, Math.round((L3 + Math.abs(opt.bow || 0) * 1.4) / 3.4));
    const ph = R(0, 6.28), f = R(0.9, 1.9), wig = R(1.0, 2.8);
    const pts = [];
    for (let s = 0; s <= nSeg; s++) {
      const t = s / nSeg, env = Math.sin(Math.PI * t);
      const lat = (opt.bow || 0) * env + wig * Math.sin(f * 6.283 * t + ph) * env;
      const vy = (opt.vbow || 0) * env + (opt.vwig || 0.8) * Math.sin(1.4 * 6.283 * t + ph * 1.3) * env;
      const flare = 1 + 0.35 * Math.pow(1 - env, 2.5);
      const r = opt.r * flare * (0.85 + 0.3 * Math.sin(6.283 * 1.7 * t + ph));
      pts.push({
        x: A.x + dx * t + sx * lat,
        y: clamp(A.y + dy * t + vy, -135, -7.5),
        z: A.z + dz * t + sz * lat,
        r,
      });
    }
    return pts;
  };
  const commitBypass = (pts, kind) => {
    for (let s = 0; s < pts.length - 1; s++) {
      const p = pts[s], q = pts[s + 1];
      const sl = Math.abs(q.y - p.y) / (Math.hypot(q.x - p.x, q.z - p.z) + 0.01);
      pushCap(p, q, sl > 0.65 ? 0.94 : 0.78, sl > 0.65 ? 0 : 0.25);
    }
    sp.sync();
    bypasses.push({ pts, kind });
  };

  // 旁路 A：上下穿层小竖洞（在隧道顶/底钻出小洞，直通上方或下方另一条水道！）
  for (let tries = 0, made = 0; tries < 700 && made < 12; tries++) {
    const a = pick(tpsAll);
    const candB = [];
    for (let k = 0; k < tpsAll.length; k++) {
      const b = tpsAll[k];
      if (b.ti === a.ti) continue;
      const dh = Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z);
      const dv = Math.abs(b.p.y - a.p.y);
      if (dh < 26 && dv >= 12 && dv <= 32) candB.push(b);
    }
    if (!candB.length) continue;
    const b = pick(candB);
    const pts = makeSideCurve(a.p, b.p, { bow: R(-4, 4), vbow: 0, vwig: 0.4, r: R(1.5, 2.05), ang: R(0, 6.28) });
    if (!pathClear(pts, 5.2, -1.2)) continue;
    commitBypass(pts, 'vert_bypass');
    made++;
  }

  // 旁路 B：主路侧翼迂回旁道（离开主路向外/上下拱起一圈后再汇回主路，提供多条路线与探索感）
  for (let tries = 0, made = 0; tries < 550 && made < 12; tries++) {
    const tun = pick(tunnels);
    if (tun.pts.length < 9) continue;
    const i0 = 1 + ((rnd() * (tun.pts.length - 7)) | 0);
    const span = Math.min(tun.pts.length - 2 - i0, 4 + ((rnd() * 7) | 0));
    if (span < 4) continue;
    const A = tun.pts[i0], B = tun.pts[i0 + span];
    if (A.y > -10 || B.y > -10) continue;
    const d3 = Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z);
    if (d3 < 16 || d3 > 58) continue;
    const sgn = rnd() < 0.5 ? 1 : -1;
    const vMode = rnd();
    const bow = sgn * R(10, 22);
    const vbow = vMode < 0.35 ? R(6, 13) : vMode < 0.7 ? -R(6, 14) : R(-3, 3);
    const pts = makeSideCurve(A, B, { bow, vbow, vwig: 1.2, r: R(1.5, 2.2) });
    if (!pathClear(pts, 5.8, -1.35)) continue;
    commitBypass(pts, 'loop_bypass');
    made++;
  }

  // 旁路 C：跨道连通小洞（把两条相邻不同隧道或洞厅侧壁连起来）
  for (let tries = 0, made = 0; tries < 600 && made < 10; tries++) {
    const a = pick(tpsAll);
    const candB = [];
    for (let k = 0; k < tpsAll.length; k++) {
      const b = tpsAll[k];
      if (b.ti === a.ti) continue;
      const d3 = Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y, b.p.z - a.p.z);
      if (d3 >= 20 && d3 <= 54) candB.push(b);
    }
    if (!candB.length) continue;
    const b = pick(candB);
    const pts = makeSideCurve(a.p, b.p, { bow: (rnd() < 0.5 ? 1 : -1) * R(4, 13), vbow: R(-6, 6), vwig: 1.2, r: R(1.5, 2.15) });
    if (!pathClear(pts, 5.8, -1.35)) continue;
    commitBypass(pts, 'cross_bypass');
    made++;
  }

  // ---------- 丰富死胡同小洞（曲折盲洞 + 分叉死胡同 + 垂直盲烟囱/盲深坑 + 终端小洞龛） ----------
  const spurs = [];
  const spurSources = [];
  for (const t of tunnels) for (let i = 2; i < t.pts.length - 2; i++) if (t.pts[i].y < -10) spurSources.push({ p: t.pts[i], q: t.pts[i + 1] });
  for (const bp of bypasses) for (let i = 1; i < bp.pts.length - 1; i++) if (bp.pts[i].y < -10) spurSources.push({ p: bp.pts[i], q: bp.pts[i + 1] });

  const traceDeadEnd = (startPt, ang0, vdir0, len, r0, vertBias = 0) => {
    const stepLen = 3.5;
    const steps = Math.max(4, Math.round(len / stepLen));
    let ang = ang0, vdir = vdir0;
    let prev = { x: startPt.x, y: startPt.y, z: startPt.z, r: r0 };
    const pts = [prev];
    let dist = 0;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      ang += R(-0.38, 0.38);
      if (vertBias === 0) vdir = clamp(vdir + R(-0.14, 0.14), -0.5, 0.45);
      else vdir = clamp(vdir + R(-0.08, 0.08), vertBias > 0 ? 0.45 : -0.96, vertBias > 0 ? 0.96 : -0.45);
      const hz = Math.sqrt(Math.max(0.04, 1 - vdir * vdir));
      const nx = prev.x + Math.cos(ang) * hz * stepLen;
      const ny = prev.y + vdir * stepLen;
      const nz = prev.z + Math.sin(ang) * hz * stepLen;
      if (ny > -7.5 || ny < -136 || hitsCenoteCol(nx, ny, nz, 8)) break;
      dist += stepLen;
      // 离开母洞 6 m 以后若太靠近其他已有空间，提前收口（保持真正的死胡同，不乱穿墙）
      if (dist > 6.5 && sp.openApprox(nx, ny, nz) > -1.8) break;
      const r = lerp(r0, 0.85, t * t * 0.85) * (0.88 + 0.24 * rnd());
      const q = { x: nx, y: ny, z: nz, r };
      pts.push(q);
      prev = q;
    }
    return pts;
  };
  const commitSpur = (pts, kind, allowPocket = true) => {
    if (pts.length < 4) return false;
    const end = pts[pts.length - 1];
    // 先在写入本条支洞自身图元之前检测终端周围是否为实心岩石，再决定是否雕刻终端小洞龛
    const makePocket = allowPocket && rnd() < 0.46 && end.y < -11 && end.y > -134 && !hitsCenoteCol(end.x, end.y, end.z, 10) && sp.openApprox(end.x, end.y, end.z) < -3.4;
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      const sl = Math.abs(q.y - p.y) / (Math.hypot(q.x - p.x, q.z - p.z) + 0.01);
      pushCap(p, q, sl > 0.65 ? 0.94 : 0.8, sl > 0.65 ? 0 : 0.3);
    }
    let pocket = null;
    if (makePocket) {
      const rx = R(2.6, 4.1), ry = R(2.1, 3.2), rz = R(2.6, 4.1);
      prims.push(1, end.x, end.y, end.z, rx, ry, rz, 0, 0, 1, 0.45, 0);
      pocket = { x: end.x, y: end.y, z: end.z, rx, ry, rz };
    }
    sp.sync();
    spurs.push({ pts, kind, pocket });
    return true;
  };

  // 死胡同 A：曲折水平/斜向盲支洞（~36 条）
  for (let tries = 0, made = 0; tries < 240 && made < 36; tries++) {
    const src = pick(spurSources);
    const p0 = src.p, p1 = src.q;
    const ang = Math.atan2(p1.z - p0.z, p1.x - p0.x) + (rnd() < 0.5 ? 1 : -1) * R(0.75, 1.9);
    const r0 = Math.min(p0.r * 0.78, R(1.65, 2.75));
    const pts = traceDeadEnd(p0, ang, R(-0.36, 0.30), R(16, 52), r0, 0);
    if (commitSpur(pts, 'deadend', true)) made++;
  }

  // 死胡同 B：分叉死胡同系统（进去后还会分岔，极强探索欲！~16 组）
  for (let tries = 0, made = 0; tries < 180 && made < 16; tries++) {
    const src = pick(spurSources);
    const p0 = src.p, p1 = src.q;
    const ang = Math.atan2(p1.z - p0.z, p1.x - p0.x) + (rnd() < 0.5 ? 1 : -1) * R(0.85, 1.85);
    const r0 = Math.min(p0.r * 0.78, R(1.85, 2.8));
    const trunk = traceDeadEnd(p0, ang, R(-0.28, 0.24), R(22, 42), r0, 0);
    if (!commitSpur(trunk, 'fork', true)) continue;
    // 在主干中后段分出 1~2 条分支盲洞
    const fi = Math.max(2, Math.floor(trunk.length * R(0.45, 0.72)));
    const fp = trunk[fi], fq = trunk[Math.min(trunk.length - 1, fi + 1)];
    const fang = Math.atan2(fq.z - fp.z, fq.x - fp.x);
    for (let b = 0; b < 2; b++) {
      const sgn = b === 0 ? 1 : -1;
      const bpts = traceDeadEnd(fp, fang + sgn * R(0.7, 1.45), R(-0.4, 0.35), R(13, 30), Math.max(1.35, fp.r * 0.82), 0);
      commitSpur(bpts, 'fork_branch', b === 0);
    }
    made++;
  }

  // 死胡同 C：垂直盲烟囱（向上）与垂直盲深坑（向下）（~22 条）
  for (let tries = 0, made = 0; tries < 220 && made < 22; tries++) {
    const src = pick(spurSources);
    const p0 = src.p;
    const goUp = p0.y < -26 ? rnd() < 0.52 : false;   // 太浅就只往下钻
    const vdir = goUp ? R(0.68, 0.94) : -R(0.68, 0.94);
    const r0 = Math.min(p0.r * 0.76, R(1.6, 2.45));
    const pts = traceDeadEnd(p0, R(0, 6.283), vdir, R(14, 28), r0, goUp ? 1 : -1);
    if (commitSpur(pts, goUp ? 'chimney_up' : 'pit_down', true)) made++;
  }

  const { squeezes, hiddenAbyss } = buildExtremes(seed, nodes, tunnels, prims, sp);

  const P = new Float32Array(prims);
  let minX = 1e9, minY = 1e9, minZ = 1e9, maxX = -1e9, maxZ = -1e9;
  const grow = (x, y, z, r) => {
    minX = Math.min(minX, x - r); maxX = Math.max(maxX, x + r);
    minY = Math.min(minY, y - r); minZ = Math.min(minZ, z - r); maxZ = Math.max(maxZ, z + r);
  };
  for (let i = 0; i < P.length; i += 12) {
    const t = P[i];
    if (t === 0) { const r = Math.max(P[i + 7], P[i + 8]); grow(P[i + 1], P[i + 2], P[i + 3], r); grow(P[i + 4], P[i + 5], P[i + 6], r); }
    else if (t === 1) grow(P[i + 1], P[i + 2], P[i + 3], Math.max(P[i + 4], P[i + 5], P[i + 6]));
    else grow(P[i + 1], P[i + 2], P[i + 3], P[i + 7] + P[i + 8] + 58);
  }
  const lowY = hiddenAbyss ? Math.min(-165, hiddenAbyss.y - hiddenAbyss.ry - 12) : Math.max(minY - 12, -165);
  const bounds = [minX - 10, lowY, minZ - 10, maxX + 10, 56, maxZ + 10];
  return { seed, cenotes, nodes, edges, tunnels, bypasses, spurs, squeezes, hiddenAbyss, prims: P, bounds, gen: shared === false ? gen : null };
}

// ---------- 极限地形：只够一个人挤过去的窄洞、藏在窄洞后的密室、通往百米深处的针眼 ----------
// 窄洞图元 extra=1（窄段：噪声小、并集过渡很硬，保证真的窄），extra=2（喇叭口过渡段）。
const SQUEEZE_NAMES = ['鼠道', '钥匙孔', '咽喉', '夹心缝', '猫耳洞', '狗洞', '剃刀缝', '老鼠尾', '一线天', '断层缝', '针孔道'];
const GROTTO_NAMES = ['琉璃密室', '骨白密室', '琥珀密室', '幽晶密室', '深缝底室', '暗渊密室'];
const SQ_NARROW = 1.3;   // 半径小于它的段按精细网格生成

function buildExtremes(seed, nodes, tunnels, prims, sp) {
  const xr = mulberry32(seed * 131 + 77);
  const XR = (a, b) => a + (b - a) * xr();
  const squeezes = [];
  const openApprox = sp.openApprox;

  // 中心线：两端喇叭口（rA/rB）收成窄段；窄段里有 1~3 道更紧的卡口
  const route = (A, B, o) => {
    const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, L = Math.hypot(dx, dy, dz);
    let sx = -dz, sz = dx, sl = Math.hypot(sx, sz);
    if (sl < 1e-3) { sx = 1; sz = 0; sl = 1; }
    sx /= sl; sz /= sl;
    const n = Math.max(4, Math.round(L / 2.2));
    const ph = XR(0, 6.28), f = XR(0.6, 1.3), wa = Math.min(1.8, L * 0.07) * (o.wig == null ? 1 : o.wig);
    const pinch = XR(1.1, 2.3), pph = XR(0, 6.28);
    const pts = [];
    let acc = 0;
    for (let s = 0; s <= n; s++) {
      const t = s / n, env = Math.sin(Math.PI * t);
      const lat = wa * Math.sin(2 * Math.PI * f * t + ph) * env;
      const vy = (o.vert ? 0 : 0.5) * Math.sin(2 * Math.PI * 1.3 * t + ph * 1.7) * env;
      const p = { x: A.x + dx * t + sx * lat, y: A.y + dy * t + vy, z: A.z + dz * t + sz * lat };
      if (s) { const q = pts[s - 1]; acc += Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); }
      p.s = acc;
      pts.push(p);
    }
    for (const p of pts) {
      const d = Math.min(p.s, acc - p.s);
      const fl = smooth(0.4, o.flare || 3.6, d);
      const rEnd = p.s < acc / 2 ? o.rA : o.rB;
      const rN = o.rN + 0.26 * Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * pinch * p.s / acc + pph), 2);
      p.r = lerp(rEnd, rN, fl); p.hs = lerp(1, o.hs, fl); p.d = d;
    }
    pts.len = acc;
    return pts;
  };
  // 窄段必须埋在实心岩石里（离其他洞穴至少 2.5 m），否则就不是"窄洞"了
  const valid = (pts, extra) => {
    for (let s = 0; s < pts.length - 1; s++) {
      const p = pts[s], q = pts[s + 1];
      for (let k = 0; k < 3; k++) {
        const t = k / 3, d = lerp(p.d, q.d, t);
        const x = lerp(p.x, q.x, t), y = lerp(p.y, q.y, t), z = lerp(p.z, q.z, t);
        if (y > -7.5) return false;
        if (d > 4.6 && openApprox(x, y, z) > -2.5) return false;
      }
    }
    return !extra || extra();
  };
  const commit = (pts, meta) => {
    for (let s = 0; s < pts.length - 1; s++) {
      const p = pts[s], q = pts[s + 1];
      const flag = Math.min(p.r, q.r) < SQ_NARROW ? 1 : 2;
      prims.push(0, p.x, p.y, p.z, q.x, q.y, q.z, p.r, q.r, (p.hs + q.hs) / 2, 0, flag);
    }
    sp.sync();
    const nar = pts.filter(p => p.r < SQ_NARROW);
    const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (const p of nar) {
      const m = p.r + 2.0;
      box[0] = Math.min(box[0], p.x - m); box[1] = Math.min(box[1], p.y - m); box[2] = Math.min(box[2], p.z - m);
      box[3] = Math.max(box[3], p.x + m); box[4] = Math.max(box[4], p.y + m); box[5] = Math.max(box[5], p.z + m);
    }
    let narrowLen = 0;
    for (let s = 1; s < pts.length; s++) if (pts[s].r < SQ_NARROW && pts[s - 1].r < SQ_NARROW) narrowLen += pts[s].s - pts[s - 1].s;
    const minR = Math.min(...pts.map(p => p.r));
    const sq = Object.assign({ id: squeezes.length, pts: pts.map(p => ({ x: p.x, y: p.y, z: p.z, r: p.r, hs: p.hs })), box, narrowLen, minR }, meta);
    sq.gap = meta.hs < 1 ? 2 * minR * meta.hs / (0.5 + 0.5 * meta.hs) : 2 * minR;
    squeezes.push(sq);
    return sq;
  };
  const addGrotto = (x, y, z, rx, ry, rz, name) => {
    const n = { x, y, z, type: 'grotto', tier: y > -26 ? 0 : y > -56 ? 1 : y > -94 ? 2 : 3, rx, ry, rz, fk: 0.5, name, adj: [], id: nodes.length };
    nodes.push(n);
    addRoomPrimitive(prims, n, seed);
    sp.sync();
    return n;
  };
  const sqNames = SQUEEZE_NAMES.slice();
  for (let i = sqNames.length - 1; i > 0; i--) { const j = (xr() * (i + 1)) | 0; [sqNames[i], sqNames[j]] = [sqNames[j], sqNames[i]]; }
  let sni = 0;
  const nextName = () => sqNames[sni++ % sqNames.length];
  const nearNode = (x, y, z, m) => nodes.some(n => n.type !== 'cenote' && Math.hypot((x - n.x) / (n.rx + m), (y - n.y) / (n.ry + m), (z - n.z) / (n.rz + m)) < 1);
  const shape = () => xr() < 0.4 ? { hs: XR(0.56, 0.62), rN: XR(0.86, 0.93) } : { hs: 1, rN: XR(0.57, 0.63) };

  // 1) 捷径：两条相邻或上下叠加的隧道之间的窄缝（5 条，包含斜向/上下穿层窄缝）
  const tps = [];
  tunnels.forEach((t, ti) => t.pts.forEach((p, i) => { if (i >= 2 && i <= t.pts.length - 3 && p.y < -10) tps.push({ p, ti, i }); }));
  for (let tries = 0, made = 0; tries < 420 && made < 5; tries++) {
    const a = tps[(xr() * tps.length) | 0];
    if (nearNode(a.p.x, a.p.y, a.p.z, 8)) continue;
    const cand = tps.filter(b => {
      if (b.ti === a.ti && Math.abs(b.i - a.i) < 12) return false;
      const d3 = Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y, b.p.z - a.p.z);
      return d3 > 13 && d3 < 30 && Math.abs(b.p.y - a.p.y) < 18 && !nearNode(b.p.x, b.p.y, b.p.z, 8);
    });
    if (!cand.length) continue;
    const b = cand[(xr() * cand.length) | 0];
    const ux = b.p.x - a.p.x, uy = b.p.y - a.p.y, uz = b.p.z - a.p.z, ul = Math.hypot(ux, uy, uz);
    const A = { x: a.p.x + ux / ul * a.p.r * 0.5, y: a.p.y + uy / ul * a.p.r * 0.5, z: a.p.z + uz / ul * a.p.r * 0.5 };
    const B = { x: b.p.x - ux / ul * b.p.r * 0.5, y: b.p.y - uy / ul * b.p.r * 0.5, z: b.p.z - uz / ul * b.p.r * 0.5 };
    const isSteep = Math.abs(uy) > ul * 0.55;
    const sh = isSteep ? { hs: 1, rN: XR(0.58, 0.65) } : shape();
    const pts = route(A, B, { rA: Math.min(1.9, a.p.r * 0.6), rB: Math.min(1.9, b.p.r * 0.6), rN: sh.rN, hs: sh.hs, vert: isSteep });
    if (pts.len < 12 || !valid(pts)) continue;
    commit(pts, { kind: 'shortcut', name: nextName(), hs: sh.hs });
    made++;
  }
  // 2) 密室：隧道侧壁不起眼的洞口，挤进去后是钟乳石密室（4 处）
  const gNames = GROTTO_NAMES.slice();
  for (let tries = 0, made = 0; tries < 320 && made < 4; tries++) {
    const a = tps[(xr() * tps.length) | 0];
    if (a.p.y > -13 || nearNode(a.p.x, a.p.y, a.p.z, 6)) continue;
    const t = tunnels[a.ti], q = t.pts[a.i + 1];
    let ang = Math.atan2(q.z - a.p.z, q.x - a.p.x) + (xr() < 0.5 ? 1 : -1) * (Math.PI / 2 + XR(-0.5, 0.5));
    const dir = { x: Math.cos(ang), y: XR(-0.35, 0.2), z: Math.sin(ang) };
    const dl = Math.hypot(dir.x, dir.y, dir.z); dir.x /= dl; dir.y /= dl; dir.z /= dl;
    const Ls = XR(11, 17);
    const A = { x: a.p.x + dir.x * a.p.r * 0.5, y: a.p.y + dir.y * a.p.r * 0.5, z: a.p.z + dir.z * a.p.r * 0.5 };
    const rg = { x: XR(5, 6.8), y: XR(3.2, 4.2), z: XR(5, 6.8) };
    const B = { x: A.x + dir.x * Ls, y: A.y + dir.y * Ls, z: A.z + dir.z * Ls };
    const G = { x: B.x + dir.x * rg.x * 0.55, y: B.y + 0.4, z: B.z + dir.z * rg.z * 0.55 };
    const sh = shape();
    const pts = route(A, B, { rA: Math.min(1.8, a.p.r * 0.6), rB: 2.0, rN: sh.rN, hs: sh.hs });
    if (!valid(pts, () => openApprox(G.x, G.y, G.z) < -(Math.max(rg.x, rg.z) + 4) && G.y - rg.y > -138 && G.y + rg.y < -8)) continue;
    const gname = gNames.shift() || '隐秘密室';
    const g = addGrotto(G.x, G.y, G.z, rg.x, rg.y, rg.z, gname);
    commit(pts, { kind: 'grotto', name: nextName(), hs: sh.hs, to: g.id });
    made++;
  }
  // 3) 深缝：从深层/百米层洞厅底部垂直往下挤 18~26 m（最多 2 处，可深入 120m+）
  const deepN = nodes.filter(n => (n.type === 'junction' || n.type === 'chamber') && n.y < -55 && n.y > -115)
    .sort((p, q) => p.y - q.y);
  let madeFis = 0;
  for (const n of deepN) {
    if (madeFis >= 2) break;
    const a0 = XR(0, 6.28), rr = XR(0.2, 0.45);
    const A = { x: n.x + Math.cos(a0) * n.rx * rr, y: n.y - n.ry * 0.45, z: n.z + Math.sin(a0) * n.rz * rr };
    const drop = XR(18, 25), off = XR(3, 6), a1 = XR(0, 6.28);
    const B = { x: A.x + Math.cos(a1) * off, y: A.y - drop, z: A.z + Math.sin(a1) * off };
    if (B.y < -138) continue;
    const rg = { x: XR(4.6, 5.8), y: XR(3.0, 3.8), z: XR(4.6, 5.8) };
    const G = { x: B.x, y: B.y - rg.y * 0.55, z: B.z };
    const pts = route(A, B, { rA: 1.8, rB: 1.9, rN: XR(0.6, 0.66), hs: 1, wig: 0.6, vert: true });
    if (!valid(pts, () => openApprox(G.x, G.y, G.z) < -(Math.max(rg.x, rg.z) + 4))) continue;
    const g = addGrotto(G.x, G.y, G.z, rg.x, rg.y, rg.z, gNames.shift() || '深缝底室');
    commit(pts, { kind: 'fissure', name: madeFis === 0 ? '烟囱缝' : '断层缝', hs: 1, to: g.id });
    madeFis++;
  }
  // 4) 针眼：无底竖井底部通向约 143 m 深的地心厅
  const ab = nodes.find(n => n.type === 'abyss');
  let hiddenAbyss = null;
  if (ab && ab.shaftX != null) {
    const top = ab.shaftBottom - 2 - 5 * 0.5 + 1;
    const A = { x: ab.shaftX + XR(-2, 2), y: top, z: ab.shaftZ + XR(-2, 2) };
    const B = { x: A.x + XR(-3, 3), y: -140, z: A.z + XR(-3, 3) };
    const pts = route(A, B, { rA: 2.0, rB: 2.1, rN: 0.58, hs: 1, wig: 0.4, vert: true, flare: 1.8 });
    const g = addGrotto(B.x, -143, B.z, XR(5.5, 6.8), 3.4, XR(5.5, 6.8), '地心厅');
    g.earthHall = true;
    commit(pts, { kind: 'needle', name: '针眼', hs: 1, to: g.id });

    // 追加在旧地图之后，保留旧存档中的地点与窄洞编号。
    const ang = XR(0, Math.PI * 2), dx = Math.cos(ang), dz = Math.sin(ang);
    const mouth = { x: g.x + dx * 7, y: -173, z: g.z + dz * 7 };
    const entry = { x: g.x + dx * 2, y: g.y - 0.6, z: g.z + dz * 2 };
    const floorY = -301;
    hiddenAbyss = {
      id: nodes.length, type: 'hiddenAbyss', tier: 4, name: '永寂深渊', adj: [],
      x: mouth.x + dx * 9, y: -240, z: mouth.z + dz * 9,
      rx: XR(76, 84), ry: 76, rz: XR(64, 73), floorY, mouth,
    };
    hiddenAbyss.fk = (hiddenAbyss.y - floorY) / hiddenAbyss.ry;
    const h = hiddenAbyss;
    const throat = route(entry, mouth, { rA: 1.5, rB: 1.45, rN: 0.66, hs: 1, wig: 0.55, vert: true, flare: 2.6 });
    h.squeeze = commit(throat, { kind: 'hiddenAbyss', name: '无声裂隙', hs: 1, to: h.id });
    // 专用深渊地貌：以裂隙的方向为局部 +Z。复用椭球预留槽，不改变编号、随机序列或区块边界。
    h.axisX = -dx; h.axisZ = -dz;
    prims.push(1, h.x, h.y, h.z, h.rx, h.ry, h.rz, h.axisX, h.axisZ, 1, h.fk, 1);
    nodes.push(h);
  }
  return { squeezes, hiddenAbyss };
}

function inHiddenAbyss(room, p) {
  return room && p.y >= room.floorY - 3
    && ((p.x - room.x) / room.rx) ** 2 + ((p.y - room.y) / room.ry) ** 2 + ((p.z - room.z) / room.rz) ** 2 < 1;
}

function atHiddenAbyssFloor(room, p) {
  if (!room || p.y > room.floorY + 2.5 || !inHiddenAbyss(room, p)) return false;
  return WF.field(p.x, p.y, p.z) > 0 && WF.field(p.x, p.y - 1.35, p.z) <= 0;
}

// 主线程上的场函数实例（碰撞、摆放装饰等用）
const WF = WORLD_CODE();

// 深井中心线会伸入上下洞厅以连通地形。沿井轴从两端向内找到第一对相对的岩壁，
// 而不是按整条连线限制游动。仅计算一次，避免岩面噪声让窄洞状态在井内反复切换。
function shaftLimits(pts) {
  function rim(start, step) {
    for (let i = start; pts[i + step]; i += step) {
      const a = pts[i], b = pts[i + step];
      const n = Math.ceil(Math.abs(b.y - a.y) / 0.1);
      for (let j = 0; j < n; j++) {
        const t = j / n, x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t), z = lerp(a.z, b.z, t);
        if ((WF.field(x - SQ_NARROW, y, z) <= 0 && WF.field(x + SQ_NARROW, y, z) <= 0) ||
            (WF.field(x, y, z - SQ_NARROW) <= 0 && WF.field(x, y, z + SQ_NARROW) <= 0)) return y;
      }
    }
    return pts[start].y;
  }
  return { top: rim(0, 1), bottom: rim(pts.length - 1, -1) };
}

// ---------- 永久引导绳网络：连接所有天坑、大厅与重要深层垂直干道 ----------
// 抽稀绳路和把绳结移到岩钉上时，都要检查相邻系点之间的净空。
function guidelineSpanClear(a, b, minF, minStep = 0.28, uniform = false) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const L = Math.hypot(dx, dy, dz);
  if (L < 1e-4) return WF.field(a.x, a.y, a.z) >= minF;
  if (WF.field(a.x + dx * 0.5, a.y + dy * 0.5, a.z + dz * 0.5) < minF) return false;
  if (L > minStep * 2.5) {
    if (WF.field(a.x + dx * 0.25, a.y + dy * 0.25, a.z + dz * 0.25) < minF) return false;
    if (WF.field(a.x + dx * 0.75, a.y + dy * 0.75, a.z + dz * 0.75) < minF) return false;
  }
  const inv = 1 / L;
  // 洞厅和窄缝交界处，岩面起伏会突然改变。最终定线时不要依赖单点的净空来扩大步长。
  if (uniform) minStep = L / Math.ceil(L / minStep);
  for (let d = minStep; d < L; ) {
    const t = d * inv;
    const f = WF.field(a.x + dx * t, a.y + dy * t, a.z + dz * t);
    if (f < minF) return false;
    d += uniform ? minStep : Math.max(minStep, (f - minF) * 0.52);
  }
  return true;
}

// 所有交汇节点先确定唯一锚点并锁定端点，保证分支严格相连（零断连）；
// 每条边沿洞底或竖井单侧岩壁平滑布设，按通视与净空拆分为紧绷的系点跨段，并附带真实岩面锚点。
function buildGuidelines(world) {
  const { nodes } = world;
  const V3 = THREE.Vector3;
  const dijkstra = (srcs, allowed) => {
    const dist = nodes.map(() => Infinity), prev = nodes.map(() => null);
    const open = new Set();
    for (const s of srcs) { dist[s] = 0; open.add(s); }
    while (open.size) {
      let u = -1, best = Infinity;
      for (const i of open) if (dist[i] < best) { best = dist[i]; u = i; }
      open.delete(u);
      for (const e of nodes[u].adj) {
        if (allowed && !allowed.has(e)) continue;
        const v = e.other(u), nd = dist[u] + e.len;
        if (nd < dist[v]) { dist[v] = nd; prev[v] = e; open.add(v); }
      }
    }
    return { dist, prev };
  };
  const lined = new Set();
  const start = 0;
  const { prev } = dijkstra([start]);
  const targets = nodes.filter(n => n.type === 'cenote' || n.type === 'hall' || n.type === 'abyss').map(n => n.id);
  for (const t of targets) {
    let v = t;
    while (v !== start && prev[v]) { lined.add(prev[v]); v = prev[v].other(v); }
  }
  const cenIds = nodes.filter(n => n.type === 'cenote').map(n => n.id);
  const { dist: exitDist } = dijkstra(cenIds, lined);

  const g3 = [0, 0, 0];
  const rayRock = (ox, oy, oz, dx, dy, dz, maxD, maxStep = 0.55) => {
    let f = WF.field(ox, oy, oz);
    if (f <= 0.03) return { x: ox, y: oy, z: oz, dist: 0 };
    let lo = 0, t = 0;
    while (t < maxD) {
      t = Math.min(maxD, t + Math.max(0.14, Math.min(maxStep, f * 0.6)));
      f = WF.field(ox + dx * t, oy + dy * t, oz + dz * t);
      if (f <= 0.03) {
        let hi = t;
        for (let k = 0; k < 4; k++) {
          const m = (lo + hi) * 0.5;
          if (WF.field(ox + dx * m, oy + dy * m, oz + dz * m) <= 0.03) hi = m;
          else lo = m;
        }
        return { x: ox + dx * hi, y: oy + dy * hi, z: oz + dz * hi, dist: hi };
      }
      lo = t;
    }
    return null;
  };
  const finishHit = (h) => {
    if (!h) return null;
    WF.grad(h.x, h.y, h.z, g3, 0.22);
    return { pos: new V3(h.x, h.y, h.z), norm: new V3(g3[0], g3[1], g3[2]), dist: h.dist };
  };
  const pushOut = (p, minF, iters = 5) => {
    for (let k = 0; k < iters; k++) {
      const f = WF.field(p.x, p.y, p.z);
      if (f >= minF) return true;
      WF.grad(p.x, p.y, p.z, g3, f < 0.3 ? 0.14 : 0.22);
      const s = (minF - f) * 0.8 + 0.025;
      p.x += g3[0] * s; p.y += g3[1] * s; p.z += g3[2] * s;
    }
    return WF.field(p.x, p.y, p.z) >= minF;
  };
  const RING8 = Array.from({ length: 8 }, (_, k) => [Math.cos(k * Math.PI / 4), Math.sin(k * Math.PI / 4)]);
  const RING6D = Array.from({ length: 6 }, (_, k) => [Math.cos(k * Math.PI / 3) * 0.71, -0.704, Math.sin(k * Math.PI / 3) * 0.71]);
  const RING4U = Array.from({ length: 4 }, (_, k) => [Math.cos(k * Math.PI / 2) * 0.76, 0.65, Math.sin(k * Math.PI / 2) * 0.76]);
  const findNearestRock = (p, maxD = 2.8, biasDir = null) => {
    let best = null, bestScore = Infinity;
    const probe = (dx, dy, dz, w) => {
      const hit = rayRock(p.x, p.y, p.z, dx, dy, dz, Math.min(maxD, bestScore / w), 0.38);
      if (!hit || hit.dist < 0.02) return;
      const sc = hit.dist * w;
      if (sc < bestScore) { bestScore = sc; best = hit; }
    };
    probe(0, -1, 0, 0.88);
    if (!best || best.dist > 0.75) {
      WF.grad(p.x, p.y, p.z, g3, 0.22);
      probe(-g3[0], -g3[1], -g3[2], 0.92);
    }
    if (biasDir && (!best || best.dist > 0.9)) probe(biasDir.x, biasDir.y || 0, biasDir.z, 0.86);
    if (!best || best.dist > 1.25) {
      for (const [x, y, z] of RING6D) probe(x, y, z, 0.96);
      for (const [x, z] of RING8) probe(x, 0, z, 1.0);
      if (!best || best.dist > 2.2) for (const [x, y, z] of RING4U) probe(x, y, z, 1.25);
    }
    return finishHit(best);
  };
  const closestWall = (c, maxD = 12, prefDir = null) => {
    let best = null, bestScore = Infinity, bestDx = 1, bestDz = 0;
    const dirs = prefDir
      ? [0, 0.55, -0.55].map(da => {
          const ca = Math.cos(da), sa = Math.sin(da);
          return [prefDir.x * ca - prefDir.z * sa, prefDir.x * sa + prefDir.z * ca, 1 + Math.abs(da) * 0.22];
        })
      : RING8.map(([x, z]) => [x, z, 1]);
    for (const [dx, dz, w] of dirs) {
      const hit = rayRock(c.x, c.y, c.z, dx, 0, dz, Math.min(maxD, bestScore / w), 0.65);
      if (!hit || hit.dist < 0.12) continue;
      const sc = hit.dist * w;
      if (sc < bestScore) { bestScore = sc; best = hit; bestDx = dx; bestDz = dz; }
    }
    return best ? { hit: finishHit(best), dir: new V3(bestDx, 0, bestDz) } : null;
  };
  // 洞厅与竖井叠在一起时，固定绳结可能比隧道中线低十几米。沿中线反复二分会把
  // 绳子带回上层，最后一跨仍可能穿过岩棚。就地找一个能同时看见两端的系点。
  const bypassRock = (a, b, clearance) => {
    const axis = b.clone().sub(a), count = Math.ceil(axis.length() / .10);
    if (count < 2) return null;
    const q = new V3(), p = new V3();
    let worst = clearance;
    for (let i = 1; i < count; i++) {
      q.lerpVectors(a, b, i/count);
      const f = WF.field(q.x, q.y, q.z);
      if (f < worst) { worst = f; p.copy(q); }
    }
    if (worst >= clearance) return null;
    WF.grad(p.x, p.y, p.z, g3, .2);
    const out = new V3(...g3).projectOnPlane(axis.normalize());
    if (out.lengthSq() < 1e-6) return null;
    const side = new V3().crossVectors(axis, out.normalize());
    for (let r = clearance - worst + .15; r <= 2.6; r += .2) {
      for (const [x,y] of RING8) {
        q.copy(p).addScaledVector(out, r*x).addScaledVector(side, r*y);
        if (WF.field(q.x,q.y,q.z) >= clearance + .08 &&
            guidelineSpanClear(a,q,clearance,.10,true) && guidelineSpanClear(q,b,clearance,.10,true)) return q;
      }
    }
    return null;
  };
  const ensureClearPath = (raw, cPts, minClear = 0.30) => {
    const n = raw.length;
    // 先将未锁定的端点逐级收回到安全的隧道中心线，绕开岩棚与石柱
    const shifted = new Uint8Array(n);
    shifted[0] = 5; shifted[n - 1] = 5;
    for (let i = 1; i < n; i++) {
      if (guidelineSpanClear(raw[i - 1], raw[i], minClear + 0.04, 0.28)) continue;
      if (shifted[i - 1] >= 5 && shifted[i] >= 5) continue;
      for (const j of [i - 1, i]) {
        if (shifted[j] < 5) {
          shifted[j]++;
          raw[j].lerp(cPts[j], shifted[j] === 5 ? 1 : 0.40);
          pushOut(raw[j], minClear + 0.10, 4);
        }
      }
      i = Math.max(0, i - 2);
    }
    // 对紧邻锁定端点的个别遮挡段插入绕行中点，始终保持首尾端点纹丝不动
    const out = [raw[0]];
    const stack = [];
    for (let i = n - 2; i >= 0; i--) stack.push([raw[i], raw[i + 1], cPts[i], cPts[i + 1], 0]);
    while (stack.length) {
      const [a, b, ca, cb, depth] = stack.pop();
      if (guidelineSpanClear(a, b, minClear, 0.18) || depth >= 6 || a.distanceTo(b) < 0.32) {
        out.push(b);
        continue;
      }
      const mid = a.clone().lerp(b, 0.5);
      const cen = ca.clone().lerp(cb, 0.5);
      pushOut(cen, minClear + 0.20, 6);
      for (let k = 0; k < 6 && WF.field(mid.x, mid.y, mid.z) < minClear + 0.18; k++) mid.lerp(cen, 0.5);
      if (WF.field(mid.x, mid.y, mid.z) < minClear + 0.16) mid.copy(cen);
      pushOut(mid, minClear + 0.18, 6);
      if (mid.distanceTo(a) < 0.20 || mid.distanceTo(b) < 0.20) {
        out.push(b);
        continue;
      }
      stack.push([mid, b, cen, cb, depth + 1], [a, mid, ca, cen, depth + 1]);
    }
    return out;
  };

  // 1) 为每个连有主线的节点计算唯一共享锚点
  const incident = new Map();
  for (const e of lined) {
    if (!incident.has(e.a)) incident.set(e.a, []);
    if (!incident.has(e.b)) incident.set(e.b, []);
    incident.get(e.a).push(e);
    incident.get(e.b).push(e);
  }
  const lineNodes = new Map();
  for (const [nid, inc] of incident) {
    const n = nodes[nid];
    let p = null, bias = null;
    const base = new V3(n.x, n.y, n.z);
    if (WF.field(base.x, base.y, base.z) < 0.35) pushOut(base, 0.42);
    if (n.type !== 'abyss') {
      const fh = finishHit(rayRock(base.x, base.y, base.z, 0, -1, 0, 38, 0.6));
      if (fh && fh.dist <= 24 && fh.norm.y > 0.18) {
        const cand = new V3(fh.pos.x, fh.pos.y + 0.42, fh.pos.z);
        pushOut(cand, 0.38);
        if (WF.field(cand.x, cand.y, cand.z) >= 0.34) p = cand;
        else {
          let bestF = WF.field(cand.x, cand.y, cand.z), bestP = cand;
          for (const rad of [1.1, 2.2]) for (const [rx, rz] of RING8) {
            const sx = base.x + rx * rad, sz = base.z + rz * rad;
            if (WF.field(sx, base.y, sz) < 0.35) continue;
            const h2 = rayRock(sx, base.y, sz, 0, -1, 0, 38, 0.6);
            if (!h2 || h2.dist > 24) continue;
            const q = new V3(h2.x, h2.y + 0.42, h2.z);
            pushOut(q, 0.38);
            const qf = WF.field(q.x, q.y, q.z);
            if (qf > bestF) { bestF = qf; bestP = q; }
          }
          p = bestP;
        }
      }
    }
    if (!p) {
      // 无底竖井或底部极深：锚在来路洞口旁侧的井壁岩沿上
      const avg = new V3();
      for (const e of inc) {
        const tp = e.tun.pts;
        const from = e.a === nid ? tp[0] : tp[tp.length - 1];
        const to = e.a === nid ? tp[Math.min(2, tp.length - 1)] : tp[Math.max(0, tp.length - 3)];
        const v = new V3(to.x - from.x, 0, to.z - from.z);
        if (v.lengthSq() > 1e-4) avg.add(v.normalize());
      }
      if (avg.lengthSq() < 1e-4) avg.set(1, 0, 0);
      else avg.normalize();
      let bestW = null, bestSc = Infinity, bestDx = 1, bestDz = 0;
      for (const da of [0.85, -0.85, 1.45, -1.45, 0.35, -0.35, 2.2, -2.2, Math.PI]) {
        const ca = Math.cos(da), sa = Math.sin(da);
        const dx = avg.x * ca - avg.z * sa, dz = avg.x * sa + avg.z * ca;
        const wh = rayRock(base.x, base.y, base.z, dx, 0, dz, 18, 0.6);
        if (!wh || wh.dist < 0.2) continue;
        const sc = wh.dist * (1 + Math.abs(Math.abs(da) - 0.95) * 0.25);
        if (sc < bestSc) { bestSc = sc; bestW = wh; bestDx = dx; bestDz = dz; }
      }
      if (bestW) {
        const hit = finishHit(bestW);
        const inward = hit.norm.clone().addScaledVector(bias = new V3(bestDx, 0, bestDz), -0.8).normalize();
        p = hit.pos.clone().addScaledVector(inward, 0.56);
        pushOut(p, 0.48);
      } else {
        p = base.clone();
      }
    }
    // 竖井壁上可能有很薄的岩棚。粗略探底若落到岩棚背面，所有入射绳都会穿岩。
    // 在各分支共用这个系点之前，沿洞厅中心到岩钉的方向退到第一片岩棚前。
    const steps = Math.ceil(p.distanceTo(base) / .08);
    const along = new V3();
    let lastClear = 0;
    for (let i = 1; i < steps; i++) {
      along.lerpVectors(base,p,i/steps);
      const water = WF.field(along.x,along.y,along.z);
      if (water >= .42) lastClear = i;
      if (water < .14) { p = base.clone().lerp(p,lastClear/steps); break; }
    }
    const rock = findNearestRock(p, 3.2, bias);
    lineNodes.set(nid, { nodeId: nid, pos: p, base: base.clone(), rock, deg: inc.length });
  }

  // 2) 逐边沿洞底/单侧井壁平滑布设，抽稀为紧绷系点跨段，再补轻微悬链线弧度
  const lines = [];
  for (const e of lined) {
    const tun = e.tun;
    const nA = lineNodes.get(e.a), nB = lineNodes.get(e.b);
    const srcPts = tun.pts.map(p => new V3(p.x, p.y, p.z));
    const curve = new THREE.CatmullRomCurve3(srcPts, false, 'centripetal', 0.5);
    const cLen = curve.getLength();
    const steps = Math.max(4, Math.round(cLen / 2.6));
    const cPts = [];
    for (let i = 0; i <= steps; i++) {
      const cp = curve.getPoint(i / steps);
      pushOut(cp, 0.38, 4);
      cPts.push(cp);
    }
    // 选定竖井/陡道段的统一贴壁侧向，避免在井中反复横穿
    let wallPref = null;
    const midWall = closestWall(cPts[steps >> 1], 14);
    if (midWall) wallPref = midWall.dir.clone();
    else {
      const dx = cPts[steps].x - cPts[0].x, dz = cPts[steps].z - cPts[0].z;
      const dl = Math.hypot(dx, dz) || 1;
      wallPref = new V3(-dz / dl, 0, dx / dl);
    }
    const curWall = wallPref.clone();
    let raw = new Array(steps + 1);
    raw[0] = nA.pos.clone();
    raw[steps] = nB.pos.clone();
    for (let i = 1; i < steps; i++) {
      const c = cPts[i], pc = cPts[i - 1], nc = cPts[i + 1];
      const segDy = Math.abs(nc.y - pc.y), segDh = Math.hypot(nc.x - pc.x, nc.z - pc.z) + 0.01;
      let steep = tun.style === 'shaft' || segDy / segDh > 0.58;
      if (!steep) {
        const fh = rayRock(c.x, c.y, c.z, 0, -1, 0, 34, 0.6);
        if (fh && fh.dist <= 20) {
          const p = new V3(fh.x, Math.min(c.y + 0.25, fh.y + 0.42), fh.z);
          pushOut(p, 0.38, 4);
          raw[i] = p;
        } else steep = true;
      }
      if (steep) {
        const w = closestWall(c, 12, curWall) || closestWall(c, 14);
        if (w) {
          curWall.lerp(w.dir, 0.25).normalize();
          const inward = w.hit.norm.clone().addScaledVector(w.dir, -0.75).normalize();
          const p = w.hit.pos.clone().addScaledVector(inward, 0.56);
          pushOut(p, 0.48, 4);
          raw[i] = p;
        } else {
          raw[i] = c.clone();
        }
      }
    }
    // 温和拉普拉斯平滑（锁定两端点），滤掉岩石噪声造成的高频上下折返
    for (let it = 0; it < 4; it++) {
      const next = raw.slice();
      for (let i = 1; i < steps; i++) {
        const cand = raw[i].clone().lerp(raw[i - 1].clone().add(raw[i + 1]).multiplyScalar(0.5), 0.42);
        if (WF.field(cand.x, cand.y, cand.z) < 0.38) {
          cand.lerp(cPts[i], 0.3);
          pushOut(cand, 0.38, 3);
        }
        if (WF.field(cand.x, cand.y, cand.z) >= 0.36) next[i] = cand;
      }
      raw = next;
    }
    raw = ensureClearPath(raw, cPts, 0.30);

    // 贪心通视抽稀为真实系点跨段（每跨 4~10.5 m，避免长跨悬空或穿岩）
    const W = [raw[0].clone()];
    const lastIdx = raw.length - 1;
    let i = 0;
    const ab = new V3(), ap = new V3(), proj = new V3();
    while (i < lastIdx) {
      let chosen = i + 1;
      let maxJ = i + 1;
      const limit = Math.min(lastIdx, i + 10);
      for (let j = i + 2; j <= limit; j++) {
        const a = raw[i], b = raw[j];
        const L = a.distanceTo(b);
        const slope = Math.abs(b.y - a.y) / (Math.hypot(b.x - a.x, b.z - a.z) + 0.01);
        const isSteep = tun.style === 'shaft' || slope > 0.55;
        if (L > (isSteep ? 7.8 : 10.5)) break;
        ab.subVectors(b, a);
        const l2 = ab.lengthSq() || 1e-6;
        let maxDev = 0;
        const devCap = isSteep ? 0.95 : 0.78;
        for (let k = i + 1; k < j; k++) {
          ap.subVectors(raw[k], a);
          const t = clamp(ap.dot(ab) / l2, 0, 1);
          proj.copy(a).addScaledVector(ab, t);
          const d = proj.distanceTo(raw[k]);
          if (d > maxDev) { maxDev = d; if (maxDev > devCap) break; }
        }
        if (maxDev <= devCap) maxJ = j;
      }
      for (let j = maxJ; j > i + 1; j--) {
        const a = raw[i], b = raw[j];
        const L = a.distanceTo(b);
        if (L > 4.2) {
          const isSteep = tun.style === 'shaft' || Math.abs(b.y - a.y) / (Math.hypot(b.x - a.x, b.z - a.z) + 0.01) > 0.55;
          if (WF.field((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5) > (isSteep ? 1.8 : 1.55)) continue;
        }
        if (guidelineSpanClear(a, b, 0.30, 0.34)) { chosen = j; break; }
      }
      // 抽稀时较长的候选跨都已验过通视，但保底选中的相邻两点还未经检查。
      if (chosen === i + 1 && !guidelineSpanClear(raw[i],raw[chosen],.20,.18)) {
        const back = raw[i+2];
        if (back && raw[i].distanceTo(back) < .35 && guidelineSpanClear(raw[i],back,.30,.14)) {
          chosen++;   // 两段原地折返，直接连到出口侧的那个点。
        } else {
          const knot = bypassRock(raw[i],raw[chosen],.30);
          if (knot) W.push(knot);
        }
      }
      W.push(raw[chosen].clone());
      i = chosen;
    }

    // 中间系点向最近岩面适当收紧，缩短锚绳并记录精确岩面接触
    const tieRocks = new Array(W.length).fill(null);
    tieRocks[0] = nA.rock;
    tieRocks[W.length - 1] = nB.rock;
    for (let k = 1; k < W.length - 1; k++) {
      const p = W[k], prevP = W[k - 1], nextP = W[k + 1];
      const slope = Math.abs(nextP.y - prevP.y) / (Math.hypot(nextP.x - prevP.x, nextP.z - prevP.z) + 0.01);
      const bias = (tun.style === 'shaft' || slope > 0.55) ? wallPref : null;
      let rk = findNearestRock(p, 2.9, bias);
      if (rk && rk.dist > 0.68) {
        const goal = rk.pos.clone().addScaledVector(rk.norm, 0.40);
        for (const frac of [0.9, 0.5]) {
          const cand = p.clone().lerp(goal, frac);
          if (WF.field(cand.x, cand.y, cand.z) < 0.38) continue;
          if (guidelineSpanClear(prevP, cand, 0.30, 0.28) && guidelineSpanClear(cand, nextP, 0.30, 0.28)) {
            p.copy(cand);
            rk = findNearestRock(p, 2.9, bias) || rk;
            break;
          }
        }
      }
      tieRocks[k] = (rk && rk.dist <= 2.8) ? rk : null;
    }

    // 只对最后留下的跨段加密采样。极薄的岩脊可能落在两个自适应采样点之间。
    for (let k = 1; k < W.length; k++) {
      const a = W[k-1], b = W[k];
      if (guidelineSpanClear(a,b,.14,.10,true)) continue;
      const knot = bypassRock(a,b,.22);
      if (!knot) continue;
      W.splice(k,0,knot);
      tieRocks.splice(k,0,findNearestRock(knot,2.8,null));
      k++;
    }

    // 细分跨段并加入极轻的自然悬链线下垂（保证紧绷感，同时避免生硬尖角）
    const pts = [nA.pos.clone()];
    const ties = [{ idx: 0, kind: nA.deg >= 2 ? 'junction' : 'end', rock: nA.rock, nodeId: e.a }];
    for (let k = 0; k < W.length - 1; k++) {
      const a = W[k], b = W[k + 1], L = a.distanceTo(b);
      const horiz = Math.hypot(b.x - a.x, b.z - a.z) / Math.max(L, 0.01);
      const sag = Math.min(0.065, 0.00085 * L * L * horiz);
      const sub = L <= 2.1 ? 1 : Math.min(6, Math.ceil(L / 1.9));
      for (let s = 1; s <= sub; s++) {
        const t = s / sub;
        const p = s === sub ? (k + 1 === W.length - 1 ? nB.pos.clone() : b.clone()) : a.clone().lerp(b, t);
        if (s < sub && sag > 0.004) {
          const drop = 4 * t * (1 - t) * sag;
          if (WF.field(p.x, p.y - drop, p.z) >= 0.32) p.y -= drop;
          else if (WF.field(p.x, p.y - drop * 0.4, p.z) >= 0.32) p.y -= drop * 0.4;
        }
        pts.push(p);
      }
      if (k + 1 === W.length - 1) {
        ties.push({ idx: pts.length - 1, kind: nB.deg >= 2 ? 'junction' : 'end', rock: nB.rock, nodeId: e.b });
      } else {
        ties.push({ idx: pts.length - 1, kind: 'tie', rock: tieRocks[k + 1], nodeId: -1 });
      }
    }
    // 兜底：若个别贴近锁定端点或下垂后的内部点略贴岩面，沿法向轻轻推离
    for (let k = 1; k < pts.length - 1; k++) {
      if (WF.field(pts[k].x, pts[k].y, pts[k].z) < 0.26) {
        pushOut(pts[k], 0.32, 8);
        if (WF.field(pts[k].x, pts[k].y, pts[k].z) < 0.24) {
          pts[k].lerp(k < pts.length / 2 ? nA.base : nB.base, 0.45);
          pushOut(pts[k], 0.32, 6);
        }
      }
    }
    const towardStart = exitDist[e.a] <= exitDist[e.b];
    lines.push({ pts, exitAtStart: towardStart, permanent: true, edge: e, ties });
  }
  world.linedEdges = lined;
  world.exitDist = exitDist;
  world.lineNodes = lineNodes;
  return lines;
}
