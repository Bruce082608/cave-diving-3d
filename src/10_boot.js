// =====================================================================
//  我来负责惊慌失措 · 洞穴潜水  —— 单文件 3D 洞穴潜水探索游戏
//  渲染：three.js r160（已内嵌，离线可用；内嵌失败时才从 CDN 加载）
// =====================================================================
const $ = (id) => document.getElementById(id);
const QS = new URLSearchParams(location.search);
const DEBUG = QS.has('debug');

function setLoad(text, frac) {
  if (text != null) $('loadtxt').textContent = text;
  if (frac != null) $('loadfill').style.width = (Math.max(0, Math.min(1, frac)) * 100).toFixed(1) + '%';
}
function loadError(msg) { $('loaderr').innerHTML = msg; }

const THREE_URLS = [
  'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js',
  'https://unpkg.com/three@0.160.0/build/three.module.min.js',
  'https://fastly.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js',
  'https://registry.npmmirror.com/three/0.160.0/files/build/three.module.min.js',
  'https://esm.sh/three@0.160.0/build/three.module.min.js',
  'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js',
];
// 先用内嵌源码（Blob URL → 不行再试 data: URL），都失败才走网络
async function loadEmbeddedThree() {
  if (typeof THREE_SRC !== 'string' || QS.has('cdn')) return null;
  setLoad('加载渲染引擎…', 0.02);
  const blobUrl = URL.createObjectURL(new Blob([THREE_SRC], { type: 'text/javascript' }));
  const tries = [() => blobUrl, () => 'data:text/javascript;charset=utf-8,' + encodeURIComponent(THREE_SRC)];
  try {
    for (const mk of tries) {
      try {
        const mod = await import(mk());
        if (mod && mod.WebGLRenderer) return mod;
      } catch (e) { console.warn('内嵌 three.js 导入失败，换一种方式：', e); }
    }
  } finally { URL.revokeObjectURL(blobUrl); }
  return null;
}
async function loadThree() {
  const embedded = await loadEmbeddedThree();
  if (embedded) return embedded;
  for (const url of THREE_URLS) {
    try {
      setLoad('加载渲染引擎… ' + new URL(url).host, 0.02);
      const mod = await Promise.race([
        import(url),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 10000)),
      ]);
      if (mod && mod.WebGLRenderer) return mod;
    } catch (e) { console.warn('three.js 加载失败：', url, e); }
  }
  throw new Error('three');
}
let THREE;
try { THREE = await loadThree(); }
catch (e) {
  loadError('无法加载 three.js 渲染引擎（内嵌版本未能启动，网络备用源也无法访问）。<br>请换用最新版 Chrome / Edge / Safari 打开，或联网后刷新页面。');
  throw e;
}

// ---------- 小工具 ----------
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const nextFrame = () => new Promise(r => setTimeout(r, 0));

// ---------- 设置（本地保存） ----------
const SETTINGS_KEY = 'wuguang_cave_settings_v1';
const SETTINGS = Object.assign({
  quality: 'high',        // low / medium / high
  fps: 'auto',           // auto / 30 / 60
  sens: 1.0,
  lookSmoothing: false,
  invertY: false,
  master: 0.9, music: 0.55, sfx: 0.9,
  musicSource: 'file',    // file（内置曲目）/ synth
  controls: 'auto',       // auto / touch / kbm
  buoyancy: 'real',       // real / easy
  allowMap: true,
  showHud: true,
  observeNoclip: true,    // 自由观察模式：穿墙（无碰撞）
  observeFlood: false,    // 自由观察模式：全局照明（整个洞穴均匀照亮）
  fov: 75,
}, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
if (SETTINGS.musicSource === 'online') SETTINGS.musicSource = 'file';
function saveSettings() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(SETTINGS)); }

// ---------- 难度：三档用同一个洞、同一套物理与耗气，只区分能拿到多少信息与辅助（每个存档位单独记录） ----------
const DIFFICULTIES = {
  casual: { id: 'casual', name: '休闲', map: true, nav: true, lineHint: 'always', placeNames: true, advice: true, decoSkip: true, lockBuoy: false,
    desc: '水下随时看草图（只显示到过的地方），可以在草图上设目的地，屏幕上有箭头一路指引。', buoy: 'easy' },
  normal: { id: 'normal', name: '正常', map: true, nav: false, lineHint: 'always', placeNames: true, advice: true, decoSkip: true, lockBuoy: false,
    desc: '水下随时看草图，没有导航，靠引导绳、罗盘和记忆认路。', buoy: 'real' },
  real: { id: 'real', name: '完全拟真', map: false, nav: false, lineHint: 'arrows', placeNames: true, advice: false, decoSkip: false, lockBuoy: true,
    desc: '水下不能看地图，只有回到岸上才能看。握绳时只有摸到绳上的线箭头才知道出口方向；只留潜水电脑会报的警，浮力固定写实，减压要按住 T 慢慢等。', buoy: 'real' },
};
const DIFF = () => DIFFICULTIES[game.difficulty] || DIFFICULTIES.normal;
const buoyReal = () => DIFF().lockBuoy || SETTINGS.buoyancy === 'real';

// ---------- 触屏检测（?touch=1 / ?touch=0 可强制） ----------
const TOUCH_DEVICE = matchMedia('(pointer: coarse)').matches
  || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
const IS_TOUCH = QS.has('touch') ? QS.get('touch') !== '0'
  : SETTINGS.controls === 'touch' ? true : SETTINGS.controls === 'kbm' ? false
  : TOUCH_DEVICE;
const MOBILE_RENDER = TOUCH_DEVICE || IS_TOUCH;
if (MOBILE_RENDER && !localStorage.getItem(SETTINGS_KEY)) SETTINGS.quality = 'low';
// 操作提示里的按键名：触屏时换成按钮名
const TOUCH_NAME = { E: '交互', R: '线轴', G: '荧光棒', B: '备用灯', F: '主灯', Q: '充气', Z: '放气', T: '⏩', M: '草图', V: '稳呼吸', W: '摇杆↑', S: '摇杆↓', Esc: '暂停' };
const K = (k) => IS_TOUCH ? (TOUCH_NAME[k] || k) : k;
const QUALITY = {
  low:    { scale: 0.6,  scatterN: 2,  shadow: 0,    msaa: 0, particles: 1200, voxel: 1.15, silt: 520, grains: 1400 },
  medium: { scale: 0.8,  scatterN: 6,  shadow: 1024, msaa: 0, particles: 3000, voxel: 1.0,  silt: 640, grains: 3400 },
  high:   { scale: 1.0,  scatterN: 10, shadow: 2048, msaa: 4, particles: 4500, voxel: 0.9,  silt: 760, grains: 5200 },
};
const Q = () => QUALITY[SETTINGS.quality] || QUALITY.high;

// ---------- 背景音乐（内嵌 MP3；解码失败时自动改用合成音乐） ----------
// 四段切自《The Rescue》原声里的两首曲子：
//   The Rescue：紧张 = 0:12–1:43 的密集鼓点，自由观察 = 8:20–11:25
//   Practicing the Plan：平静 = 1:23–4:31（循环），死亡 = 5:22–5:57（只播一次）
const MUSIC_TRACKS = {
  author: 'Daniel Pemberton', album: 'The Rescue (Original Motion Picture Soundtrack)',
  calm:  { title: 'Practicing the Plan', range: '1:23 – 4:31', note: '平静探索（无缝循环）' },
  tense: { title: 'The Rescue (From "The Rescue" / Score)', range: '0:12 – 1:43', note: '密集鼓点：高心率、氮醉 / 碳醉、幻觉幻听、濒死、迷路、低气量等' },
  death: { title: 'Practicing the Plan', range: '5:22 – 5:57', note: '死亡（只播一次）' },
  free:  { title: 'The Rescue (From "The Rescue" / Score)', range: '8:20 – 11:25', note: '自由观察模式' },
};
