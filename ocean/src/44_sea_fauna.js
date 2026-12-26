// =====================================================================
//  帕劳 · 鱼群与大型动物
//  鱼群：每条鱼有自己的位置和速度，朝队形里的目标点游，遇到人散开，遇到岩石绕开。
//  独行鱼：在人周围的礁石上随机出没，走远了就换到别处。
//  大型动物：沿各自的巡游路线，按转弯能力慢慢转向，对潜水员各有脾气。
// =====================================================================
// wave：[身体波数, 头部幅度, 尾部幅度, 胸鳍]；beat 每秒摆动（弧度），speed 巡游米/秒
const SEA_BEASTS = {
  fish_angel: { size: [.8, 1.15], speed: .5, beat: 7, wave: [3.6, .004, .06, 1], atlas: 'angel' },
  fish_clown: { size: [.8, 1.15], speed: .35, beat: 11, wave: [4, .01, .09, 1.3], atlas: 'clown' },
  fish_tang: { size: [.8, 1.2], speed: .7, beat: 8, wave: [3.4, .003, .06, 1.4], atlas: 'tang' },
  fish_butterfly: { size: [.8, 1.15], speed: .45, beat: 8, wave: [3.4, .004, .06, 1.1], atlas: 'butterfly' },
  fish_idol: { size: [.85, 1.15], speed: .55, beat: 7, wave: [3.2, .003, .055, 1], atlas: 'idol' },
  fish_parrot: { size: [.7, 1.25], speed: .8, beat: 6, wave: [3.6, .003, .04, 1.8], atlas: 'parrot' },
  fish_batfish: { size: [.8, 1.2], speed: .45, beat: 5, wave: [3.2, .004, .05, 1], atlas: 'batfish' },
  fish_anthias: { size: [.7, 1.3], speed: .5, beat: 11, wave: [4, .008, .08, 1], atlas: 'anthias', tiny: 1 },
  fish_fusilier: { size: [.85, 1.15], speed: 1.35, beat: 11, wave: [4.4, .006, .08, .7], atlas: 'fusilier' },
  fish_sweeper: { size: [1.2, 2], speed: .35, beat: 12, wave: [4, .01, .08, 1], atlas: 'sweeper', tiny: 1, thin: .7 },
  fish_snapper: { size: [.8, 1.15], speed: .45, beat: 6, wave: [3.8, .005, .06, 1], atlas: 'snapper' },
  fish_sardine: { size: [.85, 1.15], speed: 1.1, beat: 14, wave: [4.6, .01, .09, .5], atlas: 'sardine', tiny: 1 },
  fish_jack: { size: [.8, 1.25], speed: 1.3, beat: 8, wave: [4.2, .003, .06, .4], atlas: 'jack' },
  fish_barracuda: { size: [.8, 1.2], speed: 1.1, beat: 6, wave: [4.6, .004, .05, .3], atlas: 'barracuda' },
  fish_grouper: { size: [.7, 1.3], speed: .35, beat: 4, wave: [3.6, .004, .05, 1.2], atlas: 'grouper' },
  fish_napoleon: { size: [.85, 1.15], speed: .6, beat: 2.6, wave: [2.8, .002, .034, 1.4], fin: .7, atlas: 'napoleon' },
  fish_soldier: { size: [.8, 1.15], speed: .3, beat: 7, wave: [3.8, .005, .06, 1], atlas: 'soldier' },
  fish_lion: { size: [.8, 1.2], speed: .14, beat: 2.2, wave: [3, .002, .03, .5], atlas: 'lionfish' },
  fish_bumphead: { size: [.75, 1.08], speed: .85, beat: 4.6, wave: [3.4, .003, .04, 1.6], atlas: 'bumphead', big: 1 },
  nautilus: { size: [.7, 1.05], speed: .12, beat: 2.4, atlas: 'nautilus', back: 1, tone: .45 },
  moray: { size: [.8, 1.25], speed: .3, beat: 2.4, wave: [8.5, 0, .1, .1], atlas: 'moray' },
  gardeneel: { size: [1.1, 1.9], speed: 0, beat: 1.4, wave: [3.4, .07, 0, -.1], atlas: 'gardeneel' },
  turtle: { size: [.8, 1.15], speed: .62, beat: 2.1, amp: 1, turn: .5, atlas: 'turtle' },
  manta: { size: [.85, 1.2], speed: 1.25, beat: 1.75, amp: 1, turn: .42, atlas: 'manta' },
  eagleray: { size: [.8, 1.15], speed: 1.1, beat: 2.6, amp: .9, turn: .6, atlas: 'eagleray' },
  whaleshark: { size: [1, 1.35], speed: 1.05, beat: 1.05, wave: [3.2, .006, .07, .2], turn: .14, atlas: 'whaleshark' },
  reefshark: { size: [.85, 1.2], speed: 1.15, beat: 3.4, wave: [4.4, .01, .085, 0], turn: .7, atlas: 'reefshark' },
  hammerhead: { size: [1, 1.3], speed: 1.2, beat: 2.6, wave: [4.4, .012, .09, 0], turn: .5, atlas: 'hammerhead' },
  greyreef: { size: [.94, 1.15], speed: 1.15, beat: 3.2, wave: [4.4, .01, .085, 0], turn: .7, atlas: 'greyreef', mood: SEA_MOOD.greyreef },
  silvertip: { size: [.98, 1.22], speed: 1.25, beat: 2.7, wave: [4.4, .01, .085, 0], turn: .55, atlas: 'silvertip', mood: SEA_MOOD.silvertip },
  longfin: { size: [1.04, 1.32], speed: 1, beat: 2.3, wave: [4.2, .01, .08, 0], turn: .5, atlas: 'longfin', mood: SEA_MOOD.longfin },
  tiger: { size: [1.08, 1.3], speed: 1.15, beat: 1.9, wave: [4.2, .012, .085, 0], turn: .4, atlas: 'tiger', mood: SEA_MOOD.tiger, low: -1.4 },
  sperm: { size: [.67, .75], bull: [.95, 1.04], speed: 1.5, beat: .7, wave: [2.6, .003, .055, 0], turn: .1, atlas: 'sperm' },
  whale: { size: [1.08, 1.2], speed: 1.7, beat: .62, wave: [2.6, .004, .06, 0], turn: .1, atlas: 'whale' },
  dolphin: { size: [.85, 1.1], speed: 3, beat: 5.5, wave: [3, .012, .07, 0], turn: 1.1, atlas: 'dolphin' },
  jelly_moon: { size: [.6, 1.3], speed: .06, beat: 2.4, atlas: 'jellymoon', thin: .6, tone: .8 },
  jelly_crown: { size: [.7, 1.3], speed: .07, beat: 2.1, atlas: 'jellycrown', thin: .3, tone: .55 },
  octopus: { size: [.85, 1.1], speed: .1, beat: 1.6, amp: 1, atlas: 'octopus' },
  lobster: { size: [.8, 1.25], speed: 0, beat: 1.3, amp: .3, atlas: 'lobster' },
  gull: { size: [.85, 1.15], speed: 7.5, beat: 8 },
};
// 固定鱼群。form：stream 沿路线成队，ring 绕圈成柱，cloud 悬停成团
const SEA_SCHOOLS = [
  // 鲤鱼岛礁湖
  { m: 'fish_sardine', n: 420, form: 'stream', path: [[996, -3, 1012], [1036, -3.2, 1014], [1056, -3, 1030], [1036, -3.4, 1052], [1000, -3.2, 1050], [974, -3, 1030]], spread: [9, 1.5, 2.2] },
  // 德国水道与清洁站
  { m: 'fish_snapper', n: 150, form: 'cloud', at: [992, -7.6, 186], spread: [6, 1.6, 5] },
  { m: 'fish_snapper', n: 120, form: 'cloud', at: [872, -15.6, 226], spread: [5, 1.4, 4] },
  { m: 'fish_jack', n: 130, form: 'ring', at: [872, -15.5, 296], radius: 7, tall: 9 },
  // 大断层与新断层
  { m: 'fish_fusilier', n: 190, form: 'stream', path: [[446, -13, 630], [378, -11, 700], [270, -13, 746], [186, -12, 738], [96, -17, 676], [178, -20, 748], [280, -20, 760], [398, -18, 712]], spread: [14, 2.4, 3.4] },
  { m: 'fish_jack', n: 170, form: 'ring', at: [424, -28, 704], radius: 8, tall: 13 },
  // 蓝角：杰克鱼和梭鱼在台缘外打转
  { m: 'fish_jack', n: 170, form: 'ring', at: [-888, -23, -350], radius: 8, tall: 12 },
  { m: 'fish_barracuda', n: 150, form: 'ring', at: [-838, -17, -286], radius: 8.5, tall: 13 },
  { m: 'fish_fusilier', n: 190, form: 'stream', path: [[-676, -12, -742], [-752, -14, -650], [-820, -16, -556], [-890, -18, -470], [-846, -20, -556], [-776, -18, -655], [-696, -16, -750]], spread: [14, 2.4, 3.4] },
  // 佩莱利乌角
  { m: 'fish_barracuda', n: 210, form: 'ring', at: [222, -28, 1092], radius: 11, tall: 20 },
  { m: 'fish_fusilier', n: 150, form: 'stream', path: [[238, -17, 1090], [258, -14, 1036], [330, -16, 1010], [256, -21, 1026], [230, -22, 1124], [258, -20, 1152]], spread: [12, 2.4, 3] },
  { m: 'hammerhead', n: 13, form: 'stream', path: [[180, -50, 1000], [110, -46, 1050], [160, -50, 1130], [232, -54, 1180], [110, -52, 1160], [50, -50, 1060]], spread: [16, 3, 7] },
  // 潟湖竖井
  { m: 'fish_batfish', n: 14, form: 'cloud', at: [250, -7, -196], spread: [5, 1.6, 4] },
  // 蓝洞
  { m: 'fish_soldier', n: 70, form: 'cloud', at: [-634, -19, -802], spread: [10, 2.6, 9] },
  { m: 'fish_sweeper', n: 320, form: 'cloud', at: [-648, -30, -794], spread: [8, 3, 7] },
  { m: 'fish_sweeper', n: 300, form: 'cloud', at: [-470, -34, -1096], spread: [5, 2.4, 6] },
  { m: 'fish_soldier', n: 46, form: 'cloud', at: [-444, -32, -1118], spread: [7, 2, 9] },
  // 虚构洞穴里的住客
  { m: 'fish_sweeper', n: 460, form: 'cloud', at: [930, -24, 990], spread: [6, 2.2, 8] },
  { m: 'fish_sweeper', n: 360, form: 'cloud', at: [902, -6.6, 941], spread: [8, 2.4, 6] },
  { m: 'fish_sweeper', n: 260, form: 'cloud', at: [208, -23.5, -32], spread: [6.5, 1.8, 5] },
  { m: 'fish_sweeper', n: 220, form: 'cloud', at: [338, -33, 1081], spread: [6, 3, 6] },
  { m: 'fish_soldier', n: 46, form: 'cloud', at: [250, -40, -198], spread: [12, 2.4, 6] },
  { m: 'fish_soldier', n: 40, form: 'cloud', at: [810, -28, 950], spread: [7, 1.6, 8] },
  { m: 'fish_soldier', n: 40, form: 'cloud', at: [962, -58, 353], spread: [7, 1.8, 6] },
];
// 大型动物的巡游路线。shy 离人多近会让开，bold 会好奇地靠过来
const SEA_CRUISERS = [
  { m: 'turtle', path: [[1040, -4, 1004], [1066, -4.4, 1022], [1064, -4.4, 1044], [1034, -5, 1060], [996, -4.8, 1052], [980, -4, 1024]], shy: 1.6, breathe: 1 },
  { m: 'turtle', path: [[384, -5, 694], [300, -6, 738], [214, -6, 744], [292, -9, 752], [386, -9, 712]], shy: 1.6, breathe: 1 },
  { m: 'turtle', path: [[-676, -9, -750], [-692, -8, -800], [-716, -10, -850], [-730, -11, -810], [-708, -10, -756]], shy: 1.6, breathe: 1 },
  { m: 'turtle', path: [[330, -9, -300], [390, -10, -340], [376, -9, -420], [320, -9, -380]], shy: 1.6, breathe: 1 },
  { m: 'eagleray', path: [[988, -3.6, 1030], [1016, -3.8, 1050], [1048, -3.6, 1040], [1044, -3.6, 1020], [1012, -3.6, 1014]], shy: 3.5, n: 3 },
  { m: 'eagleray', path: [[318, -8.5, -210], [360, -8.5, -160], [350, -8.5, -76], [280, -8.5, -40], [212, -8.5, -190]], shy: 3.5, n: 4 },
  // 蝠鲼绕着清洁站
  { m: 'manta', path: [[904, -11, 214], [890, -12.5, 244], [860, -15, 274], [834, -16, 314], [850, -14, 256], [878, -11, 212]], bold: 6, shy: 1.6, n: 2 },
  { m: 'manta', path: [[880, -14, 272], [846, -16, 316], [806, -18, 360], [774, -18, 372], [800, -16, 316], [846, -14, 268]], bold: 6, shy: 1.6, n: 2 },
  { m: 'whaleshark', path: [[-1040, -14, -720], [-930, -12, -620], [-980, -13, -460], [-1080, -15, -400], [-1130, -18, -560]], shy: 2 },
  { m: 'whaleshark', path: [[-340, -13, 160], [-150, -14, 380], [-20, -13, 620], [-200, -15, 660], [-380, -16, 420]], shy: 2 },
  { m: 'whale', path: [[-1000, -34, 100], [-720, -30, 0], [-500, -28, 120], [-250, -34, 350], [-400, -46, 520], [-700, -42, 440], [-950, -38, 280]], shy: 7 },
  { m: 'dolphin', path: [[470, -4, 700], [540, -5, 760], [500, -4, 860], [390, -6, 900], [300, -8, 830], [390, -6, 750]], bold: 5, shy: 1.5, n: 5, leap: 1 },
];
// 飘在水里的水母群、趴着的住客
const SEA_DRIFTERS = [
  { m: 'jelly_moon', n: 46, at: [250, -30, -138], spread: [26, 15, 26] }, { m: 'jelly_moon', n: 30, at: [-780, -22, -720], spread: [30, 12, 30] },
  { m: 'jelly_crown', n: 12, at: [520, -14, 700], spread: [40, 8, 40] }, { m: 'jelly_crown', n: 10, at: [-330, -18, 60], spread: [40, 10, 40] },
  { m: 'jelly_moon', n: 40, at: [318, -120, 820], spread: [44, 60, 44] },
];
const SeaFauna = (() => {
  const BULK = { sperm: [16, .092], whale: [13, .09], whaleshark: [9, .085] };      // 体长、最粗处半径占体长多少
  const mesh = new THREE.Group(), pools = new Map(), schools = [], swarms = [], cruisers = [], drifters = [], loners = [], sitters = [], anem = new Map();
  const V = THREE.Vector3, tmp = new V(), tmp2 = new V(), tmp3 = new V(), aim = new V(), sphere = new THREE.Sphere(), g = [0, 0, 0], rnd = mulberry32(4471), flow = new V();
  mesh.matrixAutoUpdate = false;
  let time = 0, ready = false, motor = false, me = new V(), tick = 0, beam = 1e9;
  // 每种动物开场要的随机数各用各的，联机时大家的鱼才排得一样

  function pool(name) {
    let q = pools.get(name);
    if (q) return q.lod ? q : null;
    pools.set(name, q = {});
    if (!SeaModels.has(name)) return null;
    const b = SEA_BEASTS[name] || {};
    SeaModels.get(name).then(m => {
      const mat = seaMaterial(m, { wave: b.wave, soft: b.thin }); if (b.tone) mat.color.setScalar(b.tone);
      q.fin = b.fin || 0; q.model = m; q.len = m.meta.length || m.span[0]; q.radius = m.radius;
      q.later = m.lods.map(geo => { const s = new SeaBatch(geo, mat, 16); mesh.add(s.mesh); return s; }); q.maps = Object.values(m.maps);
    }).catch(e => console.error('模型读取失败', name, e));
    return null;
  }
  // 新读进来的贴图一帧只传一张，传完才让它露面，免得头一次遇到某种鱼时顿一下
  function unpack() {
    for (const q of pools.values()) if (q.later) { const t = q.maps.pop(); if (t) renderer.initTexture(t); else { q.lod = q.later; q.later = null; } return; }
  }
  // 人还在岸上穿装备时，把下面会遇到的动物一种种先读好、传完贴图，跳下去那一刻就不用等
  function scout() {
    if (tick % 6) return; for (const q of pools.values()) if (q.later) return;
    const near = cruisers.find(c => !pools.has(c.def.m) && (c.c.distanceTo(me) - c.r < 90 || c.p.distanceTo(me) < 120)) || schools.find(s => !pools.has(s.def.m) && s.c.distanceTo(me) - s.r < 75) || drifters.find(s => !pools.has(s.def.m) && s.c.distanceTo(me) - s.r < 60);
    if (near) pool(near.def.m);
  }
  // 每一类动作对应一个着色器，头一次遇到海鳝、鲸鱼时现编要卡两三百毫秒。加载时用一个小三角形把各类都编好，画过即丢
  function rehearse() {
    const g = new THREE.BufferGeometry(), px = c => { const t = new THREE.DataTexture(new Uint8Array(c), 1, 1); t.needsUpdate = true; return t; }, seen = new Set(), made = [];
    const maps = { c: px([128, 128, 128, 255]), n: px([128, 128, 255, 255]), r: px([128, 128, 128, 255]) }; maps.c.colorSpace = THREE.SRGBColorSpace;
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, .01, 0, 0, 0, .01, 0], 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(12).fill(70), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(6), 2, true));
    g.setAttribute('rig', new THREE.BufferAttribute(new Uint8Array(12), 4, true)); g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(12).fill(255), 4, true)); g.setIndex([0, 1, 2]);
    for (const name of Object.keys(SEA_BEASTS)) {
      if (!SeaModels.has(name) || !SeaPack.has(`models/${name}.json`)) continue;
      const { meta = {} } = SeaPack.json(`models/${name}.json`), b = SEA_BEASTS[name], key = meta.rig + !!b.thin; if (seen.has(key)) continue; seen.add(key);
      const s = new SeaBatch(g, seaMaterial({ maps, meta, span: [1, 1, 1] }, { wave: b.wave, soft: b.thin }), 1); mesh.add(s.mesh); made.push(s);
    }
    return {
      at(p) { for (const s of made) { s.begin(); const o = s.slot(); s.data.set([p.x, p.y, p.z, 1, 0, 0, 0, 1, 0, 1, 0, 0], o); s.end(); } },
      done() { for (const s of made) { mesh.remove(s.mesh); s.mesh.geometry.dispose(); const i = ALL_PATCHED.indexOf(s.mat); if (i >= 0) ALL_PATCHED.splice(i, 1); } g.dispose(); for (const t of Object.values(maps)) t.dispose(); },
    };
  }
  // 位置、朝向、动作写进实例缓冲
  function put(q, x, y, z, size, yaw, pitch, roll, phase, amp, bend, d) {
    const r = q.radius * size; if (d < 9 && d > .3) { const X = x - camera.position.x, Y = y - camera.position.y, Z = z - camera.position.z; if ((X * aim.x + Y * aim.y + Z * aim.z) / d > .968 && r / d > .03) beam = Math.min(beam, Math.max(.5, d - r * .4)); }
    const near = Math.max(3.2, r * 7), l = d < near ? 0 : d < near * 3.4 ? 1 : 2, b = q.lod[Math.min(l, q.lod.length - 1)], o = b.slot(), a = b.data;
    const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cz = Math.cos(pitch / 2), sz = Math.sin(pitch / 2), cx = Math.cos(roll / 2), sx = Math.sin(roll / 2);
    const X = sy * sz, Y = sy * cz, Z = cy * sz, W = cy * cz;
    a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = size;
    a[o + 4] = W * sx + X * cx; a[o + 5] = Y * cx + Z * sx; a[o + 6] = Z * cx - Y * sx; a[o + 7] = W * cx - X * sx;
    a[o + 8] = phase; a[o + 9] = amp; a[o + 10] = bend; a[o + 11] = q.fin;
  }
  const seen = (x, y, z, r) => { tmp.set(x, y, z).sub(camera.position); const d = tmp.length(); return d < r + 2 || tmp.dot(aim) > -r && tmp.dot(aim) / d > .45 - r / d ? d : 0; };

  // 路线贴着海床的地方抬高，再抹平，免得一头扎进礁石里
  function clearOf(pts, gap) {
    const n = pts.length - 1, y = pts.map(p => Math.min(-1.6, Math.max(p.y, WF.heightFast(p.x, p.z) + gap)));
    for (let k = 0; k < 3; k++) { const q = y.slice(); for (let i = 0; i <= n; i++) { let a = 0; for (let j = -5; j <= 5; j++) a += q[((i + j) % n + n) % n]; y[i] = Math.max(a / 11, Math.min(-1.6, WF.heightFast(pts[i].x, pts[i].z) + gap * .8)); } }
    pts.forEach((p, i) => { p.y = y[i]; });
    return pts;
  }
  // ---------- 鱼群 ----------
  function school(def, rng = rnd) {
    const n = Math.round(def.n * ({ low: .4, medium: .65, high: 1, ultra: 1.2, extreme: 1.35 }[SETTINGS.quality] || 1) * (MOBILE_RENDER ? .75 : 1)), b = SEA_BEASTS[def.m];
    const s = { def, b, n, p: new Float32Array(n * 3), v: new Float32Array(n * 3), o: new Float32Array(n * 3), fix: new Float32Array(n * 3), ph: new Float32Array(n), k: new Float32Array(n), yaw: new Float32Array(n), w: new Float32Array(n), bt: new Float32Array(n), pit: new Float32Array(n), roll: new Float32Array(n), t: 0, t0: 0, age: rng() * 100, on: false, near: null };
    for (let i = 0; i < n; i++) {
      let x, y, z; do { x = rng() * 2 - 1; y = rng() * 2 - 1; z = rng() * 2 - 1; } while (x * x + y * y + z * z > 1);
      const sp = def.spread || [1, 1, 1]; s.o.set([x * sp[0], y * sp[1], z * sp[2]], i * 3); s.ph[i] = rng() * 50; s.k[i] = b.size[0] + (b.size[1] - b.size[0]) * rng();
    }
    if (def.path) { s.curve = new THREE.CatmullRomCurve3(def.path.map(a => new V(...a)), true, 'centripetal'); s.len = s.curve.getLength(); s.pts = clearOf(s.curve.getSpacedPoints(160), def.m === 'hammerhead' ? 7 : def.m === 'fish_parrot' ? 1.4 : 2.4); const box = new THREE.Box3().setFromPoints(s.pts); s.c = box.getCenter(new V()); s.r = box.getSize(tmp).length() / 2 + 12; }
    else { s.c = new V(...def.at); s.r = Math.max(def.radius || 0, def.tall || 0, ...(def.spread || [0])) + 6; }
    return s;
  }
  const spot = (s, u, out) => { const n = 160, f = ((u % 1) + 1) % 1 * n, i = f | 0; return out.lerpVectors(s.pts[i], s.pts[(i + 1) % (n + 1)], f - i); };
  function target(s, i, out) {
    const { def, o, ph, t } = s, a = i * 3, w = ph[i];
    if (def.form === 'ring') {
      const h = o[a + 1], R = def.radius * (.62 + .3 * h + .34 * o[a]) * (1 + .1 * Math.sin(t * .13)), ang = w * 1.7 + t * s.b.speed / (def.radius * .85);
      return out.set(s.c.x + Math.cos(ang) * R + Math.sin(t * .07) * 4, s.c.y + h * def.tall * .5 + Math.sin(t * .4 + w) * .3, s.c.z + Math.sin(ang) * R + Math.cos(t * .06) * 4);
    }
    if (def.form === 'stream') {
      const u = (t * s.b.speed + o[a]) / s.len;
      spot(s, u, out); spot(s, u + .006, tmp2).sub(out); const l = Math.hypot(tmp2.x, tmp2.z) || 1, sx = -tmp2.z / l, sz = tmp2.x / l, k = 1 + .35 * Math.sin(t * .21 + o[a] * .2);
      out.x += sx * o[a + 2] * k; out.z += sz * o[a + 2] * k; out.y += o[a + 1] * (1.2 - .2 * k) + .22 * Math.sin(t * .9 + w);
      return out;
    }
    const c = 1 + .08 * Math.sin(t * .3);
    return out.set(s.c.x + o[a] * c + .35 * Math.sin(t * .55 + w) + .16 * Math.sin(t * 1.7 + w * 3), s.c.y + o[a + 1] * c + .22 * Math.sin(t * .8 + w * 2), s.c.z + o[a + 2] * c + .35 * Math.cos(t * .47 + w * 1.3));
  }
  // 花鮨成群守着珊瑚头。人走远了，就换到前面的另一处礁石上
  function moveSwarm(s) {
    if (s.c.distanceTo(me) > 70) s.fresh = true;
    for (let t = 0; t < 8; t++) {
      const a = rnd() * 6.283, r = s.fresh ? 4 + rnd() * 17 : 11 + rnd() * 9, x = me.x + Math.cos(a) * r, z = me.z + Math.sin(a) * r, h = WF.heightFast(x, z);
      if (h > -2.6 || h < -48 || Math.abs(h - me.y) > 16 || WF.masks(x, z)[1] < .3 || !s.fresh && r < 17 && ((x - me.x) * aim.x + (z - me.z) * aim.z) / r > .5 || swarms.some(o => o !== s && Math.hypot(o.c.x - x, o.c.z - z) < 5)) continue;
      const y = h + (s.def.lift || 1.4); if (WF.field(x, y, z) < .7) continue;
      s.c.set(x, y, z); s.on = false; s.fresh = false; s.grow = 0; return;
    }
  }
  function runSchool(s, dt) {
    if (s.roam && tick % 6 === s.roam % 6 && s.c.distanceTo(me) > 23) moveSwarm(s);
    const d0 = s.c.distanceTo(me) - s.r;
    if (d0 > (s.roving ? MOBILE_RENDER ? 28 : 38 : 75)) { s.on = false; return; }
    const q = pool(s.def.m); if (!q) return;
    const { p, v, fix, n, ph, k, yaw, w, bt, pit, roll, b, def } = s, big = def.m === 'hammerhead' || b.big, still = def.form === 'cloud';
    s.t = SeaWild.now + s.t0; s.age += dt; if (s.grow < 1) s.grow = Math.min(1, s.grow + dt * .9); if (SeaWild.gap) s.on = false;
    const fresh = !s.on; if (fresh) { s.on = true; const t0 = s.t; for (let i = 0; i < n; i++) { const a = i * 3; s.t = t0; const c = target(s, i, tmp3); p[a] = c.x; p[a + 1] = c.y; p[a + 2] = c.z; s.t = t0 + .1; target(s, i, c); for (let k = 0; k < 3; k++) v[a + k] = (c.getComponent(k) - p[a + k]) * 10; } s.t = t0; }      // 一露面就已经在游，头朝着去路
    const scare = b.big ? 4.5 : big ? 9 : motor ? 5.5 : 2.7, out = school.out || (school.out = new V()), slow = b.big || big || b.back, top = slow ? 1.8 : 5, ease = 1 - Math.exp(-dt * (slow ? 5 : 11)), nod = 1 - Math.exp(-dt * (slow ? 2.5 : 6)), bow = slow ? .2 : .1;
    let best = 1e9, bi = -1;
    for (let i = 0; i < n; i++) {
      const a = i * 3;
      target(s, i, out);
      let ax = (out.x + fix[a] - p[a]) * 1.7 - v[a] * 2.1, ay = (out.y + fix[a + 1] - p[a + 1]) * 1.7 - v[a + 1] * 2.1, az = (out.z + fix[a + 2] - p[a + 2]) * 1.7 - v[a + 2] * 2.1;
      const dx = p[a] - me.x, dy = p[a + 1] - me.y, dz = p[a + 2] - me.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      if (d < scare) { const f = (scare - d) * (still ? 9 : 14) / d; ax += dx * f; ay += dy * f * .7; az += dz * f; }
      v[a] += ax * dt; v[a + 1] += ay * dt; v[a + 2] += az * dt;
      p[a] += v[a] * dt; p[a + 1] = Math.min(-.5, p[a + 1] + v[a + 1] * dt); p[a + 2] += v[a + 2] * dt;
      // 轮流检查岩石，把偏离量记在各自的修正里
      if ((i + tick) % 14 === 0) {
        const f = WF.field(p[a], p[a + 1], p[a + 2]), need = b.big ? .9 : big ? 3 : .55;
        if (f < need) { WF.grad(p[a], p[a + 1], p[a + 2], g); const m = (need - f) * 1.3; fix[a] += g[0] * m; fix[a + 1] += g[1] * m; fix[a + 2] += g[2] * m; if (f < 0) { p[a] += g[0] * m; p[a + 1] += g[1] * m; p[a + 2] += g[2] * m; } }
        else if (f > need + .6) { fix[a] *= .93; fix[a + 1] *= .93; fix[a + 2] *= .93; }
      }
      const sp = Math.hypot(v[a], v[a + 2]), full = Math.hypot(sp, v[a + 1]);
      let hx = v[a], hz = v[a + 2]; if (b.back) { hx = -hx; hz = -hz; }
      if (still && sp < .4) { const k = clamp(sp / .2 - 1, 0, 1), h = Math.atan2(Math.sin(ph[i]) * .7, 1) + 2.2 + .5 * Math.sin(s.t * .2 + ph[i]), m = .4 * (1 - k); hx = hx * k + Math.cos(h) * m; hz = hz * k - Math.sin(h) * m; }      // 悬停时大致迎着水流，游快了才慢慢转向去路
      let turn = 0; if (hx * hx + hz * hz > .0036) { turn = -Math.atan2(hz, hx) - yaw[i]; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); }
      const tip = Math.atan2(v[a + 1], Math.max(.25, sp)) * .7; pit[i] += (tip - pit[i]) * (fresh ? 1 : nod);
      if (fresh) { yaw[i] += turn; turn = w[i] = 0; } w[i] += (clamp(turn * 4, -top, top) - w[i]) * ease; yaw[i] += w[i] * dt;
      roll[i] = clamp(-w[i] * bow, -.4, .4); bt[i] += dt * b.beat * (.8 + .25 * Math.min(2, full / Math.max(.2, b.speed)));      // 节拍一点点累加，快慢变化时不跳
      const vis = seen(p[a], p[a + 1], p[a + 2], q.radius); if (!vis || vis > (b.tiny ? 34 : 70)) continue;
      if (d < best) { best = d; bi = i; }
      put(q, p[a], p[a + 1], p[a + 2], k[i] * (s.grow ?? 1), yaw[i], b.back ? .12 * Math.sin(s.age * .4 + ph[i]) : pit[i], roll[i], bt[i] + ph[i] * 7, .55 + .6 * Math.min(1.6, full / Math.max(.25, b.speed)), clamp(w[i] * bow * 1.3, -.5, .5), vis);
    }
    s.near = bi < 0 ? null : bi;
  }

  // ---------- 大型动物 ----------
  function cruiser(def, i, rnd) {
    const b = SEA_BEASTS[def.m], curve = new THREE.CatmullRomCurve3(def.path.map(a => new V(...a)), true, 'centripetal'), len = curve.getLength(), pts = clearOf(curve.getSpacedPoints(160), def.up || { whale: 11, whaleshark: 7, manta: 4, dolphin: 3 }[def.m] || 2.2);
    const box = new THREE.Box3().setFromPoints(pts), c = { def, b, len, pts, c: box.getCenter(new V()), r: box.getSize(tmp).length() / 2 + 20, s0: i * (def.gap || 7.3) + rnd() * 3 + (def.n > 1 ? 0 : rnd() * 33), s: 0, gone: !!def.tide, idle: true /* 头一次露面按当时的钟摆位置，载入时算的那个早就过时了 */, size: (([a, z]) => a + (z - a) * rnd())(def.bull && !i && b.bull || b.size), off: new V((rnd() - .5) * 5 * (i ? 1 : 0), (rnd() - .5) * 2.4 * (i ? 1 : 0), (rnd() - .5) * 5 * (i ? 1 : 0)).multiplyScalar(def.loose || 1), yaw: 0, pitch: 0, roll: 0, bend: 0, ph: rnd() * 9, v: b.speed, up: 0, i };
    c.id = cruisers.length; c.nose = SeaModels.nose(def.m); c.s = SeaWild.now * b.speed + c.s0; if (def.sleep) c.s = c.len * i / def.n;
    c.p = spot(c, c.s / len, new V()).add(c.off); spot(c, c.s / len + .01, tmp).sub(c.p); c.yaw = -Math.atan2(tmp.z, tmp.x);
    return c;
  }
  function runCruiser(c, dt) {
    const { def, b } = c, engaged = c.h && c.h.st !== 'calm';
    if (c.c.distanceTo(me) - c.r > 90 && c.p.distanceTo(me) > 120 && !engaged) { c.vis = 0; c.idle = true; return; }
    const near = SeaWild.nearest(c.p), d = near[1], who = near[0] ? near[0].p : me;
    // 到点来，到点走。谁都看不见的时候才出现或消失
    if (def.tide) { const on = SeaWild.here(def.tide, def.shift || 0); if (c.gone) { if (!on || !(SeaWild.gap || c.idle) && at(c) < 85) { c.idle = false; return; } c.gone = false; c.idle = true; } else if (!on && !engaged && d > 95) { c.gone = true; c.vis = 0; return; } }
    const q = pool(def.m), size = q ? q.radius * c.size : 1;
    if (def.sleep) return doze(c, q, size, dt);
    c.s = SeaWild.now * b.speed + c.s0;
    if (c.idle || SeaWild.gap && !engaged) { c.idle = false; spot(c, c.s / c.len, c.p).add(c.off); spot(c, c.s / c.len + .01, tmp).add(c.off).sub(c.p); c.yaw = -Math.atan2(tmp.z, tmp.x); c.v = b.speed; }
    // 目标点始终在路线前方一段，落后了就等一等
    spot(c, c.s / c.len, tmp2).add(c.off);
    const lag = tmp2.distanceTo(c.p); if (lag < 9 + size * 2) spot(c, (c.s + 7 + size * 1.5) / c.len, tmp2).add(c.off);
    const want = tmp2.sub(c.p);
    if (def.breathe) { c.up += dt; const k = c.up % 150; if (k > 128) want.y = (-.5 - c.p.y) * 1.6; }        // 海龟隔一阵上去换气
    let hurry = 1;
    const net = c.net && performance.now() - c.net.at < 800 ? c.net : null, h = b.mood && !net ? SeaHunt.step(c, near, want, dt) : null;
    if (net) return follow(c, net, q, size, dt);
    if (h || b.mood) { if (!h && d < 2.4 + size * .5) { tmp.subVectors(c.p, who); want.addScaledVector(tmp.normalize(), 9); } }
    else if (def.bold && d > def.bold && d < 26) want.lerp(aimAt(c, d, near[0]), .35);
    const shy = def.shy || (h ? 0 : 3); if (d < shy + size * .6 && shy) { const k = (shy + size * .6 - d) / shy; tmp.subVectors(c.p, who); tmp.y *= .5; want.addScaledVector(tmp.normalize(), 14 * k); hurry = 1 + k * (def.m === 'reefshark' ? 1.4 : .5); }
    if ((tick + c.i * 3) % 5 === 0) { const f = WF.field(c.p.x, c.p.y, c.p.z); c.clear = f; if (f < size * 1.3 + 1) { WF.grad(c.p.x, c.p.y, c.p.z, g, .6); c.away = [g[0], g[1], g[2], size * 1.3 + 1 - f]; } else c.away = null; }
    if (c.away) { want.x += c.away[0] * c.away[3] * 5; want.y += c.away[1] * c.away[3] * 5; want.z += c.away[2] * c.away[3] * 5; }
    const flat = Math.hypot(want.x, want.z), yaw = -Math.atan2(want.z, want.x), pit = clamp(Math.atan2(want.y, flat + 1e-3), -.6, .6), turn = Math.atan2(Math.sin(yaw - c.yaw), Math.cos(yaw - c.yaw)), rate = clamp(turn * .9, -1, 1) * (b.turn || .5) * hurry * (h ? h.turn : 1);
    c.yaw += rate * dt; c.pitch = damp(c.pitch, pit, .8, dt); if (h && h.pitch) c.pitch = damp(c.pitch, h.pitch, 2, dt); c.bend = damp(c.bend, h && h.sway || clamp(rate / (b.turn || .5), -1, 1), h ? 4 : 1.6, dt); c.roll = damp(c.roll, -c.bend * (def.m === 'manta' || def.m === 'eagleray' ? .75 : def.m === 'turtle' ? .4 : .2), 1.4, dt);
    const flex = def.m === 'turtle' ? .72 + .45 * Math.max(0, Math.sin(c.ph + .8)) : 1;
    c.v = damp(c.v, h ? h.v : b.speed * hurry * clamp(.62 + lag * .035, .75, 1.6), h ? 2.6 : 1, dt); c.amp = damp(c.amp ?? 1, h ? h.amp : 1, 3, dt);
    const cp = Math.cos(c.pitch); c.p.x += Math.cos(c.yaw) * cp * c.v * flex * dt; c.p.y += Math.sin(c.pitch) * c.v * dt; c.p.z -= Math.sin(c.yaw) * cp * c.v * flex * dt;
    const lid = def.breathe ? -.12 : -size * .35 - .4; if (c.p.y > lid) c.p.y = lid;
    c.ph += dt * b.beat * (.75 + .3 * hurry * c.v / b.speed);
    show(c, q, size, (b.amp || 1) * (.75 + .3 * hurry) * c.amp);
  }
  function show(c, q, size, amp) {
    if (!q) return;
    const vis = seen(c.p.x, c.p.y, c.p.z, size); c.vis = vis;
    if (vis && vis < 95 + size * 4) put(q, c.p.x, c.p.y, c.p.z, c.size, c.yaw, c.pitch, c.roll, c.ph, amp, c.bend * .5, vis);
  }
  // 路线上此刻该在的地方离人多远
  function at(c) { spot(c, (SeaWild.now * c.b.speed + c.s0) / c.len, tmp).add(c.off); return SeaWild.nearest(tmp)[1]; }
  // 抹香鲸竖着睡：头朝上悬着，慢慢起伏、慢慢转
  function doze(c, q, size, dt) {
    c.idle = false; c.base ||= c.p.clone();
    const t = SeaWild.now * .05 + c.i * 2.1; c.p.set(c.base.x + Math.sin(t * .7) * 1.2, c.base.y + Math.sin(t) * 1.6, c.base.z + Math.cos(t * .6) * 1.2);
    c.yaw = c.i * 1.7 + SeaWild.now * .008; c.pitch = 1.5 + .07 * Math.sin(t * 1.3); c.roll = 0; c.bend = 0; c.ph += dt * .25; show(c, q, size, .25);
  }
  // 队友招惹了这条鲨鱼：照他发来的位置画
  function follow(c, net, q, size, dt) {
    const age = Math.min(.3, (performance.now() - net.at) / 1000), k = 1 - Math.exp(-dt * 9), cp = Math.cos(net.pitch) * net.v * age;
    tmp.set(net.p.x + Math.cos(net.yaw) * cp, net.p.y + Math.sin(net.pitch) * net.v * age, net.p.z - Math.sin(net.yaw) * cp); if (tmp.distanceTo(c.p) > 14) c.p.copy(tmp); else c.p.lerp(tmp, k);
    const turn = Math.atan2(Math.sin(net.yaw - c.yaw), Math.cos(net.yaw - c.yaw)); c.yaw += turn * k; c.pitch += (net.pitch - c.pitch) * k; c.v = net.v; c.bend = damp(c.bend, net.st === 'warn' ? Math.sin(time * 2.6) * .8 : clamp(turn * 3, -1, 1), 4, dt);
    c.amp = damp(c.amp ?? 1, net.st === 'warn' ? 1.9 : net.st === 'charge' ? 1.7 : 1, 3, dt); c.ph += dt * c.b.beat * (.75 + .3 * c.v / c.b.speed); show(c, q, size, c.amp);
  }
  function aimAt(c, d, to) { return tmp.subVectors(to ? to.p : me, c.p).add(to && to.id ? tmp.clone().setLength(0) : aim.clone().multiplyScalar(3)).setLength(Math.min(d, 12)); }

  // ---------- 独行的礁鱼 ----------
  const KINDS = [['fish_angel', 1], ['fish_butterfly', 3], ['fish_tang', 3], ['fish_parrot', 2], ['fish_idol', 2], ['fish_grouper', 1], ['fish_lion', .5], ['fish_napoleon', .35]];
  function placeLoner(f) {
    for (let t = 0; t < 10; t++) {
      const a = rnd() * 6.283, r = (f.fresh ? 4 : 13) + rnd() * 19, x = me.x + Math.cos(a) * r, z = me.z + Math.sin(a) * r, h = WF.heightFast(x, z);
      if (h > -2 || h < -52 || Math.abs(h - me.y) > 26) continue;
      const m = WF.masks(x, z); if (m[1] < .22 + rnd() * .3) continue;
      const y = h + .5 + rnd() * 1.8; if (y > -.8 || WF.field(x, y, z) < .4) continue;
      let sum = 0; for (const k of KINDS) sum += k[1]; let u = rnd() * sum, kind = KINDS[0][0]; for (const [k, w] of KINDS) if ((u -= w) < 0) { kind = k; break; }
      f.m = kind; f.b = SEA_BEASTS[kind]; f.p.set(x, y, z); f.home.copy(f.p); f.to.copy(f.p); f.v.set(0, 0, 0); f.k = f.b.size[0] + (f.b.size[1] - f.b.size[0]) * rnd(); f.wait = rnd() * 3; f.yaw = rnd() * 6; f.ph = rnd() * 40; f.on = true; f.grow = 0; f.fresh = false; f.w = f.s = f.fear = f.pitch = 0; (f.away ||= new V()).set(0, 0, 0);
      return;
    }
    f.on = false; f.retry = .6 + rnd();
  }
  // 鱼头朝哪就往哪游，转向有快慢：小鱼灵活，体长过米的苏眉慢慢兜弯，摆几下尾再滑一段。转弯、弯身、侧倾都从同一个转速来，不会跳
  function runLoner(f, dt) {
    if (!f.on) { if ((f.retry -= dt) < 0) placeLoner(f); return; }
    const d = f.p.distanceTo(me); if (d > 34) { placeLoner(f); return; }
    const q = pool(f.m); if (!q) return;
    const b = f.b, L = q.len * f.k, big = clamp((L - .3) / .8, 0, 1), room = .4 + .4 * big;
    f.wait -= dt; f.grow = Math.min(1, f.grow + dt * .8);
    let l = f.to.distanceTo(f.p); if (big > .5 && l < .5 + L) f.wait = Math.min(f.wait, 0);
    if (f.wait < 0) {
      f.wait = 1.6 + rnd() * 4.5 + big * (4 + rnd() * 5); const R = 9 + big * 6; let cost = 1e9;
      for (let t = 0; t < 6; t++) {     // 大鱼挑顺路的去处，不折返
        tmp.set(f.home.x + (rnd() - .5) * R, 0, f.home.z + (rnd() - .5) * R); tmp.y = WF.heightFast(tmp.x, tmp.z) + .35 + big * .5 + rnd() * 1.5; if (tmp.y > -.6 || WF.field(tmp.x, tmp.y, tmp.z) < room - .05) continue;
        const x = tmp.x - f.p.x, z = tmp.z - f.p.z, far = Math.hypot(x, z), k = big * (2 - 2 * (x * Math.cos(f.yaw) - z * Math.sin(f.yaw)) / (far + .01) + Math.max(0, 3 - far)); if (k < cost) { cost = k; f.to.copy(tmp); } if (big < .1) break;
      }
      l = f.to.distanceTo(f.p);
    }
    const near = f.m === 'fish_lion' ? .6 : motor ? 4 : 1.9, scared = d < near;
    f.fear = damp(f.fear, scared ? 1 : 0, scared ? 5 : 1.1, dt);
    tmp.subVectors(f.to, f.p); if (l > .01) tmp.multiplyScalar(1 / l);
    if (scared) { tmp2.subVectors(f.p, me).multiplyScalar(1 / (d + .01)); tmp2.y *= .4; f.to.copy(f.p).addScaledVector(tmp2, 3 + 2 * big); f.wait = Math.max(f.wait, 1.5); tmp.lerp(tmp2, f.fear); }
    if ((tick + f.i) % 6 === 0) { const c = WF.field(f.p.x, f.p.y, f.p.z); if (c < room) { WF.grad(f.p.x, f.p.y, f.p.z, g); const k = (room - c) / room * 2.2; f.away.set(g[0] * k, g[1] * k, g[2] * k); if (c < .1) f.p.addScaledVector(tmp2.set(g[0], g[1], g[2]), .1 - c); } else f.away.multiplyScalar(.5); }
    tmp.add(f.away);
    const go = Math.max(b.speed * Math.min(1, Math.max(0, l - .06) * .9), b.speed * .4 * big, f.fear * (b.speed * 1.5 + .35)), flat = Math.hypot(tmp.x, tmp.z);
    let turn = 0; if (flat > .12 && go > .02) { turn = -Math.atan2(tmp.z, tmp.x) - f.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); }
    const top = lerp(3.2, .8, big) * (1 + f.fear); f.w = damp(f.w, clamp(turn * lerp(2.6, 1.1, big), -top, top), lerp(7, 2.4, big) * (1 + f.fear * .6), dt); f.yaw += f.w * dt;
    f.s = damp(f.s, go * Math.max(.2 + .15 * big, Math.cos(turn)), lerp(2.6, 1.1, big) * (1 + 1.5 * f.fear), dt);
    const rise = .12 + .5 * f.s; f.v.set(Math.cos(f.yaw) * f.s, damp(f.v.y, clamp(tmp.y * go, -rise, rise), 2, dt), -Math.sin(f.yaw) * f.s);
    f.p.addScaledVector(f.v, dt); f.p.y = Math.min(f.p.y, -.5); seaFlowAt(f.p, game.t, flow); f.p.addScaledVector(flow, dt * .22);
    const pace = f.s / b.speed; f.ph += dt * b.beat * (.45 + .8 * Math.min(1.8, pace)); f.pitch = damp(f.pitch, Math.atan2(f.v.y, Math.max(.3, f.s)) * .7, 3, dt);
    const vis = seen(f.p.x, f.p.y, f.p.z, q.radius); f.vis = vis;
    if (vis) put(q, f.p.x, f.p.y, f.p.z, f.k * f.grow, f.yaw, f.pitch, clamp(-f.w * lerp(.07, .22, big), -.3, .3), f.ph, (.35 + .65 * Math.min(1.5, pace)) * (1 - big * (1 - f.fear) * (.35 + .3 * Math.sin(time * .8 + f.i))), clamp(f.w * lerp(.12, .3, big), -.4, .4), vis);
  }

  // ---------- 水母、趴在石缝里的、海葵里的 ----------
  function drifter(def) {
    const n = Math.round(def.n * (SETTINGS.quality === 'low' ? .5 : 1)), o = Array.from({length: n}, () => [(rnd() * 2 - 1) * def.spread[0], (rnd() * 2 - 1) * def.spread[1], (rnd() * 2 - 1) * def.spread[2], rnd() * 60, rnd()]);
    return { def, b: SEA_BEASTS[def.m], c: new V(...def.at), r: Math.max(...def.spread), o };
  }
  function runDrifter(s) {
    if (s.c.distanceTo(me) - s.r > 60) return;
    const q = pool(s.def.m); if (!q) return;
    s.near = null; let best = 1e9;
    for (const o of s.o) {
      const t = time + o[3], x = s.c.x + o[0] + 1.6 * Math.sin(t * .05 + o[3]), y = Math.min(-1, s.c.y + o[1] + 1.4 * Math.sin(t * .09)), z = s.c.z + o[2] + 1.6 * Math.cos(t * .043 + o[3]);
      const vis = seen(x, y, z, .5); if (!vis || vis > 55 || WF.field(x, y, z) < .4) continue;
      const ph = t * s.b.beat, k = s.b.size[0] + (s.b.size[1] - s.b.size[0]) * o[4];
      if (vis < best) { best = vis; s.near = [x, y, z]; }
      put(q, x, y + .05 * Math.sin(ph), z, k, o[3], .22 * Math.sin(t * .2), .2 * Math.cos(t * .17), ph, 1, 0, vis);
    }
  }
  function settle() {
    // 固定住客：龙虾、海鳝、章鱼贴着岩面，花园鳗成片立在沙里
    const on = (m, x, y, z, dir, o = {}) => {
      const a = new V(x, y, z), d = new V(...dir).normalize(); let t = 0; while (t < 14 && WF.field(a.x, a.y, a.z) > .04) { const f = Math.max(.04, WF.field(a.x, a.y, a.z) * .5); a.addScaledVector(d, f); t += f; }
      if (t >= 14) return; WF.grad(a.x, a.y, a.z, g, .3); const out = Math.hypot(g[0], g[2]) > .25 && o.peek;
      sitters.push({ m, b: SEA_BEASTS[m], p: a.clone(), n: new V(g[0], g[1], g[2]), yaw: out ? -Math.atan2(g[2], g[0]) + (rnd() - .5) * .8 : rnd() * 6.28, k: .85 + rnd() * .35, ph: rnd() * 20, ...o });
    };
    for (const [x, y, z, r, n] of [[-128, -9, -921, 13, 4], [-30, -26, -818, 14, 5], [-72, -30, -698, 11, 5], [60, -43, 70, 18, 6], [18, -25, 238, 10, 4], [-642, -36, 36, 10, 4], [902, -60, -22, 9, 4]]) for (let i = 0; i < n; i++) { const a = rnd() * 6.28; on('lobster', x, y, z, [Math.cos(a) * r, -1.5 - rnd() * 3, Math.sin(a) * r]); }
    for (const [x, y, z] of [[-60, -12, -596], [30, -14, -588], [-150, -18, -560], [190, -49, -340], [-630, -15, 50], [-560, -24, 130], [-40, -10, 380], [250, -9, -60], [-34, -11, -612]]) on('moray', x, Math.max(y, WF.heightFast(x, z) + 1), z, [rnd() - .5, -1, rnd() - .5], { peek: 1 });
    for (const [x, z] of [[70, -600], [-90, -606], [140, 20], [-60, 220], [-650, 40]]) on('octopus', x, WF.heightFast(x, z) + 1.4, z, [0, -1, 0]);
    for (const [cx, cz, n] of [[822, -126, 170], [762, -176, 130], [866, -4, 130], [44, -762, 80], [150, 112, 70]]) for (let i = 0; i < n; i++) { const a = rnd() * 6.28, r = Math.pow(rnd(), .7) * 15, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; sitters.push({ m: 'gardeneel', b: SEA_BEASTS.gardeneel, p: new V(x, WF.height(x, z), z), n: new V(0, 1, 0), yaw: rnd() * .8 + 2, k: 1.1 + rnd() * .8, shy: .8 + rnd() * .5, ph: rnd() * 20, burrow: 1, out: 1 }); }
  }
  // 附近的珊瑚铺好以后再定下准确位置：珊瑚根部正好在岩面上。海鳝从大珊瑚底下探头，章鱼趴在碎石堆上，都不会埋进石头里
  function nestle(s) {
    let best = null, score = 0;
    for (const f of SeaFlora.around(s.p, 8)) {
      const m = f.kind.m, k = f.data[f.o + 3], d = Math.hypot(f.data[f.o] - s.p.x, f.data[f.o + 1] - s.p.y, f.data[f.o + 2] - s.p.z);
      const w = s.peek ? (/brain_a|porites|barrel|plate|table_b/.test(m) ? f.kind.r * k : 0) : /dead|urchin|cucumber/.test(m) ? 1 : 0, v = w / (1 + d * .12);
      if (v > score) { WF.grad(f.data[f.o], f.data[f.o + 1], f.data[f.o + 2], g, .3); if (g[1] < (s.peek ? -.1 : .5)) continue; score = v; best = [f.data[f.o], f.data[f.o + 1], f.data[f.o + 2], f.kind.r * k, g[0], g[1], g[2]]; }
    }
    if (!best) return;
    s.set = true; s.n.set(best[4], best[5], best[6]); s.p.set(best[0], best[1], best[2]);
    if (s.peek) { if (Math.hypot(best[4], best[6]) > .15) s.yaw = -Math.atan2(best[6], best[4]) + (s.ph % 1 - .5); s.p.x += Math.cos(s.yaw) * best[3] * .5; s.p.z -= Math.sin(s.yaw) * best[3] * .5; s.p.y += .07; } else s.p.addScaledVector(s.n, .05);
  }
  function runSitter(s, dt) {
    const d = s.p.distanceTo(me); if (d > 38) return;
    if (!s.set && (s.peek || s.m === 'octopus') && (tick + (s.ph * 9 | 0)) % 50 === 0) nestle(s);
    const q = pool(s.m); if (!q) return;
    const vis = seen(s.p.x, s.p.y, s.p.z, 1); s.vis = vis; if (!vis && !s.burrow) return;
    s.ph += dt * s.b.beat;
    let pitch = 0, roll = 0, x = s.p.x, y = s.p.y, z = s.p.z;
    if (s.burrow) {      // 花园鳗：人一近就整片缩回沙里
      const w = smooth(1.9, 5.2, d * s.shy); s.out = damp(s.out, w, w < s.out ? 5 : .45, dt); pitch = .1 * Math.sin(s.ph * .7) - .08; y -= q.len * s.k * (1.02 - .94 * s.out);
      if (vis) put(q, x, y, z, s.k, s.yaw, pitch, 0, s.ph, .8, 0, vis); return;
    }
    if (s.peek) { const h = damp(s.h ?? 1, d < 1.8 ? .3 : 1, 3, dt); s.h = h; x += Math.cos(s.yaw) * (h - 1) * .4; z -= Math.sin(s.yaw) * (h - 1) * .4; pitch = lerp(.08, .42, clamp(s.n.y, 0, 1)); y -= .04; }
    else { // 身体贴合坡面
      const c = Math.cos(s.yaw), n = Math.sin(s.yaw); pitch = Math.atan2(-(s.n.x * c - s.n.z * n), Math.max(.2, s.n.y)); roll = Math.atan2(s.n.x * n + s.n.z * c, Math.max(.2, s.n.y)); }
    if (vis) put(q, x, y, z, s.k, s.yaw, pitch, roll, s.ph, (s.b.amp || 1), 0, vis);
  }
  function runAnemones(dt) {
    const q = pool('fish_clown'); if (!q) return;
    if (tick % 40 === 0) {
      for (const k of anem.keys()) if (!SeaFlora.lists.has(k.split(':')[0])) anem.delete(k);
      for (const [id, { sphere, flora }] of SeaFlora.lists) if (sphere.center.distanceTo(me) - sphere.radius < 26) for (const { k, data } of flora) if (SeaFlora.kindOf(k)?.tag === 'anemone') for (let o = 0; o < data.length; o += 12) { const key = id + ':' + k + ':' + o; if (!anem.has(key)) anem.set(key, { p: new V(data[o], data[o + 1] + .34 * data[o + 3], data[o + 2]), s: data[o + 3], f: Array.from({length: 2 + (rnd() * 3 | 0)}, (_, i) => ({ ph: rnd() * 40, k: (i ? .55 : 1) * (.85 + rnd() * .3), yaw: rnd() * 6 })) }); }
    }
    for (const a of anem.values()) {
      const d = a.p.distanceTo(me); if (d > 26) continue;
      const hide = smooth(2.2, .9, d);
      for (const f of a.f) {
        const t = time * .8 + f.ph, r = (.12 + .22 * (.5 + .5 * Math.sin(t * .37))) * a.s * (1 - .6 * hide), x = a.p.x + Math.cos(t * .9) * r, z = a.p.z + Math.sin(t * .75 + f.ph) * r, y = a.p.y + (.06 + .1 * Math.sin(t * 1.3)) * (1 - hide) - .1 * hide;
        const vx = -Math.sin(t * .9), vz = Math.cos(t * .75 + f.ph), yaw = -Math.atan2(vz, vx); f.yaw += Math.atan2(Math.sin(yaw - f.yaw), Math.cos(yaw - f.yaw)) * (1 - Math.exp(-dt * 5));
        const vis = seen(x, y, z, .1); if (vis) put(q, x, y, z, f.k, f.yaw, .1 * Math.sin(t), 0, time * 11 + f.ph, .9, 0, vis);
        a.last = [x, y, z];
      }
    }
  }

  // ---------- 潜点上空的海鸥 ----------
  const gulls = [];
  function runGulls(dt) {
    if (!SEA.air || !gulls.length) return;
    const q = pool('gull'); if (!q) return;
    for (const s of gulls) {
      if (Math.hypot(s.x - me.x, s.z - me.z) > 190) continue;
      s.a += s.w * dt; const flap = smooth(.15, .75, Math.sin(time * .23 + s.o) + .3 * Math.sin(time * .61 + s.o * 2));      // 多数时间滑翔，隔一阵扇几下
      s.ph += dt * (2.5 + 6 * flap);
      const r = s.r * (1 + .22 * Math.sin(time * .11 + s.o)), cx = s.x + 9 * Math.sin(time * .05 + s.o), cz = s.z + 9 * Math.cos(time * .043 + s.o * 1.7);
      const x = cx + Math.cos(s.a) * r, z = cz + Math.sin(s.a) * r, y = s.h + 1.6 * Math.sin(time * .19 + s.o * 3) + .1 * flap * Math.sin(s.ph);
      const vis = seen(x, y, z, 1); if (!vis) continue;
      put(q, x, y, z, s.k, -Math.atan2(Math.cos(s.a) * s.d, -Math.sin(s.a) * s.d), .05 * Math.sin(time * .3 + s.o), s.d * .32, s.ph, .10 + 1.15 * flap, 0, vis * .4);
    }
  }

  async function load() {
    if (SeaModels.has('gull')) for (const c of game.world.cenotes) for (let i = 0; i < (c.id ? 4 : 11); i++) { const d = rnd() < .5 ? 1 : -1, r = 9 + rnd() * 34; gulls.push({ x: c.x + (rnd() - .5) * 46, z: c.z + (rnd() - .5) * 46, r, h: 7 + rnd() * 17, d, w: d * 7.5 / r, a: rnd() * 6.28, o: rnd() * 40, ph: rnd() * 6, k: .85 + rnd() * .3 }); }
    await SeaWild.sync(); SeaWild.tick(0);
    SEA_SCHOOLS.forEach((d, i) => { if (SeaModels.has(d.m)) { const s = school(d, mulberry32(5200 + i)); s.t0 = i * 131; schools.push(s); } });
    if (SeaModels.has('fish_anthias')) SEA_NEIGHBOURS.flatMap(d => Array(d.groups).fill(d)).forEach((d, i) => { const s = school({ form: 'cloud', at: [0, -900, 0], ...d }); s.roam = i + 1; s.fresh = true; swarms.push(s); schools.push(s); });
    const late = [];
    [...SEA_CRUISERS.filter(d => !SEA_MOVED.has(d.m)), ...SeaWild.rangers()].forEach((d, k) => { if (SeaModels.has(d.m)) for (let i = 0; i < (d.n || 1); i++) { const add = () => cruisers.push(cruiser(d, i, mulberry32(8800 + k * 31 + i))); i >= (d.late ?? 99) ? late.push(add) : add(); } });
    for (const add of late) add();
    for (const d of SEA_DRIFTERS) if (SeaModels.has(d.m)) drifters.push(drifter(d));
    for (let i = KINDS.length - 1; i >= 0; i--) if (!SeaModels.has(KINDS[i][0])) KINDS.splice(i, 1);
    const count = KINDS.length ? ({ low: 34, medium: 64, high: 110, ultra: 136, extreme: 160 }[SETTINGS.quality] || 110) * (MOBILE_RENDER ? .8 : 1) : 0;
    for (let i = 0; i < count; i++) loners.push({ i, on: false, retry: 0, fresh: true, p: new V(), v: new V(), home: new V(), to: new V() });
    settle(); for (let i = sitters.length - 1; i >= 0; i--) if (!SeaModels.has(sitters[i].m)) sitters.splice(i, 1);
    scene.add(mesh); ready = true;
    // 先备好起点附近会遇到的
    for (const m of ['fish_sardine', 'turtle', 'eagleray', 'fish_butterfly', 'fish_tang', 'fish_parrot', 'fish_clown']) if (SeaModels.has(m)) { pool(m); await SeaModels.get(m); }
  }
  function update(dt, player, fwd, boost = false) {
    if (!ready) return;
    dt = Math.min(dt, .05); time += dt; tick++; beam = 1e9; unpack(); motor = boost; me.copy(player); SeaWild.tick(dt); SeaWild.divers(me); if (tick % 2) SeaWild.roam(me, schools, school);
    aim.set(0, 0, -1).applyQuaternion(camera.quaternion);
    for (const q of pools.values()) if (q.lod) for (const b of q.lod) b.begin();
    if (player.y < 1.5) {
      for (const s of schools) runSchool(s, dt);
      for (const c of cruisers) runCruiser(c, dt);
      SeaHunt.update(dt);
      for (const f of loners) runLoner(f, dt);
      for (const s of drifters) runDrifter(s);
      for (const s of sitters) runSitter(s, dt);
      runAnemones(dt);
    } else scout();
    runGulls(dt);
    for (const q of pools.values()) if (q.lod) for (const b of q.lod) b.end();
  }
  // 鲸和鲸鲨是实心的，人会被它的身子推开。身体当成两头尖的长筒
  function collide(p, r) {
    let hit = false;
    for (const c of cruisers) if (c.vis && BULK[c.def.m]) {
      const [len, fat] = BULK[c.def.m], L = len * c.size, cp = Math.cos(c.pitch); if (c.p.distanceTo(p) > L) continue;
      tmp.set(Math.cos(c.yaw) * cp, Math.sin(c.pitch), -Math.sin(c.yaw) * cp); tmp2.subVectors(p, c.p); const t = clamp(tmp2.dot(tmp), -L * .5, L * .42), R = fat * L * Math.sqrt(Math.max(0, 1 - (t / (L * .54)) ** 2)) + r;
      tmp2.addScaledVector(tmp, -t); const d = tmp2.length(); if (d < R && d > 1e-3) { p.addScaledVector(tmp2, (R - d) / d); hit = true; }
    }
    return hit;
  }
  // 图鉴用：给出视野里的个体 [编号, 键, x, y, z, 半径]
  function* targets() {
    for (const s of schools) if (s.on && s.near != null) yield [s.b.atlas, s, s.p[s.near * 3], s.p[s.near * 3 + 1], s.p[s.near * 3 + 2], .6];
    for (const c of cruisers) if (c.vis) yield [c.b.atlas, c, c.p.x, c.p.y, c.p.z, (pools.get(c.def.m)?.radius || 1) * .6];
    for (const f of loners) if (f.on && f.vis) yield [f.b.atlas, f, f.p.x, f.p.y, f.p.z, .25];
    for (const s of drifters) if (s.near) yield [s.b.atlas, s, ...s.near, .4];
    for (const s of sitters) if (s.vis && !(s.burrow && s.out < .5)) yield [s.b.atlas, s, s.p.x, s.p.y + .15, s.p.z, .35];
    for (const a of anem.values()) if (a.last && a.p.distanceTo(me) < 12) yield ['clown', a, ...a.last, .2];
  }
  return { f: [], mesh, collide, load, rehearse, update, targets, schools, swarms, cruisers, drifters, loners, sitters, pools, aim, get time() { return time; }, get beam() { return beam; } };
})();
