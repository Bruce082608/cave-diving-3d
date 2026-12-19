// =====================================================================
//  我来负责惊慌失措 · 洞穴潜水  —— 单文件 3D 洞穴潜水探索游戏
//  渲染：three.js r160（已内嵌，离线可用）
// =====================================================================
const $ = (id) => document.getElementById(id);
const QS = new URLSearchParams(location.search);
const DEBUG = QS.has('debug');

function setLoad(text, frac) {
  if (text != null) $('loadtxt').textContent = text;
  if (frac != null) $('loadfill').style.width = (Math.max(0, Math.min(1, frac)) * 100).toFixed(1) + '%';
}
function loadError(msg) { $('loaderr').innerHTML = msg; }

// three.js 以 ES 模块源码内嵌在 THREE_SRC 里。把末尾的 export{a as B,…} 改写成 return{B:a,…}，
// 用 Function 同步执行，整个游戏脚本就不需要顶层 await（Chromium 89 才支持）。
// 这样 360 安全浏览器 13 的 Chromium 86 这类老内核也能解析脚本，也不再依赖 blob: 模块导入
// （部分国产浏览器和 WebView 会拦截，以前会退到国外 CDN，在国内要卡一分钟才报错）。
function loadEmbeddedThree() {
  if (typeof THREE_SRC !== 'string') throw new Error('缺少内嵌的 three.js');
  setLoad('加载渲染引擎…', 0.02);
  const at = THREE_SRC.lastIndexOf('export{'), end = THREE_SRC.indexOf('}', at);
  if (at < 0 || end < 0) throw new Error('内嵌 three.js 缺少导出表');
  const props = THREE_SRC.slice(at + 7, end).split(',').map(s => {
    const m = /^\s*([\w$]+)(?:\s+as\s+([\w$]+))?\s*$/.exec(s);
    if (!m) throw new Error('无法解析 three.js 导出：' + s);
    return (m[2] || m[1]) + ':' + m[1];
  });
  const body = '"use strict";' + THREE_SRC.slice(0, at) + THREE_SRC.slice(end + 1) + '\nreturn{' + props.join(',') + '};';
  const mod = new Function(body)();
  if (!mod || !mod.WebGLRenderer) throw new Error('内嵌 three.js 未能启动');
  return mod;
}
let THREE;
try { THREE = loadEmbeddedThree(); }
catch (e) {
  loadError('无法启动 three.js 渲染引擎（' + String(e && e.message || e).replace(/[<&]/g, '') + '）。<br>请换用最新版 Edge / Chrome，或在浏览器地址栏右侧切到「极速模式」后刷新。');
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
  autoLevel: false,       // 正常模式水下自动回正，默认关闭
  keymap: {},             // 自定义键位：动作 id → 按键（见 11_keys.js）
  master: 0.9, music: 0.35, sfx: 1,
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
// 2026-12-16 起正常模式默认关闭自动回正；老设置迁移一次，之后以玩家的选择为准
if (!SETTINGS.autoLevelV2) { SETTINGS.autoLevel = false; SETTINGS.autoLevelV2 = true; }
if (!SETTINGS.keymap || typeof SETTINGS.keymap !== 'object') SETTINGS.keymap = {};
function saveSettings() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(SETTINGS)); }

// ---------- 难度：三档用同一个洞、同一套物理与耗气，按难度调整风险与辅助（每个存档位单独记录） ----------
const DIFFICULTIES = {
  casual: { id: 'casual', name: '休闲', map: true, nav: true, lineHint: 'always', placeNames: true, advice: true, lockBuoy: false,
    desc: '导航带路，无需减压。生理异常不致死，仍要手动换瓶，耗尽气源会遇难。', buoy: 'easy' },
  normal: { id: 'normal', name: '正常', map: true, nav: false, lineHint: 'always', placeNames: true, advice: true, lockBuoy: false,
    desc: '可自由滚转，可在设置中开启自动回正。水下有草图、无导航。到减压站后可快进。', buoy: 'real' },
  real: { id: 'real', name: '完全拟真', map: false, nav: false, lineHint: 'arrows', placeNames: true, advice: false, lockBuoy: true,
    desc: '按住鼠标左键抬腕看表。无水下地图，不自动回正，浮力固定写实。到减压站后可快进，状态见腕表。', buoy: 'real' },
};
const DIFF = () => DIFFICULTIES[game.difficulty] || DIFFICULTIES.normal;
// 远征的初始辅助只作用于本局，改音量等个人设置时不会把房主偏好存到本机。
function diveSetup(diff,source={}) {
  const d=DIFFICULTIES[diff]||DIFFICULTIES.normal;
  return {buoyancy:d.lockBuoy?'real':['easy','real'].includes(source.buoyancy)?source.buoyancy:d.buoy,
    autoLevel:d.id==='casual' || (d.id==='normal' && source.autoLevel===true)};
}
const buoyReal = () => DIFF().lockBuoy || (game.diveSetup||SETTINGS).buoyancy === 'real';

// ---------- 触屏检测（?touch=1 / ?touch=0 可强制） ----------
const TOUCH_DEVICE = matchMedia('(pointer: coarse)').matches
  || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
const IS_TOUCH = QS.has('touch') ? QS.get('touch') !== '0'
  : SETTINGS.controls === 'touch' ? true : SETTINGS.controls === 'kbm' ? false
  : TOUCH_DEVICE;
const MOBILE_RENDER = TOUCH_DEVICE || IS_TOUCH;
if (MOBILE_RENDER && !localStorage.getItem(SETTINGS_KEY)) SETTINGS.quality = 'low';
// 操作提示里的按键名：触屏时换成按钮名
// 传动作 id（见 11_keys.js），按玩家当前键位显示；触屏时换成按钮名
const K = (k) => keyName(k);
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
