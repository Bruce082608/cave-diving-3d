// =====================================================================
//  帕劳 · 谁住在哪里
//  这里不写坐标，只写住处的样子：海床多深、游在多深、珊瑚多不多。路线进图时照着当时的地形找出来，换了地形不用改。
//  想让某个地方一定有，写 at：地名编号取自 27_sea_map 的 SEA_ZONES，跟着地图走。
//  物种只收帕劳真有的。鲨与鳐按 Hari 等 2021 年的名录，鲸豚按 Andrews 等 2023 年的调查；
//  灰礁鲨的深度取自 ISRA 西亚斯角的记录（25–45 米最密，正午更深）。
// =====================================================================
// bed 海床深度范围；y 游动的深度范围；up 离海床至少多高；r 绕多大的圈；n 同行几只，gap 前后隔几米，loose 队形多散；
// p 每个三百米见方的格子里出现的机会；tide [每隔几秒来一趟, 待多久]，不写就一直在。联机按同一个钟算，大家同时看到。
const SEA_RANGERS = [
  // —— 一定有的 ——
  { m: 'greyreef', at: 'ridge', bed: [-900, -15], y: [-34, -15], up: 4, r: 70, n: 9, gap: 9, loose: 2.2 },
  { m: 'greyreef', at: 'cliff', bed: [-300, -34], y: [-44, -28], up: 4, r: 90, n: 6, gap: 13, loose: 1.6 },
  { m: 'greyreef', at: 'peaks', bed: [-900, -30], y: [-42, -24], up: 4, r: 110, n: 6, gap: 11, loose: 1.6 },
  { m: 'silvertip', at: 'cliff', bed: [-400, -70], y: [-78, -54], up: 5, r: 120, n: 2, gap: 60 },
  { m: 'silvertip', at: 'peaks', bed: [-400, -74], y: [-70, -52], up: 5, r: 150, n: 2, gap: 80 },
  { m: 'longfin', at: 'whaleway', bed: [-900, -80], y: [-22, -11], up: 20, r: 100, tide: [1500, 1100] },
  { m: 'longfin', at: 'guixu', bed: [-900, -80], y: [-24, -13], up: 20, r: 90, tide: [1500, 900] },
  { m: 'tiger', at: 'peaks', bed: [-900, -52], y: [-56, -38], up: 5, r: 140, tide: [1800, 1000] },
  { m: 'tiger', at: 'guixu', bed: [-400, -100], y: [-128, -112], up: 6, r: 100, tide: [1800, 1100] },
  { m: 'tiger', at: 'cliff', bed: [-900, -40], y: [-34, -20], up: 3.5, r: 110, tide: [2400, 800] },
  { m: 'hammerhead', at: 'guixu', bed: [-900, -110], y: [-118, -98], up: 8, r: 110, n: 9, gap: 4, loose: 3 },
  // late：从第几只起排到名单末尾。联机按编号认动物，给老队伍添成员要排在最后，热更新时新旧两版才对得上号
  // 抹香鲸：一头十六米的公鲸跟着几头十一米上下的母鲸，在大断层外的深水里来回，另有几头母鲸竖着睡觉。bull 表示领头的是公鲸
  { m: 'sperm', at: 'guixu', bed: [-9000, -120], y: [-84, -30], up: 14, r: 170, shy: 6, bull: 1, n: 4, late: 3, gap: 23, loose: 3, tide: [1800, 1250] },
  { m: 'sperm', at: 'guixu', sleep: 1, bed: [-9000, -100], y: [-27, -24], up: 30, r: 14, off: 95, n: 4, tide: [1800, 1300] },
  { m: 'manta', at: 'dunes', bed: [-90, -17], y: [-16, -9], up: 4, r: 80, bold: 6, shy: 1.6, n: 2 },
  { m: 'dolphin', at: 'whaleway', bed: [-900, -20], y: [-8, -4], up: 5, r: 150, bold: 5, shy: 1.5, n: 5, leap: 1, tide: [1500, 800] },
  // —— 看地形碰运气的 ——
  { m: 'turtle', bed: [-26, -5], reef: .25, y: [-22, -3.5], up: 1.8, r: 46, shy: 1.6, breathe: 1, p: .4 },
  { m: 'eagleray', bed: [-45, -7], y: [-38, -5], up: 3.4, r: 60, shy: 3.5, n: 4, p: .28 },
  { m: 'manta', bed: [-80, -14], y: [-18, -8], up: 4, r: 80, bold: 6, shy: 1.6, n: 2, p: .16 },
  { m: 'reefshark', bed: [-17, -2.6], y: [-14, -1.3], up: 1.1, r: 60, shy: 4, n: 2, gap: 19, p: .5 },
  { m: 'greyreef', bed: [-900, -30], y: [-46, -24], up: 4, r: 90, n: 3, gap: 14, loose: 1.6, p: .34 },
  { m: 'silvertip', bed: [-900, -64], y: [-88, -50], up: 5, r: 110, gap: 50, p: .2 },
  { m: 'longfin', bed: [-9000, -90], y: [-26, -10], up: 24, r: 110, tide: [1500, 800], p: .16 },
  { m: 'tiger', bed: [-400, -40], y: [-90, -30], up: 5, r: 120, tide: [1800, 800], p: .09 },
  { m: 'hammerhead', bed: [-900, -80], y: [-100, -46], up: 8, r: 120, n: 5, gap: 5, loose: 3, p: .1 },
  { m: 'whaleshark', bed: [-9000, -60], y: [-18, -9], up: 14, r: 120, shy: 2, tide: [1800, 1100], p: .1 },
  { m: 'dolphin', bed: [-9000, -40], y: [-9, -4], up: 6, r: 140, bold: 5, shy: 1.5, n: 6, leap: 1, tide: [1500, 800], p: .12 },
  { m: 'sperm', bed: [-9000, -170], y: [-120, -30], up: 16, r: 150, shy: 6, bull: 1, n: 2, gap: 24, loose: 3, tide: [2400, 1100], p: .1 },
];
// 换了住处的老住户：旧路线表（44_sea_fauna 的 SEA_CRUISERS）里的这些不再照旧路线放
const SEA_MOVED = new Set(['reefshark']);
// 随处可见的小群。把海面划成二十几米见方的格子，每格按那里的海床深浅、珊瑚多少、坡度自己挑，不用手摆，地形改了也跟着变。
// bed 海床深度范围，reef 珊瑚多少，y 离海床多高（正数）或离水面多深（负数），w 出现的机会
const SEA_SHOALS = [
  { m: 'fish_fusilier', n: 90, form: 'stream', bed: [-34, -5], reef: [.25, 1], y: [3, 7], spread: [9, 1.6, 2.4], w: 3 },
  { m: 'fish_tang', n: 44, form: 'cloud', bed: [-26, -4], reef: [.25, 1], y: [1.2, 2.4], spread: [5, 1, 5], w: 3 },
  { m: 'fish_snapper', n: 52, form: 'cloud', bed: [-40, -5], reef: [.1, 1], y: [1.8, 3.4], spread: [4.4, 1.4, 4], w: 2.4 },
  { m: 'fish_parrot', n: 15, form: 'stream', bed: [-26, -3.5], reef: [.25, 1], y: [1.2, 2], spread: [6, .7, 3], w: 2 },
  { m: 'fish_butterfly', n: 18, form: 'cloud', bed: [-30, -4], reef: [.3, 1], y: [1.2, 2], spread: [3, .8, 3], w: 2 },
  { m: 'fish_idol', n: 9, form: 'stream', bed: [-34, -5], reef: [.25, 1], y: [1.4, 2.6], spread: [3, .8, 1.6], w: 1.2 },
  { m: 'fish_batfish', n: 9, form: 'cloud', bed: [-40, -8], reef: [0, 1], y: [3, 6], spread: [3, 1.2, 3], w: 1 },
  { m: 'fish_jack', n: 44, form: 'ring', bed: [-60, -13], reef: [0, 1], y: [5, 9], radius: 4.2, tall: 5, w: 1.2 },
  { m: 'fish_sardine', n: 90, form: 'stream', bed: [-20, -4], reef: [0, .3], y: [1.6, 4], spread: [6, 1, 2], w: 2 },
  { m: 'fish_snapper', n: 34, form: 'cloud', bed: [-20, -4], reef: [0, .3], y: [1.2, 2], spread: [4, .8, 4], w: 2 },
  { m: 'fish_jack', n: 22, form: 'stream', bed: [-40, -4], reef: [0, .3], y: [1.8, 4], spread: [5, .8, 1.6], w: 2 },
  { m: 'fish_fusilier', n: 110, form: 'stream', bed: [-95, -30], reef: [0, 1], y: [4, 14], spread: [11, 2.4, 3], w: 3 },
  { m: 'fish_anthias', n: 80, form: 'cloud', bed: [-70, -14], reef: [.1, 1], y: [1.8, 3], spread: [4, 1.4, 4], w: 2 },
  { m: 'fish_soldier', n: 26, form: 'cloud', bed: [-95, -30], reef: [0, 1], y: [1.2, 2.4], spread: [4, 1, 4], w: 1.6 },
  { m: 'fish_bumphead', n: 20, form: 'stream', bed: [-32, -7], reef: [.35, 1], y: [2, 3.4], spread: [8, 1.1, 3], w: .8 },
  { m: 'fish_barracuda', n: 54, form: 'ring', bed: [-110, -34], reef: [0, 1], y: [8, 16], radius: 6, tall: 8, w: 1.2 },
];
// 珊瑚礁上的邻居：总在潜水员身边二十来米内的礁头上，游远了就换到前面去。groups 几群，lift 离礁面多高
const SEA_NEIGHBOURS = [
  { m: 'fish_anthias', groups: 10, n: 56, spread: [2.4, 1.1, 2.4], lift: 1.5 }, { m: 'fish_tang', groups: 5, n: 11, spread: [2.4, .7, 2.4], lift: 1.2 },
  { m: 'fish_butterfly', groups: 4, n: 6, spread: [1.5, .5, 1.5], lift: 1 }, { m: 'fish_snapper', groups: 3, n: 20, spread: [2.4, .8, 2.2], lift: 1.5 },
  { m: 'fish_idol', groups: 2, n: 5, spread: [1.6, .5, 1.4], lift: 1.3 },
];
const SEA_SHOALS_BLUE = [       // 外海上层，跟海床无关
  { m: 'fish_fusilier', n: 120, form: 'stream', y: [-30, -9], spread: [12, 2.6, 3.4], w: 3 }, { m: 'fish_jack', n: 70, form: 'stream', y: [-38, -12], spread: [9, 2.2, 3], w: 2 },
  { m: 'fish_jack', n: 80, form: 'ring', y: [-36, -14], radius: 5.4, tall: 8, w: 1.6 }, { m: 'fish_barracuda', n: 60, form: 'stream', y: [-34, -10], spread: [9, 2, 3], w: 1.6 },
  { m: 'fish_fusilier', n: 80, form: 'stream', y: [-62, -32], spread: [10, 2.4, 3], w: 2 }, { m: 'fish_jack', n: 60, form: 'stream', y: [-75, -36], spread: [8, 2, 3], w: 2 },
  { m: 'fish_sardine', n: 170, form: 'stream', y: [-14, -5], spread: [8, 1.8, 2.6], w: 2 }, { m: 'fish_batfish', n: 14, form: 'cloud', y: [-24, -7], spread: [4, 1.6, 4], w: 1 },
];
const SEA_SHOALS_DEEP = [       // 九十米以下的海床附近，鱼少，个头也小
  { m: 'fish_snapper', n: 36, form: 'cloud', y: [2, 5], spread: [5, 1.4, 5], w: 2 }, { m: 'fish_soldier', n: 32, form: 'cloud', y: [1.4, 3], spread: [5, 1.2, 5], w: 3 },
  { m: 'fish_sweeper', n: 80, form: 'cloud', y: [2, 4], spread: [4, 1.4, 4], w: 2 }, { m: 'nautilus', n: 7, form: 'cloud', bed: [-900, -92], y: [2, 9], spread: [7, 3, 7], w: 2.6 }, { m: 'fish_grouper', n: 4, form: 'cloud', y: [1.2, 2], spread: [6, .5, 6], w: 1.4 },
];
