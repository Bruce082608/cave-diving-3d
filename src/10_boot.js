// =====================================================================
//  我来负责惊慌失措 · 洞穴潜水  —— 单文件 3D 洞穴潜水探索游戏
//  渲染：three.js r160（已内嵌，离线可用）
// =====================================================================
const $ = (id) => document.getElementById(id);
const QS = new URLSearchParams(location.search);
const DEBUG = QS.has('debug');

function setLoad(text, frac) {
  if (text != null) $('loadtxt').textContent = text;
  if (frac != null) {
    const value = frac >= 1 ? 100 : Math.floor(Math.max(0,frac)*100);
    $('loadfill').style.width = value+'%';
    $('loadPercent').textContent=value+'%';
    $('loadbar').setAttribute('aria-valuenow',value);
  }
}
function loadError(msg) { $('loaderr').innerHTML = msg; }

// three.js 以 ES 模块源码内嵌在 THREE_SRC 里。把末尾的 export{a as B,…} 改写成 return{B:a,…}，
// 用 Function 同步执行，整个游戏脚本就不需要顶层 await（Chromium 89 才支持）。
// 这样 360 安全浏览器 13 的 Chromium 86 这类老内核也能解析脚本，也不再依赖 blob: 模块导入
// （部分国产浏览器和 WebView 会拦截，以前会退到国外 CDN，在国内要卡一分钟才报错）。
function loadEmbeddedThree() {
  if (typeof THREE_SRC !== 'string') throw new Error('缺少内嵌的 three.js');
  setLoad('准备潜水装备…', 0.02);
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
const SAVED_SETTINGS = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      delete raw.__proto__;
      return raw;
    }
  } catch { /* 存储被禁用或旧设置损坏时，用默认设置启动。 */ }
  return null;
})();
const SETTINGS = Object.assign({
  quality: 'high',        // low / medium / high / ultra / extreme
  qualityAuto: true,      // 玩家没有亲自选过画质时，每次启动按硬件推荐
  qualityV2: true,
  adaptive: true,        // 仅按持续帧耗时临时调整，不覆盖画质档位
  fps: 'auto',           // auto / 30 / 60
  aa: 'auto',            // 抗锯齿：auto（跟随画质）/ off / fxaa / msaa
  sens: 1.0,
  lookSmoothing: false,
  invertY: false,
  ropeColor: 0,           // 布设引导绳的颜色，见 45_decor.js 的 ROPE_COLORS
  glowColor: 0,           // 投放荧光棒的颜色，见 80_main.js 的 GLOW_COLORS
  armStroke: true,        // 踢蹼时双手也划水；关闭后只踢蹼，手臂保持流线
  wheelBcd: true,         // 水下滚轮调浮力：向上充气，向下放气
  autoLevel: false,       // 正常模式水下自动回正，默认关闭
  tankKits: [],           // 常用气瓶方案：[[气体, 侧挂位], …]（见 79_tank_kits.js）
  keymap: {},             // 自定义键位：动作 id → 按键（见 11_keys.js）
  master: 0.9, music: 0.45, sfx: 1,
  musicSource: 'file',    // file（内置曲目）/ synth
  controls: 'auto',       // auto / touch / kbm
  touchScale: 1, touchAlpha: 1, touchNames: false,   // 触屏按键大小、不透明度
  touchFlip: false,       // 左右手互换
  touchPos: {},           // 拖动过的按键：id → [横向, 纵向] 屏幕比例（见 79_touch_layout.js）
  buoyancy: 'real',       // real / easy
  allowMap: true,
  showHud: true,
  observeNoclip: true,    // 自由观察模式：穿墙（无碰撞）
  observeFlood: false,    // 自由观察模式：全局照明（整个洞穴均匀照亮）
  fov: 75,
}, SAVED_SETTINGS || {});
if (SETTINGS.musicSource === 'online') SETTINGS.musicSource = 'file';
// 2026-12-20 画质改为五档：旧版桌面默认「高」，存着「高」或没存画质的老玩家改为按硬件推荐；
// 选过「低」「中」的保持原样。之后玩家在设置里亲自选的档位一直保留。
if (SAVED_SETTINGS && !SAVED_SETTINGS.qualityV2) {
  SETTINGS.qualityAuto = !SAVED_SETTINGS.quality || SAVED_SETTINGS.quality === 'high';
}
// 2026-12-16 起正常模式默认关闭自动回正；老设置迁移一次，之后以玩家的选择为准
if (!SETTINGS.autoLevelV2) { SETTINGS.autoLevel = false; SETTINGS.autoLevelV2 = true; }
if (!SETTINGS.touchPos || typeof SETTINGS.touchPos !== 'object') SETTINGS.touchPos = {};
if (!SETTINGS.keymap || typeof SETTINGS.keymap !== 'object') SETTINGS.keymap = {};
if (!SETTINGS.rollTipSeen || typeof SETTINGS.rollTipSeen !== 'object') SETTINGS.rollTipSeen = {};
for (const [key, min, max, fallback] of [['fov',60,95,75],['sens',.3,2.5,1],['master',0,1,.9],['sfx',0,1,1],['music',0,1,.45]]) {
  if (!Number.isFinite(SETTINGS[key]) || SETTINGS[key] < min || SETTINGS[key] > max) SETTINGS[key] = fallback;
}
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(SETTINGS)); return true; }
  catch { return false; }
}

// ---------- 难度：三档用同一个洞、同一套物理与耗气，按难度调整风险与辅助（每个存档位单独记录） ----------
const DIFFICULTIES = {
  casual: { id: 'casual', name: '休闲', map: true, nav: true, lineHint: 'always', placeNames: true, advice: true, lockBuoy: false,
    desc: '导航带路，无需减压。生理异常不致死，仍要手动换瓶，耗尽气源会遇难。', buoy: 'easy' },
  normal: { id: 'normal', name: '正常', map: true, nav: false, lineHint: 'always', placeNames: true, advice: true, lockBuoy: false,
    desc: '可自由滚转，可在设置中开启自动回正。水下有草图、无导航。到减压站后可快进。', buoy: 'real' },
  real: { id: 'real', name: '完全拟真', map: false, nav: false, lineHint: 'arrows', placeNames: true, advice: false, lockBuoy: true,
    desc: '抬腕看表，无水下地图。安全出水或到达另一座天坑才保存测绘。写实浮力，不自动回正。', buoy: 'real' },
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
// 使用浏览器顶层，避免手记、联机大厅等对话框挡住横屏提示。
const needsLandscape = () => MOBILE_RENDER && innerHeight > innerWidth;
if (MOBILE_RENDER) {
  const hint = $('rotateHint');
  hint.oncancel = e => e.preventDefault();
  const watch = new MutationObserver(changes => {
    if (changes.some(({target}) => target !== hint && target.tagName === 'DIALOG' && target.open)) {
      hint.close();
      hint.showModal();
    }
  });
  function syncOrientation() {
    if (needsLandscape() === hint.open) return;
    if (needsLandscape()) {
      hint.showModal();
      watch.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
    } else {
      watch.disconnect();
      hint.close();
    }
  }
  syncOrientation();
  addEventListener('resize',syncOrientation);
}
// 操作提示里的按键名：触屏时换成按钮名
// 传动作 id（见 11_keys.js），按玩家当前键位显示；触屏时换成按钮名
const K = (k) => keyName(k);
// 五档画质。游戏运行中不会自动改分辨率或档位，全部由玩家在设置里选择。
//   scale 渲染分辨率倍数，dpr 按屏幕像素密度渲染（极致），scatterN 手电光锥积分段数，shafts 日光光柱步数，
//   shadow 手电阴影贴图边长（0 关），msaa 多重采样抗锯齿，fxaa 边缘平滑（便宜的后期抗锯齿），voxel 洞壁网格边长（米，越小越细），
//   geo 钟乳石等模型细分（0 低 / 1 中 / 2 高），mobilePx 触屏设备的渲染像素上限，splat 泥沙流场更新间隔（秒）
const QUALITY = {
  low:     { label: '低',   scale: 0.6, scatterN: 2,  shafts: 4,  shadow: 0,    msaa: 0, fxaa: 0, particles: 1200, voxel: 1.15, silt: 520, grains: 1400, geo: 0, mobilePx: 360000,  splat: 1 / 30 },
  medium:  { label: '中',   scale: 0.8, scatterN: 4,  shafts: 6,  shadow: 512,  msaa: 0, fxaa: 1, particles: 2400, voxel: 1.0,  silt: 600, grains: 2800, geo: 1, mobilePx: 600000,  splat: 1 / 30 },
  high:    { label: '高',   scale: 1.0, scatterN: 6,  shafts: 8,  shadow: 1024, msaa: 0, fxaa: 1, particles: 3600, voxel: 0.9,  silt: 700, grains: 4200, geo: 2, mobilePx: 900000,  splat: 0 },
  ultra:   { label: '超高', scale: 1.0, scatterN: 10, shafts: 12, shadow: 2048, msaa: 4, fxaa: 0, particles: 4500, voxel: 0.9,  silt: 760, grains: 5200, geo: 2, mobilePx: 1300000, splat: 0 },
  extreme: { label: '极致', scale: 1.0, dpr: true, scatterN: 14, shafts: 16, shadow: 4096, msaa: 4, fxaa: 0, particles: 6000, voxel: 0.8, silt: 900, grains: 6400, geo: 2, mobilePx: 2000000, splat: 0 },
};
const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra', 'extreme'];
const Q = () => QUALITY[SETTINGS.quality] || QUALITY.high;
// 抗锯齿可单独选；「跟随画质」时超高、极致用 4× 多重采样，中、高用边缘平滑，低档不做。
const AA_LABEL = { off: '关闭', fxaa: '边缘平滑', msaa: '4× 多重采样' };
function aaFor(tier) { const q = QUALITY[tier] || QUALITY.high; return q.msaa ? 'msaa' : q.fxaa ? 'fxaa' : 'off'; }
function aaMode() { return AA_LABEL[SETTINGS.aa] ? SETTINGS.aa : aaFor(SETTINGS.quality); }

// 按显卡型号推荐默认画质。只决定没亲自选过画质的玩家的默认档，游戏中不再自动调整。
function recommendQuality(gl) {
  let name = '';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  } catch (e) { /* 部分浏览器不给显卡名 */ }
  const n = name.toLowerCase().replace(/\(tm\)|\(r\)|®|™/g, '');
  const num = (re) => { const m = n.match(re); return m ? parseInt(m[1], 10) : 0; };
  const lower = (tier, max) => QUALITY_ORDER.indexOf(tier) > QUALITY_ORDER.indexOf(max) ? max : tier;
  const mobileGpu = /adreno|mali|powervr|apple gpu|immortalis|xclipse|maleoon|videocore|tegra/.test(n);
  let tier;
  if (/swiftshader|llvmpipe|softpipe|basic render|\bwarp\b|software/.test(n)) tier = 'low';
  else if (mobileGpu || (MOBILE_RENDER && !/nvidia|geforce|radeon|intel|apple m\d/.test(n))) {
    const adreno = num(/adreno\D*(\d{3})/), mali = num(/mali-g(\d+)/);
    if (adreno) tier = adreno >= 740 ? 'high' : adreno >= 650 ? 'medium' : 'low';
    else if (/immortalis/.test(n)) tier = 'high';
    else if (mali) tier = mali >= 710 ? 'high' : (mali >= 610 || (mali >= 68 && mali < 100 && mali !== 71 && mali !== 72)) ? 'medium' : 'low';
    else if (/apple gpu|xclipse|maleoon/.test(n)) tier = 'medium';
    else tier = 'low';
  } else if (/nvidia|geforce|quadro|rtx|gtx/.test(n)) {
    const rtx = num(/rtx\s*(\d{4})/), gtx = num(/gtx\s*(\d{3,4})/), model = rtx % 100, gen = Math.floor(rtx / 1000);
    if (rtx) {
      if (gen >= 5) tier = model >= 60 ? 'extreme' : 'ultra';
      else if (gen === 4) tier = model >= 70 ? 'extreme' : 'ultra';
      else if (gen === 3) tier = model >= 80 ? 'extreme' : model >= 60 ? 'ultra' : 'high';
      else tier = model >= 70 ? 'ultra' : model >= 60 ? 'high' : 'medium';
      if (/laptop|max-q|mobile/.test(n)) tier = lower(tier, 'ultra');
    } else if (gtx) {
      if (gtx >= 1600) tier = gtx >= 1660 ? 'high' : 'medium';
      else if (gtx >= 1000) tier = gtx % 1000 >= 60 ? 'high' : 'medium';
      else tier = gtx % 100 >= 70 ? 'medium' : 'low';
    } else if (/\bmx\s*\d|\bgt\s*\d|nvs/.test(n)) tier = 'low';
    else if (/rtx a\d|quadro rtx/.test(n)) tier = 'ultra';
    else tier = 'high';
  } else if (/radeon|amd/.test(n)) {
    const rx4 = num(/rx\s*(\d{4})/), rx3 = num(/rx\s*(\d{3})\b/), apu = num(/radeon\s*(\d{3})m\b/);
    if (rx4) {
      const gen = Math.floor(rx4 / 1000), model = rx4 % 1000;
      if (gen >= 9) tier = model >= 70 ? 'extreme' : 'ultra';
      else if (gen === 7) tier = model >= 800 ? 'extreme' : 'ultra';
      else if (gen === 6) tier = model >= 800 ? 'extreme' : model >= 600 ? 'ultra' : 'medium';
      else tier = model >= 700 ? 'ultra' : model >= 600 ? 'high' : 'medium';
    } else if (rx3) tier = rx3 % 100 >= 70 ? 'high' : 'medium';
    else if (/vega\s*(56|64)|radeon vii/.test(n)) tier = 'high';
    else if (/8060s|8050s/.test(n)) tier = 'ultra';
    else if (apu) tier = apu >= 680 ? 'medium' : 'low';
    else if (/radeon pro/.test(n)) tier = 'high';
    else tier = 'low';   // 「AMD Radeon Graphics」「Vega 8」等核显
  } else if (/intel/.test(n)) {
    const arc = num(/arc\s*[ab](\d{3})/);
    if (arc) tier = arc >= 500 ? 'ultra' : 'high';
    else if (/arc|iris xe/.test(n)) tier = 'medium';
    else tier = 'low';   // HD / UHD / Iris Plus
  } else if (/apple m(\d)/.test(n)) {
    const gen = num(/apple m(\d)/);
    tier = /max|ultra/.test(n) ? 'extreme' : /pro/.test(n) ? 'ultra' : gen >= 3 ? 'high' : 'medium';
  } else tier = 'medium';
  // 内存或线程很少的设备，几何与泥沙模拟也吃不消
  const mem = navigator.deviceMemory || 0, cores = navigator.hardwareConcurrency || 0;
  if (mem && mem <= 4) tier = lower(tier, MOBILE_RENDER ? 'low' : 'medium');
  if (cores && cores <= 4) tier = lower(tier, 'medium');
  if (MOBILE_RENDER) tier = lower(tier, 'high');
  return { tier, gpu: name };
}
let HW_QUALITY = { tier: MOBILE_RENDER ? 'low' : 'high', gpu: '' };
function applyRecommendedQuality(gl) {
  HW_QUALITY = recommendQuality(gl);
  if (SETTINGS.qualityAuto || !QUALITY[SETTINGS.quality]) SETTINGS.quality = HW_QUALITY.tier;
}

// ---------- 背景音乐（内嵌 MP3；解码失败时自动改用合成音乐） ----------
const MUSIC_TRACKS = {
  album: '无光带',
  menu:  { title: '岸灯', note: '主菜单' },
  calm:  { title: '沿绳而下', note: '平静探索' },
  tense: { title: '零能见度', note: '余气不足、扬泥或受困时渐入' },
  death: { title: '留在水下的名字', note: '遇难后只播放一次' },
  free:  { title: '天坑来光', note: '自由观察模式' },
};
