// =====================================================================
//  帕劳 · 地图：潜点、洞穴、地名
//  礁形、蓝洞、蓝角、大断层、新断层、德国水道、鲤鱼岛都照真实的恩格梅利斯礁：蓝洞到蓝角 1:1，其余平面约 1:4.3，深度 1:1。
//  西亚斯隧道、吊灯洞、七十群岛、佩莱利乌角离得远，方位照实、距离压缩。a 到 i 各组洞穴是游戏虚构的，由旧图搬来。
//  键名（guixu、pot、peaks…）存档在用，不改。
//  坐标见 bake_terrain.py。改动后跑 node ocean/tools/check_map.cjs，确认洞顶有盖、洞口敞开、路能走通。
// =====================================================================

// 潜点：能下水、能出水的地方。0 号是岸边栈桥，其余是系在海面上的浮台，游到附近出水后开放。
const SEA_HOME = { x: 1030, z: 1860 };      // 岸站照搬旧图：旧坐标加上它就是新坐标
const SEA_SITES = [
  { key: 'dock', name: '鲤鱼岛', x: 1030, z: 971, R: 17, station: [1030, 960], face: 0, note: '沙滩边的木栈桥，脚下就是礁湖。德国水道在北面，大断层在西北' },
  { key: 'pot', name: '蓝洞', x: -688, z: -772, R: 20, note: '礁盘顶上四个洞口，通进同一座大洞室，再从崖壁的开口游进外海', line: [-676, -778, -30] },
  { key: 'wall', name: '大断层', x: 400, z: 690, R: 20, note: '恩格梅利斯岛南面的直崖，从水面下一两米直落二百七十米', line: [388, 676, -24] },
  { key: 'peaks', name: '佩莱利乌角', x: 330, z: 1084, R: 20, note: '礁角外一片斜伸的台地，菲律宾海和太平洋的海流在这里相撞', line: [330, 1084, -11] },
  { key: 'dunes', name: '德国水道', x: 856, z: 256, R: 20, note: '一百多年前炸礁挖出的水道。口外沙台上有蝠鲼清洁站，沙下另有洞天', line: [856, 256, -21] },
  { key: 'guixu', name: '潟湖竖井', x: 250, z: -174, R: 20, note: '潟湖底下的大竖井，井底有水道通往大断层的深处', line: [250, -158, -104] },
  { key: 'corner', name: '蓝角', x: -806, z: -330, R: 20, note: '伸进外海的三角形台地，十五到二十米深，海流翻上台缘，鲨鱼和鱼群都聚在这里', line: [-792, -334, -13] },
  { key: 'siaes', name: '西亚斯隧道', x: -506, z: -1108, R: 20, note: '崖壁里的大隧道，洞口在二十八米以下，侧面开着两扇窗', line: [-498, -1104, -28] },
  { key: 'lamps', name: '吊灯洞', x: 1060, z: -958, R: 20, note: '岩岛脚下的浅洞，几个洞室都能浮到水面看钟乳石', line: [1060, -966, -6] },
];

// 洞穴节点：[键, 类型, x, y, z, 半径x, 半径y, 半径z, 地名, 选项]
// 选项 kind 是大厅内部的岩体样式（1 双拱 2 支墩 3 环桥），mouth 通向开阔水域，
// out 给出朝外的方向，节点会沿它挪到崖面上，正好开出洞口
const SEA_NODES = [
  // —— 鲤鱼岛溶洞：海岸峭壁 → 礁盘之下 → 西面断崖 ——
  ['a1', 'junction', 920, -4.6, 987, 8, 4.7, 9, '溶洞口', { mouth: 1 }],
  ['a2', 'chamber', 902, -9, 939, 17, 10.5, 14, '垂灯厅', { shape: 'drape' }],
  ['a3', 'junction', 946, -19, 902, 9, 5.5, 9],
  ['a4', 'junction', 990, -25, 982, 8, 5, 8],
  ['a5', 'chamber', 930, -26, 992, 14, 8.5, 18, '银沙厅', { shape: 'pool' }],
  ['a6', 'hall', 876, -41, 1046, 19, 12.5, 27, '旱纪厅', { kind: 1, shape: 'drape' }],
  ['a7', 'junction', 824, -30, 1088, 8, 5, 8],
  ['a8', 'chamber', 810, -30, 950, 12, 5.4, 14, '眠鲨洞', { shape: 'remains' }],
  ['a9', 'junction', 669, -36, 954, 13, 7, 9, '望海口', { out: [-1, 0] }],
  ['a10', 'hall', 752, -60, 1056, 20, 14, 28, '断脊厅', { kind: 2, shape: 'organ' }],
  ['a11', 'junction', 672, -60, 1086, 11, 6, 8, '垂帘口', { out: [-1, 0] }],
  ['a12', 'chamber', 752, -82, 986, 16, 10, 17, '沉钟厅', { shape: 'crystal' }],
  ['a13', 'junction', 657, -86, 924, 11, 5.4, 7, '底窗', { out: [-1, 0] }],
  // —— 潟湖竖井：井壁四周的回廊、礁湖下的漏光迷宫、墨色下层 ——
  ['b1', 'hall', 250, -43, -200, 25, 9.5, 17, '悬钟廊', { shape: 'drape', mouth: 1 }],
  ['b2', 'chamber', 312, -45, -136, 17, 8, 22, '听涛廊', { shape: 'drape', mouth: 1 }],
  ['b3', 'hall', 252, -41, -76, 26, 9.5, 17, '垂石廊', { shape: 'drape', mouth: 1 }],
  ['b4', 'chamber', 188, -44, -140, 17, 8, 23, '暗涌廊', { shape: 'organ', mouth: 1 }],
  ['c1', 'junction', 194, -25.5, -226, 9, 4.8, 9, '漏光厅', { mouth: 1 }],
  ['c2', 'junction', 128, -25, -184, 10, 5, 8],
  ['c3', 'junction', 132, -26, -94, 9, 5, 10],
  ['c4', 'chamber', 208, -25, -32, 13, 5.2, 10, '千孔厅', { shape: 'remains', mouth: 1 }],
  ['c5', 'junction', 302, -25.5, -42, 8, 4.6, 8],
  ['c6', 'junction', 366, -25, -120, 11, 5, 9, '月影室', { mouth: 1 }],
  ['c7', 'junction', 344, -26, -208, 9, 5, 9],
  ['c8', 'junction', 274, -24.5, -256, 9, 4.6, 8],
  ['d1', 'junction', 308, -38, -362, 7, 4.6, 7],
  ['d2', 'junction', 336, -47, -466, 8, 6, 11, '北窗', { mouth: 1 }],
  ['d3', 'junction', 458, -33, -132, 7, 4.6, 7],
  ['d4', 'junction', 560, -40, -120, 11, 6, 8, '东窗', { mouth: 1 }],
  ['d5', 'junction', 64, -38, -26, 7, 4.8, 7],
  ['d6', 'junction', -60, -52, 40, 10, 6.4, 10, '西南窗', { out: [-.75, .66] }],
  ['e1', 'hall', 250, -91, -210, 26, 12, 19, '墨池', { kind: 3, shape: 'crystal' }],
  ['e2', 'chamber', 170, -93, -154, 13, 7, 14, '盐镜厅', { shape: 'pool' }],
  ['e3', 'hall', 328, -92, -94, 26, 13, 20, '无昼厅', { kind: 2, shape: 'organ' }],
  ['e4', 'chamber', 246, -101, -52, 16, 8, 13, '归流口', { shape: 'remains' }],
  // —— 海渊道：竖井最深处通往大断层崖壁的长廊 ——
  ['f1', 'junction', 274, -116, 60, 8, 5, 8],
  ['f2', 'hall', 302, -134, 200, 27, 12, 21, '长河厅', { kind: 1, shape: 'organ' }],
  ['f3', 'junction', 274, -148, 350, 8, 5.4, 8],
  ['f4', 'chamber', 302, -163, 472, 15, 8, 13, '听渊', { shape: 'crystal' }],
  ['f5', 'junction', 312, -176, 684, 8, 6.5, 12, '深崖窗', { out: [0, 1] }],
  // —— 蚁穴：德国水道口沙台下面的蜂窝 ——
  ['g1', 'junction', 830, -46, 283, 9, 6, 9, '漏斗', { mouth: 1 }],
  ['g2', 'junction', 906, -47, 341, 7, 5, 7, '针眼井', { mouth: 1 }],
  ['g3', 'junction', 852, -48, 397, 10, 6, 10, '沙瀑', { mouth: 1 }],
  ['g4', 'junction', 790, -52, 335, 6, 4, 6],
  ['g5', 'junction', 868, -56, 317, 6.5, 4, 6.5],
  ['g6', 'junction', 932, -57, 283, 6, 4, 6],
  ['g7', 'chamber', 962, -60, 353, 12, 6, 11, '蚁后室', { shape: 'remains' }],
  ['g8', 'junction', 898, -61, 395, 6, 4, 6],
  ['g9', 'junction', 806, -60, 401, 6, 4, 6],
  ['g10', 'chamber', 840, -66, 359, 13, 6, 12, '流沙厅', { shape: 'pool' }],
  ['g11', 'junction', 882, -70, 257, 6, 4, 6],
  ['g12', 'chamber', 806, -72, 259, 12, 6.4, 11, '寂静室', { shape: 'crystal' }],
  // —— 佩莱利乌角：贯穿山体的烟囱 ——
  ['h1', 'junction', 346, -16, 1071, 6, 5, 6, '峰顶井', { mouth: 1 }],
  ['h2', 'chamber', 338, -36, 1081, 13, 8, 12, '风眼', { shape: 'drape' }],
  ['h3', 'junction', 286, -42, 1071, 12, 6, 8, '西风口', { out: [-1, 0] }],
  ['h4', 'junction', 368, -56, 1105, 9, 6, 9, '山腰洞', { out: [.3, .95] }],
  // —— 大断层深处崖壁上的石室 ——
  ['i1', 'chamber', 215, -206, 690, 15, 9, 15, '西壁石室', { shape: 'crystal', out: [-.15, 1] }],
  ['i2', 'chamber', 420, -222, 640, 15, 9, 15, '东壁石室', { shape: 'crystal', out: [.6, .8] }],
  // ======== 以下按现实做。深度据潜水资料，洞室形状没有公开测绘，是推想的 ========
  // —— 蓝洞：四个洞口、一座大洞室、崖上一窗一门；北端窄口通末日神殿 ——
  ['k1', 'junction', -639, -27, -799, 24, 16, 21, '蓝洞大厅', { mouth: 1, fk: .8 }],
  ['k2', 'junction', -667, -15.5, -806, 4.5, 2.7, 3.4, '小窗', { mouth: 1 }],
  ['k3', 'junction', -664, -34, -784, 13, 7.6, 12, '外海大门', { mouth: 1, fk: .9 }],
  ['k4', 'hall', -630, -29, -850, 21, 11.5, 17, '末日神殿', { shape: 'remains', fk: .95 }],
  ['k5', 'junction', -684, -29, -852, 4, 2.4, 3.4, '', { out: [-1, 0] }],
  // —— 西亚斯隧道 ——
  ['s1', 'junction', -474, -35, -1090, 10, 8.4, 9, '西亚斯隧道', { out: [-1, 0] }],
  ['s2', 'junction', -444, -35, -1118, 14, 9.5, 18, '隧道大厅', { fk: .9 }],
  ['s3', 'junction', -462, -27, -1154, 8, 4.8, 7, '北窗洞', { out: [-1, 0] }],
  ['s4', 'junction', -468, -27, -1124, 6, 4.2, 5, '', { out: [-1, 0] }],
  // —— 吊灯洞：四个水室都有气穴，第五室高出水面 ——
  ['m1', 'junction', 1060, -4.6, -986, 5, 3.4, 6, '吊灯洞口', { mouth: 1 }],
  ['m2', 'chamber', 1060, -4.4, -1008, 12, 8.4, 11, '吊灯洞 · 第一厅', { shape: 'drape', fk: .9 }],
  ['m3', 'chamber', 1040, -4.4, -1032, 12, 8.2, 11, '第二厅', { shape: 'drape', fk: .9 }],
  ['m4', 'chamber', 1062, -4.8, -1056, 13, 8.6, 12, '第三厅', { shape: 'drape', fk: .82 }],
  ['m5', 'chamber', 1086, -4.4, -1076, 12, 8, 10, '第四厅', { shape: 'drape', fk: .9 }],
  ['m6', 'junction', 1096, 1.6, -1052, 7, 4, 7, '第五厅'],
];

// 水道：[起点, 终点, 半径, 横向弯曲, 竖向弯曲, 收窄半径, 种类]
const SEA_EDGES = [
  ['a1', 'a2', 3.6, 3, -.6], ['a2', 'a3', 2.7, -6, -1.5], ['a3', 'a4', 2.5, 8, 1.5], ['a4', 'a5', 3, -4, 1], ['a5', 'a6', 2.9, 6, -1.5],
  ['a6', 'a7', 2.5, -5, 1], ['a5', 'a8', 2.4, 7, 1.4, 1.2], ['a8', 'a9', 2.8, -6, .5], ['a6', 'a10', 3.1, 7, -2], ['a7', 'a10', 2.1, -6, 2, 1.1],
  ['a10', 'a11', 3.3, 4, 1], ['a10', 'a12', 2.7, -5, -1], ['a12', 'a13', 2.8, 6, 1], ['a8', 'a12', 2.7, 4, 0],
  ['c1', 'c2', 2.3, 5, .4], ['c2', 'c3', 2.4, -7, -.6], ['c3', 'c4', 2.3, 6, .5], ['c4', 'c5', 2.4, -6, -.4], ['c5', 'c6', 2.2, 5, .5],
  ['c6', 'c7', 2.4, -6, -.5], ['c7', 'c8', 2.2, 5, .3], ['c8', 'c1', 2.3, -5, -.4],
  ['c1', 'b1', 2.6, 3, -1], ['c8', 'b1', 2, -3, 0, 1.15], ['c2', 'b4', 2.5, 4, 0], ['c3', 'b4', 2, -4, 0, 1.1], ['c4', 'b3', 2.6, 3, 0], ['c5', 'b3', 2.1, -4, 0, 1.2],
  ['c6', 'b2', 2.6, 3, 0], ['c7', 'b2', 2, -4, 0, 1.1],
  ['b1', 'b2', 3, -23, -3], ['b2', 'b3', 2.8, -23, -3], ['b3', 'b4', 3, -23, -3], ['b4', 'b1', 2.8, -23, -3],
  ['c8', 'd1', 2.6, 7, 1], ['d1', 'd2', 2.9, -8, 0], ['c6', 'd3', 2.5, -7, 1], ['d3', 'd4', 2.8, 9, 0], ['c3', 'd5', 2.5, 6, 1], ['d5', 'd6', 2.9, -8, 0],
  ['b1', 'e1', 3.4, 5, 0], ['e1', 'e2', 2.8, -7, 1], ['e2', 'e4', 2.6, 13, 1], ['e4', 'e3', 2.8, -8, 1], ['e3', 'b2', 3, 5, 0], ['e1', 'e3', 2.4, -36, -2, 1.15],
  ['e4', 'f1', 3.1, 7, -1], ['f1', 'f2', 3, -9, 0], ['f2', 'f3', 2.9, 10, 1], ['f3', 'f4', 2.8, -9, 0], ['f4', 'f5', 3.2, 4, 0],
  ['g1', 'g4', 1.9, 3, .5], ['g1', 'g5', 2.1, -4, -.4], ['g2', 'g6', 1.9, 4, .5], ['g2', 'g8', 1.8, -5, 0, 1.05], ['g2', 'g5', 1.8, 3, .5], ['g3', 'g8', 2, 4, -.5], ['g3', 'g9', 2, -4, .4],
  ['g4', 'g9', 1.7, 6, .5, 1.05], ['g5', 'g10', 2, 4, 0], ['g9', 'g10', 2, -3, 0], ['g8', 'g7', 2, 5, .5], ['g6', 'g7', 1.9, -5, 0], ['g6', 'g11', 1.8, 4, 0, 1.1], ['g5', 'g11', 1.7, -5, 0], ['g11', 'g12', 2.1, 6, .5], ['g4', 'g12', 1.8, -6, 0, 1.05], ['g10', 'g12', 1.9, 7, 0],
  ['h1', 'h2', 3, 2, 0], ['h2', 'h3', 3.2, 3, 1], ['h2', 'h4', 3, -3, 0],
  ['k1', 'k2', 2.4, 0, 0], ['k1', 'k3', 7, 0, 0], ['k1', 'k4', 1.9, 2, .3, 1.15], ['k4', 'k5', 1.7, 3, .4, 1.05],
  ['s1', 's2', 6.4, 0, 0], ['s2', 's3', 4, 2, 0], ['s2', 's4', 3.6, 0, 0],
  ['m1', 'm2', 2.2, 0, 0], ['m2', 'm3', 2.4, 2, 0], ['m3', 'm4', 2.4, -2, 0], ['m4', 'm5', 2.3, 2, 0], ['m5', 'm6', 1.5, 1, 0],
];
// 天窗：[节点, x, z, 半径]，从洞顶直通上方开阔水域（或陆上）。光柱从这里落进洞里。
const SEA_HOLES = [
  ['a2', 899, 936, 4.4], ['a4', 993, 986, 3.1], ['a5', 927, 986, 2.5], ['a5', 935, 1001, 1.8], ['a7', 823, 1091, 2.6],
  ['c1', 193, -228, 2.7], ['c1', 199, -222, 1.5], ['c4', 204, -35, 2.2], ['c4', 214, -29, 1.7], ['c4', 209, -40, 1.3], ['c6', 368, -118, 2.4], ['c2', 126, -185, 1.6],
  ['g1', 830, 283, 7.5], ['g2', 906, 341, 3.4], ['g3', 852, 397, 9], ['h1', 346, 1070, 3.6],
  ['d2', 336, -466, 3.2], ['d4', 560, -120, 3.2],
  ['k1', -655.7, -805, 5], ['k1', -624.7, -808.7, 5], ['k1', -635.3, -799.1, 4], ['k1', -644.2, -787.2, 4.6],
];

// 海上地名：游进范围就算到过。圆形范围，水平半径与深度区间。地图上一直印着，find 的要到过才标。
const SEA_ZONES = [
  { id: 'lagoon', name: '鲤鱼岛礁湖', x: 1040, z: 1010, r: 90, top: 0, bottom: -16 },
  { id: 'gate', name: '德国水道', x: 1060, z: 115, r: 45, top: 0, bottom: -14 },
  { id: 'garden', name: '恩格梅利斯礁', x: 170, z: 420, r: 70, top: -2, bottom: -26 },
  { id: 'cliff', name: '大断层', x: 370, z: 684, r: 90, top: -28, bottom: -120 },
  { id: 'ridge', name: '蓝角', x: -800, z: -330, r: 80, top: -8, bottom: -60 },
  { id: 'atoll', name: '恩格梅利斯潟湖', x: 380, z: -430, r: 90, top: -4, bottom: -28 },
  { id: 'pot', name: '蓝洞', x: -640, z: -800, r: 30, top: -14, bottom: -60 },
  { id: 'whaleway', name: '菲律宾海', x: -700, z: 200, r: 160, top: -20, bottom: -135 },
  { id: 'dunes', name: '蝠鲼清洁站', x: 886, z: 228, r: 45, top: -8, bottom: -30 },
  { id: 'meadow', name: '新断层', x: 110, z: 670, r: 60, top: -6, bottom: -60 },
  { id: 'peaks', name: '佩莱利乌角', x: 330, z: 1085, r: 90, top: -6, bottom: -70 },
  { id: 'forest', name: '七十群岛', x: 770, z: -930, r: 170, top: -1, bottom: -30 },
  { id: 'guixu', name: '大断层崖脚', x: 318, z: 812, r: 86, top: -150, bottom: -290, find: 1 },
  { id: 'shaft', name: '潟湖竖井', x: 250, z: -138, r: 38, top: -22, bottom: -118, find: 1 },
];
// 返回值与 generateWorld 同形。height(x,z) 给出海床高度。
function seaWorld(height) {
  const prims = [], nodes = [], ids = new Map(), edges = [], tunnels = [];
  const sites = SEA_SITES.map((s, id) => ({ id, ...s, bell: 0, mound: 0, bottom: height(s.line ? s.line[0] : s.x, s.line ? s.line[1] : s.z) }));
  const link = (a, b) => ({ a, b, other(u) { return u === this.a ? this.b : this.a; } });
  for (const c of sites) nodes.push({ id: c.id, x: c.x, y: Math.max(-7, c.bottom / 2), z: c.z, type: 'cenote', tier: 0, cen: c, rx: c.R, ry: 6, rz: c.R, name: c.name, adj: [] });
  for (let [key, type, x, y, z, rx, ry, rz, name, o = {}] of SEA_NODES) {
    if (o.out) {
      const [dx, dz] = o.out; let t = -30;
      while (t < 60 && height(x + dx * t, z + dz * t) > y - ry * .6) t += .5;
      t -= Math.abs(dx) > Math.abs(dz) ? rx * .62 : rz * .62;
      x = +(x + dx * t).toFixed(1); z = +(z + dz * t).toFixed(1);
    }
    const n = { id: nodes.length, key, x, y, z, type, tier: y < -100 ? 3 : y < -60 ? 2 : y < -32 ? 1 : 0, rx, ry, rz, fk: o.fk || .56, name, open: !!(o.mouth || o.out), adj: [] };      // 不能叫 mouth：地图和导航把 mouth 当坐标用
    ids.set(key, n);
    if (type !== 'junction') n.formation = o.shape;
    // 相位固定由编号决定，厅内岩体的朝向各不相同
    const phase = (n.id % 2 ? 1 : -1) * (.1 + (n.id * 2.399) % 6);
    n.crosswise = phase < 0;
    prims.push(1, x, y, z, rx, ry, rz, o.kind || 0, phase, 1, n.fk, 0);
    nodes.push(n);
  }
  const wave = (t, k) => Math.sin(t * 5.2 + k) * Math.sin(Math.PI * t);
  for (const [ka, kb, r0, bow, dip, neck] of SEA_EDGES) {
    const A = ids.get(ka), B = ids.get(kb), L = Math.hypot(B.x - A.x, B.z - A.z), L3 = Math.hypot(L, B.y - A.y), shaft = L3 > L * 1.25;
    const e = Object.assign(link(A.id, B.id), { vertical: shaft }), n = Math.max(6, Math.round(L3 / 5)), pts = [], k = (A.id * 7 + B.id) % 6;
    const sx = L > .5 ? -(B.z - A.z) / L : 1, sz = L > .5 ? (B.x - A.x) / L : 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n, lat = bow * (.72 * Math.sin(Math.PI * t) + .5 * wave(t, k)) + 1.6 * wave(t * 2.3, k + 1);
      let r = r0 * (1 + .13 * Math.sin(t * 13 + k * 2) + .08 * Math.sin(t * 29 + k));
      if (neck) r = lerp(r, neck, 1 - smooth(.05, .15, Math.abs(t - .52)));
      pts.push({ x: lerp(A.x, B.x, t) + sx * lat, y: lerp(A.y - A.ry * .2, B.y - B.ry * .2, t) + dip * 1.6 * Math.sin(Math.PI * t) + .8 * wave(t * 1.7, k + 3), z: lerp(A.z, B.z, t) + sz * lat, r });
    }
    for (let i = 0; i < n; i++) { const p = pts[i], q = pts[i + 1]; prims.push(0, p.x, p.y, p.z, q.x, q.y, q.z, p.r, q.r, shaft ? .96 : neck ? .85 : .74, shaft ? 0 : neck ? .3 : .5, 0); }
    e.len = pts.reduce((s, p, i) => i ? s + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y, p.z - pts[i - 1].z) : 0, 0);
    e.tun = { e, kind: r0 > 3 ? 'wide' : r0 > 2.1 ? 'medium' : 'narrow', style: shaft ? 'shaft' : 'normal', pts, restr: null, decorated: !shaft && !neck, len: e.len };
    edges.push(e); tunnels.push(e.tun); A.adj.push(e); B.adj.push(e);
  }
  const holes = SEA_HOLES.map(([key, x, z, r]) => {
    const n = ids.get(key), top = height(x, z), y0 = n.y + n.ry * .35;
    prims.push(0, x, y0, z, x + r * .3, (y0 + top) / 2, z - r * .2, r * .92, r, 1, 0, 0, 0, x + r * .3, (y0 + top) / 2, z - r * .2, x, top + 2.5, z, r, r * 1.35, 1, 0, 0);
    return { x, y: top, z, r };
  });
  return { sea: true, seed: SEA_SEED, cenotes: sites, nodes, edges, tunnels, holes, bypasses: [], spurs: [], squeezes: seaSqueezes(edges, nodes), hiddenAbyss: null,
    prims: new Float32Array(prims), bounds: [-1272, -300, -1272, 1272, 130, 1272], gen: null };
}
// 收窄处按窄洞处理：慢速挤过、可能卡住、扬沙
function seaSqueezes(edges, nodes) {
  const out = [];
  for (const { tun, a, b } of edges) {
    const pts = tun.pts, tight = Math.min(...pts.map(p => p.r));
    if (tight > 1.2) continue;
    const at = pts.findIndex(p => p.r === tight), part = pts.slice(Math.max(0, at - 3), at + 4).map(p => ({ ...p, hs: .85 }));
    const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (const p of part) ['x', 'y', 'z'].forEach((k, i) => { box[i] = Math.min(box[i], p[k] - p.r - 1); box[i + 3] = Math.max(box[i + 3], p[k] + p.r + 1); });
    out.push({ id: out.length, pts: part, box, kind: 'shortcut', name: (nodes[a].name || nodes[b].name || '无名') + '窄道', gap: tight * 1.5, to: b });
  }
  return out;
}
