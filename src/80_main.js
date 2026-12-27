// =====================================================================
//  主流程：加载生成 → 菜单 → 潜水循环 → 出水/死亡；存档
// =====================================================================
const LEGACY_SAVE_KEY = 'wuguang_cave_save_v2';
const SAVE_SLOTS_KEY = 'wuguang_cave_slots_v3';
const ACTIVE_SLOT_KEY = 'wuguang_cave_active_slot_v3';
const MAX_SLOTS = 5;
const PRIMARY_I = 170, DPV_I = PRIMARY_I * 1.12, BACKUP_I = 60;
const game = {
  state: 'loading', slot: 0, world: null, diver: new Diver(), lines: [], discovered: new Set(), trails: [], curTrail: null,
  glowsticks: [], keys: {}, paused: false, hud: true, mapOpen: false, packOpen: false, corpseOpen: null, stagePickerOpen: false, lastCenote: 0, dives: 0,
  explore: null, warnState: {}, t: 0, deathT: 0,
  loadout: Object.assign({}, DEFAULT_LOADOUT), loadoutGrid: null, staged: [], corpses: [], discSq: new Set(),
  achievements: new Set(), atlas: new DiveAtlas(), observer: null,
  history: [],
  clockMinutes:CLOCK_START, restMinutes:720, pendingRest:'',
  difficulty: 'normal', diffChosen: true,   // 难度（每个存档位单独记录）；新存档第一次下水前要先选
};
window.__G = game;

// 切图、导入和自动保存都可能在不同标签页发生。只允许本页接着自己载入的那一版写。
const slotRevision = s => s ? [s.seed, s.updatedAt || 0].join('/') : '';
let openRevision = '', slotReadError = null;
function loadAllSlots() {
  let arr = null;
  slotReadError = null;
  try {
    const text = localStorage.getItem(SAVE_SLOTS_KEY);
    if (text != null) arr = StoredSlots.decode(text);
  } catch (e) {
    // 解析失败不能当成「第一次玩」写回空数组，保留原件供恢复。
    slotReadError = e;
    return new Array(MAX_SLOTS).fill(null);
  }
  if (!arr) {
    arr = new Array(MAX_SLOTS).fill(null);
    // 兼容迁移旧版单存档到 1 号存档位
    try {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_SAVE_KEY) || 'null');
      if (legacy && StoredSlots.usable(legacy)) {
        legacy.updatedAt = legacy.updatedAt || Date.now();
        arr[0] = legacy;
        localStorage.setItem(SAVE_SLOTS_KEY, JSON.stringify(arr));
      }
    } catch (e) {}
  }
  while (arr.length < MAX_SLOTS) arr.push(null);
  return arr;
}
function saveAllSlots(slots) {
  if (slotReadError) throw slotReadError;
  localStorage.setItem(SAVE_SLOTS_KEY, StoredSlots.encode(slots));
}
// 替换存档位时同时处理两张图。先写会腾出空间的那项，后续写入失败则按相反顺序还原。
function replaceSlot(slots, index, region = null, activate = null) {
  if (slotReadError) throw slotReadError;
  const regions = loadRegionSlots();
  if (StoredSlots.broken(slots,index) || StoredSlots.broken(regions,index)) throw Error('不能覆盖无法读取的存档');
  const writes = [[SAVE_SLOTS_KEY, StoredSlots.encode(slots)]];
  if (region || regions[index]) {
    regions[index] = region;
    writes.push([REGION_SAVE_KEY, StoredSlots.encode(regions,true)]);
  }
  if (activate != null) writes.push([ACTIVE_SLOT_KEY, String(activate)]);
  const set = (key, value) => value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value);
  const changes = writes.map(([key, value]) => {
    const old = localStorage.getItem(key);
    return { key, value, old, growth: (value?.length || 0) - (old?.length || 0) };
  }).filter(c => c.old !== c.value).sort((a, b) => a.growth - b.growth);
  const done = [];
  try {
    for (const c of changes) { set(c.key, c.value); done.push(c); }
  } catch (e) {
    for (const c of done.reverse()) set(c.key, c.old);
    throw e;
  }
}
function genUniqueSeed(slots) {
  const used = new Set((slots || []).filter(Boolean).map(s => s.seed));
  for (let i = 0; i < 64; i++) {
    const s = 10000000 + Math.floor(Math.random() * 89999999);
    if (!used.has(s)) return s;
  }
  return ((Date.now() & 0x7fffffff) ^ ((Math.random() * 1e8) | 0)) || 20261211;
}
function getActiveSlotIndex(slots) {
  const qsSlot = QS.get('slot');
  if (qsSlot != null) {
    const n = parseInt(qsSlot, 10) - 1;
    if (n >= 0 && n < MAX_SLOTS) return n;
  }
  let savedIdx;
  try { savedIdx = parseInt(localStorage.getItem(ACTIVE_SLOT_KEY), 10); } catch {}
  if (Number.isInteger(savedIdx) && savedIdx >= 0 && savedIdx < MAX_SLOTS) return savedIdx;
  const firstUsed = slots.findIndex(Boolean);
  return firstUsed >= 0 ? firstUsed : 0;
}
function loadSave() {
  const slots = loadAllSlots();
  game.slot = getActiveSlotIndex(slots);
  openRevision = slotRevision(slots[game.slot]);
  try { if (!slotReadError) localStorage.setItem(ACTIVE_SLOT_KEY, String(game.slot)); } catch (e) { saveFailed(e); }
  return slots[game.slot] || null;
}
function serializeCorpse(cp) {
  const l = cp.loot || {};
  return {
    id: cp.id,
    x: +cp.pos.x.toFixed(2), y: +cp.pos.y.toFixed(2), z: +cp.pos.z.toFixed(2),
    yaw: +cp.yaw.toFixed(3),
    cause: cp.cause || 'drown',
    diveNum: cp.diveNum || 1,
    depth: +cp.depth.toFixed(1),
    time: cp.time || Date.now(),
    inspected: !!cp.inspected,
    ...(cp.ccr ? { ccr: true } : {}),
    loot: {
      tanks: (l.tanks || []).map(t => ({ gas: t.gas || 'air', bar: +t.bar.toFixed(1), L: t.L || STAGE_L })),
      dpv: l.dpv ? { bat: Math.round(l.dpv.bat || 0) } : null,
      bat: l.bat || 0,
      reel: Math.round(l.reel || 0),
      glow: l.glow || 0,
    },
  };
}
function writeSave() {
  DiveProfile.save();
  // 存档位已经改好、正等着刷新时，不能再把当前进度写回去。
  if (reloadingForSlots) return;
  if (game.school) return;   // 训练水域不碰探索存档
  // 联机只由房主把全队地图写回出发时的存档，其余个人进度不动
  if (game.coop) { game.coop.saveMap(); return; }
  if (SEA) return SEA.save();   // 第二水域有自己的存档，洞穴存档原样不动
  if (game.observer || !game.world || !game.explore) return;
  try {
    const slots = loadAllSlots();
    if (slotReadError) throw slotReadError;
    if (slotRevision(slots[game.slot]) !== openRevision) return saveFailed(null, true);
    slots[game.slot] = slotData();
    saveAllSlots(slots);
    openRevision = slotRevision(slots[game.slot]);
    return saveSucceeded();
  } catch (e) { return saveFailed(e); }
}
function saveSucceeded() {
  $('saveProblem').classList.add('hidden');
  return true;
}
function confirmUnsavedReload() {
  return stationConfirm(bi('进度还没保存','Unsaved progress'),
    bi('继续会重新载入游戏，丢失本页尚未保存的进度。可以先取消，回主菜单导出本页进度。','Reloading will discard unsaved progress. Cancel to export this session from the main menu first.'),
    bi('仍然继续','Continue anyway'));
}
function saveFailed(e, stale = false) {
  const note = $('saveProblem'), text = stale
    ? bi('其他页面已更改此存档，本页已停止写入', 'Save changed in another tab. Saving here has stopped.')
    : bi('进度未保存，关闭前请导出', 'Progress not saved. Export before closing.');
  if (note.classList.contains('hidden') || note.firstElementChild.textContent !== text) {
    if (e) console.warn('存档写入失败：', e);
    note.firstElementChild.textContent = text;
    note.classList.remove('hidden');
    if (game.state === 'diving') UI.showToast(text, 'bad', 8000);
  }
  return false;
}
$('saveRescue').onclick = async () => {
  try { await SaveFile.save(game.slot); }
  catch (e) { $('saveProblem').firstElementChild.textContent = e.message; }
};
function slotData() {
  const d = game.diver, w = game.world;
  const namedTotal = w.nodes.filter(n => n.name).length;
  const discoveredNamed = [...game.discovered].filter(i => w.nodes[i] && w.nodes[i].name).length;
  return {
    seed: w.seed, gen:w.gen, updatedAt: Date.now(),
    discovered: [...game.discovered], cells: [...game.explore.cells.keys()],
    exploreFrac: +game.explore.frac.toFixed(4), discoveredNamed, namedTotal,
    lastRoute:game.lastRoute,
    trails: game.trails.slice(-60).map(t => t.flat().map(v => Math.round(v * 10) / 10)),
    laid: game.lines.filter(l => !l.permanent).map(l => l.pts.flatMap(p => [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.z * 100) / 100])),
    laidColors: laidColors(),
    lastCenote: game.lastCenote, dives: game.dives, maxDepthEver: Math.max(game.maxDepthEver || 0, d.maxDepth), totalDist: game.totalDist || 0,
    T: Array.from(d.T), cns: d.cns,
    clockMinutes:game.clockMinutes, restMinutes:game.restMinutes, pendingRest:game.pendingRest,
    inWater:['diving','dying','exiting'].includes(game.state) && game.history[0]?.num !== game.dives,
    loadout: game.loadout, loadoutGrid: game.loadoutGrid, discSq: [...game.discSq],
    history: game.history,
    supplyInstalled: true,
    staged: game.staged.map(st => ({ x: +st.np.x.toFixed(2), y: +st.np.y.toFixed(2), z: +st.np.z.toFixed(2), d: [st.dir.x, st.dir.y, st.dir.z].map(v => +v.toFixed(3)), bar: +st.bar.toFixed(1), L: st.L, gas: st.gas || 'air', placedDive: st.placedDive, cacheReady: st.cacheReady || undefined, supply: st.supply || undefined })),
    glowsticks: game.glowsticks.map(g => [...g.pos.toArray(), g.litAt, ...(g.color ? [g.color] : [])]),
    signs: Signs.save(),
    difficulty: game.diffChosen ? game.difficulty : undefined, setup: game.diveSetup,   // 还没选难度的新档不替玩家定下来
    corpses: game.corpses.map(serializeCorpse),
    divelog: DiveRecords.save(), plan: DivePlanner.save(),
  };
}
let saveFailWarned = false;
// 下潜途中也定时存档；关页面、切到后台时再存一次。
// 以前只在出水、遇难和拿到成就时存档，潜水途中直接关掉浏览器，这一潜的探索、发现和布线就全没了。
const AUTOSAVE_MS = 30000;
setInterval(() => {
  if (game.state === 'diving' && !game.paused && !document.hidden) writeSave();
}, AUTOSAVE_MS);
// 存档管理（切换、新建、重随、删除）先改好存储再刷新页面：这种刷新不能再把当前进度写回去，否则改动会被覆盖。
let reloadingForSlots = false;
function reloadForSlots() { reloadingForSlots = true; CareerVault.reload(); }
function flushSave() {
  if (game.state !== 'loading' && !reloadingForSlots) return writeSave();
}
addEventListener('pagehide', flushSave);
addEventListener('storage', DiveProfile.sync);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });

// ---------- 3D 探索记录 ----------
class Explore {
  constructor() { this.cs = 5; this.csY = 4; this.cells = new Map(); this.cells2D = new Map(); this.samples = []; this.sampleSet = new Map(); this.seen = 0; }
  key2(x, z) { return clamp(Math.floor(x / this.cs) + 256, 0, 511) + clamp(Math.floor(z / this.cs) + 256, 0, 511) * 512; }
  key(x, y, z) {
    const ix = clamp(Math.floor(x / this.cs) + 256, 0, 511);
    const iz = clamp(Math.floor(z / this.cs) + 256, 0, 511);
    // 负数高位保留 -256 m 以下的分层，原有的探索格键值仍能直接读取。
    const iy = clamp(Math.floor(y / this.csY) + 64, -64, 127);
    return ix + iz * 512 + iy * 262144;
  }
  decode(k) {
    const ix = (k & 511) - 256;
    const iz = ((k >> 9) & 511) - 256;
    const iy = (k >> 18) - 64;
    return { x: (ix + 0.5) * this.cs, y: (iy + 0.5) * this.csY, z: (iz + 0.5) * this.cs, ix, iy, iz };
  }
  has(x, y, z) {
    if (z === undefined) return this.cells2D.has(this.key2(x, y));
    const ix = clamp(Math.floor(x / this.cs) + 256, 0, 511);
    const iz = clamp(Math.floor(z / this.cs) + 256, 0, 511);
    const iy = clamp(Math.floor(y / this.csY) + 64, -64, 127);
    const base = ix + iz * 512;
    return this.cells.has(base + iy * 262144)
      || (iy > -64 && this.cells.has(base + (iy - 1) * 262144))
      || (iy < 127 && this.cells.has(base + (iy + 1) * 262144));
  }
  addCell(k) {
    if (this.cells.has(k)) return;
    this.cells.set(k, 1);
    const k2 = k & 262143;
    const y = ((k >> 18) - 64 + 0.5) * this.csY;
    let c2 = this.cells2D.get(k2);
    if (!c2) { c2 = { minY: y, maxY: y, cnt: 1 }; this.cells2D.set(k2, c2); }
    else { if (y < c2.minY) c2.minY = y; if (y > c2.maxY) c2.maxY = y; c2.cnt++; }
    if (this.sampleSet.get(k) === false) { this.sampleSet.set(k, true); this.seen++; }
  }
  initSamples(world) {
    for (const t of world.tunnels) for (const p of t.pts) this.addSample(p.x, p.y, p.z);
    for (const bp of world.bypasses || []) for (const p of bp.pts) this.addSample(p.x, p.y, p.z);
    for (const sp of world.spurs || []) for (const p of sp.pts || sp) this.addSample(p.x, p.y, p.z);
    for (const n of world.nodes) {
      this.addSample(n.x, n.y, n.z);
      if (n.shaftPts) for (const p of n.shaftPts) this.addSample(p.x, p.y, p.z);
    }
  }
  addSample(x, y, z) { const k = this.key(x, y, z); if (!this.sampleSet.has(k)) { this.sampleSet.set(k, false); this.samples.push(k); } }
  mark(x, y, z, r = 7.5, ry = 6) {
    for (let dx = -r; dx <= r; dx += this.cs)
      for (let dz = -r; dz <= r; dz += this.cs)
        for (let dy = -ry; dy <= ry; dy += this.csY) {
          if ((dx * dx + dz * dz) / (r * r + 1) + (dy * dy) / (ry * ry + 1) > 1.35) continue;
          this.addCell(this.key(x + dx, y + dy, z + dz));
        }
  }
  get frac() { return this.samples.length ? this.seen / this.samples.length : 0; }
}

// ---------- 加载 ----------
let rockMat, specMat, boulderMat, permLineMesh, laidLineMesh, laidHwGroup, reelLineMesh, particles, bubbles, silt, fish, abyssFish, deepLife, wallLife, arrowMesh;
const worldGroup = new THREE.Group(); worldGroup.matrixAutoUpdate = false; scene.add(worldGroup);
let chunkMeshes = [], shadowCasters = [], whaleFall, caveVisibility;
const tags = [];
const lineArrows = new Map();   // 永久引导绳 → 绳上的实物线箭头 [{ p, dir }]（完全拟真：只有摸到它才知道出口方向）
const lineFeel = { t: 0, dir: null, line: null };
let warningSigns = [];

// 装备单独用第 1 层渲染，灯光组合与洞穴不同。提前提交这套着色器，
// 让驱动在生成网格时编译，避免第一次迈向跳台和举起推进器时同步等待。
async function precompile(objects,cam,lights) {
  try {
    if (renderer.compileAsync && renderer.extensions.has('KHR_parallel_shader_compile')) {
      await renderer.compileAsync(objects,cam,lights);
    } else {
      await nextFrame();
      renderer.compile(objects,cam,lights);
    }
  } catch(e) { console.warn('预编译失败，将在首次绘制时编译',e); }
}
function prepareDiveGraphics() {
  Wrist.reset();
  camera.layers.set(1);
  const gear=precompile(camera,camera,post.gearScene);
  camera.layers.set(0);
  const passes=new THREE.Scene();
  for (const mat of [post.mBright,post.mBlur,post.mBloomLow,post.mAdapt,post.mComp,post.mScat,post.mFxaa])
    passes.add(new THREE.Mesh(post.quad.geometry,mat));
  const fx=precompile(passes,post.cam,passes);

  // 加载画面下预绘仪表，提前准备字体、画布和快捷栏图标。
  const readings = readDiveInstruments(game.diver);
  UI.drawComputer(readings.computer, false);
  UI.drawSPG(readings.pressure);
  UI.drawCompass(0);
  QuickBar.sync(true, game.diver);
  $('hud').inert = true;
  $('hud').classList.remove('hidden');
  warmHud(true);
  return Promise.all([gear,fx]);
}

// 仪表、提示和片头字幕第一次上屏时，浏览器要为渐变、柔影、半透明叠放各编译一套绘制程序，合计一两百毫秒，
// 正好卡在起跳和刚入水的瞬间。加载时放进样例文字，近乎透明地画在加载画面上面（压在下面的层会被跳过，等于没画）。
// will-change 让它们各成一层，和潜水时的画法一致
function warmHud(on) {
  const hud = $('hud'), ct = $('cineTitle'), tip = $('rollTip'), key = '<kbd>E</kbd>', notes = $('achievementNotices');
  // 图鉴和勋章的横幅：牌面、投影和每一枚印章也先画一遍（印章从大图里裁，格子不同，浏览器用的绘制程序也不同）。
  // 动画停在全亮的那一段，和真出现时一样走合成
  notes.inert = on; notes.style.cssText = on ? 'opacity:.012;will-change:opacity;z-index:9998' : '';
  notes.innerHTML = on ? ['fieldFlash', 'medalFlash'].map((c, i) => `<div class="achievementNotice struck ${c}" style="animation-delay:-2s;animation-iteration-count:infinite">${i ? ACHIEVEMENT_IDS.map(id => medalArt(id)).join('') : [...ATLAS_BY_ID.keys()].map(atlasSeal).join('')}<div class="struckText"><small>图鉴点亮</small><b>始源天坑</b></div></div>`).join('') : '';
  UI.setText('info', on ? '<div class="loc">始源天坑</div><div class="prog"><span>已发现<b>0/0</b></span></div>' : '');
  UI.setText('prompt', on ? key + ' 握住引导绳' : '');
  UI.setText('status', on ? '<span class="st"><i>线轴</i><b><em class="on">0</em> m<small>布线中</small></b></span>' : '');
  tip.innerHTML = on ? '<small>水下滚转</small>按住 ' + key + ' 滚转' : '';
  tip.classList.toggle('hidden', !on);
  if (!on) {
    hud.inert = false; hud.style.cssText = tip.style.cssText = ''; ct.textContent = '';
    ct.style.cssText = 'transition:none;opacity:0';
    return;
  }
  hud.style.cssText = 'opacity:.012;will-change:opacity;z-index:9998';
  tip.style.cssText = 'animation:none;opacity:.012;will-change:opacity;z-index:9998';
  ct.innerHTML = `<b>${game.world?.cenotes[0].name || '始源天坑'}</b><i>第 1 次下潜</i><div class="kit"><span>主背瓶 ${START_BAR} bar</span><span>氧气瓶 ×1</span></div>`;
  ct.style.cssText = 'transition:none;opacity:.012;will-change:opacity;z-index:9999';
}

// 背包、海图、暂停页、出水结算、镜头挂水，都是潜到一半才头一次出现。浏览器要为它们现编译整套绘制程序，
// 这活和三维画面挤在同一个显卡进程里，画面会跟着停：平时一百多毫秒，更新后头一次能停几秒。
// 载入时照真实内容先画一遍，办法和 warmHud 一样。哪一页出错都不影响载入。
const painted = () => Promise.race([new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))), new Promise(r => setTimeout(r, 300))]);
async function gpuIdle(limit = 20000) {
  const gl = renderer.getContext(), sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), until = performance.now() + limit;
  gl.flush();
  while (!gl.isContextLost() && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() < until) await new Promise(r => setTimeout(r, 12));
  gl.deleteSync(sync);
}
async function warmPanels() {
  const real = game.diver, mode = UI.mapMode, cover = $('loading');
  // 必须和真正打开时一个样子：调淡了再画，文字的描边方式就不同，编译出来的是另一套程序，白画。
  // 所以垫在加载画面底下照原样画。加载画面调成差一点点不透明，浏览器才不会把底下的当成看不见而跳过。
  // 装备图片要过几帧才解码好，投影和滤镜得等图片在了才会画，所以每页多停一会儿
  const show = async (id, fill, clean, ms = 60) => {
    const el = $(id), hidden = el.classList.contains('hidden');
    try {
      await fill?.();
      el.inert = true; el.classList.remove('hidden');
      const until = performance.now() + ms;
      do {
        await painted(); await gpuIdle();
        // 打开以后读数一直在跳，浏览器只重画变动的小块，用的又是另一套程序
        for (const e of el.querySelectorAll('[data-live]')) if (!e.children.length) e.textContent = Math.round(100 + Math.random() * 99) + ' bar';
        for (const e of el.querySelectorAll('[data-live-bar]')) e.style.width = 30 + Math.random() * 60 + '%';
      } while (performance.now() < until);
      await painted(); await gpuIdle();
    } catch (e) { console.warn('预画界面', id, e); }
    el.inert = false; el.classList.toggle('hidden', hidden); clean?.(el);
  };
  // 转场用的黑幕这时还全黑着，盖在下面几页上，要先收起来，不然等于没画
  const veil = $('fade'), done = () => { veil.style.visibility = ''; if (cover.style.opacity === '0.998') cover.style.opacity = ''; };
  cover.style.opacity = .998; veil.style.visibility = 'hidden';
  // 用替身画，真正的潜水员不动。先按现在的配装画两次（离引导绳远、近，版面不同），再背上推进器和两种侧挂瓶画一次：
  // 各种图样都画到，后来换了装备也不用再编译
  const line = game.lines.find(l => l.pts.length > 6), full = { ...DEFAULT_LOADOUT, dpv: 1, stageTx: 1, bat: 1, reel: 1, glow: 1 };
  const supply = game.staged.find(t => t.supply)?.np || game.staged[0]?.np || line?.pts[3];
  // 手机上循环呼吸器单独一页，按现在的配装或替身的 CCR 再画一次那一页。
  const kits = [[game.loadout, game.loadoutGrid], [game.loadout, game.loadoutGrid, line?.pts[3]], [full, null, supply, 'supply']];
  if (IS_TOUCH) kits.push([{ ...full, ccr: 1 }, null, null, 'loop']);
  for (const [kit, grid, at, tab] of kits) await show('packOverlay', () => {
    game.diver = new real.constructor(kit, grid); game.packOpen = true;
    if (at) game.diver.pos.copy(at);
    packTab = tab === 'loop' ? 'loop' : 'gear';
    try {
      renderDivePack();
      // 空挂点只画加号，存了瓶的挂点还要画图标。共探开局尚未同步、旧档取光时也预画一份。
      if (tab === 'supply' && !$('packOverlay').querySelector('.hook.stored')) {
        const rack = ropeHTML([{free:true},{st:{gas:'air',bar:STAGE_BAR,supply:true}},{free:true}]);
        $('packOverlay').querySelector('.ropeRack')?.remove();
        $('packOverlay').querySelector('.packLayout').insertAdjacentHTML('afterbegin', rack);
      }
    }
    finally { packTab = 'gear'; game.diver = real; game.packOpen = false; lastPackSig = ''; lastRope = null; }
  }, el => { el.innerHTML = ''; }, 220);
  await show('pause', () => { $('pauseReadings').innerHTML = '<div><small>当前深度</small><b>12.4</b> m</div>'.repeat(3); $('pauseReadings').classList.remove('hidden'); $('btnResume').style.filter = 'brightness(1.05)'; }, () => { $('btnResume').style.filter = ''; }, 200);      // 真打开时焦点落在这个按钮上，会提亮
  if (!game.school) await show('surface', () => showSurfaceReport(game.world.cenotes[0], ''), () => { $('surfaceCard').innerHTML = ''; }, 200);
  await show('wet', () => { $('wet').style.cssText = 'transition:none;opacity:1'; }, el => { el.style.cssText = ''; });
  // 海图分别以地图中央和潜点为中心：靠近图边时底图的边缘会露出来，画法不同
  const at = real.pos.clone(), drop = shores[game.lastCenote]?.drop || shores[0]?.drop;
  for (const [m, p] of [['2d', at], ['3d', at], ['2d', drop], ['3d', drop]]) await show('mapView', () => {
    UI.mapMode = m; $('mapView').classList.remove('hidden');
    try { if (p) real.pos.copy(p); UI.drawMap(game); } finally { real.pos.copy(at); }
  });
  UI.mapMode = mode;
  // 潜水中自己冒出来的小东西：图鉴和勋章横幅、队友名牌、联机聊天。用同名的替身画，样式一致，又不碰真的那份。
  // 横幅的几份停在动画的不同时刻，聊天画上以后再淡出。边缘落没落在整像素上，浏览器的画法不同，聊天栏各摆一份
  const extra = document.createElement('div');
  extra.inert = true;
  extra.innerHTML = '<div id="achievementNotices">' + [.1, .5, 2, 4.7].map((t, i) => `<div class="achievementNotice struck ${i % 2 ? 'medalFlash' : 'fieldFlash'}" style="animation-delay:-${t}s">${i % 2 ? medalArt(ACHIEVEMENT_IDS[i]) : atlasSeal(ATLAS_ENTRIES[i].id)}<div class="struckText"><small>图鉴点亮</small><b>始源天坑</b></div></div>`).join('') + '</div>'
    + (game.coop ? '<div id="namePlates"><div style="--c:#7fd6ff;transform:translate(420.4px,260.7px)"><b>队友</b><small>洞穴潜水员</small></div></div>' + [[16, 120, 320, 120], [17.3, 260.3, 301.7, 97.4]].map(([x, y, w, h]) => `<div id="coopChat" class="game recent" style="left:${x}px;top:${y}px;bottom:auto;width:${w}px;max-height:none"><ol id="chatLog" style="height:${h}px;flex:none">${'<li class="sys">队友加入了远征</li><li><b>队友</b>跟着引导绳走</li>'.repeat(3)}</ol></div>`).join('') : '');
  // 背包和海图里跟着鼠标走的自制光标，带一圈投影
  if (!game.coop && !game.school) {
    const dock = $('dockHud').cloneNode(false);
    dock.classList.remove('hidden');
    dock.innerHTML = '<div id="dockGuide">' + Dock.guideText() + '</div>';
    extra.append(dock);
  }
  const pointer = $('panelCursor').cloneNode(true);
  pointer.hidden = false; pointer.style.transform = 'translate3d(500.4px,300.6px,0)'; extra.append(pointer);
  document.body.append(extra);
  for (let i = 0; i < 8; i++) {
    if (i === 2) for (const li of extra.querySelectorAll('li')) li.classList.add('gone');
    await painted(); await gpuIdle();
  }
  extra.remove();
  done();
}

function warmDiveFrame() {
  // compile 不会上传模型纹理，也不会执行手电阴影和自动曝光的独立渲染步骤。
  const eye = post.mComp.uniforms.uEyeOn;
  handLight.visible = dpvRig.visible = true;
  flashlight.intensity = eye.value = 1;
  post.warm = true;
  try { post.render(scene, camera); }
  finally {
    post.warm = false;
    handLight.visible = dpvRig.visible = false;
    flashlight.intensity = eye.value = 0;
    post.mAdapt.uniforms.uReset.value = 1;
  }
}

async function boot() {
  resize();
  SoundBank.start();
  const career=CareerVault.read(), carried=CareerVault.arrive();
  await Coop.prepare();
  School.prepare();
  if (SEA) return SEA.boot(career, carried);
  const school = game.school;
  const save = school ? null : game.coop ? CoopMap.boot(Coop.trip) : loadSave();
  const seed = school ? SCHOOL_SEED : (save && save.seed) || (QS.get('seed') ? parseInt(QS.get('seed')) : genUniqueSeed(loadAllSlots()));
  setLoad('生成洞穴水网…', 0.05);
  if (!game.coop && !school) TitleDive.preload();
  const trip=game.coop && Coop.trip;
  const scope=school ? '潜水学校' : trip ? trip.shared?'全服共探':trip.refill?'远征补位':'好友远征' : '存档 0'+(game.slot+1);
  if (trip || save?.dives || save?.cells?.length) {
    $('loading').dataset.gear=trip && !trip.shared?'cylinders':'survey';
  }
  $('loadMeta').textContent=scope+'　 /　 #'+seed;
  const musicP = decodeMusic().catch(e => console.warn(e));
  const graphics=prepareDiveGraphics(), skyPrograms=OpenSky.prepare();
  await nextFrame();
  const W = WORLD_CODE();
  // 联机按房主单机洞穴的生成记录复现同一张图；旧版房主没有记录时用联机洗牌
  const replay=game.coop ? Coop.trip.gen : save?.gen;
  const world = school ? schoolWorld() : generateWorld(seed, W, Array.isArray(replay) ? replay : !!game.coop);
  if (!game.coop && Array.isArray(replay)) world.gen=replay;
  // 合作时洞壁与窄洞采用相同的采样网格，分辨率、粒子和阴影仍按各自画质。
  world.voxel = game.coop ? QUALITY.medium.voxel : Q().voxel;
  WF.setup(world.prims, world.seed, world.bounds);
  game.world = world;
  world.cenotes.forEach((c, i) => U.uCen.value[i].set(c.x, c.z, c.R + c.bell * 0.6, c.R));

  $('loadSite').textContent=(world.cenotes[trip?0:save?.lastCenote]||world.cenotes[0]).name;
  setLoad('勘测岩层…', 0.08); await nextFrame();
  const tex = genTextures();
  U.uRock.value = tex.rock; U.uRockN.value = tex.rockN; U.uSilt.value = tex.silt; U.uSiltN.value = tex.siltN;
  rockMat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 }), { tri: true, shore: true });
  specMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xf2ebdf, roughness: 0.5, metalness: 0 }), { tri: true, silt: 0.15 });
  boulderMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xc9c0ae, roughness: 0.9, metalness: 0 }), { tri: true, silt: 0.7, shore: true });
  ALL_PATCHED.push(rockMat, specMat, boulderMat);
  // 网格生成期间先编译岩壁和实例化岩石。材质组合与实际物体一致。
  const samples=new THREE.Group(), sampleGeo=new THREE.BufferGeometry();
  samples.add(new THREE.Mesh(sampleGeo,rockMat));
  for(const mat of [specMat,boulderMat]) {
    const sample=new THREE.InstancedMesh(sampleGeo,mat,1);
    sample.setColorAt(0,new THREE.Color());
    samples.add(sample);
  }
  const rocks=precompile(samples,camera,scene);

  setLoad('正在形成岩壁…', 0.1); await nextFrame();
  const t0 = performance.now();
  const results = await meshWorld(world, world.voxel, 28, (f) => setLoad(null, 0.1 + f * 0.72));
  const built = buildChunkMeshes(results, rockMat, worldGroup);
  chunkMeshes = built.meshes;
  caveVisibility=new CaveVisibility(world,results);
  console.log(`网格：${chunkMeshes.length} 块，${built.tris} 三角形，${Math.round(performance.now() - t0)} ms`);

  setLoad('布置洞内环境…', 0.84); await nextFrame();
  const perm = buildGuidelines(world);
  seatGuidelinesOnMesh(world, perm, chunkMeshes);
  const nDec = buildDecor(world, boulderMat, specMat, worldGroup, perm, save?.laid);
  console.log('装饰物', nDec);
  collectShadowCasters();
  // 此时只有静态岩体和石群，世界矩阵已由 collectShadowCasters 算好。
  for(const child of worldGroup.children) {
    child.matrixWorldAutoUpdate=false;
    caveVisibility.add(child);
  }
  wallLife = new WallLife(world, chunkMeshes, worldGroup, SETTINGS.quality === 'low');

  setLoad(save?.laid?.length?'恢复布线…':'布设引导绳…', 0.9); await nextFrame();
  game.lines = perm;
  for (const l of perm) LineIndex.addLine(l);
  permLineMesh = buildPermanentGuidelines(world, perm, chunkMeshes, worldGroup).group;
  for(const child of permLineMesh.children) caveVisibility.add(child);
  laidLineMesh = registerRopeMesh(new THREE.Mesh(buildRopeGeometry([]), ropeMaterial(0xeaa630, 0.2)));
  laidLineMesh.frustumCulled = false; laidLineMesh.visible = false; worldGroup.add(laidLineMesh);
  laidHwGroup = new THREE.Group(); worldGroup.add(laidHwGroup);
  reelLineMesh = createReelRopeMesh(ropeMaterial(0xeaa630, 0.2));
  worldGroup.add(reelLineMesh);
  const still = worldGroup.children.length;
  buildArrowsAndTags(world, perm);
  // 警示牌是普通网格，装饰石块是实例化网格。同一个材质两种都用时，three.js 每次切换都要重算一遍着色器参数，
  // 所以警示牌支架单独一份同样的材质（着色器程序相同，不会多编译）。
  const signMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xc9c0ae, roughness: 0.9, metalness: 0 }), { tri: true, silt: 0.7, shore: true });
  ALL_PATCHED.push(signMat);
  warningSigns = buildWarningSigns(world, worldGroup, signMat);
  for (const o of worldGroup.children.slice(still)) { o.updateMatrixWorld(true); o.matrixWorldAutoUpdate = false; }      // 箭头和牌子不会动
  const tints = cleanLaidColors(save?.laidColors);
  if (save && save.laid) for (const arr of save.laid) {
    const pts = []; for (let i = 0; i < arr.length; i += 3) pts.push(new THREE.Vector3(arr[i], arr[i + 1], arr[i + 2]));
    if (pts.length > 1) { const l = { pts, exitAtStart: true, permanent: false, netKey: arr.key, color: tints[ropeTag(arr)] || 0 }; game.lines.push(l); LineIndex.addLine(l); }
  }
  rebuildLaidLines();

  setLoad(save?.cells?.length?'恢复测绘记录…':'注水…', 0.95); await nextFrame();
  particles = buildParticles(Q().particles); scene.add(particles);
  bubbles = new Bubbles(); scene.add(bubbles.mesh);
  silt = new Silt(Q().silt, Q().grains); scene.add(silt.points); scene.add(silt.grains);
  post.silt = silt.points;
  fish = new Fish(world); scene.add(fish.mesh);
  if (world.hiddenAbyss) {
    abyssFish = new AbyssFish(world.hiddenAbyss, world.seed);
    const h = world.hiddenAbyss;
    whaleFall = new WhaleFall(h,world.seed);
    scene.add(whaleFall.group);
    U.uFall.value.set(h.x-6*h.axisX,h.floorY+2,h.z-6*h.axisZ,-1);
    scene.add(abyssFish.mesh);   // 空像素上的水体散射由后期散射步骤按远景距离补上
  }
  // 鲸落的碰撞体先就位，晶簇和底栖鱼再选择无遮挡的位置。
  deepLife = new DeepLife(world); scene.add(deepLife.group);
  shores = buildShore(world, worldGroup);
  for (const shore of shores) {
    shore.group.traverse(m=>{ if(m.geometry) compactNormals(m.geometry); });
    caveVisibility.add(shore.group);
  }
  buildSurfaces(world, worldGroup, shores);
  const supplyLine = installSupplyLine(shores[0]);
  sky = buildSky(); scene.add(sky);
  await skyPrograms; OpenSky.load(); Pond.load(shores, chunkMeshes);
  // 相机下的装备已按独立灯光预编译，避免在世界灯光下再编译一套。
  if (game.coop) RemoteDivers.prepare(Coop.trip.shared ? 8 : (Coop.room.capacity || 4) - 1);
  else if (school) RemoteDivers.prepare(1);
  const objects=new THREE.Group();
  objects.children=[...scene.children.filter(o=>o!==camera && !o.isLight), glowSample()];
  const worldPrograms=precompile(objects,camera,scene);

  await restoreProgress(world, save, career, supplyLine);
  const panels = warmPanels();
  if (!save && !school) game.diffChosen = false;
  if (!save) writeSave();

  // 个别浏览器的 decodeAudioData 既不成功也不报错：最多等 15 秒，没解完就先进游戏（没有背景音乐）
  setLoad('准备水下声场…', 0.97); await Promise.race([musicP, new Promise(r => setTimeout(r, 15000))]);
  setLoad(trip?'准备进入岸站…':'准备入水…', 0.98); await nextFrame();
  placeMenuCamera(0);
  await Promise.all([graphics,rocks,worldPrograms,ShoreArt.ready,panels]);
  caveVisibility.update(camera.position,false,1);
  await nextFrame();
  warmDiveFrame();
  if (school) await school.survey();
  game.atlas.photo();      // 头一次拍照要起后台线程、备好缩小用的画布，趁加载先拍一张
  if (game.coop || school) RemoteDivers.update(0, []);
  setLoad('完成', 1);
  // 训练水域不接房间服务，也不弹更新手记。
  if (school) { school.ready(); finishLoading(); return; }
  game.hasSave = !!(save && (save.dives > 0 || (save.cells && save.cells.length > 0)));
  // 老存档没有难度字段：按「正常」处理；全新的空存档第一次下水前先选难度
  game.diffChosen = !!(save && DIFFICULTIES[save.difficulty]) || game.hasSave;
  // 联机出发时保留加载页，收到全队出发信号后直接切到岸站。
  if (!game.coop) showMenu();
  await Coop.finishBoot();
  mountUpdates();
  mountFeedback();
  if (!game.coop) { finishLoading(); mountCarry(carried); RegionBoard.arrive(); PalauPack.tidy(); }
}
// 把存档里的探索、身体状态、装备和留在水里的东西放回世界
async function restoreProgress(world, save, career, supplyLine) {
  const school = game.school;
  game.explore = new Explore(); game.explore.initSamples(world);
  if (save) {
    (save.discovered || []).forEach(i => game.discovered.add(i));
    (save.cells || []).forEach(k => game.explore.addCell(k));
    game.lastRoute=save.lastRoute;
    game.trails = (save.trails || []).map(a => { const t = []; for (let i = 0; i < a.length; i += 3) t.push([a[i], a[i + 1], a[i + 2]]); return t; });
    game.lastCenote = save.lastCenote || 0; game.dives = save.dives || 0; game.maxDepthEver = save.maxDepthEver || 0; game.totalDist = save.totalDist || 0;
    game.diver.T = Deco.tissues(save.T);
    if (Array.isArray(save.history)) game.history = save.history.filter(r => r && Number.isInteger(r.num)).slice(0, 50);
    game.diver.cns = save.cns || 0;
    if (DIFFICULTIES[save.difficulty]) game.difficulty = save.difficulty;
    if (save.setup) game.diveSetup=diveSetup(game.difficulty,save.setup);
    restoreClock(save);
    if (save.loadout) game.loadout = Object.assign({}, DEFAULT_LOADOUT, save.loadout);
    if (Array.isArray(save.loadoutGrid)) game.loadoutGrid = save.loadoutGrid;
    (save.discSq || []).forEach(i => game.discSq.add(i));
    (save.staged || []).forEach(restoreStaged);
    (save.corpses || []).forEach(cp => addCorpseFromData(cp));

    DiveRecords.load(save.divelog); DivePlanner.load(save.plan);
  }
  DiveProfile.load(loadAllSlots(), await CareerVault.soon(career, data => DiveProfile.absorb(data)));
  if (!save?.supplyInstalled && !school) stockSupplyLine(supplyLine);
  if (Array.isArray(save?.glowsticks)) {
    const now = Date.now();
    for (const pos of save.glowsticks) {
      if (!Array.isArray(pos) || ![3,4,5].includes(pos.length) || !pos.every(Number.isFinite)) continue;
      // 旧存档只存位置，按最后保存时间估算。
      const litAt = Math.min(now, pos[3] ?? (Number.isFinite(save.updatedAt) ? save.updatedAt : now));
      if (now-litAt < GLOW_LIFETIME) spawnGlow(new THREE.Vector3().fromArray(pos), null, litAt, null, pos[4]);
    }
  }
  Signs.restore(save?.signs, !!game.coop);
  const packed = PackGrid.fromLoadout(game.loadout, game.loadoutGrid);
  const packedLoadout = PackGrid.toLoadout(packed);
  game.loadoutTrimmed = packUsed(packedLoadout) < packUsed(game.loadout);
  game.loadout = {...packedLoadout,diluent:game.loadout.diluent,setpoint:game.loadout.setpoint};
  game.loadoutGrid = PackGrid.toLayout(packed);
  game.discovered.add(0);
}
// 下载版没有房间服务，旧地址和正式站的存储也不相通。带着生涯过去，到了那边确认后合并。
async function mountCarry(carried) {
  const go=$('btnCarry');
  if (CareerVault.away() && !window.caveWindow) {
    $('newSite').hidden=false;
    // 旧地址本身能联机，入口放到设置页，只说明换地址。
    if (location.protocol!=='file:') {
      go.firstChild.data='换到新地址';
      $('optionsNav').querySelector('[data-home]').before(go);
    } else {
      // 下载版没有旧站的联机入口。只保留官网和单人进度的迁移方式，给横屏底栏留出空间。
      const site=$('newSite'), note=document.createElement('small');
      note.textContent='单人进度用存档文件转移';
      site.classList.add('fileSite');
      site.replaceChildren(site.querySelector('a'),note);
    }
    go.hidden=false;
    go.onclick=async()=>{
      if (writeSave()===false && !await confirmUnsavedReload()) return;
      try { location.assign(await CareerVault.link(DiveProfile.dump())); }
      catch (e) { console.warn('生涯未能带走',e); UI.showToast('没能带上图鉴与成就，请在存档管理里导出存档','warn',6000); }
    };
  }
  const data=await carried;
  if (!data) return;
  const n=Array.isArray(data.atlas)?data.atlas.filter(r=>ATLAS_BY_ID.has(r?.id)).length:0;
  const got=restoreAchievements(data), medals=[...ACHIEVEMENT_IDS,...SECRET_IDS].filter(id=>got.has(id)).length;
  const dives=CareerVault.total('dives',data.dives);
  const yes=await stationConfirm('合并带来的图鉴与成就',`带来图鉴 ${n} 项、成就 ${medals} 项，累计下潜 ${dives} 次。只补上这里没有的条目，累计数取较大的一份。`,'合并');
  CareerVault.clear();
  if (yes) {
    DiveProfile.absorb(data);
    UI.showToast('图鉴与成就已合并','',4000);
  }
}

function finishLoading() {
  warmHud(false);
  // 岸站已有自己的淡入，聊天栏移到游戏内时一并收起等待页。
  if (game.coop) $('loading').classList.add('hidden');
  else {
    $('loading').style.transition = 'opacity 1s'; $('loading').style.opacity = 0;
    setTimeout(() => $('loading').classList.add('hidden'), 1000);
  }
  $('fade').style.opacity = 0;
  framesReady = true;
  requestGameFrame();
}

function buildArrowsAndTags(world, perm) {
  const arrowGeo = new THREE.ConeGeometry(0.06, 0.16, 3);
  arrowGeo.rotateX(-Math.PI / 2); arrowGeo.scale(1, 0.35, 1);
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xd8461c, roughness: 0.45 }), { caustic: false, near: true });
  ALL_PATCHED.push(mat);
  const items = [];
  for (const l of perm) {
    let acc = 8;
    for (let i = 0; i < l.pts.length - 1; i++) {
      const a = l.pts[i], b = l.pts[i + 1];
      const len = a.distanceTo(b);
      acc += len;
      if (acc > 18) {
        const p = a.clone().lerp(b, 0.5);
        if (l.ties && l.ties.some(ti => l.pts[ti.idx] && l.pts[ti.idx].distanceToSquared(p) < 0.18)) continue;
        acc = 0;
        const dir = (l.exitAtStart ? a.clone().sub(b) : b.clone().sub(a)).normalize();
        items.push({ p, dir });
        let arr = lineArrows.get(l); if (!arr) lineArrows.set(l, arr = []);
        arr.push({ p, dir });
      }
    }
  }
  arrowMesh = new THREE.InstancedMesh(arrowGeo, mat, Math.max(1, items.length));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  items.forEach((it, i) => {
    q.setFromUnitVectors(new THREE.Vector3(0, 0, -1), it.dir);
    m4.compose(it.p, q, new THREE.Vector3(1, 1, 1));
    arrowMesh.setMatrixAt(i, m4);
  });
  arrowMesh.count = items.length;
  arrowMesh.computeBoundingSphere();
  worldGroup.add(arrowMesh);
  // 节点标签：真实洞潜里交汇处系在主线上的小塑料名牌 —— 挂在绳子正下方、顺着绳子方向，不再悬空。
  // 哑光暗黄塑料 + 近光压暗（CD_NEAR），手电贴近照也不会过曝成一块发光的白板
  const tagMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xc4a03a, roughness: 0.9 }), { caustic: false, near: true });
  const tieMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x1d1f21, roughness: 0.7 }), { caustic: false, near: true });
  ALL_PATCHED.push(tagMat, tieMat);
  const TAG_W = 0.15, TAG_H = 0.08;
  const tagShape = new THREE.Shape(), rr = 0.014;
  tagShape.moveTo(-TAG_W / 2 + rr, -TAG_H / 2);
  tagShape.lineTo(TAG_W / 2 - rr, -TAG_H / 2); tagShape.quadraticCurveTo(TAG_W / 2, -TAG_H / 2, TAG_W / 2, -TAG_H / 2 + rr);
  tagShape.lineTo(TAG_W / 2, TAG_H / 2 - rr); tagShape.quadraticCurveTo(TAG_W / 2, TAG_H / 2, TAG_W / 2 - rr, TAG_H / 2);
  tagShape.lineTo(-TAG_W / 2 + rr, TAG_H / 2); tagShape.quadraticCurveTo(-TAG_W / 2, TAG_H / 2, -TAG_W / 2, TAG_H / 2 - rr);
  tagShape.lineTo(-TAG_W / 2, -TAG_H / 2 + rr); tagShape.quadraticCurveTo(-TAG_W / 2, -TAG_H / 2, -TAG_W / 2 + rr, -TAG_H / 2);
  const tagHole = new THREE.Path(); tagHole.absarc(0, TAG_H / 2 - 0.013, 0.006, 0, Math.PI * 2, true); tagShape.holes.push(tagHole);
  const tagGeo = new THREE.ExtrudeGeometry(tagShape, { depth: 0.004, bevelEnabled: false, curveSegments: 4 });
  tagGeo.translate(0, 0, -0.002);
  const tieGeo = new THREE.CylinderGeometry(0.0035, 0.0035, 0.026, 5);
  const segPt = new THREE.Line3(), segOut = new THREE.Vector3();
  // 主线上离 p 最近的点与绳子方向
  const nearestOnLines = (p, maxD) => {
    let best = null, bd = maxD * maxD;
    for (const l of perm) for (let i = 0; i < l.pts.length - 1; i++) {
      segPt.set(l.pts[i], l.pts[i + 1]).closestPointToPoint(p, true, segOut);
      const d2 = segOut.distanceToSquared(p);
      if (d2 < bd) { bd = d2; best = { point: segOut.clone(), tan: l.pts[i + 1].clone().sub(l.pts[i]).normalize() }; }
    }
    return best;
  };
  const lined = world.linedEdges;
  const nameOfCen = (id) => world.nodes[id].name;
  for (const n of world.nodes) {
    const ls = n.adj.filter(e => lined.has(e));
    if (ls.length < 2 && n.type !== 'cenote') continue;
    if (n.type === 'cenote' && ls.length === 0) continue;
    // 最近出口
    let best = null, bd = Infinity;
    for (const c of world.nodes) if (c.type === 'cenote') {
      const d = Math.hypot(c.x - n.x, c.z - n.z);
      if (d < bd) { bd = d; best = c; }
    }
    const hub = world.lineNodes?.get(n.id);
    let on = null;
    if (hub) {
      const chosen = ls.slice().sort((a, b) => world.exitDist[a.other(n.id)] - world.exitDist[b.other(n.id)])[0];
      const line = perm.find(l => l.edge === chosen) || perm.find(l => l.edge.a === n.id || l.edge.b === n.id);
      if (line && line.pts.length >= 2) {
        const atA = line.edge.a === n.id;
        const p0 = atA ? line.pts[0] : line.pts[line.pts.length - 1];
        const p1 = atA ? line.pts[1] : line.pts[line.pts.length - 2];
        const seg = p1.clone().sub(p0), sl = seg.length();
        if (sl > 1e-4) {
          const tan = seg.multiplyScalar(1 / sl);
          on = { point: p0.clone().addScaledVector(tan, Math.min(0.20, sl * 0.45)), tan };
        }
      }
    }
    if (!on) {
      const fl = marchY(n.x, n.y, n.z, -1, 30);
      on = nearestOnLines(new THREE.Vector3(n.x, (fl != null ? fl + 0.5 : n.y), n.z), 30);
    }
    if (!on) continue;
    // 牌面所在平面包含绳子方向，牌子用扎带吊在绳子正下方；竖直的绳上牌子贴着绳子竖挂
    const u = on.tan, HOLE = TAG_H / 2 - 0.013, DROP = 0.022;
    let xAx, yAx, zAx, pos;
    if (Math.abs(u.y) > 0.9) {
      const a = Math.random() * Math.PI * 2;
      zAx = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)); yAx = new THREE.Vector3(0, 1, 0); xAx = yAx.clone().cross(zAx).normalize();
      pos = on.point.clone().addScaledVector(zAx, 0.012); pos.y -= HOLE;
    } else {
      const w = new THREE.Vector3(0, -1, 0).addScaledVector(u, u.y).normalize();   // 垂直于绳子的“向下”
      xAx = u.clone(); yAx = w.clone().negate(); zAx = xAx.clone().cross(yAx).normalize();
      pos = on.point.clone().addScaledVector(w, DROP + HOLE);
    }
    const mesh = new THREE.Mesh(tagGeo, tagMat);
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAx, yAx, zAx));
    mesh.rotateY((Math.random() - 0.5) * 0.45);   // 稍微拧一点，像真的系在绳上
    mesh.position.copy(pos);
    if (Math.abs(u.y) <= 0.9) {
      const tie = new THREE.Mesh(tieGeo, tieMat);   // 扎带：从绳子穿到牌子上的小孔
      tie.position.set(0, HOLE + DROP / 2, 0); tie.scale.y = (DROP + 0.008) / 0.026;
      mesh.add(tie);
    }
    worldGroup.add(mesh);
    const exits = Math.round(world.exitDist[n.id]);
    const txt = n.type === 'cenote'
      ? `主线起点 · ${n.name} —— 由此进入洞穴系统。沿箭头方向即为出口。`
      : `主线交汇标签：${n.name ? n.name + ' · ' : ''}沿绳到最近出口约 ${exits} m（顺着箭头方向）`;
    tags.push({ pos, text: txt });
  }
}

// 静止的投影岩体（洞壁区块、石幔晶簇、散石尖柱）记下世界空间包围球，供每 0.25 秒按灯距开关投影。
// 流石按远近档自带开关，不在此列。
const SHADOW_CAST_R = 25;
function collectShadowCasters() {
  shadowCasters = [];
  worldGroup.updateMatrixWorld(true);
  worldGroup.traverse(o => {
    if (!o.isMesh || !o.castShadow || o.userData.lodShadow) return;
    if (!o.isInstancedMesh && !o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const sphere = o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere;
    if (!sphere) return;
    shadowCasters.push({ mesh: o, center: sphere.center.clone().applyMatrix4(o.matrixWorld), radius: sphere.radius * o.matrixWorld.getMaxScaleOnAxis() });
  });
}
function rebuildLaidLines() {
  const laid = game.lines.filter(l => !l.permanent);
  buildLaidGuidelines(laid, game.diver.reel.laying ? game.diver.reel.line : null, chunkMeshes, laidLineMesh, laidHwGroup);
}

// ---------- 菜单 ----------
function placeMenuCamera(t) {
  if (SEA) return SEA.menuCamera(t);
  const idx = clamp(entryCenoteId() || 0, 0, game.world.cenotes.length - 1);
  const c = game.world.cenotes[idx] || game.world.cenotes[0], sh = shores[c.id] || shores[0];
  if (!sh) {
    camera.position.set(c.x + Math.cos(t * 0.03) * c.R * 0.35, -4.5, c.z + Math.sin(t * 0.03) * c.R * 0.35);
    camera.rotation.set(0.12 + Math.sin(t * 0.05) * 0.1, t * 0.03 + 2, 0);
    return;
  }
  // 浮在水面上方，从对岸隔着整个井看向当前选中天坑的起点平台
  const a = Math.sin(t * 0.035) * 0.55, r = 8.5;
  const ca = Math.cos(a), sa = Math.sin(a);
  const ox = -(sh.u.x * ca - sh.u.z * sa), oz = -(sh.u.z * ca + sh.u.x * sa);   // 从平台指向井中心，左右摆动
  camera.position.set(sh.stand.x + ox * r, 1.3 + Math.sin(t * 0.4) * 0.04, sh.stand.z + oz * r);
  const tx = sh.stand.x - camera.position.x, tz = sh.stand.z - camera.position.z;
  camera.rotation.set(0.12 + Math.sin(t * 0.05) * 0.05, Math.atan2(-tx, -tz) + Math.sin(t * 0.06) * 0.22, 0);
}
function discoveredCenotes() {
  const w = game.world;
  if (!w) return [];
  const list = w.cenotes.filter(c => game.discovered.has(c.id));
  return list.length ? list : [w.cenotes[0]];
}
function cenoteOptionLabel(c) {
  return SEA ? c.name : `${c.name}（井底 -${Math.round(-c.bottom)}m）`;
}
let guideOnEntry = false, observationEntry = false, observationCenote = 0;
function entryCenoteId() { return observationEntry ? observationCenote : game.lastCenote; }
function selectEntryCenote(id) {
  if (observationEntry) observationCenote = id;
  else game.lastCenote = id;
}
function launchSelectedDive() {
  const observing = observationEntry, id = entryCenoteId();
  closeDiveEntry(); goFullscreen(); audio.init();
  if (observing) startObservation(id);
  else Dock.enter(id, guideOnEntry);
}
function renderEntryModal() {
  if (SEA) { SEA.renderEntry($('entryCard'), observationEntry); return; }
  const w = game.world, card = $('entryCard');
  const listScroll = card?.querySelector('.entryList')?.scrollTop || 0;
  if (!w || !card) return;
  const list = observationEntry ? w.cenotes : discoveredCenotes();
  if (!list.some(c => c.id === entryCenoteId())) selectEntryCenote(list[0].id);
  const cur = w.cenotes[entryCenoteId()] || list[0];
  const remain = w.cenotes.length - list.length;
  const itemsHtml = list.map(c => {
    const active = c.id === cur.id;
    const dist0 = Math.round(Math.hypot(c.x - w.cenotes[0].x, c.z - w.cenotes[0].z));
    const meta = `井径 ${Math.round(c.R * 2)} m · 井底 -${Math.round(-c.bottom)} m` + (c.id ? ` · 距始源 ${dist0} m` : ' · 初始入口');
    return `<button type="button" class="entryItem${active ? ' active' : ''}" data-cen="${c.id}">
      <div><span class="eName">${c.name}</span><span class="eMeta">${meta}</span></div>
      <span class="eTag">${active ? (observationEntry ? '当前起点' : '当前起跳点') : '选择'}</span>
    </button>`;
  }).join('');
  const lockedHtml = remain > 0
    ? `<div class="entryLocked">其余 <b>${remain}</b> 处天坑尚未发现 —— 潜入洞穴水网探索并找到新出口后自动解锁。</div>`
    : '';
  const title = observationEntry ? '选择观察起点' : '选择起跳天坑';
  const subtitle = observationEntry ? '无限气体 · 穿墙与全局照明可开关 · 查看完整洞穴地图'
    : `难度：${DIFF().name} · 已发现 ${list.length} / ${w.cenotes.length} 处天坑入口 · 点击预览对应天坑实景`;
  card.innerHTML = `<div class="boardSheet"><div class="stationCode">CENOTE  /  ${observationEntry ? "OBSERVE" : "ENTRY"}</div><h2>${title}</h2>
    <div class="entrySub">${subtitle}</div>
    <div class="entryList">${itemsHtml}${lockedHtml}</div>
    <svg class="shaft" viewBox="0 0 360 140" aria-hidden="true">
      <g fill="none" stroke="currentColor"><path d="M9 32L41 28 68 34 110 29 116 50 102 72 119 94 145 107 192 113 228 103 255 88 248 57 254 33 278 31 306 35 349 30" fill="#12646321"/>
      <path d="M17 40l38 1 15 5 32-7 4 12-15 22 21 27 25 14 46 9M343 41l-33 3-31-5-16 3-7 16 8 35-31 19-24 6" opacity=".5"/>
      <path stroke-dasharray="5 4" d="M9 32H348M181 110H317"/>
      <path d="M116 19V8m135 11V8M116 14H145m71 0h35M306 37v68m-4-64 4-5 4 5m-8 59 4 5 4-5"/>
      <ellipse cx="181" cy="32" rx="72" ry="8" fill="#16656240"/></g>
      <g font-size="15" style="font-family:var(--f-num)" text-anchor="middle" fill="currentColor">
      <text x="181" y="18">Ø ${Math.round(cur.R*2)} m</text><text x="331" y="75">${Math.round(cur.bottom)} m</text>
      </g></svg>
    ${observationEntry || wristMode() ? '' : `<label class="entryGuide"><input id="entryGuide" type="checkbox"${guideOnEntry ? ' checked' : ''}>本次下潜显示新手引导</label>`}
    <div class="btnRow">
      <button id="btnLaunchDive" class="primary">${observationEntry ? '开始观察' : '前往岸上'} · ${cur.name}</button>
      <button id="btnEntryBack">返回主菜单</button>
    </div></div>`;
  card.querySelector('.entryList').scrollTop = listScroll;
  for (const b of card.querySelectorAll('[data-cen]')) {
    b.onclick = () => {
      const id = parseInt(b.dataset.cen, 10);
      if (id === entryCenoteId()) return;
      selectEntryCenote(id);
      cullTimer = 0;
      placeMenuCamera(game.t);
      renderEntryModal();
      if (audio.ok) audio.click(0.06);
    };
    b.ondblclick = () => {
      selectEntryCenote(parseInt(b.dataset.cen, 10));
      launchSelectedDive();
    };
  }
  if ($('entryGuide')) $('entryGuide').onchange = (e) => { guideOnEntry = e.target.checked; };
  $('btnLaunchDive').onclick = launchSelectedDive;
  $('btnEntryBack').onclick = showMenu;
}
function openDiveEntry(observing = false) {
  if (observing && !canObserve()) return;
  observationEntry = observing;
  observationCenote = game.lastCenote;
  guideOnEntry = !DiveGuide.seen;
  $('menu').classList.add('hidden');
  $('entryModal').classList.remove('hidden');
  cullTimer = 0;
  placeMenuCamera(game.t);
  renderEntryModal();
}
function closeDiveEntry() {
  observationEntry = false;
  const modal = $('entryModal');
  // 焦点留在已隐藏的「开始下潜」上时，紧接着按空格（跳过过场 / 上浮）松开会再点一次它，把人送回栈桥。
  if (modal.contains(document.activeElement)) document.activeElement.blur();
  modal.classList.add('hidden');
}
function fmtSaveTime(ts) {
  if (!ts) return '刚创建';
  const d = new Date(ts), pad = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
// back：从选图页过来时，关闭后回到选图页，换好存档刷新页面后也回到那里
function openSlotsPanel(back = null) {
  let selected = game.slot, preview = null;
  const reload = () => { if (back) RegionBoard.back(); reloadForSlots(); };
  const problem = text => {
    render();
    const note = $('panelCard').querySelector('.leafNote');
    note.classList.add('bad'); note.textContent = text;
  };
  const failed = () => problem(bi('未能写入，请检查浏览器存储空间', 'Could not save. Check browser storage.'));
  const render = () => {
    const slots = loadAllSlots();
    const regions = matchingRegions(slots), region = regions[selected];
    // 只翻看这一页的统计，不能切换正在玩的地图或改变导出范围。
    const sea = !!region && (preview ? preview === 'sea' : !!game.sea || (!slots[selected].dives && region.dives>0));
    openPanel(logbookHTML(slots, selected, regions, sea), back, 'archive');
    const root = $('panelCard');
    for (const b of root.querySelectorAll('[data-record-map]')) b.onclick = () => {
      if (b.getAttribute('aria-pressed') === 'true') return;
      const keyboard = b.matches(':focus-visible');
      preview = b.dataset.recordMap;
      render();
      if (keyboard) root.querySelector('[data-record-map][aria-pressed=true]').focus();
      audio.gear('page');
    };
    function commit(idx, next, active = null) {
      const latest = loadAllSlots();
      if (slotRevision(latest[idx]) !== slotRevision(slots[idx]) || slotRevision(regionProgress(idx)) !== slotRevision(region)) {
        problem(bi('存档已变化，请重新确认', 'Save changed. Please confirm again.'));
        return false;
      }
      latest[idx] = next;
      if (active === -1) { // 删除当前档后，优先打开剩余的存档。
        active = latest.findIndex(Boolean);
        if (active < 0) { active = 0; latest[0] = {seed: genUniqueSeed(latest), updatedAt: Date.now()}; }
      }
      try { replaceSlot(latest, idx, null, active); return true; }
      catch { failed(); return false; }
    }
    for (const b of root.querySelectorAll('[data-leaf]')) {
      b.onclick = () => {
        if (+b.dataset.leaf === selected) return;
        const keyboard = b.matches(':focus-visible');
        selected = +b.dataset.leaf;
        render();
        if (keyboard) root.querySelector(`[data-leaf="${selected}"]`).focus();
        audio.gear('page');
      };
    }
    for (const b of root.querySelectorAll('[data-slot-new]')) {
      b.onclick = () => {
        const idx = parseInt(b.dataset.slotNew, 10);
        openDifficultyPanel(async (diff) => {
          if (writeSave() === false && !await confirmUnsavedReload()) return render();
          if (!commit(idx, { seed: genUniqueSeed(loadAllSlots()), updatedAt: Date.now(), difficulty: diff }, idx)) return;
          SETTINGS.buoyancy = DIFFICULTIES[diff].buoy; saveSettings();
          reload();
        }, { cur: 'normal', title: '新存档 · 选择难度', back: render });
      };
    }
    for (const b of root.querySelectorAll('[data-slot-load]')) {
      b.onclick = async () => {
        const idx = parseInt(b.dataset.slotLoad, 10);
        if (writeSave() === false && !await confirmUnsavedReload()) return;
        if (slotRevision(loadAllSlots()[idx]) !== slotRevision(slots[idx])) return problem(bi('存档已变化，请重新确认','Save changed. Please confirm again.'));
        try { localStorage.setItem(ACTIVE_SLOT_KEY, String(idx)); } catch { return failed(); }
        reload();
      };
    }
    for (const b of root.querySelectorAll('[data-slot-reset]')) {
      b.onclick = async () => {
        const idx = parseInt(b.dataset.slotReset, 10);
        if (!await stationConfirm(`重随新图 · 存档位 ${idx+1}`,'选择新难度后会生成一座随机洞穴，原来的探索进度、遗体和装备记录将被清空。' + (regionProgress(idx) ? '\n' + bi('这个存档位在帕劳的进度也会一起清空。', 'Progress in Palau for this slot will be erased too.') : ''),'选择难度')) return;
        // 重随新图等于从头建档：可以重新选难度（默认选中原来的）
        const old = loadAllSlots()[idx];
        openDifficultyPanel((diff) => {
          if (!commit(idx, { seed: genUniqueSeed(loadAllSlots()), updatedAt: Date.now(), difficulty: diff }, idx === game.slot ? idx : null)) return;
          if (idx === game.slot) {
            SETTINGS.buoyancy = DIFFICULTIES[diff].buoy; saveSettings();
            reload();
          } else {
            render();
          }
        }, { cur: (old && DIFFICULTIES[old.difficulty]) ? old.difficulty : 'normal', title: `重随新图 · 存档位 ${idx + 1}`, back: render });
      };
    }
    const file = async (work, done) => {
      const note = root.querySelector('.leafNote');
      note.textContent = ''; note.classList.remove('bad');
      try { if (await work) done(); }
      catch (e) { note.textContent = e.message; note.classList.add('bad'); }
    };
    const tell = text => { root.querySelector('.leafNote').textContent = text; };
    const backup = root.querySelector('[data-slot-backup]');
    if (backup) backup.onclick = () => file(SaveFile.backup(selected), () => tell(bi('已导出原文件','Original exported')));
    for (const b of root.querySelectorAll('[data-slot-out]'))
      b.onclick = () => file(SaveFile.save(+b.dataset.slotOut), () => {
        render();
        tell(region ? bi('已导出，含洞穴和帕劳', 'Exported both maps') : '已导出，含地图、装备、日志和生涯');
      });
    for (const b of root.querySelectorAll('[data-slot-in]'))
      b.onclick = () => file(SaveFile.load(+b.dataset.slotIn), () => { render(); tell('已导入，点“切换载入”进入'); });
    for (const b of root.querySelectorAll('[data-slot-del]')) {
      b.onclick = async () => {
        const idx = parseInt(b.dataset.slotDel, 10);
        if (!await stationConfirm(`删除存档位 ${idx+1}？`,'这个存档中的潜水记录和地图将被永久删除，无法撤销。' + (regionProgress(idx) ? '\n' + bi('其中包括在帕劳的进度。', 'This includes progress in Palau.') : ''),'确认删除')) return;
        if (!commit(idx, null, idx === game.slot ? -1 : null)) return;
        if (idx === game.slot) reload(); else render();
      };
    }
  };
  render();
}
// ---------- 难度 ----------
// 难度在建档时选定，之后不能更改（重随新图等于从头建档，可以重选）
const DIFF_ICON = {
  nav: '<path d="M12 3.5 19 20l-7-3.6L5 20z"/>',
  map: '<path d="M3.5 6.5 9 4.5l6 2 5.5-2v13l-5.5 2-6-2-5.5 2z"/><path d="M9 4.5v13M15 6.5v13"/>',
  line: '<path d="M2.5 15.5 21.5 8.5"/><path d="M14.8 11 11.4 14.6 9.8 10.4z" fill="currentColor"/>',
  ff: '<path d="M4 6.5v11l7-5.5zM12.5 6.5v11l7-5.5z"/>',
  tip: '<path d="M9.2 17.5h5.6M10.2 20.5h3.6"/><path d="M12 3.5a5.5 5.5 0 0 0-3.3 9.9c.7.6 1.1 1.3 1.1 2.1h4.4c0-.8.4-1.5 1.1-2.1A5.5 5.5 0 0 0 12 3.5z"/>',
  buoy: '<circle cx="9" cy="15" r="4.5"/><circle cx="16.5" cy="7.5" r="2.6"/><circle cx="18.6" cy="14.6" r="1.4"/>',
  casual: '<circle cx="12" cy="12" r="9.5"/><path d="M12 6.2 15.6 16.2 12 14.3 8.4 16.2z" fill="currentColor"/>',
  normal: '<path d="M3.5 6.5 9 4.5l6 2 5.5-2v13l-5.5 2-6-2-5.5 2z"/><path d="M9 4.5v13M15 6.5v13"/><circle cx="12" cy="11" r="1.6" fill="currentColor"/>',
  real: '<path d="M1.5 16.5 22.5 7.5"/><path d="M15.3 10.6 10.9 15.1 8.9 9.9z" fill="currentColor"/><path d="M4 20.5h16" opacity=".45"/>',
};
const diffSvg = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${DIFF_ICON[k]}</svg>`;
const DIFF_LOOK = { casual: { acc: '#7fe3c4', tag: '导航带路，轻松探索' }, normal: { acc: '#f4cf7a', tag: '看图认路，自己判断' }, real: { acc: '#ff8f6e', tag: '安全出水或抵达另一座天坑才存图' } };
function difficultyHTML(cur, title) {
  const MK_ON = '<svg class="mk" viewBox="0 0 24 24"><path d="M5 12.5l4.2 4L19 7"/></svg>';
  const MK_OFF = '<svg class="mk" viewBox="0 0 24 24"><path d="M7.5 7.5l9 9M16.5 7.5l-9 9"/></svg>';
  // [图标, 名称, 状态]：true 有 / false 没有 / 字符串 = 有限制
  const feats = D => [
    ['map', '水下地图', D.map], ['nav', '导航箭头', D.nav], ['line', '绳上出口方向', D.lineHint === 'always' ? true : '摸箭头'],
    ['ff',D.id==='casual'?'免减压停留':'减压快进',true], ['tip','提示建议',D.advice], ['buoy','简化浮力',D.lockBuoy ? false : D.buoy==='easy' ? true : '可选'],
    ['line','姿态回正',D.id==='casual'?'自动':D.id==='normal'?'可选':false],
  ];
  const cards = Object.values(DIFFICULTIES).map(D => {
    const L = DIFF_LOOK[D.id] || DIFF_LOOK.normal;
    const rows = feats(D).map(([ic, name, v]) =>
      `<li class="${v === true ? 'on' : v ? 'part' : 'off'}">${diffSvg(ic, 'fi')}<span>${name}</span>${v === true ? MK_ON : v ? `<em>${v}</em>` : MK_OFF}</li>`).join('');
    return `<button type="button" class="diffCard${D.id === cur ? ' active' : ''}" data-diff="${D.id}" style="--acc:${L.acc}" aria-pressed="${D.id === cur}">
      <span class="diffBadge">${diffSvg(D.id)}</span>
      <b>${D.name}</b><small>${L.tag}</small>
      <ul class="diffFeat">${rows}</ul>
    </button>`;
  }).join('');
  return `<div class="diffPick"><h2>${title}</h2>
    <p class="diffLead">洞穴、物理与耗气三档完全相同 · <b>选定后这个存档不能再改</b></p>
    <div class="diffList">${cards}</div>
    <div class="diffActs"><button class="sm" id="setClose">返回</button><button class="primary" id="diffGo"></button></div></div>`;
}
function openDifficultyPanel(onPick, opts = {}) {
  let pick = DIFFICULTIES[opts.cur] ? opts.cur : 'normal';
  openPanel(difficultyHTML(pick, opts.title || '选择难度'), opts.back, 'tags');
  const root = $('panelCard'), go = $('diffGo');
  const sync = () => {
    for (const b of root.querySelectorAll('[data-diff]')) { const on = b.dataset.diff === pick; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); }
    go.textContent = `以「${DIFFICULTIES[pick].name}」开始`;
    go.style.setProperty('--acc', (DIFF_LOOK[pick] || DIFF_LOOK.normal).acc);
  };
  for (const b of root.querySelectorAll('[data-diff]')) {
    b.onclick = () => { pick = b.dataset.diff; audio.click(0.1); sync(); };
    b.ondblclick = () => go.click();
  }
  go.onclick = () => { $('panel').classList.add('hidden'); onPick(pick); };
  sync();
}
function setDifficulty(id, force = false) {
  if (!DIFFICULTIES[id]) return false;
  if (game.diffChosen && id !== game.difficulty && !force) return false;   // 存档一旦定了难度就不能再改
  // 选定时浮力设为该档的默认（休闲：简化；正常：写实），之后仍可在设置里改；完全拟真固定写实
  if (id !== game.difficulty || !game.diffChosen) { SETTINGS.buoyancy = DIFFICULTIES[id].buoy; saveSettings(); }
  game.difficulty = id; game.diffChosen = true;
  if (!DIFF().nav) Nav.clear();
  writeSave();
  return true;
}

function titlePage(page, focus=false) {
  const menu=$('menu'), survey=page==='survey', resizing=survey!==menu.classList.contains('survey');
  menu.classList.toggle('survey',survey);
  $('surveyBack').classList.toggle('hidden',!survey);
  for(const nav of menu.querySelectorAll('.mbtns')) nav.classList.toggle('hidden',nav.id!==page);
  $('menuShout').classList.toggle('hidden',page!=='optionsNav');
  if (resizing) HoloMap.resize();
  menu.scrollTop=0;
  if(focus) (survey?$('surveyBack'):$(page).querySelector('button')).focus({preventScroll:true});
}
$('btnArchive').onclick=()=>titlePage('archiveNav',true);
$('btnOptions').onclick=()=>titlePage('optionsNav',true);
$('btnSurvey').onclick=$('surveyExpand').onclick=()=>titlePage('survey',true);
for(const b of document.querySelectorAll('#menu [data-home],#surveyBack')) b.onclick=()=>titlePage('homeNav',true);

function showMenu() {
  if (game.coop?.started) { CoopUI.confirmLeave(); return; }
  CareerDive.cancel();
  game.state = 'menu';
  resetFrameTiming();
  syncIdleMusic();
  requestGameFrame();
  toggleMap(false); togglePack(false); closeDiveEntry(); closeCorpseModal(); closeStagePicker();
  updateClickHint();
  $('menu').classList.remove('hidden');
  const list = discoveredCenotes();
  if (!list.some(c => c.id === game.lastCenote)) game.lastCenote = list[0].id;
  titlePage('homeNav');
  HoloMap.show(game,$('menu'));
  $('titleSite').textContent=game.world.cenotes[game.lastCenote].name;
  $('btnSurvey').textContent='存档 0'+(game.slot+1)+' · 测绘 '+(game.explore.frac*100).toFixed(1)+'%';
  cullTimer = 0;
  placeMenuCamera(game.t);
  $('startLabel').textContent = game.hasSave ? '继续探索' : '开始探索';
  SchoolBoard.label();
  DiveProfile.render();
  Census.refresh();
  $('slotLabel').textContent = `当前　0${game.slot + 1} / 0${MAX_SLOTS}`;
}
I18N.onChange(() => { if (game.world) SchoolBoard.label(); });   // 这处副标题自带双语，切换语言时重写
function renderLogStats() {
  const w = game.world;
  const named = w.nodes.filter(n => n.name).length;
  // 潜水日志：上一行是这片洞穴，下一行是你的进度
  const cell = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  $('menuStats').innerHTML = '<dl class="logrow">' +
    cell('存档 / 难度', `档${game.slot + 1} · ${game.diffChosen ? DIFF().name : '待选'}`) + cell(SEA ? '潜点' : '天坑', w.cenotes.length) + cell('洞厅与节点', w.nodes.length) +
    cell('水道', (w.tunnels.reduce((s, t) => s + t.len, 0) / 1000).toFixed(1) + ' km') +
    cell('已发现地点', [...game.discovered].filter(i => w.nodes[i] && w.nodes[i].name).length + '/' + named) +
    cell('已探索', (game.explore.frac * 100).toFixed(1) + '%') + cell('下潜', game.dives + ' 次') +
    cell('最大深度', game.maxDepthEver ? game.maxDepthEver.toFixed(1) + ' m' : '—') + '</dl>';
}
$('btnContinue').onclick = () => RegionBoard.open();
// 选好地图以后：新档先定难度，第一次下水前整理装备，再选入水点
function startExpedition(back) {
  const next = () => game.dives === 0 ? openPackPanel({firstDive: true}) : openDiveEntry();
  if (!game.diffChosen) {
    openDifficultyPanel((id) => { setDifficulty(id); showMenu(); next(); }, { cur: game.difficulty, title: '选择难度', back });
    return;
  }
  next();
}
$('btnObserve').onclick = () => openDiveEntry(true);
$('btnSlots').onclick = () => openSlotsPanel();
$('btnAchievements').onclick = () => SEA ? SEA.openMedals() : openAchievements();
$('btnAtlas').onclick = () => SEA ? SEA.openAtlas() : openAtlas();
$('btnPAtlas').onclick = () => SEA ? SEA.openAtlas(true) : openAtlas(true);
$('btnSettings').onclick = () => openPanel(settingsHTML(), null, 'console');
// 背包与装备。firstDive：新档第一次下水前的准备步骤 —— 选好装备后直接去选入水点
function openPackPanel({firstDive = false, onDockClose = null} = {}) {
  const head = firstDive
    ? `<div class="packMenuTitle kitStep"><div class="kitStepTxt"><h2>背包与装备</h2>
        <p>已装好一套基础装备。拖入补给或用 ＋ / − 调整数量。</p></div>
        <div class="kitStepActs"><button class="sm" id="setClose">返回</button><button class="primary" id="btnKitGo">选择入水点 →</button></div></div>`
    : `<div class="packMenuTitle"><h2>${onDockClose ? '装备台 · 本次携带' : '背包与装备'}</h2><div id="tankKits" class="tankKits"></div>
        <button class="sm" id="setClose">${onDockClose ? '完成整备' : '返回'}</button></div>`;
  openPanel(`<div class="kitTray">${head}<div id="packBox"></div></div>`, () => { audio.gear('close',.8); onDockClose?.(); }, 'trunk');
  audio.gear('open');
  renderPack($('packBox'));
  $('panelCard').scrollTop = 0;
  if (firstDive) $('btnKitGo').onclick = () => { $('panel').classList.add('hidden'); openDiveEntry(); };
}
$('btnPack').onclick = () => openPackPanel();
$('btnHelp').onclick = () => openPanel(helpHTML(), null, 'manual');
$('btnCredits').onclick = () => openPanel(creditsHTML(), null, 'audio');
$('btnResume').onclick = () => { goFullscreen(); resume(); };
// 暂停菜单里打开设置/说明：先收起暂停卡片，关闭后再回到暂停菜单（避免两层叠在一起）
function openFromPause(html, prop) {
  $('pause').classList.add('hidden');
  openPanel(html, () => { if (game.paused) $('pause').classList.remove('hidden'); }, prop);
}
$('btnPSettings').onclick = () => openFromPause(settingsHTML(), 'console');
$('btnPHelp').onclick = () => openFromPause(helpHTML('ops'), 'manual');
$('btnPGauges').onclick = () => { goFullscreen(); resume(); DiveGuide.openReadouts(); };
$('btnFull').onclick = $('btnPFull').onclick = () => toggleFullscreen();
$('tFull').addEventListener('click', (e) => { e.stopPropagation(); enterFullscreen(); });
$('btnAbort').onclick = () => {
  if (game.coop) { CoopUI.confirmLeave(); return; }
  if (game.observer) { endObservation(); return; }
  $('abortNote').textContent=game.school ? bi('这次练习会结束，已完成的课程和考核保留。','This session will end. Finished lessons and passed items are kept.') : game.diver.pos.y < -1.2 ?
    '会在此处留下遗体和未用完的装备。放弃后将返回主菜单。' : '本次潜水会结束并返回主菜单。';
  if (game.pendingSurvey) $('abortNote').textContent+=' 尚未带回的测绘会作废。';
  abortPrompt(true);
};
function abortPrompt(open) {
  $('abortCheck').classList.toggle('hidden',!open);
  $('pause').classList.toggle('confirming',open);
  (open?$('abortCancel'):$('btnResume')).focus({preventScroll:true});
}
$('abortCancel').onclick=()=>abortPrompt(false);
$('abortYes').onclick=()=>{
  abortPrompt(false);
  $('pause').classList.add('hidden');
  if (game.school) { game.school.abort(); return; }
  game.paused = false; audio.setPaused(false);
  // 若已潜入水下，放弃本次潜水同样会在原地留下遗体与未用完的装备（地图不标出）
  if (game.diver.pos.y < -1.2) leaveCorpse('abort');
  // 放弃潜水恢复入水前的氮、氦组织分压和 CNS。
  const pre = game.preDiveBody;
  if (pre) { game.diver.T.set(pre.T); game.diver.cns = pre.cns; }
  Dock.record('abort');
  endDive();
  game.hasSave = true;
  showMenu();
};

// ---------- 下潜 ----------
function prepareDiveView() {
  game.atlas.reset();
  resetDpvPose();
  SwimStroke.reset();
  Wrist.reset();
  game.paused = false; audio.setPaused(false);
  game.hud = true; game.keys = {}; game.dmg = 0; game.timeWarp = false; decoFF.on = false; decoCard.stop = 0; decoCard.key = ''; $('decoCard').className = 'hidden';
  decoFF.notice = touch.turn = 0;
  touch.twist = null; game.diver.ffStatus = '';
  Nav.resetSession(); lineFeel.t = 0;
  $('toasts').replaceChildren();
  $('achievementNotices').replaceChildren();
  for (const id of ['prompt','warn','lineDir']) UI.setText(id, '');
  silt.p.length = 0; silt.vis = 0; bubbles.b.length = 0;
  Object.assign(sqState, { k: 0, stuck: 0, back: 0, calmT: 0, cd: 0, boostWarn: false });
  cullTimer = 0; hudTimer = 0;
  for (const id of ['menu', 'surface', 'death', 'pause', 'panel']) $(id).classList.add('hidden');
  closeDiveEntry(); toggleMap(false); togglePack(false); closeCorpseModal(); closeStagePicker();
  updateClickHint();
  resetFrameTiming();
  syncIdleMusic();
  requestGameFrame();
}

function startDive(cenId, guide) {
  if (game.state !== 'shore' || Dock.target() !== 'jump' || Dock.busy) return;
  if (game.coop?.pending) return UI.toast('正在同步装备，请稍后再下潜','warn');
  const d = game.diver, w = game.world;
  const c = w.cenotes[cenId] || w.cenotes[0];
  game.lastCenote = c.id;
  game.discovered.add(c.id);
  d.resetDive(false, game.loadout, game.loadoutGrid);
  game.preDiveBody = { T: Float64Array.from(d.T), cns: d.cns };
  const sh = shores[c.id];
  d.vel.set(0, 0, 0); d.roll = 0;
  game.state = 'entering'; game.dives++; exposure = 0.85;
  if (wristMode() || game.school || SEA) DiveGuide.clear();
  else DiveGuide.prepare(guide);
  DiveLog.reset();
  beepT = 0;
  game.warnState = { turn: false, low: false, halo: false, narc: false, po2: false };
  game.diveDisc = 0; game.lastSurveyExit=null;
  cine = { kind: 'in', t: 0, cen: c, sh, light: false, splashed: false, drop: 0,
    p0: d.pos.clone(), yaw0: d.yaw, pitch0: d.pitch };
  if (SEA) SEA.sail(cine);      // 自选了入水点就坐小艇过去
  prepareDiveView(); showSkip(true);
  audio.init();
  if (audio.musicSys) { audio.musicSys.revive(); audio.musicSys.start(); }
  // 片头字幕：天坑名 + 第几次下潜
  const ct = $('cineTitle');
  clearTimeout(ct._t1); clearTimeout(ct._t2);
  ct.style.transition = 'none'; ct.style.opacity = 0;
  lockPointer();
  if (wristMode() || game.school) return;
  const lo = game.loadout;
  const kit = [lo.ccr?'CCR · '+CCR.presets[d.loop.gas].label:'主背瓶 ' + START_BAR + ' bar', ...Object.keys(TANK_ITEM_GAS).filter(k => lo[k]).map(k => PACK_ITEMS[k].name + (k === 'stageMix' ? '（' + (lo.mixes || []).map(id => GASES[id]?.mix).join('、') + '）' : '') + ' ×' + lo[k]), ...(lo.dpv ? ['水下推进器'] : []), '线 ' + lo.reel * REEL_UNIT + ' m'];
  ct.innerHTML = '<b>' + (cine.sail ? SEA.pinName() : c.name) + '</b><i>第 ' + game.dives + ' 次下潜</i><div class="kit">' + kit.map(t => '<span>' + t + '</span>').join('') + '</div>';
  ct._t1 = setTimeout(() => { ct.style.transition = 'opacity 1.2s'; ct.style.opacity = 1; }, 600);
  ct._t2 = setTimeout(() => { ct.style.opacity = 0; }, 3400);
}
// 完全拟真只积累本人的增量。队友传来的测绘、定时存档及离线结算始终使用已确认的地图。
function fileSurvey(final=false) {
  const pending=game.pendingSurvey;
  if (!pending) return;
  for (const k of pending.explore.cells.keys()) game.explore.addCell(k);
  for (const id of pending.discovered) game.discovered.add(id);
  for (const id of pending.discSq) game.discSq.add(id);
  const segment=game.curTrail.slice(pending.start);
  if (segment.length>1) game.trails.push(segment);
  game.pendingSurvey=final?null:newSurvey();
  game.coop?.survey();
}
function newSurvey() {
  return {explore:new Explore(),discovered:new Set(),discSq:new Set(),start:game.curTrail.length-1};
}
// 入水动画结束：交还控制权
function beginDiving() {
  const d = game.diver;
  const title = $('cineTitle');
  clearTimeout(title._t1); clearTimeout(title._t2);
  title.style.opacity = 0; rollTip.from = game.t + 1.3;      // 片头字幕淡完再提示滚转，两块字不叠在一起
  cine = null; showSkip(false);
  d.dpvHeld = d.hasDpv && d.dpvOn;
  resetDesktopLook();
  d.vel.set(0, -0.25, 0); d.vy = d.yaw; d.vp = d.pitch; d.lastDepth = d.depth;
  game.curTrail = [[d.pos.x, d.pos.y, d.pos.z]];
  game.routePeak = {index:1, x:d.pos.x, y:d.pos.y, z:d.pos.z};
  game.pendingSurvey=game.difficulty==='real'?newSurvey():null;
  if (!game.pendingSurvey) game.trails.push(game.curTrail);
  game.state = 'diving';
  renderShortcuts();
  Attitude.reset(d);
  game.keys = {};
  hudTimer = 0;
  updateClickHint();
  requestGameFrame();
  DiveGuide.begin(game.world.cenotes[game.lastCenote]);
  if (game.school) return;
  Census.dive();
  game.atlas.attempted.clear();
  CareerDive.begin(); writeSave();
}

// 入水后提示怎么滚转（休闲模式保持水平，不提示）。按难度各提示一次：真正滚转约 0.6 s 或显示满 18 s 后记住。
// 2026-12-16 起滚转改到 Q / E，用新的标记，见过旧版岸上提示的玩家也会再看到一次。
const rollTip = { t: 0, rolled: 0, on: false, from: 0 };
function rollTipWanted() {
  const id = DIFF().id;
  return id !== 'casual' && !SETTINGS.rollTipSeen?.[id] && !game.observer && !game.school && game.state === 'diving' && !cine && game.t > rollTip.from
    && !game.paused && !DiveGuide.active && !game.packOpen && !game.mapOpen && !game.corpseOpen && !game.stagePickerOpen
    && $('wristHint').classList.contains('hidden') && !document.body.classList.contains('reading-wrist');
}
function syncRollTip() {
  const on = rollTipWanted();
  if (on === rollTip.on) return;
  rollTip.on = on;
  const el = $('rollTip');
  if (on) {
    const kbd = id => '<kbd>' + K(id) + '</kbd>';
    const real = DIFF().id === 'real';
    el.innerHTML = '<small>水下滚转</small>' + (IS_TOUCH
      ? '两根手指按在右侧，像拧旋钮一样转，可以侧身过窄缝'
      : '按住 ' + kbd('rollL') + ' / ' + kbd('rollR') + ' 向左或向右滚转，<kbd>←</kbd> / <kbd>→</kbd> 也可以，鼠标侧键微调')
      + (IS_TOUCH ? '' : '<br>过窄缝先对准通道，再侧身让气瓶避开岩壁<br>')
      + (IS_TOUCH ? '' : real ? '完全拟真不会自动回正，反向滚转恢复水平'
        : '按住 ' + kbd('level') + ' 回正，设置里可开启自动回正');
  }
  el.classList.toggle('hidden', !on);
}
function updateRollTip(dt, inp) {
  if (rollTipWanted()) {
    rollTip.t += dt;
    if (Math.abs(inp.roll) > .5 || inp.twisting) rollTip.rolled += dt;
    if (rollTip.rolled > .6 || rollTip.t > 18) {
      (SETTINGS.rollTipSeen = SETTINGS.rollTipSeen || {})[DIFF().id] = true;
      saveSettings();
      rollTip.t = rollTip.rolled = 0;
    }
  }
  syncRollTip();
}

// 自由观察使用独立的相机潜水员，退出后恢复存档的原有装备与生理数据。
function startObservation(cenId) {
  if (game.observer || !canObserve()) return;
  game.observer = { diver: game.diver, shore: shores[cenId] || shores[0], pins: [], pinId: 0 };
  game.diver = new Diver();
  game.state = 'diving';
  cine = null; showSkip(false);
  DiveGuide.clear();
  resetObservationPosition();
  prepareDiveView();
  UI.setText('warn', '');
  UI.setText('prompt', '');
  UI.setText('lineDir', '');
  $('warn').classList.remove('blink');
  $('toasts').replaceChildren();
  if (IS_TOUCH) { tbSet('tAct', '回起点', ''); tbSet('tBoost', '加速', ''); }
  audio.init();
  if (audio.musicSys) { audio.musicSys.revive(); audio.musicSys.startFree(); }
  lockPointer();
}

function resetObservationPosition() {
  const d = game.diver, sh = game.observer.shore;
  d.pos.copy(sh.drop); d.pos.y = -1.65;
  d.vel.set(0, 0, 0);
  d.yaw = d.vy = sh.yaw; d.pitch = d.vp = -0.12;
  game.observer.pending = !SETTINGS.observeNoclip && WF.field(d.pos.x, d.pos.y, d.pos.z) < PLAYER_R;
  cullTimer = 0; hudTimer = 0;
  resetDesktopLook();
}

// 自由观察：穿墙（无碰撞）开关。关闭穿墙时若正在岩层里，先保持穿墙，游出岩层后碰撞才生效
function toggleObserverNoclip() {
  SETTINGS.observeNoclip = !SETTINGS.observeNoclip; saveSettings();
  const p = game.diver.pos;
  game.observer.pending = !SETTINGS.observeNoclip && WF.field(p.x, p.y, p.z) < PLAYER_R;
  UI.toast(SETTINGS.observeNoclip ? '穿墙：开 —— 可以穿过岩层' : game.observer.pending ? '碰撞：开 —— 离开岩层后生效' : '碰撞：开 —— 会被岩壁挡住', '', 2600);
  hudTimer = 0;
}
// 自由观察：全局照明开关（整个洞穴均匀照亮，便于看清结构；只影响观察模式）
function toggleObserverFlood() {
  SETTINGS.observeFlood = !SETTINGS.observeFlood; saveSettings();
  UI.toast(SETTINGS.observeFlood ? '全局照明：开 —— 整个洞穴被均匀照亮' : '全局照明：关 —— 回到手电与天光', '', 2600);
  hudTimer = 0;
}

function endObservation() {
  game.state = 'menu'; game.paused = false; game.keys = {};
  game.diver = game.observer.diver;
  game.observer = null;
  Nav.clear();
  $('pause').classList.add('hidden');
  audio.setPaused(false);
  stopDiveAudio();
  if (document.pointerLockElement) document.exitPointerLock();
  showMenu();
}

function showSkip(on) {
  $('skipHint').textContent = IS_TOUCH ? '轻触屏幕跳过' : '空格 / 单击 跳过';
  $('skipHint').classList.toggle('hidden', !on || wristMode());
}
function lockPointer() {
  if (!DEBUG && !IS_TOUCH && !game.stagePickerOpen && document.pointerLockElement !== canvas && canvas.requestPointerLock) {
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  }
}
function canDesktopLook() {
  return !IS_TOUCH && !document.hidden && (game.state === 'diving' || Dock.walking()) && !game.paused &&
    !game.packOpen && !game.mapOpen && !game.corpseOpen && !game.stagePickerOpen && !CoopTrade.active && !CoopChat.typing;
}
function updateClickHint() {
  syncDiveUI();
  DiveGuide.sync();
  const active = canDesktopLook();
  if (!active) resetDesktopLook();
  const show = active && game.state === 'diving' && !wristMode() && document.pointerLockElement !== canvas && !DEBUG;
  $('clickHint').classList.toggle('hidden', !show);
}
function resume() {
  if (needsLandscape()) return;
  $('pause').classList.add('hidden'); $('panel').classList.add('hidden');
  game.paused = false; audio.setPaused(false); lockPointer(); updateClickHint();
  resetFrameTiming();
  syncIdleMusic();
  requestGameFrame();
}
function pause() {
  if (game.paused || (game.state !== 'diving' && !(game.coop && Dock.walking()))) return;
  if (game.coop) { game.keys = {}; Keys.clear(); Coop.release(); if (IS_TOUCH) resetTouch(); }
  if (decoFF.on) stopDecoSkip(game.diver,'已暂停');
  togglePack(false); toggleMap(false); closeCorpseModal();
  game.atlas.reset();
  game.paused = true; closeStagePicker(); audio.setPaused(true); updateClickHint();
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  Nav.hideMark();
  const obs=!!game.observer, team=game.coop;
  $('pauseHeading').textContent=team?'个人菜单':obs?'观察已暂停':'潜水已暂停';
  $('pauseMode').textContent=team?(team.detached?'已离线 · 独自返程':'队友仍在行动') :
    obs?'自由观察':game.world.cenotes[game.lastCenote].name+'　/　单人';
  const screen=$('pauseReadings');
  screen.classList.toggle('hidden',!!team||obs);
  if (!team && !obs) {
    const {computer:c,pressure:p}=readDiveInstruments(game.diver);
    const metric=(label,val,unit)=>'<div><small>'+label+'</small><b>'+val+'</b> '+unit+'</div>';
    screen.innerHTML=metric('当前深度',c.depth.toFixed(1),'m')+
      metric(p.loop?'氧气余压':p.name+'余压',Math.round(p.bar),'bar')+
      metric('已潜时长',Math.floor(c.diveTime/60),'min');
  }
  $('pause').classList.remove('hidden');
  if (team) CoopUI.roster($('pause').querySelector('.pauseCard'));
  abortPrompt(false);
  $('pause').querySelector('.pauseCard').scrollTop=0;
  stopGameFrames();
  syncIdleMusic();
}
document.addEventListener('pointerlockchange', () => {
  resetDesktopLook(45);
  if (document.pointerLockElement !== canvas && canDesktopLook() && !DEBUG) pause();
  // 锁定要等浏览器批准。批准前已经打开电脑、聊天或暂停菜单时立刻放开，免得鼠标点不到界面。
  if (document.pointerLockElement === canvas && (game.paused || CoopChat.typing || (game.state === 'shore' && Dock.busy))) document.exitPointerLock();
  updateClickHint();
});
// 第一次单击只锁定视角，背包、教程按钮、过场不触发抬腕。
canvas.addEventListener('contextmenu', e => { if (canDesktopLook()) e.preventDefault(); });
canvas.addEventListener('auxclick', e => { if ((e.button === 1 || e.button === 2) && canDesktopLook()) e.preventDefault(); });
canvas.addEventListener('mousedown', e => {
  if ((e.button === 3 || e.button === 4) && Attitude.active(game.diver) && canDesktopLook()) {
    e.preventDefault(); game.keys['Side' + e.button] = true;
  }
  if (game.state === 'diving' && e.button === 0 && hasWrist() && canDesktopLook() && (DEBUG || document.pointerLockElement === canvas)) game.keys.Wrist = true;
  if (canDesktopLook() && !DiveGuide.readoutsOnly && (e.button === 1 || e.button === 2)) {
    const code = 'Mouse' + e.button;
    if (e.button === 1) e.preventDefault();
    const act = Keys.action({ code, shiftKey: e.shiftKey });
    if (act) {
      e.preventDefault();
      if (DEBUG || document.pointerLockElement === canvas) {
        if (Dock.walking()) {
          Dock.key({ code, shiftKey: e.shiftKey, preventDefault() {} });
          return;
        }
        Keys.press({ code });
        doAction(act);
      }
    }
  }
});
function releaseWrist() { game.keys.Wrist = false; }
function releaseMouseBtns() {
  Keys.release({ code: 'Mouse1' });
  Keys.release({ code: 'Mouse2' });
}
addEventListener('mouseup', e => {
  if (e.button === 0) releaseWrist();
  if (e.button === 1 || e.button === 2) Keys.release({ code: 'Mouse' + e.button });
  if ((e.button === 3 || e.button === 4) && game.keys['Side' + e.button]) {
    e.preventDefault(); game.keys['Side' + e.button] = false;
  }
});
addEventListener('blur', () => { game.keys.Side3 = game.keys.Side4 = false; releaseMouseBtns(); });
addEventListener('blur', releaseWrist);
addEventListener('pointercancel', releaseWrist);
addEventListener('pointercancel', releaseMouseBtns);
document.addEventListener('pointerlockchange', releaseWrist);
document.addEventListener('pointerlockchange', releaseMouseBtns);
document.addEventListener('visibilitychange', releaseWrist);
document.addEventListener('visibilitychange', releaseMouseBtns);
canvas.addEventListener('click', () => { if (canDesktopLook()) lockPointer(); });
addEventListener('pointerdown', (e) => { if (cine && !e.target.closest('button,select,input,#panel')) cineSkip(); });

function endDive() {
  const d = game.diver;
  DiveGuide.clear();
  toggleMap(false); togglePack(false); closeCorpseModal(); closeStagePicker(); updateClickHint();
  if (d.reel.laying) stopReel();
  game.pendingSurvey=null;
  game.totalDist = (game.totalDist || 0) + d.dist;
  game.maxDepthEver = Math.max(game.maxDepthEver || 0, d.maxDepth);
  stopDiveAudio();
  if (document.pointerLockElement) document.exitPointerLock();
  game.coop?.survey();
  writeSave();
}

function stopDiveAudio() {
  if (audio.musicSys) audio.musicSys.stopAll();
  audio.scrape(0); audio.dpv(0); audio.updateWaterFlow(0.05, { level: 0 });
}

// ---------- 出水 ----------
function surfaceOut(cen) {
  if (game.coop?.pending) return UI.toast('正在同步装备，请稍后再出水','warn');
  const d = game.diver;
  const severity = d.ceil * 12 + d.dcs * 0.6;
  let dcsNote = '';
  if (d.ceil > 0.3 || d.dcs > 35) {
    if (severity > 55) { die('dcs_surface'); return; }
    dcsNote = '<p class="dcsNote"><b>减压事故</b>上岸后将先进行加压舱救援，恢复用时 1 个游戏日。</p>';
  }
  if (d.reel.laying) stopReel();
  game.curTrail.push(d.pos.toArray());
  Rescue.deliver();
  game.state = 'exiting';
  game.coop?.release();
  toggleMap(false); togglePack(false);
  DiveGuide.clear();
  updateClickHint(); showSkip(true);
  cine = { kind: 'out', t: 0, ph: 0, pt: 0, cen, sh: shores[cen.id], light: d.light.mode !== 'off', dcsNote, drop: 0,
    p0: d.pos.clone(), yaw0: d.vy, pitch0: d.vp, riseT: clamp((0.12 - d.pos.y) * 0.8, 0.5, 1.2), broke: d.headOut };
}
function surfaceCard(cen, dcsNote) {
  if (game.school) { game.school.surfaced(); return; }
  if (!dcsNote) fileSurvey(true);
  // 复盘单独保留本人最近一次出水路线，避免与队友轨迹、老存档或下一潜混淆。
  if (!dcsNote || game.difficulty!=='real') game.lastRoute={num:game.dives,pts:reviewPoints(game.curTrail,game.routePeak)};
  DiveRecords.end(dcsNote ? 'dcs' : 'surface', cen.name);
  game.state = 'surface';
  $('returnGuide').classList.add('hidden');
  Dock.record(dcsNote ? 'dcs' : 'safe', cen.id);
  game.pendingRest = casualDive() ? '' : dcsNote ? 'rescue' : 'rest';
  game.lastCenote = cen.id;
  CareerDive.surface(cen,!dcsNote);
  endDive();
  showSurfaceReport(cen, dcsNote);
}
function showSurfaceReport(cen, dcsNote) {
  const d = game.diver;
  const used = (d.hasCCR?CCR.pressure:START_BAR) - d.tanks[0].bar;
  const stageTxt = d.tanks.slice(1).map(t => t.name + ' ' + Math.round(Math.max(0, t.bar)) + ' bar').join('<br>');
  const opts = discoveredCenotes().map(c => `<option value="${c.id}" ${c.id === cen.id ? 'selected' : ''}>${cenoteOptionLabel(c)}</option>`).join('');
  const row = (k, v, sub = '') => `<div><dt>${k}</dt><dd>${v}${sub ? `<small>${sub}</small>` : ''}</dd></div>`;
  $('surfaceCard').innerHTML = `<div class="surfWrap">
    <div class="surfLeft">
    <section class="slate">
      <h2>${cen.name}</h2>
      <div class="slateSub">第 ${game.dives} 次下潜，${dcsNote ? '已出水' : '已安全出水'}</div>
      ${dcsNote}
      <dl class="slateLog">
        ${row('潜水时间', Math.floor(d.diveTime / 60) + ' 分钟')}
        ${row('最大深度', d.maxDepth.toFixed(1) + ' m')}
        ${row('游动距离', Math.round(d.dist) + ' m')}
        ${row(d.hasCCR?'CCR 氧气剩余':'主背瓶剩余', Math.round(Math.max(0, d.tanks[0].bar)) + ' bar', '用掉 ' + Math.round(used))}
        ${stageTxt ? row('带回的侧挂瓶', stageTxt) : ''}
        ${game.staged.length ? row('洞里存放的气瓶', game.staged.length + ' 个', '草图上的黄色标记') : ''}
        ${row('本次新发现', game.diveDisc + ' 处')}
        ${row(SEA ? '洞穴探索度' : '总探索度', (game.explore.frac * 100).toFixed(1) + '%')}
        ${SEA ? SEA.surveyRows(row) : ''}
      </dl>
      <p class="slateNote">${clockLabel(game.clockMinutes)} · ${dayPhase(game.clockMinutes)}<br>${casualDive()?'休闲模式无需减压，可直接再潜。':'残余负荷将带入下一潜，'}洞中存瓶仍需亲自取回。</p>
    </section>
    <div class="surfActions">
      <div class="row"><span>下一潜从</span><select id="nextCen">${opts}</select></div>
      <button id="btnRouteReview" class="sm">查看本潜轨迹</button>
      <div class="btnRow"><button id="btnRedive" class="primary">回到岸上</button><button id="btnSurfMenu">保存并返回菜单</button></div>
    </div>
    </div>
  </div>`;
  $('surface').classList.remove('hidden');
  $('surfaceCard').scrollTop = 0;
  $('nextCen').onchange = () => { game.lastCenote = parseInt($('nextCen').value, 10) || 0; };
  $('btnRouteReview').classList.toggle('hidden',game.lastRoute?.num!==game.dives);
  $('btnRouteReview').onclick=showRouteReview;
  $('btnRedive').onclick = () => { goFullscreen(); Dock.enter(game.lastCenote); };
  if (game.coop) {
    $('btnRedive').textContent = '返回岸上 · 继续远征';
    $('btnSurfMenu').textContent = '离开远征';
    $('btnSurfMenu').onclick = CoopUI.confirmLeave;
    CoopUI.roster($('surfaceCard').querySelector('.surfActions'));
    return;
  }
  $('btnSurfMenu').onclick = () => { writeSave(); $('surface').classList.add('hidden'); game.hasSave = true; showMenu(); };
}

// ---------- 入水 / 出水过场 ----------
let shores = [], sky = null, cine = null;
const easeIO = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const lerpAng = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
function wetLens() {
  const w = $('wet'); w.style.transition = 'none'; w.style.opacity = 1;
  requestAnimationFrame(() => requestAnimationFrame(() => { w.style.transition = 'opacity 2.2s ease-in'; w.style.opacity = 0; }));
}
function setCineLight(on) { if (cine.light !== on) { cine.light = on; audio.gear('switch'); } }
function cineUpdate(dt) {
  const c = cine;
  c.t += dt;
  const fade = c.kind === 'in' ? c.sail ? c.sail(dt, c) : cineIn(dt) : c.cen.ride ? c.cen.ride(dt, c) : cineOut(dt);
  const d = game.diver;
  if (cine) {
    d.vy = d.yaw; d.vp = d.pitch; d.vel.set(0, 0, 0);
    // 声音：在水面以上不再发闷
    audio.setEnv(d.pos.y > 0.02 ? { amb: 0, surf: 0, verb: 0.04, lp: 14000, swim: 0 } : { amb: 0.12, surf: 0.6, verb: 0.3, lp: 2800, swim: 0.25 });
    audio.updateWaterFlow(dt, { level: d.pos.y > 0.02 ? 0 : 0.75, yaw: d.vy, depth:d.depth, day: 1 });
  }
  return fade;
}
// 从玩家按 F 时的站位迈向跳台边缘，再沿原过场轨迹入水。
function cineIn(dt) {
  const d = game.diver, c = cine, sh = c.sh, t = c.t;
  const T_WALK = .42, top = sh.edge.y;
  if (t < T_WALK) {
    const k = easeIO(t / T_WALK);
    d.pos.lerpVectors(c.p0, sh.edge, k);
    d.yaw = lerpAng(c.yaw0, sh.yaw, k); d.pitch = lerp(c.pitch0, -.5, k);
  } else if (!c.splashed) {
    const tf = t - T_WALK, k = Math.min(1, tf / 0.75), e = 1 - (1 - k) * (1 - k);
    d.yaw = sh.yaw;
    d.pos.x = lerp(sh.edge.x, sh.drop.x, e); d.pos.z = lerp(sh.edge.z, sh.drop.z, e);
    d.pos.y = top + 0.6 * tf - 4.9 * tf * tf;
    d.pitch = lerp(-0.5, -0.8, easeIO(tf / 0.6));
    if (d.pos.y < 0) splashIn();
  } else {
    const ts = t - c.ts;
    d.pos.y = c.sy - 1.55 * (1 - Math.exp(-3.6 * ts)) + Math.sin(ts * 1.3) * 0.02 * Math.min(1, ts);
    const k = 1 - Math.exp(-2 * ts);
    d.pos.x = c.sp.x + c.fwd.x * 0.6 * k; d.pos.z = c.sp.z + c.fwd.z * 0.6 * k;
    d.pitch = lerp(c.spitch, c.meet ? -.035 : -.12, easeIO(ts / 1.9));
    if (c.meet) {
      const turn = easeIO(clamp(ts / 2.1, 0, 1));
      d.pos.x = lerp(d.pos.x, c.meet.pos.x, turn);
      d.pos.z = lerp(d.pos.z, c.meet.pos.z, turn);
      d.yaw = lerpAng(sh.yaw, c.meet.yaw, turn);
    }
    if (ts > 0.3 && !c.bub2) { c.bub2 = true; audio.exhale(2.4, 1.1); bubbles.spawn(d.pos.clone().add(new THREE.Vector3(0, -0.25, 0)), 70, 0.7); }
    if (ts > 0.8) setCineLight(true);
    if (ts > 2.2) beginDiving();
  }
  return 0;
}
// 共享跳台，入水后按出发时的队序散开。所有客户端用相同的井壁净空检查，
// 保证跳过过场或先后入水也能在同一圈内面对队友。
function diveRendezvous(sh, ids, me) {
  const n = ids.length, slot = ids.indexOf(me);
  const center = sh.drop.clone().addScaledVector(sh.u, n === 2 ? -.9 : -2.05).setY(-1.6);
  const places = ids.map((_,i) => {
    const a = i * 2 * Math.PI / n;
    const dir = sh.v.clone().multiplyScalar(Math.cos(a)).addScaledVector(sh.u, Math.sin(a));
    return {dir, yaw:Math.atan2(dir.x, dir.z)};
  });
  for (const radius of [1.55, 1.2, .9, .65]) {
    for (const p of places) p.pos = center.clone().addScaledVector(p.dir, radius);
    if (places.every(({pos}) => WF.field(pos.x,pos.y,pos.z) > PLAYER_R + .25)) {
      const place = places[slot];
      if (n === 2) place.yaw += slot === 0 ? .28 : -.28;
      return place;
    }
  }
  return null;
}
function splashIn() {
  const d = game.diver, c = cine;
  c.splashed = true; c.ts = c.t; c.sy = Math.min(d.pos.y, 0); c.sp = d.pos.clone(); c.spitch = d.pitch;
  c.fwd = c.sh.drop.clone().sub(c.sh.edge).setY(0).normalize();
  if (game.coop && !c.sail) c.meet = diveRendezvous(c.sh, Coop.trip.ids, Coop.room.me);
  audio.splash(); Pond.drop(d.pos.x, d.pos.z, 1.6);
  bubbles.spawn(d.pos.clone().add(new THREE.Vector3(0, -0.5, 0)), 180, 1.5);
}
// 出水：浮出水面 → 游到梯子边 → 爬上平台 → 转身看水面 → 出水总结
function cineOut(dt) {
  const d = game.diver, c = cine, sh = c.sh;
  c.pt += dt;
  let fade = 0;
  const W = c.W || (c.W = sh.ladderWater.clone().setY(0.12));
  const yawUp = sh.yaw + Math.PI;                         // 面朝井壁/梯子
  if (c.ph === 0) {                                       // 上浮破水
    const k = Math.min(1, c.pt / c.riseT);
    d.pos.copy(c.p0); d.pos.y = lerp(c.p0.y, 0.12, 1 - (1 - k) * (1 - k));
    d.yaw = c.yaw0; d.pitch = lerp(c.pitch0, 0.06, easeIO(k));
    if (!c.broke && d.pos.y > -0.03) { c.broke = true; audio.surfaceBreak(); Pond.drop(d.pos.x, d.pos.z, 1); wetLens(); bubbles.spawn(d.pos.clone().add(new THREE.Vector3(0, -0.35, 0)), 40, 0.5); }
    if (k >= 1) { c.ph = 1; c.pt = 0; c.P1 = d.pos.clone(); c.yaw1 = d.yaw; c.jump = Math.hypot(W.x - c.P1.x, W.z - c.P1.z) > 9; c.stroke = 0.3; }
  } else if (c.ph === 1) {                                // 在水面上游向梯子
    if (c.pt > 0.5) setCineLight(false);
    if (c.jump) {                                         // 离梯子太远：黑场一下，直接游到附近
      fade = easeIO(c.pt / 0.35);
      if (c.pt >= 0.35) {
        const dir = c.P1.clone().sub(W).setY(0).normalize();
        c.P1 = W.clone().addScaledVector(dir, 3.2); c.jump = false; c.pt = 0; c.fadeIn = true;
        c.yaw1 = Math.atan2(dir.x, dir.z);
      }
      if (c.jump) { d.pos.y = 0.12 + Math.sin(c.t * 3) * 0.03; return fade; }
    }
    if (c.fadeIn) fade = 1 - easeIO(c.pt / 0.4);
    const D = Math.hypot(W.x - c.P1.x, W.z - c.P1.z), T = c.swimT || (c.swimT = clamp(D / 1.25, 0.7, 3.4));
    const k = Math.min(1, c.pt / T), e = easeIO(k);
    d.pos.x = lerp(c.P1.x, W.x, e); d.pos.z = lerp(c.P1.z, W.z, e);
    d.pos.y = 0.12 + Math.sin(c.t * 3) * 0.03;
    const yawTo = Math.atan2(-(W.x - c.P1.x), -(W.z - c.P1.z));
    d.yaw = lerpAng(lerpAng(c.yaw1, yawTo, easeIO(c.pt / 0.8)), yawUp, easeIO((c.pt - (T - 0.9)) / 0.9));
    d.pitch = lerp(d.pitch, 0.02, 1 - Math.exp(-dt * 3));
    c.stroke -= dt; if (c.stroke <= 0 && k < 0.95) { audio.paddle(); Pond.drop(d.pos.x, d.pos.z, .55); c.stroke = 0.85; }
    if (k >= 1) { c.ph = 2; c.pt = 0; c.step = -1; c.B = W.clone().addScaledVector(sh.u, 0.3); }
  } else if (c.ph === 2) {                                // 爬梯子
    const top = sh.ladderTop;
    c.drop = Math.min(1, c.drop + dt * 3);
    d.yaw = yawUp;
    if (c.pt < 0.45) {
      d.pos.lerpVectors(W, c.B, easeIO(c.pt / 0.45)); d.pos.y = 0.12 + Math.sin(c.t * 3) * 0.03 * (1 - c.pt / 0.45);
      d.pitch = lerp(0.02, 0.35, easeIO(c.pt / 0.45));
    } else {
      const s = Math.min(6, (c.pt - 0.45) / 1.85 * 6), si = Math.floor(s);
      if (si !== c.step && si < 6) { c.step = si; audio.clank(si === 0 ? 1.2 : 1); if (si < 3) Pond.drop(W.x, W.z, .5 - si * .12); }
      const y = 0.12 + (top.y - 0.12) * (Math.min(si, 6) + (si < 6 ? easeIO(s - si) : 0)) / 6;
      const k2 = easeIO((y - 1.15) / (top.y - 1.15));
      d.pos.x = lerp(c.B.x, top.x, k2); d.pos.z = lerp(c.B.z, top.z, k2); d.pos.y = y;
      d.pitch = lerp(0.35, -0.08, k2);
      if (c.pt > 2.3 + 0.45) { c.ph = 3; c.pt = 0; }
    }
  } else if (c.ph === 3) {                                // 转身看水面
    c.drop = Math.max(0, c.drop - dt * 2);
    const k = easeIO(c.pt / 1.5);
    d.yaw = lerpAng(yawUp, sh.yaw, k); d.pitch = lerp(-0.08, -0.34, k);
    d.pos.copy(sh.ladderTop); d.pos.y += Math.abs(Math.sin(k * Math.PI * 2)) * -0.025;
    if (c.pt > 1.9) finishExit();
  }
  return fade;
}
function finishExit() {
  const c = cine;
  cine = null; showSkip(false);
  if (SEA) SEA.ashore();
  $('wet').style.transition = 'none'; $('wet').style.opacity = 0;
  surfaceCard(c.cen, c.dcsNote);
}
function cineSkip() {
  const c = cine, d = game.diver;
  if (!c || c.t < 0.5) return;
  if (c.sail && !c.there) { c.hurry = true; return; }      // 小艇还没到，到了再跳过
  if (c.kind === 'in') {
    if (!c.splashed) { d.pos.copy(c.sh.drop); d.pos.y = -0.05; splashIn(); }
    d.pos.copy(c.sp).addScaledVector(c.fwd, 0.6); d.pos.y = c.sy - 1.5; d.yaw = c.sh.yaw; d.pitch = c.meet ? -.035 : -.12;
    if (c.meet) { d.pos.x = c.meet.pos.x; d.pos.z = c.meet.pos.z; d.yaw = c.meet.yaw; }
    d.vy = d.yaw; d.vp = d.pitch; cine.light = true;
    beginDiving();
  } else {
    if (!c.broke) audio.surfaceBreak();
    d.pos.copy(c.sh.ladderTop); d.yaw = c.sh.yaw; d.pitch = -0.34; d.vy = d.yaw; d.vp = d.pitch;
    finishExit();
  }
}

// ---------- 死亡 ----------

function die(cause) {
  if (game.state === 'dying' || game.state === 'dead') return;
  if (game.school) { game.school.died(cause); return; }
  game.pendingSurvey=null;
  game.lastReport = DiveLog.finish(cause, game.diver);
  $('achievementNotices').replaceChildren();
  CareerDive.cancel();
  game.state = 'dying'; game.deathT = 0; game.deathCause = cause;
  Census.death();
  Rescue.drop();
  game.coop?.release();
  DiveGuide.clear();
  toggleMap(false); togglePack(false); closeCorpseModal(); closeStagePicker(); updateClickHint();
  if (audio.musicSys) audio.musicSys.death();
  if (document.pointerLockElement) document.exitPointerLock();
}
function showDeath() {
  game.state = 'dead';
  syncIdleMusic();
  const d = game.diver;
  game.totalDist = (game.totalDist || 0) + d.dist;
  game.maxDepthEver = Math.max(game.maxDepthEver || 0, d.maxDepth);
  if (d.reel.laying) stopReel();
  // 在出事地点留下遗体与未用完的装备（地图不标出，下次路过可捡）
  Dock.record('lost');
  const corpse = leaveCorpse(game.deathCause);
  if (game.coop?.trip.shared) Rescue.report(corpse);
  d.T = Deco.tissues(); d.cns = 0;
  game.pendingRest = 'rest';
  game.coop?.survey();
  writeSave();
  showDeathReport(corpse);
}
function showDeathReport(corpse) {
  const discCens = discoveredCenotes();
  if (!discCens.some(c => c.id === game.lastCenote)) game.lastCenote = discCens[0].id;
  const retryOpts = discCens.map(c => `<option value="${c.id}" ${c.id === game.lastCenote ? 'selected' : ''}>${cenoteOptionLabel(c)}</option>`).join('');
  const retryPick = discCens.length > 1 ? `<div class="row"><label for="retryCen">下潜入口</label><select id="retryCen">${retryOpts}</select></div>` : '';
  drawLastDive($('lastDive'));
  $('deathCard').innerHTML = game.lastReport + `
    <p class="lossNote">${clockLabel(game.clockMinutes)} · ${dayPhase(game.clockMinutes)}<br>探索进度与引导绳已保留。${corpse ? '遗体和剩余装备留在了洞中。' : ''}</p>
    ${retryPick}
    <div class="btnRow"><button id="btnRetry" class="primary">回到岸上 · ${game.world.cenotes[game.lastCenote].name}</button><button id="btnDeathMenu">返回菜单</button></div>`;
  $('death').classList.remove('hidden');
  if (game.coop) {
    $('btnDeathMenu').textContent = '离开远征';
    $('deathCard').querySelector('.lossNote').textContent = '本次潜水结束。可返回岸上重新下潜，队友仍在远征中。';
  }
  $('death').scrollTop = 0;
  $('deathCard').focus({preventScroll:true});
  updateClickHint();
  if ($('retryCen')) {
    $('retryCen').onchange = () => {
      const id = parseInt($('retryCen').value, 10) || 0;
      game.lastCenote = id;
      $('btnRetry').textContent = '回到岸上 · ' + (game.world.cenotes[id] || game.world.cenotes[0]).name;
    };
  }
  $('btnRetry').onclick = () => { goFullscreen(); if (audio.musicSys) audio.musicSys.revive(); Dock.enter(game.lastCenote); };
  $('btnDeathMenu').onclick = game.coop ? CoopUI.confirmLeave : () => { $('death').classList.add('hidden'); if (audio.musicSys) { audio.musicSys.revive(); audio.musicSys.stopAll(); } game.hasSave = true; showMenu(); };
}
function nearestCenoteDist(p) { return Math.min(...game.world.cenotes.map(c => Math.hypot(c.x - p.x, c.z - p.z, p.y))); }

// ---------- 输入 ----------
renderShortcuts();
addEventListener('keydown', (e) => {
  // 聊天面板展开期间，即使输入框失焦也不能把打字当作潜水或岸站快捷键。
  if ($('routeReview').open || CoopChat.typing || Signs.editing || RestClock.isOpen || $('rescueDialog').open || $('coopLeave')?.open || $('feedbackDialog').open) return;
  if ($('panel').classList.contains('station') && !$('panel').classList.contains('hidden')) {
    if (!e.repeat && (e.code === 'Escape' || (Dock.busy && Keys.is(e, 'interact')))) {
      e.preventDefault(); $('setClose')?.click();
    }
    return;
  }
  if (game.state==='menu' && !$('menu').classList.contains('hidden') && !document.querySelector('dialog[open]') &&
      e.code==='Escape' && !e.repeat && $('homeNav').classList.contains('hidden')) {
    e.preventDefault(); titlePage('homeNav',true); return;
  }
  if (game.paused) {
    if (e.code === 'Escape' && !e.repeat) {
      e.preventDefault();
      if ($('abortCheck').classList.contains('hidden')) resume(); else $('abortCancel').click();
    }
    return;
  }
  if (game.school?.key(e)) return;
  if (game.state === 'shore') { Dock.key(e); return; }
  if (!$('entryModal').classList.contains('hidden')) {
    if (!e.repeat && e.code === 'Escape') { e.preventDefault(); showMenu(); }
    else if (!e.repeat && e.code === 'Enter' && !e.target.closest?.('input,button')) { e.preventDefault(); launchSelectedDive(); }
    return;
  }
  if (game.corpseOpen) {
    if (!e.repeat && (e.code === 'Escape' || Keys.is(e, 'interact'))) { e.preventDefault(); closeCorpseModal(); }
    return;
  }
  if (game.stagePickerOpen) {
    if (e.repeat) return;
    if (e.code === 'Escape' || Keys.is(e, 'stage')) { e.preventDefault(); closeStagePicker(); }
    const index = Number(e.code.match(/^(?:Digit|Numpad)([1-5])$/)?.[1]);
    if (index > 0) {
      e.preventDefault();
      $('stageChoices').children[index - 1]?.click();
    }
    return;
  }
  if (game.state==='diving' && !game.paused && !game.mapOpen && !game.packOpen && e.code.startsWith('Arrow')) e.preventDefault();
  if (game.state === 'diving' && e.code === 'Tab') e.preventDefault();
  if (game.state === 'diving' && Keys.is(e, 'pack')) {
    e.preventDefault();
    if (game.school && !game.school.allows('pack')) {
      if (!e.repeat && !game.paused) UI.toast(game.school.run?.exam ? '考试里用不到背包' : '这节课用不到背包', '', 2500);
      return;
    }
    if (!e.repeat && !game.paused) togglePack();
    return;
  }
  if (game.packOpen) {
    if (e.code === 'Escape' && !e.repeat) { e.preventDefault(); togglePack(false); }
    else if (!e.repeat && Keys.is(e, 'map')) { e.preventDefault(); toggleMap(true); }
    return;
  }
  if (game.mapOpen) { mapKey(e); return; }
  if (DiveGuide.handleKey(e)) return;
  const act = Keys.press(e);
  if (cine && !e.repeat && (['Space', 'Enter', 'Escape'].includes(e.code) || act === 'interact')) { cineSkip(); return; }
  if (game.state !== 'diving') return;
  if (e.repeat) return;
  if (/^(Digit|Numpad)[1-6]$/.test(e.code)) {
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    doAction(e.code, e.altKey);
  } else if (e.code === 'Escape') doAction('Escape');
  else if (act) {
    // 立牌会在本次 keydown 内把焦点转给输入框，不能让快捷键本身也打进去。
    if (act === 'sign') e.preventDefault();
    doAction(act);
  }
});
// 键盘与触屏按钮共用的动作
function doAction(code, directTank = false) {
  if (game.state !== 'diving' || game.stagePickerOpen || CoopTrade.active) return;
  if (code === 'Pause') { pause(); return; }
  if (game.paused || (game.school && !game.school.allows(code))) return;
  if (game.coop?.pending?.peer && code!=='Escape') return UI.toast('正在确认装备交接','warn');
  // 自由观察：交互键回起点，换电池键切穿墙，回正键切全局照明
  if (game.observer) {
    if (code === 'interact') { resetObservationPosition(); return; }
    if (code === 'battery') { toggleObserverNoclip(); return; }
    if (code === 'level') { toggleObserverFlood(); return; }
    if (code !== 'light' && code !== 'map' && code !== 'hud' && code !== 'Escape') return;
  }
  if (code === 'pack') { togglePack(); return; }
  if (game.packOpen || game.corpseOpen) return;
  const d = game.diver;
  if (/^(Digit|Numpad)[1-6]$/.test(code)) {
    if (game.mapOpen) return;
    const i = Number(code.at(-1)) - 1;
    if (!directTank) QuickBar.activate(i);
    else if (i < d.tanks.length && i !== d.active) switchToTankIndex(i);
    return;
  }
  switch (code) {
    case 'homeNav': if (casualDive() && !game.mapOpen) Nav.toNearestExit(); break;
    case 'deco': if (casualDive()) break; toggleDecoSkip(d); break;
    case 'light': toggleLight('primary'); break;
    case 'backup': toggleLight('backup'); break;
    case 'interact': interact(); break;
    case 'reel': if (d.reel.laying) stopReel(); else startReel(); break;
    case 'glow': dropGlow(); break;
    case 'sign': Signs.open(); break;
    case 'swap': swapTank(); break;
    case 'stage': stageTank(); break;
    case 'battery': swapBattery(); break;
    case 'dpvGear': shiftDpv(); break;
    case 'dpv': toggleDpv(); break;
    case 'map': toggleMap(); break;
    case 'hud':
      game.hud = !game.hud;
      hudTimer = 0;
      syncDiveUI();
      break;
    case 'Escape': pause(); break;
  }
}
function mapKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const act = e.code === 'Escape' || Keys.is(e, 'map') ? () => toggleMap(false)
    : ['Digit3','Numpad3','Space'].includes(e.code) ? () => setMapMode(UI.mapMode === '3d' ? '2d' : '3d')
    : e.code === 'KeyR' ? centerMap : e.code === 'KeyL' ? toggleMapLabels : null;
  if (!act) return;
  e.preventDefault();
  if (!e.repeat) act();
}
const mapDrag = { active: false, id: null, mode: 'pan', lx: 0, ly: 0 };
try { UI.showPlayers=localStorage.getItem('cave.chart.players')!=='off'; } catch {}
try { UI.showLabels=localStorage.getItem('cave.chart.labels')!=='off'; } catch {}
function toggleMapLabels(e) {
  e?.stopPropagation();
  UI.showLabels=!UI.showLabels;
  try { localStorage.setItem('cave.chart.labels',UI.showLabels?'on':'off'); } catch {}
  UI.syncPlayerButtons();
  if (game.mapOpen) UI.drawMap(game);
  else { HoloMap.resize(); DivePlanner.redraw(); }
}
function togglePlayerMarkers(e) {
  e.stopPropagation();
  UI.showPlayers=!UI.showPlayers;
  UI.fitPlayers=game.mapOpen && UI.showPlayers && !!game.coop?.trip.shared;
  if (UI.fitPlayers) {
    UI.mapPanX=UI.mapPanZ=0;
    UI.map3d.panX=UI.map3d.panY=UI.map3d.panZ=0;
  }
  try { localStorage.setItem('cave.chart.players',UI.showPlayers?'on':'off'); } catch {}
  UI.syncPlayerButtons();
  if (game.mapOpen) UI.drawMap(game);
  else { HoloMap.resize(); DivePlanner.redraw(); }
}
function updateMapHint() {
  UI.syncPlayerButtons();
  const is3 = UI.mapMode === '3d';
  $('btnMap2D').classList.toggle('active', !is3);
  $('btnMap3D').classList.toggle('active', is3);
  $('map3dPresets').classList.toggle('hidden', !is3);
  $('mapCanvas').classList.toggle('mode3d', is3);
  // 触屏不显示这行提示
  const keys = ' · 滚轮缩放 · R 回到我 · L 告示牌 · 3 切换 2D / 3D · ' + K('map') + ' / Esc 关闭';
  $('mapHint').textContent = (is3 ? '左键旋转 · 右键平移' : '拖动平移') + keys;
  if (Nav.enabled() && game.state === 'diving') {
    const session = game.observer ? '本次观察' : '本次下潜';
    const keys = IS_TOUCH ? '' : (game.observer ? ' · 关图后按 ' + K('battery') + ' 切换穿墙' : '') + ' · ' + K('map') + ' / Esc 关闭';
    $('mapHint').textContent = (is3 ? '拖动旋转' : '拖动平移') + ` · 点编号回访 · 标记仅限${session}` + (IS_TOUCH ? '' : ' · R 回到我 · L 告示牌') + keys;
  }
  Nav.syncMapBar();
}
function setMapMode(mode) {
  UI.mapMode = mode === '3d' ? '3d' : '2d';
  updateMapHint();
  if (game.explore) UI.drawMap(game);
}
// 只移回自己的位置，保留当前的缩放和视角
function centerMap() {
  UI.mapPanX = UI.mapPanZ = 0;
  UI.map3d.panX = UI.map3d.panY = UI.map3d.panZ = 0;
  if (game.explore) UI.drawMap(game);
}
function resetMapView(preset = null) {
  if (UI.mapMode === '3d') {
    UI.map3d.panX = 0; UI.map3d.panY = 0; UI.map3d.panZ = 0;
    if (preset === 'side') { UI.map3d.pitch = 0.06; }
    else if (preset === 'top') { UI.map3d.pitch = 1.46; }
    else if (preset === 'iso') { UI.map3d.yaw = -0.68; UI.map3d.pitch = 0.48; }
    else { UI.map3d.yaw = -game.diver.yaw - 0.55; UI.map3d.pitch = 0.46; }
  } else {
    UI.mapPanX = 0; UI.mapPanZ = 0;
  }
  if (game.explore) UI.drawMap(game);
}
// 草图画布里的字号、线宽按画布像素写死，桌面上 1100 像素的画布约显示成 760 像素宽。
// 手机上画布只有三四百像素宽，按同样的比例缩小画布分辨率，地名和比例尺才看得清。
function fitMapCanvas() {
  if (!IS_TOUCH) return;
  const cv = $('mapCanvas'), w = cv.getBoundingClientRect().width;
  if (!w) return;
  const s = clamp(Math.round(w * 1.45), 480, 1100);
  if (Math.abs(cv.width - s) > 8) { cv.width = cv.height = s; if (game.mapOpen && game.explore) UI.drawMap(game); }
}
addEventListener('resize', () => { if (game.mapOpen) fitMapCanvas(); });
function toggleMap(force) {
  const open = force != null ? force : !game.mapOpen;
  // 完全拟真水下没有草图，岸上随时能看。
  if (open && game.state !== 'shore' && !game.observer && !DIFF().map) return;
  if (open && game.state === 'shore' && !Dock.walking()) return;
  if (game.mapOpen === open) return;
  game.mapOpen = open; $('mapView').classList.toggle('hidden', !open);
  if (open) {
    if (game.packOpen) togglePack(false);
    Nav.hideMark();
    if (Nav.enabled() && Nav.dest) {
      Nav.plan(game.diver.pos);
      Nav.measure(game.diver.pos);
    }
    UI.mapPanX = 0; UI.mapPanZ = 0;
    UI.map3d.panX = 0; UI.map3d.panY = 0; UI.map3d.panZ = 0;
    game.keys = {};
    if (IS_TOUCH) $('tLook').style.pointerEvents = 'none';
    UI.fitPlayers=!!game.coop?.trip.shared && UI.showPlayers;
    updateMapHint();
    fitMapCanvas();
    if (game.explore) UI.drawMap(game);
  } else {
    mapDrag.active = false; mapDrag.id = null;
    $('mapCanvas').classList.remove('dragging');
    if (IS_TOUCH) $('tLook').style.pointerEvents = 'auto';
    if ((game.state === 'diving' || Dock.walking()) && !game.paused && !game.packOpen) lockPointer();
  }
  if (IS_TOUCH) $('tMap').classList.toggle('lit', open);
  PanelCursor.sync();
  updateClickHint();
}
addEventListener('keyup', (e) => {
  Keys.release(e);
});
addEventListener('blur', () => { if (game.coop) { game.keys = {}; Coop.release(); } });
addEventListener('blur', () => { game.keys = {}; Keys.clear(); resetDesktopLook(45); });
addEventListener('focus', () => resetDesktopLook(45));

const desktopLook = { x: 0, y: 0, lastMoveAt: -Infinity, ignoreUntil: 0 };
function resetDesktopLook(quietMs = 0) {
  desktopLook.x = desktopLook.y = 0;
  desktopLook.lastMoveAt = -Infinity;
  if (quietMs) desktopLook.ignoreUntil = performance.now() + quietMs;
}
addEventListener('mousemove', (e) => {
  if (!canDesktopLook() || !document.hasFocus()) return;
  if (document.pointerLockElement !== canvas && !(DEBUG && (e.buttons & 1))) return;
  const now = performance.now();
  const length = Math.hypot(e.movementX, e.movementY);
  if (!Number.isFinite(length) || !length || now < desktopLook.ignoreUntil) return;

  // 抬手后重新滑动时收紧首个样本，过滤浏览器重定位产生的大位移。
  const smoothing = SETTINGS.lookSmoothing;
  const starting = now - desktopLook.lastMoveAt > 100;
  if (length > (smoothing ? (starting ? 96 : 180) : 720)) return;
  const scale = smoothing ? Math.min(1, (starting ? 32 : 64) / length) : 1;
  desktopLook.lastMoveAt = now;
  desktopLook.x += e.movementX * scale;
  desktopLook.y += e.movementY * scale;
});
function applyDesktopLook(dt) {
  const { x, y, lastMoveAt } = desktopLook;
  if (!x && !y) return;
  if (!canDesktopLook() || performance.now() - lastMoveAt > 100) { resetDesktopLook(); return; }

  // 一帧内合并多条输入，限制整帧的转角。过量输入不留到后续帧。
  const sensitivity = 0.0022 * SETTINGS.sens;
  const smoothing = SETTINGS.lookSmoothing;
  const maxTurn = smoothing ? Math.min(0.16, dt * 8) : dt * 28;
  const scale = Math.min(1, maxTurn / (Math.hypot(x, y) * sensitivity));
  const blend = smoothing ? 1 - Math.exp(-90 * dt) : 1;
  const turn = scale * blend * sensitivity;
  const remainder = scale * (1 - blend);
  desktopLook.x = x * remainder;
  desktopLook.y = y * remainder;
  if (Math.hypot(desktopLook.x, desktopLook.y) < 0.01) desktopLook.x = desktopLook.y = 0;

  const d = game.diver;
  if (Attitude.look(d,-x*turn,-y*turn*(SETTINGS.invertY ? -1 : 1))) return;
  d.yaw -= x * turn;
  const pitch = d.pitch - y * turn * (SETTINGS.invertY ? -1 : 1);
  d.pitch = clamp(pitch, -1.5, 1.5);
  if (d.pitch !== pitch) desktopLook.y = 0;
}
function zoomMapAt(factor, cx = null, cy = null) {
  UI.fitPlayers=false;
  if (UI.mapMode === '3d') {
    UI.map3d.zoom = clamp(UI.map3d.zoom * factor, game.coop?.trip.shared ? .05 : .35, 7.5);
    if (game.explore) UI.drawMap(game);
    return;
  }
  const cv = $('mapCanvas');
  const sc0 = UI.mapZoom, sc1 = clamp(sc0 * factor, game.coop?.trip.shared ? .1 : .25, 8);
  if (cx != null && cy != null) {
    const r = cv.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) {
      const mx = (cx - r.left) * (cv.width / r.width);
      const my = (cy - r.top) * (cv.height / r.height);
      UI.mapPanX = clamp(UI.mapPanX + (mx - cv.width / 2) * (1 / sc0 - 1 / sc1), -600, 600);
      UI.mapPanZ = clamp(UI.mapPanZ + (my - cv.height / 2) * (1 / sc0 - 1 / sc1), -600, 600);
    }
  }
  UI.mapZoom = sc1;
  if (game.explore) UI.drawMap(game);
}
// 滚轮调浮力：每滚一格相当于按住充气或放气 0.12 秒，连着滚就接着算，反着滚立刻换向
const wheelAir = { dir: 0, until: 0 };
function wheelBuoyancy(e) {
  if (!SETTINGS.wheelBcd || game.state !== 'diving' || game.paused || game.packOpen || game.corpseOpen || game.stagePickerOpen || game.observer) return;
  if (!document.pointerLockElement && e.target !== canvas) return;
  e.preventDefault();                                  // 按着 Ctrl 下潜时，免得滚轮缩放网页
  const y = e.deltaY || e.deltaX, now = performance.now(), dir = -Math.sign(y);   // 按着 Shift 时浏览器改报横向
  if (!dir) return;
  if (dir !== wheelAir.dir) { wheelAir.dir = dir; wheelAir.until = now; }
  wheelAir.until = Math.min(now + 600, Math.max(now, wheelAir.until) + 120 * Math.min(3, Math.abs(y) / (e.deltaMode ? 3 : 100)));
}
addEventListener('wheel', (e) => {
  if (!game.mapOpen) { wheelBuoyancy(e); return; }
  e.preventDefault();
  zoomMapAt(e.deltaY > 0 ? 0.85 : 1.18, e.clientX, e.clientY);
}, { passive: false });
{
  const cv = $('mapCanvas'), mv = $('mapView');
  cv.addEventListener('contextmenu', (e) => { if (game.mapOpen) e.preventDefault(); });
  cv.addEventListener('pointerdown', (e) => {
    if (!game.mapOpen) return;
    if (UI.mapMode === '2d' && e.button > 0) return;
    e.preventDefault(); e.stopPropagation();
    UI.fitPlayers=false;
    mapDrag.active = true; mapDrag.id = e.pointerId; mapDrag.lx = e.clientX; mapDrag.ly = e.clientY;
    mapDrag.sx = e.clientX; mapDrag.sy = e.clientY; mapDrag.t0 = performance.now(); mapDrag.btn = e.button;
    mapDrag.moved = false;
    mapDrag.mode = UI.mapMode === '3d'
      ? ((e.button === 2 || e.button === 1 || e.shiftKey) ? 'pan3d' : 'orbit')
      : 'pan2d';
    cv.classList.add('dragging');
    if (e.isTrusted) try { cv.setPointerCapture(e.pointerId); } catch (err) {}
  });
  cv.addEventListener('pointermove', (e) => {
    if (!mapDrag.active || e.pointerId !== mapDrag.id) return;
    if (Math.hypot(e.clientX-mapDrag.sx, e.clientY-mapDrag.sy) >= 6) mapDrag.moved = true;
    const r = cv.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const dxPx = e.clientX - mapDrag.lx, dyPx = e.clientY - mapDrag.ly;
    const dx = dxPx * (cv.width / r.width);
    const dy = dyPx * (cv.height / r.height);
    mapDrag.lx = e.clientX; mapDrag.ly = e.clientY;
    if (mapDrag.mode === 'orbit') {
      UI.map3d.yaw -= dxPx * 0.0085;
      UI.map3d.pitch = clamp(UI.map3d.pitch + dyPx * 0.0075, -0.18, 1.50);
    } else if (mapDrag.mode === 'pan3d') {
      const m = UI.map3d, cy = Math.cos(m.yaw), sy = Math.sin(m.yaw);
      const sp = Math.sin(m.pitch), cp = Math.cos(m.pitch);
      const sc = 1 / (m.zoom * 1.65);
      // 屏幕右方向 = (cy, 0, sy)；屏幕下方向映射到水平前向 + 竖向深度
      m.panX = clamp(m.panX - (dx * cy + dy * sy * sp) * sc, -600, 600);
      m.panZ = clamp(m.panZ + (dx * sy - dy * cy * sp) * sc, -600, 600);
      m.panY = clamp(m.panY + dy * cp * sc / m.zScale, -80, 60);
    } else {
      const far = SEA ? 2400 : 600;
      UI.mapPanX = clamp(UI.mapPanX - dx / UI.mapZoom, -far, far);
      UI.mapPanZ = clamp(UI.mapPanZ - dy / UI.mapZoom, -far, far);
    }
    if (game.explore) UI.drawMap(game);
  });
  const endMapDrag = (e) => {
    if (!mapDrag.active || (e.pointerId != null && e.pointerId !== mapDrag.id)) return;
    mapDrag.active = false; mapDrag.id = null;
    cv.classList.remove('dragging');
    // 点中画面边缘的「我」箭头，回到自己的位置。
    if (e.type === 'pointerup' && !mapDrag.moved && mapDrag.btn === 0 && UI.mapLost) {
      const r = cv.getBoundingClientRect(), k = cv.width / r.width, m = UI.mapLost;
      if (Math.hypot((e.clientX - r.left) * k - m.x, (e.clientY - r.top) * k - m.y) < m.r) { audio.click(.1); centerMap(); return; }
    }
    // 拖动后即使回到起点，也不误设目的地。
    if (e.type === 'pointerup' && !mapDrag.moved && mapDrag.btn === 0 && !e.shiftKey && Nav.enabled() && game.state === 'diving'
      && Math.hypot(e.clientX - mapDrag.sx, e.clientY - mapDrag.sy) < 6 && performance.now() - mapDrag.t0 < 450) Nav.pickAt(e.clientX, e.clientY);
  };
  cv.addEventListener('pointerup', endMapDrag);
  cv.addEventListener('pointercancel', endMapDrag);
  cv.addEventListener('lostpointercapture', endMapDrag);
  cv.addEventListener('dblclick', (e) => { e.preventDefault(); resetMapView(); });
  mv.addEventListener('click', (e) => { if (e.target === mv || e.target.id === 'mapStage') toggleMap(false); });
  $('btnMap2D').onclick = (e) => { e.stopPropagation(); setMapMode('2d'); };
  $('btnMap3D').onclick = (e) => { e.stopPropagation(); setMapMode('3d'); };
  $('btnMapIso').onclick = (e) => { e.stopPropagation(); resetMapView('iso'); };
  $('btnMapSide').onclick = (e) => { e.stopPropagation(); resetMapView('side'); };
  $('btnMapTop').onclick = (e) => { e.stopPropagation(); resetMapView('top'); };
  $('btnMapZoomIn').onclick = (e) => { e.stopPropagation(); zoomMapAt(1.25); };
  $('btnMapZoomOut').onclick = (e) => { e.stopPropagation(); zoomMapAt(0.8); };
  $('btnMapCenter').onclick = (e) => { e.stopPropagation(); centerMap(); };
  $('dockMap').onclick = () => toggleMap(true);
  $('btnMapClose').onclick = (e) => { e.stopPropagation(); toggleMap(false); };
  $('btnNavPin').onclick = () => Nav.togglePin();
  $('btnNavExit').onclick = (e) => { e.stopPropagation(); Nav.toNearestExit(); };
  $('btnNavClear').onclick = (e) => { e.stopPropagation(); Nav.clear(); UI.toast('已取消导航', '', 2200); if (game.explore) UI.drawMap(game); };
  for (const id of ['mapNav']) $(id).addEventListener('pointerdown', (e) => e.stopPropagation());
}

function toggleLight(which, handheld = false) {
  const d = game.diver, L = d.light;
  audio.gear('switch');
  if (which === 'primary') {
    if (L.bat[0] <= 0) { UI.toast('主灯电池耗尽' + (d.spareBat || (casualDive() && d.hasDpv && d.dpvBat > 10) ? ' —— 按 ' + K('battery') + ' 更换通用电池' : ''), 'warn'); return; }
    L.mode = L.mode === 'primary' ? 'off' : 'primary';
    handSwitchPulse = 1; dpvTriggerSwitchAnim();
  } else {
    // B 只开关当前备用灯；背包和快捷栏可明确选择另一支。
    const idx = L.mode === 'backup' || L.bat[L.backupIdx] > 0 ? L.backupIdx : 3 - L.backupIdx;
    if (L.mode !== 'backup' && L.bat[idx] <= 0) { UI.toast('备用灯也没电了', 'bad'); return; }
    setBackupLamp(idx);
  }
  if (game.packOpen) renderDivePack();
}
function setBackupLamp(idx) {
  const d = game.diver, L = d.light;
  if (L.mode === 'backup' && L.backupIdx === idx) L.mode = 'off';
  else if (L.bat[idx] > 0) { L.backupIdx = idx; L.mode = 'backup'; UI.toast('备用灯 ' + idx + '（' + Math.round(L.bat[idx]) + '%）'); }
  else { UI.toast('备用灯 ' + idx + ' 没电了', 'warn'); return; }
  // 关闭或耗尽时不能让被临时遮蔽的车灯重新亮起。
  handSwitchPulse = 1; dpvTriggerSwitchAnim();
}
function toggleBackupLamp(idx) {
  audio.gear('switch');
  setBackupLamp(idx);
  if (game.packOpen) renderDivePack();
}
function startReel() {
  const d = game.diver;
  if (d.reel.left < 4) { UI.toast('线轴已经用完', 'warn'); return; }
  if (fumbled('系好线头')) return;
  const hand = d.reelPos(new THREE.Vector3());
  // 起点系在附近的绳子或岩石上
  const np = new THREE.Vector3();
  const near = LineIndex.nearest(d.pos, 2.5, np);
  let start = hand.clone(), onRock = false;
  if (near) start = np.clone();
  else {
    const rk = probeRockSurface(hand, 2.4, chunkMeshes);
    if (rk) {
      const cand = rk.pos.clone().addScaledVector(rk.norm, 0.24);
      if (WF.field(cand.x, cand.y, cand.z) >= 0.20) { start = cand; onRock = true; }
    }
  }
  const line = { pts: [start], exitAtStart: true, permanent: false, color: ROPE_COLORS[SETTINGS.ropeColor] ? SETTINGS.ropeColor : 0 };
  reelLineMesh.material.uniforms.uColor.value.copy(ropeColor(line.color).body);
  game.lines.push(line);
  game.coop?.lineUpdate(line);
  d.reel.laying = true; d.reel.line = line;
  rebuildLaidLines();
  audio.click(0.15);
  UI.toast(near ? '已系上引导绳，开始布线' : onRock ? '已系在岩石上，开始布线' : '已固定起点，开始布线');
  if (game.packOpen) renderDivePack();
}
function stopReel() {
  const d = game.diver;
  const line = d.reel.line;
  d.reel.laying = false; d.reel.line = null;
  reelLineMesh.visible = false;
  if (!line || !line.pts.length) {
    if (line) { const idx = game.lines.indexOf(line); if (idx >= 0) game.lines.splice(idx, 1); }
    rebuildLaidLines();
    return;
  }
  const last = line.pts[line.pts.length - 1];
  const hand = d.reelPos(new THREE.Vector3());
  let end = hand.clone();
  const np = new THREE.Vector3();
  const near = LineIndex.nearest(hand, 1.8, np, line);
  if (near) end.copy(np);
  else {
    const rk = probeRockSurface(hand, 2.2, chunkMeshes);
    if (rk) {
      const cand = rk.pos.clone().addScaledVector(rk.norm, 0.22);
      if (WF.field(cand.x, cand.y, cand.z) >= 0.14 && segMeshClear(last, cand, chunkMeshes)) end.copy(cand);
    }
  }
  const tail = last.distanceTo(end);
  if (tail > 0.35 && d.reel.left > 0) {
    const length = Math.min(tail, d.reel.left);
    line.pts.push(length < tail ? last.clone().lerp(end, length / tail) : end);
    d.reel.left -= length;
  }
  if (line.pts.length < 2) {
    const idx = game.lines.indexOf(line);
    if (idx >= 0) game.lines.splice(idx, 1);
    rebuildLaidLines();
    return;
  }
  for (let i = 0; i < line.pts.length - 1; i++) LineIndex.addSeg(line, i);
  line.indexed = line.pts.length;
  rebuildLaidLines();
  game.coop?.lineUpdate(line);
  d.syncReelInv();
  audio.click(0.15);
  UI.toast('布线结束，余线 ' + Math.round(d.reel.left) + ' m');
  if(game.state==='diving') CareerDive.line(line);
  if (game.packOpen) renderDivePack();
}
function dropGlow(specificItem = null) {
  const d = game.diver;
  if (d.glows <= 0) { UI.toast('荧光棒用完了'); return; }
  let item = specificItem && d.inv.includes(specificItem) ? specificItem : null;
  if (!item) {
    const glows = d.inv.filter(it => it.type === 'glow');
    item = glows.find(it => it.sticks < GLOW_PACK) || glows.at(-1) || null;
  }
  if (item) {
    item.sticks = (item.sticks ?? GLOW_PACK) - 1;
    if (item.sticks <= 0) { const idx = d.inv.indexOf(item); if (idx >= 0) d.inv.splice(idx, 1); }
  }
  d.glows--;
  const pos = d.handPos(new THREE.Vector3()), dir = d.forward(new THREE.Vector3()), color = glowColorOf(SETTINGS.glowColor);
  spawnGlow(pos,game.coop?.trip.shared ? null : dir,Date.now(),game.coop?.glow(pos,dir,color),color);
  audio.click(0.08);
  UI.toast('已放下荧光棒，剩 ' + d.glows + ' 支');
  if (game.packOpen) renderDivePack();
}
const glowGeometry = new THREE.CylinderGeometry(.017, .017, .21, 10);
// 载入时编译用的样品。每根棒的材质各是一份，着色器相同，备好一份，头一次放棒就不用现编译
const glowSample = () => new THREE.Mesh(glowGeometry, new THREE.MeshBasicMaterial({color:GLOW_COLORS[0].body}));
const GLOW_LIFETIME = 10 * 60 * 1000;
// 棒身、水中光晕、照在岩壁上的颜色，以及界面色块。顺序写进存档和联机编号，只能往后加。
const GLOW_COLORS = [
  { name:'绿色', ui:'#63f05c', tube:[.65,3.8,.58], halo:[.35,1,.3], wall:[.133,1,.091] },
  { name:'蓝色', ui:'#4aa8ff', tube:[.45,1.9,4.8], halo:[.2,.62,1.35], wall:[.06,.5,1.6] },
  { name:'红色', ui:'#ff4b3e', tube:[4.8,.45,.35], halo:[1.4,.2,.15], wall:[1.7,.07,.045] },
  { name:'橙色', ui:'#ffa62e', tube:[4.4,1.9,.25], halo:[1.2,.6,.1], wall:[1.4,.45,.03] },
  { name:'紫色', ui:'#d66bff', tube:[3.2,.7,4.4], halo:[.9,.28,1.2], wall:[.95,.12,1.35] },
  { name:'白色', ui:'#eef4f6', tube:[3.1,3.3,3.5], halo:[.78,.84,.9], wall:[.72,.82,.92] },
].map(c => ({...c, body:new THREE.Color(...c.tube)}));
const glowColorOf = n => GLOW_COLORS[n] ? n : 0;
// 联机编号的十亿位带颜色，服务器和旧版网页都不用改，旧版一律显示原来的颜色。
const NET_COLOR_STEP = 1e9;
const netColor = (id, list) => { const n = Math.floor(Number(String(id).split(':').at(-1)) / NET_COLOR_STEP); return list[n] ? n : 0; };
const TINTS = {
  glowColor: { label:'荧光棒颜色', short:'荧光棒', list:GLOW_COLORS },
  ropeColor: { label:'引导绳颜色', short:'引导绳', list:ROPE_COLORS },
};
// 点一下换下一种颜色，色点显示当前选的。装备台和水下背包共用。
function tintPickerHTML(key) {
  const {label, short, list} = TINTS[key], now = list[SETTINGS[key]] || list[0];
  return `<button type="button" class="sm tintNext" data-tint-next="${key}" style="--tint:${now.ui}" aria-label="${label}" data-tip="${label} · 点击换下一种"><i></i>${short}</button>`;
}
function bindTintPicker(root) {
  root.querySelectorAll('[data-tint-next]').forEach(b => b.onclick = () => {
    const key = b.dataset.tintNext, {list} = TINTS[key], n = ((SETTINGS[key] || 0) + 1) % list.length;
    SETTINGS[key] = n; saveSettings();
    b.style.setProperty('--tint', list[n].ui);
  });
}
// 存档里的绳只是坐标。颜色另存一份，用开头两个点指认，合并和续接绳子时不会对错号。
const ropeTag = flat => flat.slice(0, 6).join();
const flatRope = l => l.pts.slice(0, 2).flatMap(p => p.toArray()).map(v => Math.round(v * 100) / 100);
const laidColors = () => Object.fromEntries(game.lines.filter(l => !l.permanent && l.color && l.pts.length > 1).map(l => [ropeTag(flatRope(l)), l.color]));
const cleanLaidColors = o => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).slice(0, 2000)
  .filter(([k, n]) => k.length < 120 && Number.isInteger(n) && n > 0 && ROPE_COLORS[n]));
function spawnGlow(pos, dir = null, litAt = Date.now(), id = null, color = id ? netColor(id, GLOW_COLORS) : 0) {
  color = glowColorOf(color);
  const mesh = new THREE.Mesh(glowGeometry, new THREE.MeshBasicMaterial({color:GLOW_COLORS[color].body}));
  mesh.position.copy(pos); mesh.rotation.set(Math.random() * 3, 0, Math.random() * 3);
  worldGroup.add(mesh);
  game.glowsticks.push({mesh, pos:mesh.position, vel:dir?.clone().multiplyScalar(.6), settled:!dir, litAt, id, color, strength:1});
}
function removeGlow(g) {
  const i=game.glowsticks.indexOf(g);
  if (i<0) return;
  worldGroup.remove(g.mesh); g.mesh.material.dispose(); game.glowsticks.splice(i,1);
}
function interact() {
  const d = game.diver;
  if (game.school?.interact()) return;
  if (DiveGuide.needsRelease) {
    d.onLine = false; d.lineInfo = null; audio.click(.08); DiveGuide.next(); return;
  }
  if (d.tow) return CoopTrade.releaseTow();
  const peer=game.coop && !DiveGuide.needsGrip && CoopTrade.target();
  if (peer) return CoopTrade.open(peer);
  const at = atSurfaceCenote();
  if (at) { surfaceOut(at); return; }
  if (!DiveGuide.needsGrip) {
    const st = nearStaged(d.pos, 1.8);
    if (st) { if (!fumbled('解开气瓶')) pickStaged(st); return; }
    const cp = nearCorpse(d.pos, 2.5);
    if (cp) { openCorpseModal(cp); return; }
  }
  if (d.onLine) { d.onLine = false; audio.click(0.08); UI.toast('松开引导绳'); return; }
  const np = new THREE.Vector3();
  const near = LineIndex.nearest(d.pos, 1.6, np);
  if (near) {
    if (fumbled('抓住绳子')) return;
    d.onLine = true; d.lineInfo = { seg: near.seg, point: np };
    audio.click(0.1);
    if (!DiveGuide.grabbedLine()) UI.toast('握住引导绳：' + (IS_TOUCH ? '推摇杆' : K('fwd') + '/' + K('back')) + ' 沿绳移动');
    return;
  }
  if (Rescue.drop()) UI.toast('已把遗体放在这里，回头还能找到');
}
// 完全拟真：不给“该怎么做”的建议，只留潜水电脑 / 仪表本身会报的内容
// 潜水学校的考试同样不给操作建议。
const advising = () => DIFF().advice && !game.school?.run?.exam;
function advise(text, kind, ms) { if (advising()) UI.toast(text, kind, ms); }
// HPNS 手抖：抓绳、取瓶、挂瓶、系线这些精细动作偶尔失手，再试一次即可
function fumbled(what) {
  const d = game.diver;
  if (!(d.fumble > 0) || Math.random() >= d.fumble) return false;
  audio.click(0.05);
  UI.toast(tipR('手抖得厉害，没' + what + ' —— 再试一次', '没' + what), 'warn', 2200);
  return true;
}
function tipR(full, bare) { return advising() ? full : bare; }
function waterTemp(depth) {
  const d = Math.max(0, depth);
  // 水面约 25.0°C，随下潜深度持续降温；经过温跃/盐跃带降温加快，百米极渊降至约 6~9°C（纯环境读数，暂无负面效果）
  return 25.0 - 4.2 * smooth(0, 26, d) - 4.0 * smooth(18, 42, d) - 7.3 * smooth(35, 105, d) - 3.5 * smooth(95, 145, d);
}
function atSurfaceCenote() {
  const p = game.diver.pos;
  if (p.y < -1.0) return null;
  if (SEA) return SEA.exit(p);
  for (const c of game.world.cenotes) if (Math.hypot(p.x - c.x, p.z - c.z) < c.R + c.bell) return c;
  return null;
}
function dayAt(p) {
  if (p.y > 0) return 1;
  if (game.sea) return game.sea.dayAt(p);
  if (p.y <= DAY_END_Y) return 0;
  let edge = Infinity;
  for (const c of game.world.cenotes) {
    edge = Math.min(edge, Math.hypot(p.x - c.x, p.z - c.z) - (c.R + c.bell * 0.6));
  }
  return smooth(DAY_END_Y, DAY_FADE_Y, p.y) * Math.exp(-Math.max(0, edge) * 0.13 + p.y * 0.028);
}

// ---------- 深度幻觉 3D 表现（幻影潜水员轮廓 + 虚幻浮光微粒 + 幻听） ----------
// 幻觉本身只靠画面和声音表现，不用文字去解说；文字只告诉玩家现在该怎么做
const _haNp = new THREE.Vector3();
function hallucAdvice(d) {
  if ((d.co2 || 0) > 0.4) return '停下来，按住 ' + K('calm') + ' 慢慢呼吸';
  if (!d.onLine && LineIndex.nearest(d.pos, 2.5, _haNp)) return '按 ' + K('interact') + ' 握住引导绳';
  if (!d.onLine && LineIndex.nearest(d.pos, 10, _haNp)) return '回到引导绳旁边';
  if (d.ceil > 0) return '慢慢往上游，到减压停留深度';
  return '往上游几米，放慢动作';
}
function createHallucFX() {
  const group = new THREE.Group();
  // 1) 幻影潜水员剪影（深水氮醉时在远处/余光中现身，直视或靠近便如烟消散）
  const phantom = new THREE.Group();
  const silMat = new THREE.MeshBasicMaterial({ color: 0x2a6c82, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xaaf2ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.05, 6, 10), silMat);
  body.rotation.x = Math.PI * 0.42;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), silMat);
  head.position.set(0, 0.24, -0.78);
  const finL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.65), silMat);
  finL.position.set(-0.16, -0.18, 0.92); finL.rotation.x = 0.2;
  const finR = finL.clone(); finR.position.x = 0.16;
  // 幻影"远方手电光球"
  const glowOrb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), coreMat);
  glowOrb.position.set(0, 0.16, -0.96);
  phantom.add(body, head, finL, finR, glowOrb);
  phantom.visible = false;
  group.add(phantom);

  // 2) 虚幻浮光粒子（36 个漂浮的幽蓝/紫罗兰幻觉光斑）
  const N = 36;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const seeds = [];
  for (let i = 0; i < N; i++) {
    const a = Math.random() * 6.283, r = 3.5 + Math.random() * 14, y = (Math.random() - 0.5) * 9;
    seeds.push({ a, r, y, sp: 0.12 + Math.random() * 0.28, ph: Math.random() * 6.283 });
    const hue = Math.random();
    col[i * 3] = hue < 0.5 ? 0.35 : 0.72;
    col[i * 3 + 1] = hue < 0.5 ? 0.85 : 0.42;
    col[i * 3 + 2] = 1.0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const moteMat = new THREE.PointsMaterial({ size: 0.26, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const motes = new THREE.Points(geo, moteMat);
  motes.frustumCulled = false;
  motes.visible = false;
  group.add(motes);
  scene.add(group);

  let phTimer = 6, phLife = 0, phMax = 5, phAlpha = 0;
  let adviceT = 8, ghostSoundT = 10, pulse = 0;
  const phPos = new THREE.Vector3(), phDrift = new THREE.Vector3();

  return {
    get pulse() { return pulse; },
    reset() {
      phantom.visible = false; motes.visible = false;
      phLife = 0; phAlpha = 0; pulse = 0; phTimer = 6; adviceT = 8; ghostSoundT = 10;
    },
    update(dt, d, camP, fwd) {
      const h = d.halluc || 0;
      const diving = game.state === 'diving' && !game.paused;
      if (!diving || h < 0.08) {
        phantom.visible = false; motes.visible = false;
        pulse = damp(pulse, 0, 3, dt);
        return;
      }
      // 1) 更新虚幻浮光粒子
      motes.visible = h > 0.16;
      if (motes.visible) {
        const arr = geo.attributes.position.array;
        const t = game.t;
        for (let i = 0; i < N; i++) {
          const s = seeds[i];
          const ang = s.a + t * s.sp * 0.22;
          arr[i * 3] = camP.x + Math.cos(ang) * s.r;
          arr[i * 3 + 1] = camP.y + s.y + Math.sin(t * s.sp + s.ph) * 1.4;
          arr[i * 3 + 2] = camP.z + Math.sin(ang) * s.r;
        }
        geo.attributes.position.needsUpdate = true;
        moteMat.opacity = clamp((h - 0.15) * 0.65, 0, 0.55) * (0.65 + 0.35 * Math.sin(t * 1.9));
      }

      // 2) 幻影潜水员 / 远方虚幻手电光（深度越深出现越频繁）
      if (phLife > 0) {
        phLife -= dt;
        phPos.addScaledVector(phDrift, dt);
        phantom.position.copy(phPos);
        phantom.position.y += Math.sin(game.t * 1.8) * 0.18;
        phantom.lookAt(camP);
        // 直视或太近时立刻开始消散（余光幻觉特征！）
        const toP = tmpV2.subVectors(phPos, camP);
        const dist = toP.length();
        const lookDot = dist > 0.1 ? toP.dot(fwd) / dist : 1;
        if (dist < 6.5 || (lookDot > 0.96 && dist < 13)) phLife = Math.min(phLife, 0.45);
        const env = Math.sin(clamp(phLife / phMax, 0, 1) * Math.PI);
        phAlpha = damp(phAlpha, env * clamp(h * 0.65, 0.15, 0.55), 4, dt);
        silMat.opacity = phAlpha * 0.45;
        coreMat.opacity = phAlpha * (0.65 + 0.35 * Math.sin(game.t * 5.3));
        phantom.visible = phAlpha > 0.015;
      } else {
        phantom.visible = false;
        phTimer -= dt * (0.6 + h * 1.8);
        if (phTimer <= 0 && h > 0.28) {
          phTimer = 9 + Math.random() * 14;
          // 在前方偏侧（余光方向）或前方黑暗处生成幻影
          const sideAng = (Math.random() < 0.5 ? 1 : -1) * (0.32 + Math.random() * 0.48);
          const dist = 10 + Math.random() * 10;
          const dir = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), sideAng);
          phPos.copy(camP).addScaledVector(dir, dist);
          phPos.y += (Math.random() - 0.5) * 4;
          phDrift.set((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.6);
          phMax = 3.5 + Math.random() * 4.0;
          phLife = phMax;
          phAlpha = 0;
          pulse = Math.min(1, pulse + 0.45 * h);
        }
      }

      // 3) 幻听（声音本身就是表现）；幻觉明显时偶尔给一句该怎么做的提示，不解说看到/听到了什么
      pulse = damp(pulse, 0, 1.1, dt);
      adviceT -= dt;
      if (adviceT <= 0 && h > 0.38 && pulse > 0.2) {
        adviceT = 40 + Math.random() * 20;
        advise(hallucAdvice(d), 'warn', 4500);
      }
      ghostSoundT -= dt * (0.5 + h * 1.5);
      if (ghostSoundT <= 0 && h > 0.35) {
        ghostSoundT = 10 + Math.random() * 15;
        const r = Math.random();
        pulse = Math.min(1, pulse + 0.3 * h);
        if (r < 0.38) audio.cave('tick', 0.45 + h * 0.4);
        else if (r < 0.72) audio.cave('rumble', 0.5 + h * 0.5);
        else if (!wristMode()) audio.beep(1250 + Math.random() * 700, 1, 0.025 + h * 0.02);
      }
    },
  };
}
const hallucFX = createHallucFX();

// ---------- 主循环 ----------
let scrapeLv = 0, scrapeHold = 0, scrapeTgt = 0, dpvNeedBatCd = 0;
let hudTimer = 0, cullTimer = 0, exploreTimer = 0, caveSoundT = 8, beepT = 0, heartT = 0, hudShook = false;
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), lightDir = new THREE.Vector3(0, 0, -1), beamDir = new THREE.Vector3(0, 0, -1);
let exposure = 1, bounceInit = false;
// 全局照明（自由观察模式）：固定曝光、远雾密度与颜色（颜色须与 40_render 的 CD_FLOOD_FOG 一致）
const FLOOD_EXPOSURE = 1.0, FLOOD_FOG_DEN = 0.0085, FLOOD_FOG = [0.05, 0.095, 0.105];

let framesReady = false, frameRequest = 0, lastFrameAt = 0, nextFrameAt = 0, idleMusicTimer = 0;
function gameplayPaused() { return game.paused; }
function resetFrameTiming() { lastFrameAt = nextFrameAt = 0; }
function requestGameFrame() {
  if (framesReady && !frameRequest && !document.hidden && game.state !== 'dead') frameRequest = requestAnimationFrame(loop);
}
function stopGameFrames() {
  if (frameRequest) cancelAnimationFrame(frameRequest);
  frameRequest = 0;
  resetFrameTiming();
}
function syncIdleMusic() {
  const needed = !document.hidden && audio.musicSys && (gameplayPaused() || QualitySwitch.busy || game.state === 'dead');
  if (needed && !idleMusicTimer) idleMusicTimer = setInterval(() => audio.musicSys.tick(), 125);
  else if (!needed && idleMusicTimer) { clearInterval(idleMusicTimer); idleMusicTimer = 0; }
}
function loop(now) {
  frameRequest = 0;
  if (document.hidden || game.state === 'dead' || QualitySwitch.busy) return;
  if (needsLandscape()) {
    if (game.state === 'menu') return; // resize 会在转回横屏时重启绘制
    if (game.state === 'diving' && !game.paused) {
      if (IS_TOUCH) resetTouch();
      pause();
    }
  }
  if (gameplayPaused()) { post.render(scene, camera); return; }
  // 主菜单与出水卡片只是背景：触屏 15 帧，电脑在「自动」帧率下 30 帧，省电也少发热。
  const idleScene = game.state === 'menu' || game.state === 'surface';
  const fps = idleScene ? (MOBILE_RENDER ? 15 : SETTINGS.fps === '60' ? 60 : 30)
    : SETTINGS.fps === '30' ? 30 : SETTINGS.fps === '60' ? 60 : MOBILE_RENDER ? 30 : 0;
  if (!fps || now + 1 >= nextFrameAt) {
    const interval = fps ? 1000 / fps : 0;
    if (!nextFrameAt || now >= nextFrameAt + interval) nextFrameAt = now;
    nextFrameAt += interval;
    const elapsed = lastFrameAt ? (now - lastFrameAt) / 1000 : 0;
    const dt = lastFrameAt ? clamp(elapsed, 0.001, idleScene ? 0.12 : 0.05) : 1 / 60;
    lastFrameAt = now;
    if (!idleScene) adaptive.sample(elapsed, fps || 60);
    // 某一帧出错也要接着画，不能让整个画面停在那里等玩家点鼠标
    try { frame(dt, elapsed); } finally { requestGameFrame(); }
    return;
  }
  requestGameFrame();
}

function frame(dt, elapsed = dt) {
  game.t += dt;
  U.uTime.value = game.t;
  if (game.state==='shore' && Dock.walking() && !document.hidden) {
    const minutes = dt*TS/60;
    game.clockMinutes += minutes;
    Deco.step(game.diver.T,0,minutes);
    game.diver.cns *= Math.pow(.5,minutes/90);
  }
  updateDaylight(game.clockMinutes);
  if (SEA) SEA.daylight();
  if (audio.musicSys) audio.musicSys.tick();   // 音乐循环接力（暂停、过场、死亡画面中也要继续）
  // 单人丢弃确认沿用原生确认框的暂停效果，联机时保持同步。
  if (!game.coop && game.packOpen && $('stationConfirm').open) return;
  const d = game.diver;
  let narc = 0, co2 = 0, halluc = 0, tunnel = 0, haloD = 0, fadeV = 0, desat = 0, dmg = 0, blur = 0;
  if (game.state === 'surface') {
    // 站在平台上看着水面（出水后）
    camera.position.copy(d.pos); camera.position.y += Math.sin(game.t * 1.3) * 0.006;
    camera.rotation.set(d.vp + Math.sin(game.t * 0.4) * 0.012, d.vy + Math.sin(game.t * 0.21) * 0.035, 0);
  }
  if (game.state === 'menu' || game.state === 'surface' || game.state === 'loading' || game.state === 'shore') {
    if (game.state === 'shore') Dock.update(dt);
    else if (game.state !== 'surface') placeMenuCamera(game.t);
    if (game.state === 'menu') HoloMap.tick(dt);
    // 岸上整备接着放《岸灯》。出水、遇难和联机刷新后都从这里重新响起，跳水时由 start() 淡出。
    if (audio.musicSys && (game.state === 'menu' || game.state === 'shore')) { audio.musicSys.startMenu(); audio.musicSys.updateMenu(); }
    U.uLCol.value.set(0, 0, 0);
    flashlight.intensity = 0; spill.intensity = 0;
    exposure = damp(exposure, 0.85, 2, dt);
    U.uScat.value = 0.0025; U.uFogDen.value = 0.028; U.uSiltScat.value = 0; U.uTurb.value = 0;
    audio.dpv(0); audio.tinnitus(0); audio.updateWaterFlow(dt, { level: 0 });
    if (Math.abs(camera.fov - SETTINGS.fov) > 0.05) { camera.fov = SETTINGS.fov; camera.updateProjectionMatrix(); }
  } else if (game.state === 'diving' && !game.paused) {
    applyDesktopLook(dt);
    if (game.observer) updateObservation(dt);
    else updateDiving(dt, elapsed);
  } else if (cine) {
    fadeV = cineUpdate(dt);
  } else if (game.state === 'dying') {
    game.deathT += dt;
    fadeV = smooth(0.5, 4.5, game.deathT); desat = smooth(0, 2.5, game.deathT);
    d.pitch = damp(d.pitch, -0.2, 0.5, dt);
    d.vel.multiplyScalar(Math.exp(-dt)); d.pos.addScaledVector(d.vel, dt);
    if (game.deathT > 1 && heartT <= 0 && game.deathT < 4) { audio.heartbeat(0.7 * (1 - game.deathT / 4)); heartT = 0.9 + game.deathT * 0.5; }
    heartT -= dt;
    if (game.deathT > 5) showDeath();
  }
  if (game.state === 'dead') {
    audio.dpv(0); audio.tinnitus(0); audio.updateWaterFlow(dt, { level: 0 });
    renderer.setRenderTarget(null);
    renderer.clear(true, true, false);
    return;
  }

  if (game.state==='menu' && !$('menu').classList.contains('hidden')) {
    // 岸站桌面完全遮住水下场景，保留音乐和计时，关闭面板后再绘制。
    if ($('panel').matches('.station:not(.hidden)') || $('coopDialog')?.open) return;
    if (!SEA && TitleDive.draw(game.t)) return;     // 第二水域的主菜单直接用实景
  } else if (game.state!=='menu') TitleDive.release();
  if (game.state !== 'diving' || game.paused) Nav.hideMark();
  if (game.observer) {
    camera.position.copy(d.pos);
    camera.rotation.set(d.vp, d.vy, 0);
    if (camera.fov !== SETTINGS.fov) { camera.fov = SETTINGS.fov; camera.updateProjectionMatrix(); }
    if (!game.paused && Nav.dest) {
      camera.updateMatrixWorld();
      Nav.update(dt, d);
    }
    audio.tinnitus(0);
    hallucFX.reset();
  } else if (game.state === 'diving' || game.state === 'dying' || cine) {
    // 相机
    const bob = d.kicking ? Math.sin(game.t * (d.boosting ? 7 : 4.5)) * (d.boosting ? 0.025 : 0.012) : Math.sin(game.t * 0.8) * 0.01;
    camera.position.copy(d.pos); camera.position.y += bob;
    narc = d.narc;
    co2 = d.co2 || 0;
    halluc = clamp((d.halluc || 0) + hallucFX.pulse * 0.35, 0, 1);
    const sw = narc * 0.048 + co2 * 0.022;
    const vert = game.state === 'diving' ? (d.vertigo || 0) : 0, spin = d.spinDir || 1;
    const wobble=Math.sin(game.t*.43)*sw+Math.sin(game.t*.91)*halluc*.035
      +vert*(spin*.16+Math.sin(game.t*.7)*.13+Math.sin(game.t*1.9)*.04);
    if (!Attitude.active(d)) d.roll=damp(d.roll,clamp(-d.vel.dot(Attitude.right(d,tmpV))*.03,-.06,.06),2,dt);
    // HPNS：高频细颤（和氮醉那种慢悠悠的漂移不同），肌肉抽动时视线猛地一跳
    const shake = game.state === 'diving' ? smooth(0.25, 1.0, d.hpns || 0) * 0.006 : 0, jerk = (d.jerk || 0) * 0.07;
    Attitude.camera(d,camera.quaternion);
    camera.rotateX(Math.sin(game.t*.53)*sw*.55+Math.cos(game.t*.87)*halluc*.02+Math.sin(game.t*1.13)*vert*.05
      +hpnsTremor(game.t,1.7)*shake+d.jerkY*jerk);
    camera.rotateY(Math.sin(game.t*.31)*sw+Math.sin(game.t*.67)*halluc*.025+Math.sin(game.t*.77)*vert*.06
      +hpnsTremor(game.t,4.1)*shake+d.jerkX*jerk);
    camera.rotateZ(wobble+hpnsTremor(game.t,.6)*shake*.5);
    const narcTunnel = smooth(0.32, 1.55, narc) * 0.74;
    const co2Tunnel = smooth(0.16, 0.92, co2) * 0.86;
    tunnel = clamp(Math.max(
      d.hypoxia * 1.1,
      smooth(0.08, 1, d.oxRisk) * 0.9,
      d.stress > 0.55 ? (d.stress - 0.55) * 0.85 : 0,
      narcTunnel,
      co2Tunnel,
      game.state === 'dying' ? 0.85 : 0,
      vert * 0.4,
      game.state === 'diving' ? sqState.k * 0.3 + (sqState.stuck > 0 ? 0.32 : 0) : 0
    ), 0, 1.0);
    // 视野收窄时同步轻微收紧真实 FOV（带来压迫窒息的生理视场收缩感）
    const targetFov = SETTINGS.fov - smooth(0.18, 0.95, tunnel) * 10.5 + Math.sin(game.t * 1.1) * (narc * 1.1 + co2 * 0.9);
    if (Math.abs(camera.fov - targetFov) > 0.04) {
      camera.fov = damp(camera.fov, clamp(targetFov, 48, 100), 3.5, dt);
      camera.updateProjectionMatrix();
    }
    // 深度氮醉 / 碳醉 / 幻觉触发渐进式耳鸣
    const tinLv = game.state === 'diving'
      ? clamp(Math.max(smooth(0.45, 1.50, narc) * 0.72 + smooth(0.28, 0.92, co2) * 0.65 + hallucFX.pulse * 0.42, smooth(0.12, 0.85, d.ear || 0) * 0.8, smooth(0.05, 0.8, d.oxRisk) * 0.85), 0, 1)
      : (game.state === 'dying' ? clamp(1 - game.deathT / 4, 0, 0.7) : 0);
    audio.tinnitus(tinLv);
    if (game.state === 'diving' && sqState.stuck > 0 && sqState.stuck < 0.38) {
      const envS = 1 - sqState.stuck / 0.38;
      camera.position.x += Math.sin(sqState.stuck * 34) * 0.012 * envS;
      camera.position.y += Math.cos(sqState.stuck * 28) * 0.008 * envS;
    }
    haloD = SEA ? 0 : Math.max(0, 1 - Math.abs(d.pos.y - HALO_Y) / 1.1);
    dmg = game.dmg || 0; game.dmg = Math.max(0, (game.dmg || 0) - dt * 2);
    blur = Math.max(
      d.dcs > 40 ? smooth(40, 100, d.dcs) : 0,
      smooth(0.55, 1.55, narc) * 0.65,
      smooth(0.32, 0.95, co2) * 0.75,
      hallucFX.pulse * 0.35,
      vert * 0.55
    );
    if (game.state === 'diving' || game.state === 'dying') {
      // 非致命症状仍会压暗画面，保留看清气瓶与返程方向的余地。
      const dim=casualDive() && !d.outOfGas && !(d.ccrOn && CCR.failure(d.loop)) ? .34 : .85;
      fadeV = Math.max(fadeV, dim*Math.max(d.hypoxia,clamp(d.co2Hold/16,0,1),clamp(d.hpnsHold/15,0,1),smooth(.55,1,d.oxRisk)), d.sleep*.97);
    }
    hallucFX.update(dt, d, camera.position, tmpV.set(0, 0, -1).applyQuaternion(camera.quaternion));
  } else {
    hallucFX.reset();
  }
  DiveGuide.updateMarker();

  // 灯光与水体 uniform
  if (SEA) SEA.float();
  const dayC = dayAt(camera.position);
  U.uCamDay.value = dayC;
  // 自由观察模式的全局照明：开关时短暂渐变；离开观察模式立即归零（菜单、正式下潜都不受影响）
  let flood = game.observer ? damp(U.uFlood.value, SETTINGS.observeFlood ? 1 : 0, 6, dt) : 0;
  if (flood < 0.002) flood = 0; else if (flood > 0.998) flood = 1;
  U.uFlood.value = flood;
  let hall = 0;
  if (flood > 0) {
    const p = camera.position;
    for (const n of game.world.nodes) if (n.formation) {
      const r2 = ((p.x-n.x)/n.rx)**2 + ((p.y-n.y)/n.ry)**2 + ((p.z-n.z)/n.rz)**2;
      hall = Math.max(hall, 1 - smooth(.78, 1.6, r2));
    }
  }
  U.uHall.value = hall;
  scene.background.setRGB(FLOOD_FOG[0] * flood, FLOOD_FOG[1] * flood, FLOOD_FOG[2] * flood);   // 与着色器里的远雾同色，剔除距离外的空像素不再是黑洞
  // 全局照明下深渊也不再压暗
  const abyssDark = abyssWaterDarkness(game.world.hiddenAbyss, camera.position) * (1 - flood);
  U.uAbyssDark.value = abyssDark;
  updateLightsAndWater(dt, dayC, abyssDark);
  if (SEA) SEA.water(dt, dayC); else Pond.update(dt, camera.position);

  // 粒子/气泡/淤泥/鱼
  const camP = camera.position;
  sky.visible = SEA ? SEA.air : camP.y > -0.2; sky.position.copy(camP);
  particles.visible = SEA ? !SEA.air : camP.y < 0.05;
  audio.air(smooth(-0.1, 0.25, camP.y), dt);
  particles.material.uniforms.uDrift.value.set(game.t * 0.05, -game.t * 0.02, game.t * 0.03);
  particles.material.uniforms.uSilt.value = clamp(silt.vis * 1.2, 0, 1);
  particles.material.uniforms.uPx.value = post.h * 0.9;
  silt.mat.uniforms.uPx.value = post.h;
  silt.mat.uniforms.uTanHalf.value = Math.tan(camera.fov * Math.PI / 360);
  silt.gmat.uniforms.uPx.value = post.h;
  bubbles.update(dt);
  silt.update(dt, camP, game.state === 'diving' && !game.paused ? siltFlowCtx() : null);
  // 区块距离剔除
  cullTimer -= dt;
  if (cullTimer <= 0) {
    cullTimer = 0.25;
    cullStaged(camP);
    if (!SEA) caveVisibility.update(camP,game.observer,adaptive.detail);
    // 手电阴影只让灯周围 25 米内的岩体投射；更远的只接收阴影，不再画进阴影图。
    if (flashlight.intensity > 0) {
      const lamp = flashlight.position;
      for (const c of shadowCasters) {
        const on = c.center.distanceTo(lamp) - c.radius < SHADOW_CAST_R;
        if (c.mesh.castShadow !== on) { c.mesh.castShadow = on; shadowLast.dirty = true; }
      }
    }
  }

  updateFlowstoneLod(camP,adaptive.detail);
  if (FLOW_LOD.changed) { FLOW_LOD.changed=false; shadowLast.dirty=true; }
  wallLife.update(camP,silt.t,FLOW_LOD.view);
  const fishActive = game.state === 'diving' && !game.paused;
  if (!game.paused) fish.update(dt, camP, fishActive ? tmpV.set(0, 0, -1).applyQuaternion(camera.quaternion) : null,
    fishActive && d.dpvThrust > .1);
  if (abyssFish) abyssFish.update(dt, camera, fishActive,FLOW_LOD.view);
  if (whaleFall) {
    const dormant=whaleFall.wake.value<0;
    whaleFall.update(fishActive ? dt : 0, camP, post.h);
    U.uFall.value.w = whaleFall.wake.value;
    if(dormant&&fishActive&&!game.observer&&!d.dead&&whaleFall.wake.value>=0) DiveProfile.awaken();
  }
  deepLife.update(fishActive ? dt : 0, camP, camera, fishActive && !game.observer && !d.dead ? d : null,FLOW_LOD.view);
  updateGlowsticks(dt);
  Signs.update(dt);
  if (!game.observer) updateCorpses(dt);
  if (game.coop?.trip.shared) Rescue.update(dt);

  // 后期参数
  const pc = post.mComp.uniforms;
  const lightOn = U.uLCol.value.lengthSq() > 0;
  const tH = game.lightHitT || 30;
  const lampLit = lightOn ? clamp(0.1 * Math.pow(tH, 1.2), 0.35, 3.6) : 3.6;
  const target = lerp(SEA ? SEA.exposure(lampLit, dt) : lerp(lampLit, 0.8, smooth(0.0, 0.55, dayC)), FLOOD_EXPOSURE * lerp(1, 0.7, smooth(0.0, 0.55, dayC)), flood);
  // 过水线的一刻眼睛先收住，半秒多放开：水上水下亮度不同，不能一帧就跳过去
  const above = camP.y > 0; if (!SEA && above !== Pond.air) { if (!above) { exposure *= .74; Pond.open = .9; post.mAdapt.uniforms.uReset.value = 1; } Pond.air = above; }
  Pond.open = Math.max(0, Pond.open - dt);
  exposure = SEA ? SEA.adapt(exposure, target, dt) : damp(exposure, target, target < exposure ? 2.2 : Pond.open ? 3.4 : 0.9, dt);
  // 眼睛适应（GPU 上按实际画面亮度算，见 Post）：画面整体太亮时（如扬起的淤泥被灯照亮）压低曝光；
  // 淤泥越浓、墙越看不见，越是完全按画面亮度来适应。全局照明时画面本就均匀明亮，固定曝光
  // 海里从过场开始就适应，和随后的潜水画面接得上；等到过场结束才打开，亮度会跳一下
  const eyeOn = (game.state === 'diving' || game.state === 'dying' || !!cine && (SEA || !above)) && flood < 0.5;
  pc.uEyeOn.value = eyeOn ? 1 : 0;
  // 站在岸上不戴面镜，跳水时才扣上；边缘的彩边也是隔着面镜和水才有
  if (!SEA) { const off = game.state === 'shore' || game.state === 'surface'; pc.uMask.value = damp(pc.uMask.value, off ? 0 : 1, off ? 5 : 9, dt); pc.uLens.value = damp(pc.uLens.value, camP.y > 0 ? .15 : 1, 9, dt); }
  pc.uTime.value = game.t; pc.uExposure.value = Math.min(exposure, lerp(3.6, 0.85, abyssDark)); pc.uNarc.value = narc; pc.uCo2.value = co2; pc.uHalluc.value = halluc; pc.uTunnel.value = tunnel; pc.uHaloD.value = haloD;
  pc.uFade.value = fadeV; pc.uDesat.value = desat; pc.uDamage.value = dmg; pc.uBlur.value = blur;
  pc.uVert.value = game.state === 'diving' ? (d.vertigo || 0) : 0; pc.uSpin.value = d.spinDir || 1;
  pc.uGrain.value = (lerp(0.025 + (1 - smooth(0, 0.3, dayC)) * 0.03, 0.014, abyssDark) + narc * 0.028 + co2 * 0.025 + halluc * 0.02) * (1 - 0.6 * flood);
  game.coop?.render(dt);
  if (game.school) { game.school.tick(dt); game.school.render(dt); }
  post.render(scene, camera, dt);
  if (SEA) { SEA.frame(dt, fishActive); return; }
  const lamp = d.activeLightKind;
  game.atlas.update(dt, fishActive && !game.school && !game.observer && !d.dead && !cine && !game.mapOpen &&
    !game.packOpen && !game.corpseOpen && !game.stagePickerOpen && !document.hidden &&
    camera.position.y < -.1 && (lamp === 'primary' || lamp === 'backup'));
}

const lightAim = new THREE.Vector3(), lensPos = new THREE.Vector3(), bounceTarget = new THREE.Vector3();
let lightTraceTime = 0, lightTraceHit = 45;
function abyssWaterDarkness(room, p) {
  if (!room || p.y >= room.mouth.y + 20) return 0;
  const radial = Math.hypot((p.x - room.x) / room.rx, (p.z - room.z) / room.rz);
  // 从裂隙末段开始过渡。朝下看到洞厅之前，水已经足够暗。
  return (1 - smooth(room.mouth.y + 12, room.mouth.y + 20, p.y)) * (1 - smooth(1, 1.2, radial));
}
function updateLightsAndWater(dt, day, abyssDark) {
  // 保留近处手势、线标和绳结的照度。全黑时光程每多 10 m，直射光再减约一半。
  U.uBeamLoss.value = .072 * (1 - smooth(.002,.055,day)) * (1 - U.uFlood.value);
  const d = game.diver;
  const L = d.light;
  const diving = game.state === 'diving' || game.state === 'dying' || !!(cine && cine.light);
  const wantDpv = cine
    ? (cine.kind === 'in' ? (cine.splashed && cine.light && d.hasDpv && d.dpvOn) : (cine.ph < 2 && d.dpvHeld))
    : ((game.state === 'diving' || game.state === 'dying') && d.dpvHeld);
  let activeKind = d.activeLightKind;
  if (cine) activeKind = cine.light ? (L.mode === 'backup' ? 'backup' : 'primary') : 'off';
  let I = 0, ang = 0.16, pen = 0.55, col = tmpV2.set(1, 0.96, 0.9);
  const output = d.lampOutput(diving ? activeKind : 'off', dt);
  if (activeKind === 'primary') { I = PRIMARY_I * output; }
  else if (activeKind === 'dpv') { I = DPV_I * output; ang = 0.175; pen = 0.55; col.set(0.95, 0.99, 1.0); }
  else if (activeKind === 'backup') { I = BACKUP_I * output; ang = 0.12; pen = 0.4; col.set(1, 0.88, 0.7); }
  if (game.state === 'dying') I *= Math.max(0, 1 - game.deathT / 4);
  I *= 1 - 0.8 * U.uFlood.value;   // 全局照明时手电只留一个柔和的光斑，不在固定曝光下过曝成一团白
  // 灯在手上或推进器前部：方向跟随视线（带一点手部迟滞），并保证灯头不穿入岩壁/水底泥沙
  if (getDpvBlend() > 0.5) getDpvHeadlightWorldPos(tmpV);
  else {
    d.handPos(tmpV);
    if (abyssDark > 0 && handLight.visible) {
      // 深渊里的悬空光束从画面中的灯头发出。
      handLight.userData.lens.getWorldPosition(lensPos);
      tmpV.lerp(lensPos, abyssDark);
    }
  }
  // 看表时灯跟着左手转开：光束从抬起的灯头射出，前方只剩外圈的散光。
  const turn = Wrist.lampTurn(), raised = turn > 0 ? Wrist.lampPose() : null;
  if (raised) tmpV.lerp(raised.pos, turn);
  let clearance = I > 0 ? WF.field(tmpV.x, tmpV.y, tmpV.z) : 0.3;
  if (clearance < 0.14) {
    let lo = 0, hi = 1;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    const lx = tmpV.x, ly = tmpV.y, lz = tmpV.z;
    for (let it = 0; it < 5; it++) {
      const m = (lo + hi) * 0.5;
      if (WF.field(lerp(cx, lx, m), lerp(cy, ly, m), lerp(cz, lz, m)) >= 0.14) lo = m;
      else hi = m;
    }
    tmpV.set(lerp(cx, lx, lo), lerp(cy, ly, lo), lerp(cz, lz, lo));
    clearance = WF.field(tmpV.x, tmpV.y, tmpV.z);
  }
  const want = lightAim.set(0, 0, -1).applyQuaternion(camera.quaternion).multiplyScalar(14).add(camera.position).sub(tmpV).normalize();
  // HPNS 手抖：黑暗里光束一直在颤
  const trem = game.state === 'diving' ? d.tremor || 0 : 0;
  const shake = v => {
    const a = trem * 0.022;
    v.x += hpnsTremor(game.t, 0.3) * a; v.y += hpnsTremor(game.t, 2.9) * a; v.z += hpnsTremor(game.t, 5.2) * a;
    return v.normalize();
  };
  if (trem > 0) shake(want);
  // lightDir 是视线带迟滞的朝向，推进器跟着它；beamDir 是灯真正照的方向。
  lightDir.lerp(want, 1 - Math.exp(-dt * (trem > 0 ? 9 + 30 * trem : 9))).normalize();
  beamDir.copy(lightDir);
  if (raised) beamDir.lerp(trem > 0 ? shake(raised.dir) : raised.dir, turn).normalize();
  flashlight.position.copy(tmpV);
  flashlight.target.position.copy(tmpV).addScaledVector(beamDir, 10);
  flashlight.intensity = I; flashlight.angle = ang; flashlight.penumbra = pen; flashlight.color.setRGB(col.x, col.y, col.z);
  const spillD = clamp(clearance - 0.06, 0.05, 0.3);
  spill.position.copy(tmpV).addScaledVector(beamDir, spillD);
  spill.intensity = I > 0 ? 0.9 * I / PRIMARY_I : 0;
  corona.position.copy(tmpV); corona.target.position.copy(flashlight.target.position);
  corona.intensity = I * (activeKind === 'backup' ? 0.12 : 0.2); corona.color.copy(flashlight.color);
  handLight.userData.setLightState(activeKind !== 'dpv' ? I : 0, activeKind === 'backup');
  updateDpvRig(dt, d, lightDir, wantDpv, cine, bubbles, I / PRIMARY_I);
  Wrist.update(dt);
  SwimStroke.update(d,dt);
  const showLeftLamp = dpvRig.visible || (Wrist.visible && d.light.mode !== 'off');
  dpvRig.userData.leftLamp.visible = dpvRig.userData.leftGrip.visible = showLeftLamp;
  handLight.visible = handLight.visible && SwimStroke.lamp > 0 && Wrist.progress < 0.14;
  if (handLight.visible) updateHand(dt);
  // 沿光束做球体追踪，找到光斑位置，放置反弹光
  if (I > 0) {
    lightTraceTime -= dt;
    if (lightTraceTime <= 0) {
      lightTraceTime = MOBILE_RENDER ? 1 / 15 : 0;
      // 主光束 + 四条边缘光线：几何平均距离用于眼睛适应。
      // 抬腕时光斑落在侧壁上，眼睛看的仍是表盘和前方，所以曝光继续按正前方的距离算，表盘不会忽明忽暗。
      lightTraceHit = traceField(tmpV, beamDir, 45);
      let logSum = Math.log(Math.max(0.6, raised ? traceField(tmpV, lightDir, 45) : lightTraceHit));
      for (let r = 1; r < 5; r++) logSum += Math.log(Math.max(0.6, traceField(tmpV, aimRay(lightDir, ang * 0.8, r), 45)));
      game.lightHitT = Math.exp(logSum / 5);
      bounceTarget.copy(tmpV).addScaledVector(beamDir, lightTraceHit - 1);
    }
    if (lightTraceHit < 45) {
      bounce.position.lerp(bounceTarget, bounceInit ? 1 - Math.exp(-dt * 12) : 1); bounceInit = true;
      const att = Math.exp(-.1 * lightTraceHit - U.uBeamLoss.value * Math.max(0,lightTraceHit-2));
      bounce.intensity = I * 0.022 * att;
      bounce.color.setRGB(col.x * 0.95, col.y * 0.92, col.z * 0.85);
    } else bounce.intensity = 0;
  } else { bounce.intensity = 0; bounceInit = false; lightTraceTime = 0; game.lightHitT = 30; }
  U.uLPos.value.copy(flashlight.position);
  U.uLDir.value.copy(beamDir);
  U.uLCone.value.set(Math.cos(ang), Math.cos(ang * (1 - pen)));
  U.uLCol.value.set(col.x, col.y, col.z).multiplyScalar(I / Math.PI);
  const sv = silt ? silt.vis : 0;
  U.uScat.value = lerp(0.00045, 0.00052, abyssDark);
  U.uSiltScat.value = sv * lerp(0.026, 0.0048, abyssDark); U.uTurb.value = sv * 0.45;
  U.uFogDen.value = lerp(0.026 + abyssDark * 0.036 + sv * 0.42 + (d.pos.y < HALO_Y ? -0.006 : 0) + day * 0.03, FLOOD_FOG_DEN, U.uFlood.value);
}

// 在相机空间跟随光束的转向迟滞，保留模型的抬腕角度和内旋角度。
const _hq = new THREE.Quaternion(), _hm = new THREE.Matrix4(), _hv = new THREE.Vector3(), _hz = new THREE.Vector3(), _hup = new THREE.Vector3(0, 1, 0);
const handRest = handLight.quaternion.clone();
let handSway = 0, handSwitchPulse = 0, handTension = 0;
function updateHand(dt) {
  const d = game.diver;
  _hq.copy(camera.quaternion).invert();
  _hv.copy(beamDir).applyQuaternion(_hq);                 // 相机空间里的光束方向
  _hm.lookAt(_hz.set(0, 0, 0), _hv, _hup);
  handLight.quaternion.setFromRotationMatrix(_hm).multiply(handRest);
  const kick = d.kicking ? (d.boosting ? 1 : 0.55) : 0.15;
  handSway += dt * (d.boosting ? 7 : 4.5);
  const b = handLight.userData.base;
  const drop = cine ? cine.drop : 0;   // 爬梯子或双手切换推进器时手放低
  const view = gearScale();
  const narrow = Math.min(1, camera.aspect / 1.18);
  handLight.scale.setScalar(.93 * view * Math.sqrt(narrow));
  const stowDrop = Math.max(smooth(0, .5, getDpvBlend()), 1 - SwimStroke.lamp, smooth(0, .14, Wrist.progress) * .65) * .39 * view;
  // 广角时腕表比灯头更靠近相机，给近端额外留出画面边距。
  const wide = smooth(1, 1.35, view);
  const trem = game.state === 'diving' ? (d.tremor || 0) * .0035 * view : 0;
  const sideSign = Math.sign(b.x) || 1;
  handLight.position.set(
    (b.x - .035 * wide * sideSign) * view * narrow + Math.sin(handSway * .5) * .004 * kick + drop * .05 * sideSign + hpnsTremor(game.t, 3.3) * trem,
    (b.y + .042 * wide) * view + Math.sin(handSway) * .006 * kick - drop * .2 - stowDrop + hpnsTremor(game.t, 6.1) * trem,
    b.z + drop * .06
  );
  handSwitchPulse = Math.max(0, handSwitchPulse - dt * 5.5);
  // 拇指快速压下、缓慢松开；游动和冲刺时其余四指逐渐握紧。
  const press = smooth(1, .67, handSwitchPulse) * smooth(0, .67, handSwitchPulse);
  handLight.userData.setSwitchPulse(press);
  handTension = damp(handTension, d.boosting ? .65 : (d.kicking ? .25 : 0), 12, dt);
  handLight.userData.setGripTension(handTension);
  if (handLight.userData.computerMount.visible) {
    handLight.userData.diveComp.update({
      depth: d.depth,
      diveTime: d.diveTime,
      clockMinutes: game.clockMinutes,
      bar: d.bar,
      ndl: d.ndl,
      ceil: d.ceil,
      bat: d.light.mode === 'backup' ? d.light.bat[d.light.backupIdx] : d.light.bat[0],
      po2: d.gaugePo2, gas: d.gasDef.mix + ' ' + Math.round(d.gasDef.fO2 * 100) + '%',
    });
  }
}
const _ar = new THREE.Vector3(), _au = new THREE.Vector3(), _av = new THREE.Vector3();
function aimRay(dir, a, r) {
  _au.set(0, 1, 0); if (Math.abs(dir.y) > 0.95) _au.set(1, 0, 0);
  _av.crossVectors(dir, _au).normalize(); _au.crossVectors(_av, dir).normalize();
  const ph = (r - 1) * Math.PI / 2;
  return _ar.copy(dir).multiplyScalar(Math.cos(a)).addScaledVector(_av, Math.sin(a) * Math.cos(ph)).addScaledVector(_au, Math.sin(a) * Math.sin(ph));
}
function traceField(o, dir, maxT) {
  let t = 0.3;
  for (let k = 0; k < 48 && t < maxT; k++) {
    const f = WF.field(o.x + dir.x * t, o.y + dir.y * t, o.z + dir.z * t);
    if (f < 0.08) return t;
    t += Math.max(0.15, f * 0.8);
  }
  return maxT;
}
function readWarningSign(d) {
  const ray = tmpV;
  for (const sign of warningSigns) {
    ray.subVectors(sign.pos, d.pos);
    const dist = ray.length();
    if (dist < 0.2 || dist > 8) continue;
    ray.multiplyScalar(1 / dist);
    if (ray.dot(sign.facing) > -0.25 || ray.dot(d.forward(_signLook)) < 0.94) continue;
    if (traceField(d.pos, ray, dist) >= dist) return sign.text;
  }
  return Signs.read(d);
}
const _signLook = new THREE.Vector3();
// 每个像素只算离相机最近的几根荧光棒（照岩壁、水中光晕都按这个上限）。棒越多越卡的问题就此封顶；
// 超出名额的远处棒在入选边界附近渐隐，排名变化时不会突然亮灭。
const GLOW_LIT_MAX = 8, _glowNear = [];
// 身边 6 m 内有还亮着的荧光棒
const glowNearby = p => game.glowsticks.some(g => g.strength > .12 && g.pos.distanceToSquared(p) < 36);
function updateGlowsticks(dt) {
  const sticks=game.glowsticks, now=Date.now();
  if (!sticks.length) return;
  const near=_glowNear; near.length=0;
  for (let i=sticks.length-1;i>=0;i--) {
    const g=sticks[i];
    // 只读现实时间。休息、快进和潜水电脑的时间倍率都不影响寿命。
    g.strength=game.coop?.trip.shared ? 1 : clamp(1-(now-g.litAt)/GLOW_LIFETIME,0,1);
    if (!g.strength) { removeGlow(g); continue; }
    if (!g.settled) {
      g.vel.multiplyScalar(Math.exp(-dt * 1.5)); g.vel.y -= 0.12 * dt;
      g.pos.addScaledVector(g.vel, dt);
      if (WF.field(g.pos.x, g.pos.y, g.pos.z) < 0.05) { WF.grad(g.pos.x, g.pos.y, g.pos.z, _g3); g.pos.x += _g3[0] * 0.05; g.pos.y += _g3[1] * 0.05; g.pos.z += _g3[2] * 0.05; g.settled = true; }
    }
    // 超出水下可见范围的棒仍独立计时，靠近时恢复局部照明。
    const dist2=g.pos.distanceToSquared(camera.position);
    if (game.coop?.trip.shared) g.mesh.visible=dist2<80*80;
    // 落定以后位置不再变，不必每帧重算
    if (g.settled && !g.still) { g.still=true; g.mesh.updateMatrixWorld(true); g.mesh.matrixWorldAutoUpdate=false; }
    if (g.mesh.visible) g.mesh.material.color.copy(GLOW_COLORS[g.color].body).multiplyScalar(g.strength);
    if (dist2>=80*80) continue;
    g.litD2=dist2;
    near.push(g);
  }
  let cut=Infinity;
  if (near.length>GLOW_LIT_MAX) {
    near.sort((a,b)=>a.litD2-b.litD2);
    cut=Math.sqrt(near[GLOW_LIT_MAX].litD2);
    near.length=GLOW_LIT_MAX;
  }
  const data=U.uGlow.value.image.data;
  let n=0;
  for (const g of near) {
    const w=1.65*g.strength*(1-smooth(60*60,80*80,g.litD2))*(cut<Infinity?1-smooth(cut*.75,cut+1e-3,Math.sqrt(g.litD2)):1);
    if (w<=0) continue;
    g.pos.toArray(data,n*4);
    data[n*4+3]=w;
    const c=GLOW_COLORS[g.color];
    data.set(c.halo,(256+n)*4); data.set(c.wall,(512+n)*4);
    n++;
  }
  U.uGlowCount.value=n;
  if (n) U.uGlow.value.needsUpdate=true;
}

// ---------- 潜水员带动的水流（给泥团平流用） ----------
const siltFlow = { p: null, v: null, f: new THREE.Vector3(), kick: 0, dpv: 0, tight: 0 };
let siltTight = 0;   // 洞道有多窄（0 开阔 .. 1 刚好塞下一个人），由 updateDiving 更新
function siltFlowCtx() {
  const d = game.diver;
  siltFlow.p = d.pos; siltFlow.v = d.vel; d.forward(siltFlow.f);
  siltFlow.tight = siltTight;
  siltFlow.kick = d.kicking ? (d.boosting ? 1 : 0.45) * Math.min(1, d.speed / 1.2 + 0.2) : 0;
  siltFlow.dpv = d.dpvThrust > 0.1 ? Math.sqrt(d.dpvThrust) * Math.min(1, 0.4 + d.speed / 2.5) : 0;
  return siltFlow;
}

// ---------- 近底扬沙 ----------
// 身体排开的水、蹼和推进器的水流还没碰到底，就会先把表层细泥掀起来：
// 身下最多，两侧和身后其次，正前下方（压力波先到）只扬起薄薄一层。离底越近、游得越快、开推进器时越明显。
// 洞越窄越容易扬起来：水被身体挤着从四壁边上流过，底面、侧壁甚至洞顶的积泥都会被带起。
const _stG = [0, 0, 0];
// [沿前进方向（× ahead）, 竖直, 侧向, 权重]
const STIR_PROBES = [[0, -0.6, 0, 1], [1, -0.65, 0, 0.6], [0.5, -0.55, 1.0, 0.8], [0.5, -0.55, -1.0, 0.8], [-0.75, -0.6, 0.9, 0.8], [-0.75, -0.6, -0.9, 0.8]];
let stirIdx = 0;
function stirFloor(dt, d, p, tight) {
  const dpv = d.dpvThrust > 0.1;
  const sp = d.speed;
  let power = dpv ? Math.sqrt(d.dpvThrust) * Math.min(1.4, 0.45 + sp * 0.4)
    : d.kicking ? (d.boosting ? 0.5 : 0.22) * Math.min(1.5, sp)
    : sp * 0.06;
  // 窄洞：慢慢挪也会蹭起泥，水流也更集中
  power = Math.max(power * (1 + 2.6 * tight), sp * 0.5 * tight);
  if (power < 0.04) return;
  const range = (dpv ? 3.0 : d.boosting ? 2.0 : 1.5) * (1 + 0.4 * tight);
  const minNy = 0.42 - 1.1 * tight;   // 开阔处只扰动底面，越窄侧壁和洞顶也算
  const ahead = dpv ? 2.2 : 1.25;
  // 水平前进方向：有速度时按实际运动方向，否则按朝向
  let hx = -Math.sin(d.yaw), hz = -Math.cos(d.yaw);
  const hv = Math.hypot(d.vel.x, d.vel.z);
  if (hv > 0.25) { hx = d.vel.x / hv; hz = d.vel.z / hv; }
  const rx = -hz, rz = hx;
  // 每帧轮流探测一半的点（每个点两帧一次，概率按 2·dt 算）
  for (let n = 0; n < 3; n++) {
    const pr = STIR_PROBES[stirIdx]; stirIdx = (stirIdx + 1) % STIR_PROBES.length;
    const a = pr[0] * ahead;
    const qx = p.x + hx * a + rx * pr[2], qy = p.y + pr[1], qz = p.z + hz * a + rz * pr[2];
    if (qy > 0.3) continue;
    const fd = WF.field(qx, qy, qz);
    if (fd > range || fd < -0.6) continue;
    WF.grad(qx, qy, qz, _stG);
    if (_stG[1] < minNy) continue;   // 开阔处只扰动底面和缓坡上的积泥
    const prox = 1 - Math.max(0, fd) / range;
    if (Math.random() < power * prox * prox * pr[3] * 6 * dt * 2) {
      const kk = Math.min(1, power * prox);
      const wall = _stG[1] < 0.42;   // 侧壁 / 洞顶上蹭下来的泥：向洞中间散开，往下沉
      const bx = qx - _stG[0] * fd, by = qy - _stG[1] * fd, bz = qz - _stG[2] * fd;   // 投影到底面上
      const ox = bx - p.x, oz = bz - p.z, ol = Math.hypot(ox, oz) + 0.15;
      const outV = 0.08 + kk * 0.4, back = (dpv ? 0.45 : 0.18) * kk;
      silt.spawn(bx + _stG[0] * 0.15, by + _stG[1] * 0.15, bz + _stG[2] * 0.15, 1,
        wall ? _stG[0] * 0.2 - hx * back : ox / ol * outV - hx * back,
        wall ? _stG[1] * 0.15 - 0.05 : 0.03 + kk * 0.2,
        wall ? _stG[2] * 0.2 - hz * back : oz / ol * outV - hz * back,
        0.9 - 0.4 * tight, 1, { amax: (0.12 + 0.28 * kk) * (1 + 0.6 * tight), s0: 0.3 + 0.25 * kk - 0.08 * tight, maxS: 1.1 + 0.7 * kk, ttl: 24, turb: 0.35 + 0.65 * kk, vw: 0.5 + 0.3 * tight });
    }
  }
}

let earCreakT = 0;
// 上升太快时该怎么做（真实浮力下背心里的气越浮越胀，要先放气）
function ascentAdvice(d) {
  const a = [];
  if (buoyReal() && d.lift > 0.3) a.push('按 ' + K('deflate') + ' 放气');
  if (game.keys.up) a.push('松开上浮键');
  else if (d.dpvThrust > 0 && d.forward(tmpV).y > 0.3) a.push('推进器别朝上');
  a.push(d.ear > 0.3 ? '停一停，等耳压平衡（按住 ' + K('calm') + ' 缓得更快）' : '放慢上升');
  return a.join('，');
}
function readSwimInput(k) {
  const air = performance.now() < wheelAir.until ? wheelAir.dir : 0;
  return {
    f: clamp((k.fwd ? 1 : 0) - (k.back ? 0.6 : 0) + (touch.f < 0 ? touch.f * 0.6 : touch.f), -1, 1),
    s: clamp((+!!k.right - +!!k.left)*.7+touch.s*.7,-1,1),
    roll: +!!(k.rollL||k.ArrowLeft) - +!!(k.rollR||k.ArrowRight)
      + .32 * (+!!k.Side3 - +!!k.Side4),
    twist: touch.turn || 0, twisting: !!touch.twist,
    level: DIFF().id === 'normal' && !!k.level,
    u: (k.up ? 1 : 0) - (k.down ? 1 : 0),
    boost: !!k.boost,
    inflate: !!k.inflate || air > 0, deflate: !!k.deflate || air < 0, calm: !!k.calm,
  };
}

// 自由观察：垂直测距（沿距离场球面追踪），返回到岩壁或水面的距离；null = 超出量程
function observerTrace(p, dir, maxD = 80) {
  let t = 0, prev = 0;
  for (let i = 0; i < 140 && t < maxD; i++) {
    const y = p.y + dir * t;
    if (dir > 0 && y >= 0) return { d: -p.y, water: true };
    const f = WF.field(p.x, y, p.z);
    if (f < 0.03) {
      if (f < 0) {   // 步子迈进了岩层：二分回到表面
        let lo = prev, hi = t;
        for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; if (WF.field(p.x, p.y + dir * m, p.z) < 0) hi = m; else lo = m; }
        t = (lo + hi) / 2;
      }
      return { d: t, water: false };
    }
    prev = t; t += Math.max(0.06, f * 0.9);
  }
  return null;
}
// 关闭穿墙时的移动：分段前进（加速时也不会穿过薄岩壁）+ 与潜水员相同的距离场推离与单调回溯
const obsStep = new THREE.Vector3(), obsGrad = [0, 0, 0];
function observerMove(d, dt) {
  const p = d.pos, ob = game.observer;
  if (!SETTINGS.observeNoclip && ob.pending && WF.field(p.x, p.y, p.z) >= PLAYER_R) ob.pending = false;
  if (SETTINGS.observeNoclip || ob.pending) { p.addScaledVector(d.vel, dt); return; }
  const step = obsStep.copy(d.vel).multiplyScalar(dt), g = obsGrad;
  const n = Math.max(1, Math.ceil(step.length() / 0.3));
  step.multiplyScalar(1 / n);
  for (let i = 0; i < n; i++) {
    p.add(step);
    for (let k = 0; k < 5; k++) {
      const f = WF.field(p.x, p.y, p.z);
      if (f >= PLAYER_R) break;
      WF.grad(p.x, p.y, p.z, g, f < 0.55 ? 0.10 : 0.22);
      let s = (PLAYER_R - f) * 0.9, moved = false;
      for (let b = 0; b < 4; b++) {
        const nx = p.x + g[0] * s, ny = p.y + g[1] * s, nz = p.z + g[2] * s;
        if (WF.field(nx, ny, nz) > f + 1e-4) { p.set(nx, ny, nz); moved = true; break; }
        s *= 0.5;
      }
      const vn = d.vel.x * g[0] + d.vel.y * g[1] + d.vel.z * g[2];
      if (vn < 0) { d.vel.x -= g[0] * vn; d.vel.y -= g[1] * vn; d.vel.z -= g[2] * vn; }
      const sn = step.x * g[0] + step.y * g[1] + step.z * g[2];
      if (sn < 0) { step.x -= g[0] * sn; step.y -= g[1] * sn; step.z -= g[2] * sn; }
      if (!moved) break;
    }
  }
  const ch = Colliders.resolve(p, PLAYER_R * 0.75);
  if (ch) { const vn = d.vel.dot(ch); if (vn < 0) d.vel.addScaledVector(ch, -vn); }
}
// 观察仪读数：深度、离底 / 离顶（或离水面）、航向、俯仰、速度、回起点的距离与方位
function readObserverInstruments(d) {
  const p = d.pos, ob = game.observer, home = ob.shore.drop;
  const inRock = WF.field(p.x, p.y, p.z) < 0;
  const up = inRock ? null : observerTrace(p, 1), down = inRock ? null : observerTrace(p, -1);
  const fwd = d.forward(tmpV);
  const hx = home.x - p.x, hz = home.z - p.z;
  let where = '';
  for (const n of game.world.nodes) if (n.name && n.type !== 'cenote' && ((p.x - n.x) / n.rx) ** 2 + ((p.y - n.y) / n.ry) ** 2 + ((p.z - n.z) / n.rz) ** 2 < 1) where = n.name;
  return {
    depth: d.depth, inRock, where,
    floor: down ? down.d : null, ceil: up ? up.d : null, ceilWater: !!(up && up.water),
    heading: ((-d.vy * 180 / Math.PI) % 360 + 360) % 360,
    pitch: Math.asin(clamp(fwd.y, -1, 1)) * 180 / Math.PI,
    speed: d.vel.length(), vy: d.vel.y,
    home: Math.hypot(hx, hz), homeHeading: ((Math.atan2(hx, -hz) * 180 / Math.PI) + 360) % 360,
    noclip: !!SETTINGS.observeNoclip, pending: !!ob.pending, flood: !!SETTINGS.observeFlood,
  };
}

function updateObservation(dt) {
  const d = game.diver, p = d.pos;
  d.vy = d.yaw; d.vp = d.pitch;
  if (game.mapOpen) d.vel.set(0, 0, 0);
  else {
    const { f, s, u, boost } = readSwimInput(game.keys);
    const motion = d.forward(tmpV).multiplyScalar(f);
    motion.x += Math.cos(d.yaw) * s;
    motion.z -= Math.sin(d.yaw) * s;
    motion.y += u;
    motion.multiplyScalar((boost ? 20 : 5) / Math.max(1, motion.length()));
    d.vel.lerp(motion, 1 - Math.exp(-12 * dt));
    observerMove(d, dt);
    const [minX, minY, minZ, maxX, , maxZ] = game.world.bounds;
    p.set(clamp(p.x, minX, maxX), clamp(p.y, minY, -0.25), clamp(p.z, minZ, maxZ));
  }
  hudTimer -= dt;
  if (hudTimer <= 0) {
    hudTimer = 0.1;
    if (IS_TOUCH) {
      tbSet('tLight', d.light.mode === 'primary' ? '主灯 开' : '主灯', d.light.mode === 'primary' ? 'act' : '');
      tbSet('tClip', SETTINGS.observeNoclip ? '穿墙 开' : '穿墙 关', SETTINGS.observeNoclip ? 'act' : '');
      tbSet('tFlood', SETTINGS.observeFlood ? '照明 开' : '照明 关', SETTINGS.observeFlood ? 'act' : '');
    }
    if (game.hud) {
      const o = readObserverInstruments(d);
      UI.drawObserver(o, (game.t * 2 | 0) % 2 === 0);
      UI.setText('info', '<div class="loc">自由观察模式</div>');
      const controls = IS_TOUCH ? (o.inRock ? SEA ? '岩层内 · 点「回起点」返回潜点' : '岩层内 · 点「回起点」返回天坑' : '')
        : `<kbd>${['fwd', 'left', 'back', 'right'].map(K).join(' ')}</kbd> 移动 · <kbd>${K('up')}</kbd> / <kbd>${K('down')}</kbd> 升降 · <kbd>${K('boost')}</kbd> 加速 · <kbd>${K('battery')}</kbd> 穿墙 · <kbd>${K('level')}</kbd> 全局照明 · <kbd>${K('map')}</kbd> 地图 · <kbd>${K('interact')}</kbd> 回起点`;
      UI.setText('prompt', !IS_TOUCH && o.inRock ? '岩层内 · ' + controls : controls);
      $('prompt').classList.remove('sign-reading');
    }
  }
  if (game.hud) UI.drawCompass(d.vy);
  if (audio.musicSys) audio.musicSys.update(dt, false, true);   // 自由观察模式：播放专属配乐（无限循环）
}

// 减压卡：有减压义务、接近或停在减压站时出现在提示条上方。
// 接近：告诉玩家要停在几米；到站：按键闪烁提示可以快进；快进中：时钟、倍速和进度条
const decoCard = { el: null, key: '', bar: -1, stop: 0, flashT: 0 };
function updateDecoCard(d, atStop, dt) {
  const c = decoCard;
  if (!c.el) c.el = $('decoCard');
  const stop = d.plan.firstStop, off = d.depth - stop;
  const show = !game.observer && !d.plan.pending && (!d.plan.invalid || d.plan.short) && d.violation<=0 && stop>0 && off<9 && off> -1.6;
  if (!show) { if (c.key || c.el.className !== 'hidden') { c.el.className = 'hidden'; c.key = ''; } c.stop = 0; return; }
  const press = IS_TOUCH ? '轻点' : '按 <kbd>' + K('deco') + '</kbd>';
  const mins = Math.max(1, Math.ceil(d.plan.firstTime));
  // 刚到达一个新的减压站：提示音 + 卡片闪一下
  if (atStop && c.stop !== stop) { c.stop = stop; c.flashT = 2.4; audio.beep(1250, 2, 0.035); }
  if (wristMode()) {
    c.el.className = IS_TOUCH && atStop ? 'wristWarp' : 'hidden';
    if (IS_TOUCH) c.el.textContent = decoFF.on ? '停止' : '快进';
    return;
  }
  let state, line;
  if (decoFF.on) {
    state = 'ff';
    line = `⏩ 本站快进中 ×${Math.max(2, Math.round(decoFF.rate / DECO_NORMAL_RATE))} · ${press}取消`;
  } else if (atStop) {
    state = 'ready'; line = ffAsking(d) ? '再按一次 ' + press + '仍然快进' : press + '快进这一站';
  } else if (Math.abs(off) < 1.6) {
    state = 'settle'; line = d.ffStatus || '暂不可快进';
  } else {
    state = 'rise'; line = '上升到 ' + stop + ' m 停留';
  }
  const remain = decoFF.on ? Math.max(0, decoFF.est - decoFF.el) : mins;
  const key = state + '|' + stop + '|' + (decoFF.on ? Math.ceil(remain * 2) : mins) + '|' + line + '|' + (c.flashT > 0);
  if (key !== c.key) {
    c.key = key;
    c.el.className = 'ds-' + state + (c.flashT > 0 ? ' flash' : '');
    c.el.innerHTML = `<div class="dsTop"><span class="dsTag">减压站</span><b>${stop} m</b><span class="dsTime">${decoFF.on ? '还剩 ' + Math.max(0, remain).toFixed(1) + '′' : '停 ' + mins + '′'}</span></div>`
      + `<div class="dsBar"><i></i></div><div class="dsLine">${line}</div>`;
    c.bar = -1;
  }
  c.flashT = Math.max(0, c.flashT - dt);
  const prog = decoFF.on ? clamp(decoFF.el / decoFF.est, 0, 0.98) : 0;
  if (Math.abs(prog - c.bar) > 0.004) { c.bar = prog; c.el.querySelector('.dsBar i').style.transform = 'scaleX(' + prog.toFixed(3) + ')'; }
}

// 直接跟随本次下潜的险情，避免把多个报警压成一个只够混入少量鼓声的分数。
function diveMusicDanger(d, env, day, turn) {
  // 只看正在呼吸的气源。满的备用瓶不能掩盖低气，换瓶后也别再看旧瓶。
  if (d.outOfGas || d.loopAlarm || (!d.airAbove && d.bar < 80)) return true;
  if (env.inCave && !d.hasCCR && d.active === 0 && d.bar < turn) return true;
  if (d.gasUnder > 1 || d.gasOver > 2 || d.lean > 0.2 || d.po2 > 1.4) return true;

  // 浅洞里正常沿绳游动仍放平静段。
  if (env.dark || env.lost || (env.inCave && d.depth > 30)) return true;
  if (day < 0.15 && d.light.mode === 'primary' && d.light.bat[0] < 15) return true;
  // 自己贴底扬起的泥不算险情，训练里安排的泥沙涌来才算。
  if (env.stuck || d.squeezeFit?.blocked || env.squeeze >= 0.35 || SchoolEvents.get('silt')) return true;

  if (!casualDive() && (d.ascRate > 12 || d.ear > 0.3)) return true;
  if (d.ceil > 0 || d.violation > 0.4 || d.dcs > 40 || d.vertigo > 0.25 || d.hpns > 0.2) return true;
  if (d.stress >= 0.35 || d.heart >= 108 || d.narc >= 0.525 || d.co2 > 0.3) return true;
  if (d.halluc > 0.12 || hallucFX.pulse > 0.15 || d.hypoxia > 0.25 || d.oxRisk > 0.1) return true;
  return d.co2Hold > 3 || d.leanHold > 5 || d.hpnsHold > 3;
}

// 真正被夹在中间才算狭窄：贴着洞底或一侧岩壁、另一侧还敞开着，不会让人发慌。
const _tightG = [0, 0, 0];
function hemmedIn(p, open) {
  if (open >= 1.25) return false;
  WF.grad(p.x, p.y, p.z, _tightG, .2);
  return WF.field(p.x + _tightG[0] * 1.25, p.y + _tightG[1] * 1.25, p.z + _tightG[2] * 1.25) < 1.25;
}
function updateDiving(dt, elapsed) {
  const d = game.diver, k = game.keys, inp = readSwimInput(k);
  updateRollTip(dt, inp);
  touch.turn = 0;
  const p = d.pos;
  const day = dayAt(p);
  const np = new THREE.Vector3();
  const nearLine = LineIndex.nearest(p, 12, np);
  const openness = WF.field(p.x, p.y, p.z);
  const atCen = atSurfaceCenote();
  const sqk = updateSqueeze(dt, p, inp, k);
  const env = {
    lineDistance:nearLine?.dist ?? Infinity, squeeze: sqk, passage:sqState.sq, stuck: sqState.stuck > 0,
    dark: d.activeLightKind === 'off' && day < 0.05,
    glow: glowNearby(p),
    silt: silt.vis,
    lost: !nearLine && !d.reel.laying && day < 0.05,
    tight: hemmedIn(p, openness),
    openness,
    inCave: day < 0.25,
    atSurface: !!atCen,
  };
  if (SEA) SEA.env(dt, env, p, day);
  // 握绳：更新最近点
  if (d.onLine) {
    const n2 = LineIndex.nearest(p, 1.8, np);
    if (n2) d.lineInfo = { seg: n2.seg, point: np.clone() }; else { d.onLine = false; UI.toast('手从绳子上滑脱了', 'warn'); }
  }
  LineRetrieve.update(dt);
  const previousDist = d.dist, previousDiveTime = d.diveTime;
  if (d.tow) CoopTrade.pull(dt);
  const wasOut = d.headOut;
  const ev = d.update(dt, inp, env);
  const peak=game.routePeak;
  if (peak && d.maxDepth > -peak.y) {
    peak.index=game.curTrail.length;
    peak.x=p.x; peak.y=-d.maxDepth; peak.z=p.z;
  }
  if (d.headOut !== wasOut) {
    if (d.headOut) { audio.surfaceBreak(); wetLens(); }
    else audio.paddle();
    bubbles.spawn(p.clone().setY(-.35), d.headOut ? 24 : 40, .5);
  }
  if (ev.motor && wristMode()) audio.beep(d.dpvFault?900:1500,2);
  if (ev.motor) UI.toast(ev.motor,d.dpvFault?'bad':'warn',4500);
  const atStop = updateDecoSkip(d, dt, inp, env, ev);
  if (!game.school) DiveProfile.tick(d.diveTime - previousDiveTime, elapsed, d.dist-previousDist, d.maxDepth);
  if (d.squeezeFit?.advice && inp.f>.05 && game.t>=(sqState.nextAdvice||0)) {
    UI.toast(d.squeezeFit.advice+(IS_TOUCH?' · 双指旋转':' · '+K('rollL')+' / '+K('rollR')+' 滚转'),'warn',2300);
    sqState.nextAdvice=game.t+2.5;
  }
  // HPNS：肌肉猛地一抽 —— 装备撞响，踢起泥沙，握着的绳可能脱手
  if (ev.hpnsJerk) {
    audio.clank(0.45);
    game.dmg = Math.max(game.dmg || 0, 0.22);
    if (WF.field(p.x, p.y - 0.7, p.z) < 0.6) silt.spawn(p.x, p.y - 0.5, p.z, 2);
    if (d.onLine && Math.random() < 0.35) { d.onLine = false; d.lineInfo = null; UI.toast('身体猛地一抽，手从绳子上滑脱了', 'warn'); }
  }
  DiveGuide.updatePractice(inp, d.dist - previousDist, nearLine);
  game.clockMinutes += (d.diveTime-previousDiveTime)/60;
  // 呼吸音效与气泡
  const strain = d.bar < 40 ? clamp((40 - d.bar) / 40, 0, 1) : 0;
  // 头在水面以上时不经过调节器，没有咬嘴声和气泡。
  if (d.airAbove) ev.inhale = ev.exhale = false;
  if (ev.inhale) audio.inhale(Math.min(1.6, d.breathDur * 0.38), strain, d.outOfGas);
  if (ev.exhale) audio.exhale(Math.min(2.0, d.breathDur * 0.5), (0.8 + d.exert * 0.5) * (d.ccrOn ? 0.3 : 1));
  if (d.ccrOn && d.loop.leak && (d.leakTimer-=dt)<=0) {
    d.leakTimer=.85; bubbles.spawn(p.clone().addScaledVector(Attitude.right(d,tmpV2),.24),5,.06);
    audio.exhale(.45,.45);
  }
  if (d.ccrOn && d.loop.vent>=.55) {
    // 上浮时过量的回路气体从肩旁排出，按泄压量间歇冒泡。
    d.loop.vent%=.55;
    bubbles.spawn(p.clone().addScaledVector(Attitude.right(d,tmpV2),-.23),4,.05);
  }
  if (ev.exhale && !d.ccrOn) {
    const f = d.forward(tmpV);
    const r=Attitude.right(d,tmpV2), up=Attitude.up(d,new THREE.Vector3());
    for (const side of [-1,1]) bubbles.spawn(p.clone().addScaledVector(r,side*.14).addScaledVector(f,.08).addScaledVector(up,-.14),9+(d.exert*8|0),.05);
    // 窄洞里呼出的气泡贴着洞顶，把顶上的沉积物震落下来（渗滤）
    if (Math.random() < 0.55 * Math.max(sqk, smooth(1.8, 1.0, openness))) silt.spawn(p.x - f.x * 1.6, p.y - f.y * 1.6 + 0.35, p.z - f.z * 1.6, 1, -f.x * 0.15, -0.12, -f.z * 0.15, 0.6, 1, { amax: 0.4, s0: 0.35, maxS: 1.5, turb: 0.4 });
  }
  if (ev.tankEmpty) {
    const other = d.tanks.some((t, i) => !t.loop && i !== d.active && t.bar > 3);
    if (!wristMode()) UI.toast(other ? d.tanks[d.active].name + '吸空了！' + tipR('马上按 ' + K('swap') + ' 换到别的气瓶', '') : '所有气瓶都吸空了！', 'bad', 6000);
    audio.beep(2600, 3);
  }
  if (ev.batLow) UI.toast('主灯电量不足 12%' + tipR(d.spareBat ? ' —— 按 ' + K('battery') + ' 换电池（还有 ' + d.spareBat + ' 块）' : '，没有备用电池了', ''), 'warn', 5000);
  // 心跳：心率升高（>88 bpm）、高压力或碳醉时心跳声显著增强，心率越快越有力
  heartT -= dt;
  if (heartT <= 0) {
    heartT = 60 / Math.max(50, d.heart);
    const hrVol = smooth(84, 148, d.heart) * 1.05;
    const hb = Math.min(1.1, Math.max(hrVol, (d.stress - 0.30) * 0.9, ((d.co2 || 0) - 0.22) * 1.05));
    if (hb > 0.04) audio.heartbeat(hb, d.heart);
  }
  // 碰壁 / 淤泥
  // 摩擦声：接触在相邻帧之间会断断续续（碰撞推开又贴回去），这里保持 0.2 秒并平滑，避免一顿一顿地闪
  if (d.touching > 0.05) { scrapeHold = 0.2; scrapeTgt = Math.max(d.touching, sqState.stuck > 0 && inp.f > 0.2 ? 0.7 : 0); }
  else scrapeHold -= dt;
  scrapeLv = damp(scrapeLv, scrapeHold > 0 ? scrapeTgt : 0, 6, dt);
  audio.scrape(scrapeLv);
  if (d.touching > 0.05) {
    // 蹭到岩壁 / 洞底就扬泥（窄洞里蹭得多，但每次扬起的量小一些，免得一下子糊满）
    if (Math.random() < Math.max(d.touching, sqk > 0.3 ? 0.25 : 0) * dt * 22) {
      const n = d.touchN || new THREE.Vector3(0, 1, 0);
      silt.spawn(p.x - n.x * 0.45, p.y - n.y * 0.45, p.z - n.z * 0.45, 1, n.x * 0.2, 0.1, n.z * 0.2, sqk > 0.3 ? 0.4 : 0.6, 1,
        sqk > 0.3 ? { amax: 0.35, s0: 0.3, maxS: 1.4, turb: 0.7 } : null);
    }
  }
  if (d.impact > (d.touchN?.y > .5 ? 1.3 : .5)) { game.dmg = Math.min(1, d.impact * 0.5); silt.spawn(p.x, p.y - 0.3, p.z, 3); }
  // 蹼的水流扬起底部淤泥
  if (d.kicking) {
    const f = d.forward(tmpV);
    const fin = p.clone().addScaledVector(f,-1.3).addScaledVector(Attitude.up(d,tmpV2),-.55);
    const fd = WF.field(fin.x, fin.y, fin.z);
    const wash = (d.boosting ? 1 : 0.35) * d.speed;
    if (fd < 1.2 && wash > 0.3) {
      WF.grad(fin.x, fin.y, fin.z, _g3);
      if (_g3[1] > 0.5 && Math.random() < (1.2 - fd) * wash * dt * (d.boosting ? 14 : 4)) silt.spawn(fin.x, fin.y - fd + 0.2, fin.z, 1 + (d.boosting ? 1 : 0), -f.x * 0.3, 0.2, -f.z * 0.3);
    }
  }
  // 推进器高速尾流：在潜水员身后形成长尾流，剧烈搅动后方底部与侧壁淤泥（确保不刷到眼前）
  if (d.dpvThrust > 0.1) {
    const f = d.forward(tmpV);
    for (const backD of [1.6, 2.6, 3.8]) {
      const jet = tmpV2.copy(p).addScaledVector(f, -backD);
      jet.addScaledVector(Attitude.up(d,new THREE.Vector3()),-.36);
      const fd = WF.field(jet.x, jet.y, jet.z);
      if (fd < 2.8) {
        WF.grad(jet.x, jet.y, jet.z, _g3);
        const onFloor = _g3[1] > 0.28;
        if (onFloor || fd < 1.5) {
          const prox = (2.8 - fd) / 2.8;
          const rate = d.dpvThrust * prox * (onFloor ? 1 : 0.4) * (0.6 + d.speed * 0.45) * dt * 11;
          if (Math.random() < rate) {
            const sx = jet.x - _g3[0] * Math.max(0, fd - 0.22);
            const sy = jet.y - _g3[1] * Math.max(0, fd - 0.22);
            const sz = jet.z - _g3[2] * Math.max(0, fd - 0.22);
            // 防止沿岩壁法线投影后落到潜水员身旁或前方
            if ((sx - p.x) * f.x + (sy - p.y) * f.y + (sz - p.z) * f.z < -0.95) {
              silt.spawn(
                sx, sy, sz,
                1 + (prox > 0.55 ? 1 : 0),
                -f.x * 0.95 + _g3[0] * 0.32,
                Math.max(0.24, -f.y * 0.55 + _g3[1] * 0.4),
                -f.z * 0.95 + _g3[2] * 0.32,
                1.15,
                1.2
              );
            }
          }
        }
      }
    }
  }
  // 离底近时，水流提前把身下和四周的细泥掀起来；洞越窄越容易
  siltTight = Math.max(sqk, smooth(3.2, 0.9, openness));
  stirFloor(dt, d, p, siltTight);
  // 线轴可视化
  if (d.reel.laying) {
    const line = d.reel.line;
    if (ev.lineGrew) {
      if (line.pts.length >= 2) {
        const cur = line.pts[line.pts.length - 1], prev = line.pts[line.pts.length - 2];
        const rk = probeRockSurface(cur, 1.85, chunkMeshes);
        if (rk) {
          const cand = rk.pos.clone().addScaledVector(rk.norm, 0.22);
          if (WF.field(cand.x, cand.y, cand.z) >= 0.14 && segMeshClear(prev, cand, chunkMeshes)) cur.copy(cand);
        }
      }
      game.coop?.lineUpdate(line);
      d.syncReelInv();
      rebuildLaidLines();
      for (let i = line.indexed || 0; i < line.pts.length - 1; i++) LineIndex.addSeg(line, i);
      line.indexed = line.pts.length - 1;
    }
    if (ev.reelEmpty) { UI.toast('线轴用尽！', 'warn'); stopReel(); }
    else {
      const a = line.pts[line.pts.length - 1], b = d.reelPos(tmpV);
      updateReelRopeMesh(reelLineMesh, a, b, 0.0056);
    }
  }
  // 灯与推进器电池提示
  dpvNeedBatCd = Math.max(0, dpvNeedBatCd - dt);
  if (ev.batLow) UI.toast('主灯电量不足 12%' + tipR(d.spareBat ? ' —— 按 ' + K('battery') + ' 换通用电池（还有 ' + d.spareBat + ' 块）' : (casualDive() && d.hasDpv && d.dpvBat > 20 ? ' —— 可按 ' + K('battery') + ' 与推进器互换电池' : '，没有备用电池了'), ''), 'warn', 5000);
  if (ev.dpvAutoStow) UI.toast('洞道太窄，已自动收起推进器 —— 慢速钻过', '', 3500);
  const motorHelp=casualDive()?'按 '+K('battery')+' 换电或收起踢蹼':'收起后踢蹼撤离，回岸充电';
  if (ev.dpvBatLow) UI.toast('动力剩 25%，已限速 · '+motorHelp,'warn',5000);
  if (ev.dpvBatDead) { UI.toast('动力耗尽 · '+motorHelp,'bad',6000); if (!wristMode()) audio.beep(1900,2); }
  if (ev.dpvNeedBat && dpvNeedBatCd <= 0) { dpvNeedBatCd = 3.5; UI.toast('动力耗尽 · '+motorHelp,'warn',4000); }
  if (ev.lightDead) UI.toast('灯的电池耗尽' + (d.light.mode === 'off' && (d.spareBat || (casualDive() && d.hasDpv && d.dpvBat > 15)) ? ' —— 按 ' + K('battery') + ' 换通用电池' : ''), 'bad');

  // 探索与发现
  const abyss = game.world.hiddenAbyss;
  let saveProgress = false;
  if(!d.dead) CareerDive.sample(p);
  const survey=game.pendingSurvey || game;
  exploreTimer -= dt;
  if (exploreTimer <= 0) {
    exploreTimer = 0.4;
    survey.explore.mark(p.x, p.y, p.z);
    const tr = game.curTrail, lastP = tr[tr.length - 1];
    if (Math.hypot(p.x - lastP[0], p.y - lastP[1], p.z - lastP[2]) > (casualDive()?1.6:3)) tr.push([p.x, p.y, p.z]);
    let reached=null;
    for (const n of game.world.nodes) {
      const known = game.discovered.has(n.id) || survey.discovered.has(n.id);
      const checkpoint=game.pendingSurvey && n.type==='cenote' && n.id!==game.lastCenote;
      if (!n.name || (known && !checkpoint)) continue;
      let inside;
      // 下层洞厅可能恰好在井口正下方，只有进入井底附近才算发现出口。
      if (n.type === 'cenote') inside = p.y >= n.cen.bottom - 2 && Math.hypot(p.x - n.x, p.z - n.z) < n.cen.R + 4;
      else if (n.type === 'abyss') inside = Math.hypot(p.x - n.x, p.z - n.z) < n.rx * 0.8 && p.y < n.y + n.ry;
      else if (n === abyss) inside = inHiddenAbyss(n, p) && WF.field(p.x, p.y, p.z) > 3;
      else inside = ((p.x - n.x) / n.rx) ** 2 + ((p.y - n.y) / n.ry) ** 2 + ((p.z - n.z) / n.rz) ** 2 < 0.8;
      if (inside) {
        if (checkpoint) reached=n.id;
        if (known) continue;
        survey.discovered.add(n.id); game.diveDisc++;
        const depth = '深度 ' + (-n.y).toFixed(1) + ' m';
        const detail = n === abyss ? '' : n.earthHall ? '地心厅 · 深度约 143 m'
          : n.tier === 3 ? '百米深渊禁区 · ' + depth + (DIFF().advice ? ' —— 别久留' : '')
          : n.type === 'grotto' ? '藏在窄洞后面的密室 · ' + depth
          : n.type === 'cenote' ? SEA ? SEA.siteNote(n) : '另一个天坑出口' : depth;
        if (!game.school) UI.discovery(n.name, detail);
        if (n === abyss) {
          advise('灯光照不到底。沿绳留设补给，再往深处探。', 'warn', 6500);
          saveProgress = true;
        } else {
          if (n.type === 'cenote' || n.type === 'hall' || n.type === 'chamber' || n.earthHall) audio.hallDiscovery(n.type !== 'chamber');
          else if (DIFF().placeNames && !wristMode()) audio.beep(1500, 1, 0.03);
        }
      }
    }
    if (game.pendingSurvey) {
      if (!d.dead && reached!==null && game.lastSurveyExit!==reached) {
        if (tr.at(-1)===lastP) tr.push(p.toArray());
        fileSurvey();
        saveProgress=true;
        UI.toast(SEA ? bi('已抵达另一处潜点 · 此前测绘已保存', 'Reached another dive site. Survey saved') : '已抵达另一座天坑 · 此前测绘已保存');
      }
      game.lastSurveyExit=reached;
    }
  }
  if (!d.dead && !CareerDive.current?.floor && atHiddenAbyssFloor(abyss, p)) {
    CareerDive.floor();
    (game.pendingSurvey || game).explore.mark(p.x, p.y, p.z);
    saveProgress = earnAchievement('abyssEmissary') || saveProgress;
  }
  if (saveProgress) writeSave();
  DiveLog.sample(d);
  // 警告
  beepT -= dt;
  const W = game.warnState;
  const turn = START_BAR - (START_BAR / 3);
  // 腕表报警独立于 HUD 开关。
  if (!d.hasCCR && !W.turn && d.tanks[0].bar < turn) {
    W.turn = true;
    if (!wristMode()) UI.toast('主背瓶已用掉三分之一 —— 返程压力（' + Math.round(turn) + ' bar）', 'warn', 6000);
    audio.beep(2400, 3);
  }
  if (!W.low && !d.ccrOn && d.bar < 50) {
    W.low = true;
    const spare = d.tanks.some((t, i) => !t.loop && i !== d.active && t.bar > 50);
    if (!wristMode()) UI.toast(d.tanks[d.active].name + '不足 50 bar！' + (spare ? '（' + K('swap') + ' 换气瓶）' : ''), 'bad', 6000);
  }
  if (!W.d60 && d.depth > 60) { W.d60 = true; advise('60 m —— 放慢动作，别离开引导绳', 'warn', 6000); }
  if (!W.d90 && d.depth > 90) { W.d90 = true; advise('90 m —— 别用力蹬蹼，慢慢呼吸', 'bad', 6000); }
  if (!W.d105 && d.depth > 105) { W.d105 = true; advise('105 m —— 紧跟引导绳，留足返程的气', 'bad', 6500); }
  if (!W.d125 && d.depth > 125) { W.d125 = true; advise('125 m —— 握住引导绳，准备往回走', 'bad', 6500); }
  const ccrCo2Risk = d.ccrOn && (d.loop.scrub<9 || d.gasDef.pco2>.025);
  const alarm=d.loopAlarm || (d.ccrOn && d.loop.scrub<=27?'吸收剂余量低':d.ccrOn && d.loop.scrub<=54?'检查吸收剂余量':'');
  if (alarm && alarm!==d.loopWarning) {
    audio.beep(d.loopAlarm?2900:1650,d.loopAlarm?3:2);
    // 回路故障由实时警告条显示，换源恢复后立即消失。耗材预警单独短显。
    if (!d.loopAlarm) advise('CCR · '+alarm+' · 评估返程','warn',5500);
  }
  d.loopWarning=alarm;
  if (!W.co2 && d.co2 > (ccrCo2Risk ? 0.30 : 0.45)) {
    W.co2 = true;
    advise(ccrCo2Risk
      ? '吸收剂失效 · 按 '+K('swap')+' 切换应急瓶'
      : '二氧化碳积聚 —— 停下来按住 ' + K('calm') + ' 慢慢呼吸', 'warn', 6000);
  }
  if (d.co2 < 0.25) W.co2 = false;
  if (!W.co2hi && d.co2 > 0.78) { W.co2hi = true; advise(ccrCo2Risk?'吸收剂失效 · 切换应急气源':'立刻停止游动，按住 ' + K('calm') + ' 稳住呼吸，或往上游', 'bad', 6500); if (DIFF().advice) audio.beep(2600, 3); }
  if (d.co2 < 0.6) W.co2hi = false;
  if (!SEA && !W.halo && Math.abs(p.y - HALO_Y) < 0.5) { W.halo = true; advise('盐跃层 —— 淡水与海水的分界，视线像隔着一层油', '', 5000); }
  if (!W.narc && d.depth > 32) { W.narc = true; advise('已过 30 m —— 放慢节奏，多看深度和气压', 'warn', 5000); }
  if (!W.po2 && d.gaugePo2 > 1.4) {
    W.po2 = true;
    if (!wristMode()) UI.toast('氧分压超过 1.4 —— 往上游，或换含氧更低的气体', 'bad', 6000);
  }
  // 气体与所在深度不匹配：余量再多也会出问题（太浅缺氧 / 太深氮醉碳醉加快）
  {
    const g = d.gasDef, key = d.active + ':' + (d.gasUnder > 1 ? 'u' : d.gasOver > 2 ? 'o' : '');
    if ((d.gasUnder > 1 || d.gasOver > 2) && W.gasMis !== key) {
      W.gasMis = key;
      // 完全拟真：电脑只会在氧分压过低时报警（太深用错气的后果只能自己从仪表和身体感觉里察觉）
      if (advising()) {
        UI.toast((d.gasUnder > 1 ? g.short + lowText(g) : g.short + '只适合 ' + g.range) + ' —— ' + gasMismatchAdvice(d), d.gasUnder > 1 ? 'bad' : 'warn', 6000);
        audio.beep(d.gasUnder > 1 ? 2500 : 2100, 2, 0.05);
      } else if (d.gasUnder > 1) audio.beep(2500, 2, 0.05);
    } else if (d.gasUnder < 0.5 && d.gasOver < 0.5) W.gasMis = '';
  }
  if (d.gaugePo2 < 1.35) W.po2 = false;
  // 氧暴露：80% 提醒一次，越过 100% 再报一次。腕表模式只响蜂鸣，读数在表盘上。
  if (!casualDive()) for (const line of [80, 100]) {
    const k = 'cns' + line;
    if (!W[k] && d.cns >= line) {
      W[k] = true;
      audio.beep(line > 80 ? 2700 : 2100, 3);
      advise('CNS 已到 ' + line + '% —— ' + oxygenAdvice(d), line > 80 ? 'bad' : 'warn', 7000);
    } else if (d.cns < line - 15) W[k] = false;
  }
  // 持续快速上升：耳朵里咯吱作响 → 耳压失衡 → 眩晕
  earCreakT -= dt;
  if (!casualDive() && d.ascRate > 11 && earCreakT <= 0) {
    earCreakT = 0.7 + Math.random() * 1.6 - Math.min(0.5, (d.ascRate - 11) * 0.03);
    if (Math.random() < 0.35 + d.ear) audio.earCreak(0.5 + d.ear * 0.6, (d.spinDir || 1) * (0.35 + Math.random() * 0.4));
  }
  if (!W.ear && d.ear > 0.3) { W.ear = true; advise('上升太快 —— ' + ascentAdvice(d), 'warn', 6000); }
  if (d.ear < 0.08) W.ear = false;
  if (!W.vert && d.vertigo > 0.3) {
    W.vert = true;
    advise('眩晕 —— 停止上浮，' + (nearLine && nearLine.dist < 1.6 ? '按 ' + K('interact') + ' 握住引导绳，' : '') + '往下沉一两米，等它过去', 'bad', 7000);
    if (DIFF().advice) audio.beep(2500, 2, 0.05);
  }
  if (d.vertigo < 0.08) W.vert = false;
  // 高压神经综合征：深处下降过快 → 手抖 → 抽动、打盹
  if (!W.hpnsRate && d.depth > 100 && -d.ascRate > 14 && d.hpnsAcute > 0.1) { W.hpnsRate = true; advise('深处下降过快 —— 放慢，每下降二三十米停一停让身体适应', 'warn', 6000); }
  if (d.hpnsAcute < 0.03) W.hpnsRate = false;
  if (!W.hpns && d.hpns > 0.25) { W.hpns = true; advise('手在发抖 —— 高压神经综合征。停止下降，原地停一会儿适应', 'warn', 6500); }
  if (d.hpns < 0.12) W.hpns = false;
  if (!W.hpnsHi && d.hpns > 0.65) {
    W.hpnsHi = true;
    advise('高压神经综合征加重 —— 往上游 10–20 m，等抖动减轻', 'bad', 7000);
    if (DIFF().advice) audio.beep(2500, 2, 0.05);
  }
  if (d.hpns < 0.45) W.hpnsHi = false;
  if (beepT <= 0) {
    if (d.violation > 0.4) { audio.beep(3100, 3, 0.07); beepT = 1.2; }
    else if (!casualDive() && d.ascRate > 12) { audio.beep(2800, 2, 0.05); beepT = 1.0; }
    else if (d.bar < 50) { audio.beep(2200, 1, 0.04); beepT = 6; }
    else if (d.gaugePo2 > 1.6) { audio.beep(3300, 2, 0.06); beepT = 2; }
  }
  // 随机洞穴声音
  caveSoundT -= dt;
  if (caveSoundT <= 0) {
    caveSoundT = 6 + Math.random() * 16;
    if (SEA ? env.inCave : day < 0.3) {
      const r = Math.random();
      audio.cave(r < 0.55 ? 'tick' : r < 0.8 ? 'creak' : 'rumble', 0.6 + Math.random() * 0.6);
      // 狭窄处偶尔有碎屑从顶部落下（气泡渗透）
      if (openness < 2 && sqk < 0.3 && Math.random() < 0.5) silt.spawn(p.x + (Math.random() - 0.5) * 2, p.y + 1.2, p.z + (Math.random() - 0.5) * 2, 3, 0, -0.25, 0);
    }
  }
  // 音频环境
  audio.setEnv(d.headOut ? { amb: 0, surf: 0, verb: 0.04, lp: 14000, swim: d.kicking ? .12 : 0 } : {
    amb: 0.11 + (1 - day) * 0.08,
    surf: smooth(-20, -2, p.y) * day,
    verb: SEA && !env.inCave ? .1 : clamp(0.08 + openness / 10, 0.08, 0.7),
    lp: lerp(1500, 3200, smooth(0, 1, day)) * clamp(1 - d.narc * 0.34 - (d.co2 || 0) * 0.25, 0.32, 1) * (1 - 0.6 * smooth(0.12, 0.8, d.ear)) * (1 - 0.85 * (d.sleep || 0)),   // 耳压失衡、HPNS 打盹时声音发闷
    swim: clamp(d.speed / 2.3, 0, 1),
  });
  const flowAng = nearLine ? Math.atan2(nearLine.seg.b.z - nearLine.seg.a.z, nearLine.seg.b.x - nearLine.seg.a.x) : null;
  const latV = d.vel.dot(Attitude.right(d,tmpV2));
  const yawVel = Math.atan2(Math.sin(d.yaw - d.vy), Math.cos(d.yaw - d.vy));
  audio.updateWaterFlow(dt, {
    depth: d.depth,
    level: smooth(0.05, -0.4, p.y),
    yaw: d.vy,
    tight: smooth(3.5, 0.9, openness),
    squeeze: sqk,
    day,
    halo: SEA ? 0 : Math.max(0, 1 - Math.abs(p.y - HALO_Y) / 2.2),
    flowAng,
    swimPan: clamp(latV * 0.35 - yawVel * 0.9, -0.7, 0.7),
  });
  audio.dpv(d.dpvThrust || 0, d.speed || 0);
  if (audio.musicSys) audio.musicSys.update(dt, diveMusicDanger(d, env, day, turn), true);

  const led=$('loopLed');
  led.hidden=!d.ccrOn;
  if (d.ccrOn) led.style.color=d.loopAlarm?'#ff5148':d.loop.scrub<54 || d.bar<50 || CCR.diluentBar(d.loop)<50?'#ffbd44':'#67ecc0';
  updateDecoCard(d, atStop, dt);
  if (!wristMode() || IS_TOUCH) {
    const stN = nearStaged(p, 1.8), cpN = !stN ? nearCorpse(p, 2.5) : null;
    if (IS_TOUCH) updateTouchButtons(d, atCen, nearLine, stN, cpN);
    if (!wristMode()) {
      let prompt = '';
      if (atCen) prompt = '<kbd>' + K('interact') + '</kbd> 出水休整（补充气瓶 / 电池 / 线轴）' + (d.afloat ? '' : d.pos.y > -.8 ? ' · <kbd>' + K('up') + '</kbd> 探出水面' : '');
      else if (d.onLine) prompt = '握着引导绳 · ' + (IS_TOUCH ? '推摇杆沿绳移动' : '<kbd>' + K('fwd') + '</kbd>/<kbd>' + K('back') + '</kbd> 沿绳移动') + ' · <kbd>' + K('interact') + '</kbd> 松开' + (LineRetrieve.ready && !IS_TOUCH ? ' · <kbd>' + K('retrieve') + '</kbd> 按住收绳' : '');
      else if (nearLine && nearLine.dist < 1.6) prompt = '<kbd>' + K('interact') + '</kbd> 握住引导绳';
      if (!atCen && !d.onLine && !IS_TOUCH && LineRetrieve.loose) prompt += (prompt ? ' · ' : '') + '<kbd>' + K('retrieve') + '</kbd> 按住收回' + LineRetrieve.loose;
      for (const t of tags) if (t.pos.distanceToSquared(p) < 9) { prompt = t.text; break; }
      const sign = readWarningSign(d);
      if (sign && !atCen && !game.timeWarp) prompt = sign;
      if (stN) prompt = '<kbd>' + K('interact') + '</kbd> 取下系在绳上的侧挂瓶（' + Math.round(stN.bar) + ' bar）';
      if (cpN?.net) prompt = '<kbd>' + K('interact') + '</kbd> ' + (cpN.net.own ? '查看你留下的遗体' : '查看失联的潜水员');
      else if (cpN) {
        const cnt = corpseLootCount(cpN.loot);
        prompt = cnt > 0
          ? '<kbd>' + K('interact') + '</kbd> 搜寻遗体余留装备（' + cnt + ' 项）'
          : '<kbd>' + K('interact') + '</kbd> 查看潜水员遗体（装备已取空）';
      }
      if (SEA) prompt = SEA.prompt(atCen, prompt);
      // 手机上交互键已经写着动作，不再重复一遍
      if (IS_TOUCH && !stN && !cpN && (prompt.endsWith('</kbd> 握住引导绳') || (d.onLine && prompt.startsWith('握着引导绳')) || (atCen && prompt.includes('出水休整')))) prompt = '';
      if (Rescue.haul && !prompt) prompt = '<kbd>' + K('interact') + '</kbd> 放下遗体 · 拖带中，到天坑水面出水';
      if (LineRetrieve.progress) prompt = '正在收绳 ' + Math.round(LineRetrieve.progress * 100) + '%';
      else if (LineRetrieve.picking) prompt = '正在收回' + LineRetrieve.picking;
      if (d.tow) prompt='<kbd>'+K('interact')+'</kbd> 解除拖带 · '+(d.tow.active?(d.tow.lead?'牵引中':'跟随中'):'等待接受');
      else if (game.coop && CoopTrade.target()) prompt = '<kbd>' + K('interact') + '</kbd> 交接装备 · 拖带队友';
      if (DiveGuide.needsGrip || DiveGuide.needsRelease) prompt = '';
      if (game.school) prompt = game.school.prompt(sign, prompt);
      if (sqState.stuck > 0) prompt = '卡住了！' + (IS_TOUCH ? '往后拉摇杆' : '按 <kbd>' + K('back') + '</kbd> 往后退') + '，或按住 <kbd>' + K('calm') + '</kbd> 冷静下来慢慢扭出来';
      if (IS_TOUCH) prompt = prompt.replace('<kbd>' + K('interact') + '</kbd> ', '');
      UI.setText('prompt', prompt);
      $('prompt').classList.toggle('sign-reading', !!sign && prompt === sign);
    }
  }
  // 握绳时显示出口方向（支持竖井的上下方向指示）
  let ld = '';
  // 完全拟真：方向只来自绳上的实物线箭头 —— 手滑过箭头时摸到尖端朝向，记住约 3 秒；自己布的线上没有箭头
  let feel = null;
  if (DIFF().lineHint === 'arrows') {
    lineFeel.t -= dt;
    if (d.onLine && d.lineInfo) {
      const arr = lineArrows.get(d.lineInfo.seg.line);
      if (arr) for (const a of arr) if (a.p.distanceToSquared(d.lineInfo.point) < 2.2 * 2.2) {
        if (lineFeel.t <= 0) audio.click(0.08);
        lineFeel.t = 3; lineFeel.dir = a.dir; lineFeel.line = d.lineInfo.seg.line; break;
      }
    } else lineFeel.t = 0;
    if (lineFeel.t > 0 && d.onLine && d.lineInfo && d.lineInfo.seg.line === lineFeel.line) feel = lineFeel.dir;
  }
  if (d.onLine && d.lineInfo && (DIFF().lineHint === 'always' || feel)) {
    const s = d.lineInfo.seg;
    const dir3 = feel ? feel.clone() : (s.line.exitAtStart ? s.a.clone().sub(s.b) : s.b.clone().sub(s.a)).normalize();
    // 画成引导绳上的线箭头：竖井里朝上/朝下，平游时按出口相对视线的方向旋转（5° 一档，避免每帧重建 DOM）
    let rot, vert = false, suffix = '';
    if (Math.abs(dir3.y) > 0.65) {
      rot = dir3.y > 0 ? 0 : 180; vert = true;
      suffix = dir3.y > 0 ? '（向上）' : '（向下）';
    } else {
      const dir = dir3.clone(); dir.y = 0; dir.normalize();
      const f = d.forward(tmpV); f.y = 0; if (f.lengthSq() < 1e-4) f.set(0, 0, -1); else f.normalize();
      const dot = f.dot(dir), cross = f.x * dir.z - f.z * dir.x;
      rot = Math.round(Math.atan2(cross, dot) * 180 / Math.PI / 5) * 5;
      if (dir3.y > 0.28) suffix = '，斜上';
      else if (dir3.y < -0.28) suffix = '，斜下';
    }
    ld = `<span class="arr${vert ? ' vert' : ''}"><svg viewBox="0 0 24 24" style="transform:rotate(${rot}deg)"><path d="M12 1v22" stroke="currentColor" stroke-width="1.4" opacity=".5"/><path d="M12 3.5 19 18H5z" fill="currentColor"/></svg></span>${feel ? '' : (s.line.permanent ? '箭头指向出口' : '你的线，指向系绳起点') + suffix}`;
  }
  UI.setText('lineDir', ld);
  // 警告文字
  let warn = '';
  if (advising() || (game.school && d.outOfGas)) {
    if (d.loopAlarm) warn = 'CCR · '+d.loopAlarm+' · '+loopAdvice(d);
    else if (d.outOfGas) warn = '气体耗尽 —— 屏住呼吸 ' + Math.max(0, 32 - d.hold).toFixed(0) + ' 秒';
    else if (d.gasUnder > 1) warn = (d.lean > 0.3 ? '缺氧！' : '') + d.gasDef.short + lowText(d.gasDef) + ' —— ' + gasMismatchAdvice(d);
    else if (d.co2 > 0.85) warn = '严重碳醉（CO₂ 过高）—— 立刻停下按住 ' + K('calm') + ' 稳呼吸或上浮！';
    else if (d.violation > 0.4) warn = '越过减压天花板！立刻下潜到 ' + Math.ceil(d.ceil) + ' m 以下';
    else if (d.vertigo > 0.3) warn = '眩晕 —— 停止上浮，往下沉一两米，稳住别乱游';
    else if (d.hpns > 0.65) warn = '高压神经综合征 —— 停止下降，往上游 10–20 m';
    else if (!casualDive() && (d.ascRate > 14 || d.ear > 0.3)) warn = '上升过快 —— ' + ascentAdvice(d);
    else if (d.depth > 100 && -d.ascRate > 16) warn = '深处下降过快 —— 慢慢下，停一停让身体适应';
    else if (d.cns > 75 && d.po2 > (casualDive()?1.4:.6)) warn = (d.oxRisk > .15 ? '氧中毒前兆！' : '') + 'CNS ' + Math.round(d.cns) + '% —— ' + oxygenAdvice(d);
    else if (d.gasOver > 2) warn = d.gasDef.short + '只适合 ' + d.gasDef.range + ' —— ' + gasMismatchAdvice(d);
    else if (d.narc > 1.05) warn = '重度氮醉（' + Math.round(d.depth) + 'm）—— 往上游几米';
    else if (d.dcs > 40) warn = '减压病症状：关节刺痛、视线模糊';
  }
  UI.setText('warn', warn);
  $('warn').classList.toggle('blink', !!warn);

  // HUD
  hudTimer -= dt;
  if (hudTimer <= 0) {
    hudTimer = 0.1;
    if (!wristMode() && (game.hud || DiveGuide.liveReadout)) {
      const blink = (game.t * 2 | 0) % 2 === 0;
      const readings = readDiveInstruments(d);
      if (game.hud) {
        UI.drawComputer(readings.computer, blink);
        UI.drawSPG(readings.pressure);
        drawDiveStatus(d);
      }
      if (DiveGuide.liveReadout) DiveGuide.drawReadout(readings, blink);
    }
    if (game.hud && !$('quickHud').classList.contains('hidden')) QuickBar.sync(true, d);
    if (game.mapOpen) UI.drawMap(game);
    if (game.packOpen && !packDrag.active) renderDivePack(true);
  }
  if (game.hud) UI.drawCompass(d.vy);
  // HPNS：电脑和压力表跟着手一起抖（用独立的 translate 属性，不覆盖小屏缩放的 transform）
  const tj = (d.tremor || 0) > 0.02 ? d.tremor * 2.4 : 0;
  if (tj || hudShook) {
    hudShook = !!tj;
    const tv = tj ? (hpnsTremor(game.t, 7.7) * tj).toFixed(2) + 'px ' + (hpnsTremor(game.t, 9.1) * tj).toFixed(2) + 'px' : '';
    $('computer').style.translate = tv; $('spg').style.translate = tv;
  }
  // 休闲模式导航：屏幕上的指引箭头
  Nav.update(dt, d);
  if (game.mapOpen && Nav.dest && hudTimer === 0.1) Nav.syncMapBar();

  // 死亡
  if (d.dead) die(d.dead);
}

function readDiveInstruments(d) {
  const tank = d.tanks[d.active];
  const startBar = tank.loop?(d.loop.offO2?STAGE_BAR:CCR.pressure):tank.back ? START_BAR : STAGE_BAR;
  const gasPerMinute = d.ccrOn?null:gasUse(d.sac ?? 12, ambP(d.depth), 60 / TS);
  const {dedicated,shared}=d.bailoutBreakdown;
  return {
    computer: {
      gas: d.gasDef, ccrOn: d.ccrOn, lift: d.lift, gasBad: d.gasUnder > 1 || d.gasOver > 2,
      clockMinutes: game.clockMinutes,
      depth: d.depth, maxDepth: d.maxDepth, diveTime: d.diveTime, temp: waterTemp(d.depth), heart: d.heart, po2: d.gaugePo2, cns: d.cns,
      narc: d.narc, co2: d.co2, hpns: d.hpns, ceil: d.ceil, violation: d.violation, plan: d.plan, ndl: d.ndl, ndlPending:!!d.prediction?.ndl, ascRate: d.ascRate,
    },
    tanks: d.tanks,
    pressure: { po2:d.gaugePo2, loop:d.ccrOn?d.loop:null, alarm:d.loopAlarm, bailout:d.ccrOn && d.bestTankFor(d.depth)>=0, bailoutL:dedicated+shared, bailoutShared:shared, bailoutDedicated:dedicated, bar: d.bar, startBar, turn: startBar * 2 / 3, remainMin: d.ccrOn?null:d.gas / Math.max(1, gasPerMinute), name: tank.name },
  };
}

function drawDiveStatus(d) {
  const p = d.pos;
  // 底部装备条：每格上面是名称，下面是读数
  // data-k 标出每格是什么：触屏只留快捷栏里看不到的气瓶与浮力，其余读数已在托盘的快捷格上
  const st = (k, label, val, cls = '', extra = '') => `<span class="st${cls ? ' ' + cls : ''}" data-k="${k}"><i>${label}</i><b>${val}${extra}</b></span>`;
  const L = d.light, ak = d.activeLightKind;
  const spare = d.spareBat ? `<small>+${d.spareBat} 电池</small>` : '';
  const lt = ak === 'primary' ? st('light', '主灯', Math.round(L.bat[0]) + '%', '', spare)
    : ak === 'backup' ? st('light', '备用灯 ' + L.backupIdx, Math.round(L.bat[L.backupIdx]) + '%', '', spare)
    : st('light', '灯', '关', '', spare);
  const gasTxt = d.tanks.length > 1 ? st('gas', '气瓶', d.tanks.map(t => `<em${d.feeding(t) ? ' class="on"' : ''}>${t.short} ${Math.round(Math.max(0, t.bar))}</em>`).join('')) : '';
  const dpvTxt = d.hasDpv ? st('dpv', '推进器', (d.dpvHeld ? d.driveStatus+' ' : '收起 ') + Math.round(d.dpvBat) + '%', d.dpvThrust > 0 ? 'live' : '') : '';
  const lift = (d.lift >= 0 ? '+' : '') + d.lift.toFixed(1) + ' L';
  const buoy = buoyReal() ? st('buoy', '浮力', lift) : st('buoyAuto', '浮力', '自动');
  UI.setText('status', lt + gasTxt + dpvTxt + st('reel', '线轴', Math.round(d.reel.left) + ' m', d.reel.laying ? 'live' : '', d.reel.laying ? '<small>布线中</small>' : '') + st('glow', '荧光棒', d.glows) + buoy);
  const named = game.world.nodes.filter(n => n.name).length;
  const found = [...game.discovered].filter(i => game.world.nodes[i] && game.world.nodes[i].name).length;
  let where = '';
  if (DIFF().placeNames) for (const n of game.world.nodes) if (n.name && game.discovered.has(n.id) && n.type !== 'cenote' && ((p.x - n.x) / n.rx) ** 2 + ((p.y - n.y) / n.ry) ** 2 + ((p.z - n.z) / n.rz) ** 2 < 1) where = n.name;
  if (SEA && !where && DIFF().placeNames) where = SEA.where(p);
  UI.setText('info', (where ? `<div class="loc">${where}</div>` : '') + `<div class="prog"><span>已发现<b>${found}/${named}</b></span><span>${SEA ? '洞穴' : '已探索'}<b>${(game.explore.frac * 100).toFixed(1)}%</b></span>${SEA ? SEA.surveyHud(p) : ''}</div>`);
}

// ---------- 极限窄洞：卡住、扬沙、心慌 ----------
const sqState = { k: 0, stuck: 0, back: 0, calmT: 0, cd: 0, boostWarn: false };
// 返回窄洞紧度 0..1（1 = 刚好塞得下一个人）和所在窄洞
function squeezeAt(p) {
  let best = 0, bsq = null;
  for (const sq of game.world.squeezes || []) {
    const b = sq.box;
    if (p.x < b[0] || p.x > b[3] || p.y < b[1] || p.y > b[4] || p.z < b[2] || p.z > b[5]) continue;
    const P = sq.pts;
    let rim = 1;
    if (sq.kind === 'hiddenAbyss' || sq.kind === 'needle') {
      const limits = sq.limits || (sq.limits = shaftLimits(P));
      rim = smooth(0, PLAYER_R, Math.min(limits.top - p.y, p.y - limits.bottom));
      if (!rim) continue;
    }
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], c = P[i + 1];
      if (Math.min(a.r, c.r) >= SQ_NARROW) continue;
      const abx = c.x - a.x, aby = c.y - a.y, abz = c.z - a.z;
      const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / (abx * abx + aby * aby + abz * abz), 0, 1);
      const r = lerp(a.r, c.r, t), hs = lerp(a.hs, c.hs, t);
      if (Math.hypot(p.x - a.x - abx * t, p.y - a.y - aby * t, p.z - a.z - abz * t) > r + 0.6) continue;
      const k = rim * (1 - smooth(0.62, 1.15, hs < 1 ? r * hs / (0.5 + 0.5 * hs) : r));
      if (k > best) { best = k; bsq = sq; }
    }
  }
  return { k: best, sq: bsq };
}
function updateSqueeze(dt, p, inp, keys) {
  const d = game.diver;
  const { k, sq } = squeezeAt(p);
  const prevK = sqState.k;
  sqState.k = damp(sqState.k, k, 6, dt);
  // 离开岩缝后不能继续被上一处卡口锁住前进速度。
  if (sq !== sqState.sq) sqState.stuck = sqState.back = sqState.calmT = 0;
  sqState.sq=sq;
  inp.squeeze = k;
  if (k > 0.25 && prevK <= 0.25) sqState.cd = Math.max(sqState.cd, 2.2);
  if (sq && k > 0.45 && !game.discSq.has(sq.id) && !game.pendingSurvey?.discSq.has(sq.id)) {
    (game.pendingSurvey || game).discSq.add(sq.id); game.diveDisc++;
    const tail = { needle: '通往地心厅', hiddenAbyss: '下方传来低沉的回声', fissure: '几乎垂直向下', grotto: '尽头好像有个洞室', shortcut: '另一头通向别的水道' }[sq.kind] || '';
    const gap = '最窄处约 ' + Math.round(sq.gap * 100) + ' cm';
    UI.discovery(sq.name, gap + (DIFF().advice ? ' · ' + tail + ' —— 慢慢挪，别慌' : ''), '极限窄洞');
    audio.hallDiscovery(true);
  }
  if (k > 0.3 && inp.boost) {
    inp.boost = false;
    if (!sqState.boostWarn) { sqState.boostWarn = true; UI.toast('太窄了，蹬不开蹼 —— 只能扒着岩壁一点点往前挪', 'warn', 4500); }
  }
  // 往前硬挤时气瓶阀门 / 侧挂瓶可能卡在岩缝里
  sqState.cd -= dt;
  if (sqState.stuck > 0) {
    sqState.stuck += dt;
    if (inp.f > 0.2) d.stress = Math.min(1, d.stress + (casualDive()?.024:.06) * dt);
    if (inp.f < -0.2 || Math.abs(inp.s) > 0.4 || Math.abs(inp.u) > 0.4) sqState.back += dt;
    if (inp.calm) sqState.calmT += dt;
    inp.f = Math.min(inp.f, 0); inp.s *= 0.45; inp.u *= 0.45;
    const f = d.forward(tmpV), vf = d.vel.dot(f);
    if (vf > 0) d.vel.addScaledVector(f, -vf);
    if (sqState.back > 0.35 || sqState.calmT > 1.5 || sqState.stuck > 6) {
      sqState.stuck = 0; sqState.cd = 4.5;
      audio.clank(0.3);
      UI.toast(sqState.calmT > 1.5 ? '冷静下来，一点点扭动身体，挣脱了' : '退出来了 —— 侧一下身子，慢一点', '', 3500);
    }
  } else if (!d.squeezeFit?.blocked && k > 0.6 && sqState.cd <= 0 && d.touching > 0.05 && (d.impact > 0.85 || (d.speed > 0.35 && inp.f > 0.9 && Math.random() < dt * (0.03 + 0.045 * d.stages) * k))) {
    sqState.stuck = 1e-3; sqState.back = 0; sqState.calmT = 0;
    d.vel.multiplyScalar(0.15);
    d.stress = Math.min(1, d.stress + (casualDive()?.048:.12));
    game.dmg = 0.35;
    audio.clank(0.8);
    silt.spawn(p.x, p.y + 0.2, p.z, 2, 0, 0.1, 0);
    UI.toast('咔！' + (d.stages ? '侧挂瓶' : '气瓶阀门') + '卡在岩缝里了 —— 别硬推！', 'bad', 4500);
  }
  // 身体蹭着四壁往前挪，身后的淤泥一路被带起来（往前看还清楚，回头就是一片黄汤）
  if (k > 0.3 && d.speed > 0.08 && Math.random() < dt * (d.speed * k * 6 + d.touching * 3)) {
    const f = d.forward(tmpV);
    const back = 0.6 + Math.random() * 2.2;   // 从身侧一直到脚后
    silt.spawn(p.x - f.x * back + (Math.random() - 0.5) * 0.6, p.y - f.y * back - 0.2, p.z - f.z * back + (Math.random() - 0.5) * 0.6, 1, -f.x * 0.3, 0.02, -f.z * 0.3, 0.5, 1,
      { amax: 0.45, s0: 0.35, maxS: 1.6, turb: 0.8 });
  }
  return k;
}

// ---------- 背包图标与格子系统（菜单配置 + 潜水中 Tab 呼出与拖动使用） ----------
function packItemRectStyle(x, y, w, h) {
  return `left:calc(${x} * (var(--pcell) + var(--pgap)));top:calc(${y} * (var(--pcell) + var(--pgap)));` +
    `width:calc(${w} * var(--pcell) + ${w - 1} * var(--pgap));height:calc(${h} * var(--pcell) + ${h - 1} * var(--pgap))`;
}

function packItemInnerHTML(it, mode) {
  const d = game.diver, def = PACK_ITEMS[it.type];
  if (it.type === 'ccr') {
    return `${packItemSVG('ccr')}<span class="piLabel">CCR 主机</span><span class="piSub">${mode === 'loadout' ? '循环呼吸' : d.ccrOn ? '循环中' : '已停用'}</span>`
      + (mode === 'loadout' ? '<span class="piRm" title="移出背包">×</span>' : '');
  }
  if (mode === 'loadout') {
    const sub = it.type === 'dpv' ? K('boost') + '推进·三挡' : it.type === 'bat' ? `${torchMinutes()}分·通用` : it.type === 'reel' ? `${REEL_UNIT} m` : it.type === 'sign' ? '可写字' : `${GLOW_PACK} 支`;
    return `${packItemSVG(it.type)}<span class="piLabel">${it.type === 'bat' ? '电池' : def.name}</span><span class="piSub">${sub}</span><span class="piRm" title="移出背包">×</span>`;
  }
  if (it.type === 'dpv') {
    const pct = clamp(d.dpvBat, 0, 100), batR = Math.round(pct);
    const col = batR < 15 ? '#ff5544' : batR < 40 ? '#ffa43a' : '#7cc4e4';
    const badge = d.dpvBat <= 0 ? '<span class="piBadge warn">没电</span>' : d.dpvHeld ? '<span class="piBadge">双持中</span>' : d.dpvOn ? '<span class="piBadge">就绪</span>' : '<span class="piBadge warn">已收起</span>';
    return `${badge}${packItemSVG('dpv')}` +
      `<span class="piLabel">水下推进器</span><span class="piSub" data-live="dpv-grid-bat">${batR}% · ${d.driveStatus}</span>` +
      `<span class="piMeter"><i data-live-bar="dpv-grid-bat" style="width:${pct}%;background:${col}"></i></span>`;
  }
  if (it.type === 'bat') {
    return `${packItemSVG('bat')}<span class="piLabel">电池</span><span class="piSub">${torchMinutes()}'</span>`;
  }
  if (it.type === 'reel') {
    const reels = d.inv.filter(x => x.type === 'reel');
    const isLast = reels[reels.length - 1] === it;
    const meters = Math.round(d.reelMeters(it));
    return `${isLast && d.reel.laying ? '<span class="piBadge warn">布线中</span>' : ''}${packItemSVG('reel')}` +
      `<span class="piLabel">线轴</span><span class="piSub" data-live="reel-${it.id}">${meters} m</span>`;
  }
  if (it.type === 'sign') return `${packItemSVG('sign')}<span class="piLabel">告示牌</span><span class="piSub">可写字</span>`;
  if (it.type === 'glow') {
    const st = it.sticks ?? GLOW_PACK;
    return `${packItemSVG('glow')}<span class="piLabel">荧光棒</span><span class="piSub">×${st}</span>`;
  }
  return '';
}

function packGridHTML(items, mode) {
  const cells = [];
  for (let y = 0; y < PACK_H; y++) for (let x = 0; x < PACK_W; x++) {
    cells.push(`<div class="packCell" data-gx="${x}" data-gy="${y}"></div>`);
  }
  const els = items.map(it => {
    const d = game.diver;
    const active = mode === 'dive' && ((it.type === 'dpv' && d.dpvOn) || (it.type === 'ccr' && d.ccrOn));
    return `<div class="packItem${active ? ' active' : ''}" data-id="${it.id}" data-type="${it.type}"  data-w="${it.w}" data-h="${it.h}" title="${PACK_ITEMS[it.type].name}" style="${packItemRectStyle(it.x, it.y, it.w, it.h)}">${packItemInnerHTML(it, mode)}</div>`;
  }).join('');
  return `<div class="packGrid" data-mode="${mode}" style="--pack-cols:${PACK_W};--pack-rows:${PACK_H}"><div class="packCells">${cells.join('')}</div><div class="packItems">${els}</div></div>`;
}

function cellMetrics(gridEl) {
  const cells = gridEl.firstElementChild, grid = gridEl.getBoundingClientRect();
  const first = cells.children[0].getBoundingClientRect(), second = cells.children[1].getBoundingClientRect();
  const step = second.left - first.left;
  return { cell: first.width, gap: step - first.width, step, padL: first.left - grid.left, padT: first.top - grid.top };
}

const packDrag = {
  hook: null, active: false, started: false, mode: '', item: null, supplyType: '',
  el: null, gridEl: null, ghost: null, waterHint: null, ox: 0, oy: 0, sx: 0, sy: 0,
  gx: -1, gy: -1, gridValid: false, dropZone: null, loadoutEl: null, itemsRef: null,
};
let lastPackSig = '', lastRope = null;
// 手机上循环呼吸器单独占一页，不和人物、背包挤在一屏里。每次打开先看装备。
let packTab = 'gear';
function setPackTab(tab) {
  packTab = tab;
  const modal = $('packOverlay').querySelector('.packModal');
  if (!modal?.dataset.tab) return;
  modal.dataset.tab = tab;
  for (const b of modal.querySelectorAll('[data-pack-tab]')) b.setAttribute('aria-pressed', b.dataset.packTab === tab);
}

function clearPackHighlight() {
  if (packDrag.gridEl) packDrag.gridEl.querySelectorAll('.packCell').forEach(c => c.classList.remove('hlOk', 'hlBad'));
  document.querySelectorAll('.dropZone.over,.bay.over').forEach(z => z.classList.remove('over'));
  if (packDrag.dropZone instanceof Element) packDrag.dropZone.classList.remove('over');
  $('packOverlay').querySelector('.packDiscard.over')?.classList.remove('over');
  if (packDrag.waterHint) { packDrag.waterHint.remove(); packDrag.waterHint = null; }
}
function cleanupPackDrag() {
  clearPackHighlight();
  document.querySelectorAll('.dropZone.canDrop').forEach(z => z.classList.remove('canDrop'));
  if (packDrag.el) packDrag.el.classList.remove('dragging');
  if (packDrag.ghost) packDrag.ghost.remove();
  Object.assign(packDrag, { hook: null, active: false, started: false, item: null, supplyType: '', bay: null, el: null, gridEl: null, ghost: null, waterHint: null, gx: -1, gy: -1, gridValid: false, dropZone: null, loadoutEl: null, itemsRef: null });
}

function makePackGhost(D) {
    if (D.mode === 'quick') {
      const g = document.createElement('div');
      g.className = 'packGhost quickGhost';
      g.innerHTML = QuickBar.icon(D.el.dataset.quickKey);
      D.ox = D.oy = 24;
      return g;
    }
    const source = D.el, type = D.supplyType || (D.el.dataset.side ? D.item.type : '');
    const g = type ? document.createElement('div') : source.cloneNode(true);
    g.classList.remove('dragging');
    g.classList.add('packGhost');
    g.style.position = 'fixed';
    const m = cellMetrics(D.gridEl);
    g.style.setProperty('--pcell', m.cell + 'px');
    if (!type) {
      g.style.width = source.offsetWidth + 'px';
      g.style.height = source.offsetHeight + 'px';
    } else {
      const def = PACK_ITEMS[type];
      const width = def.w * m.cell + (def.w - 1) * m.gap;
      const height = def.h * m.cell + (def.h - 1) * m.gap;
      g.style.width = width + 'px';
      g.style.height = height + 'px';
      g.className = 'packItem packGhost';
      g.dataset.type = type; g.dataset.w = def.w; g.dataset.h = def.h;
      g.innerHTML = `${packItemSVG(type)}<span class="piLabel">${def.name}</span>`;
      D.ox = width / 2;
      D.oy = height / 2;
    }
    return g;
}

function updatePackDrag(cx, cy) {
  const D = packDrag;
  if (!D.active) return;
  if (!D.started) {
    if (Math.hypot(cx - D.sx, cy - D.sy) < 5) return;
    D.started = true;
    hidePackTip();
    audio.gear('lift');
    D.ghost = makePackGhost(D);
    document.body.appendChild(D.ghost);
    D.el.classList.add('dragging');
    const type = D.supplyType || D.item?.type;
    const root = D.loadoutEl || $('packOverlay');
    root.querySelectorAll('.dropZone').forEach(z => {
      z.classList.toggle('canDrop', (z.dataset.accepts || '').split(',').includes(type));
    });
  }
  D.ghost.style.left = (cx - D.ox) + 'px';
  D.ghost.style.top = (cy - D.oy) + 'px';
  clearPackHighlight();
  D.gx = -1; D.gy = -1; D.gridValid = false; D.dropZone = null; D.hook = D.bay = null; D.ghost.classList.remove('onHook');

  // 快捷栏优先于背包网格和拖出丢弃，格子间隙松手也不消耗物品。
  const target = document.elementFromPoint(cx,cy);
  if (target?.closest('.quickEditor')) {
    if (!D.supplyType) {
      D.dropZone = target.closest('.quickSlot');
      D.dropZone?.classList.add('over');
      D.ghost.classList.add('onHook');
    }
    if (D.dropZone == null) D.dropZone = 'quickMargin';
    return;
  }
  if (D.mode === 'quick') return;

  const type = D.item ? D.item.type : D.supplyType;
  const def = PACK_ITEMS[type];
  const w = D.item ? D.item.w : def.w, h = D.item ? D.item.h : def.h;

  // 1. 先检查是否落在背包格子里。侧挂瓶不进背包，拖到格子上等于挂到空位。
  if (isTankItem(type)) {
    const bay = target?.closest('.bay'), side = (D.loadoutEl || $('packOverlay')).querySelector('.rigSide');
    if (side.contains(bay) && bay !== D.el) D.bay = bay;
    if (D.bay || (D.gridEl.contains(target) && D.supplyType)) {
      (D.bay || side).classList.add('over');
      D.dropZone = 'mount';
      return;
    }
    // 从身上摘下来又放回侧挂区或背包上，什么都不改。
    if (!D.supplyType && (D.gridEl.contains(target) || side.contains(target))) { D.dropZone = 'stay'; return; }
  } else if (D.gridEl) {
    const rect = D.gridEl.getBoundingClientRect();
    if (cx >= rect.left && cx <= rect.right && cy >= rect.top && cy <= rect.bottom) {
      const m = cellMetrics(D.gridEl);
      const lx = (cx - D.ox) - (rect.left + m.padL);
      const ly = (cy - D.oy) - (rect.top + m.padT);
      const gx = clamp(Math.round(lx / m.step), 0, PACK_W - w);
      const gy = clamp(Math.round(ly / m.step), 0, PACK_H - h);
      const list = D.mode === 'dive' ? game.diver.inv : D.itemsRef;
      const ignoreId = D.item ? D.item.id : null;
      const ok = PackGrid.canPlace(list, gx, gy, w, h, ignoreId);
      D.gx = gx; D.gy = gy; D.gridValid = ok;
      for (let yy = gy; yy < gy + h; yy++) for (let xx = gx; xx < gx + w; xx++) {
        const cEl = D.gridEl.querySelector(`.packCell[data-gx="${xx}"][data-gy="${yy}"]`);
        if (cEl) cEl.classList.add(ok ? 'hlOk' : 'hlBad');
      }
      return;
    }
  }

  // 菜单中匹配的装备槽可自动安排空格，潜水中执行对应操作。
  const root = D.loadoutEl || $('packOverlay');
  for (const z of root.querySelectorAll('.dropZone.canDrop')) {
    const r = z.getBoundingClientRect();
    if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) {
      z.classList.add('over');
      D.dropZone = z.dataset.drop;
      if (z.hook) { D.hook = z.hook; D.ghost.classList.add('onHook'); }
      return;
    }
  }
  if (D.mode === 'dive') {
    const modal = $('packOverlay').querySelector('.packModal');
    const mr = modal ? modal.getBoundingClientRect() : null;
    if (mr && (cx < mr.left || cx > mr.right || cy < mr.top || cy > mr.bottom || target?.closest('.packDiscard'))) {
      D.dropZone = 'discard';
      modal.querySelector('.packDiscard').classList.add('over');
      const hint = document.createElement('div');
      hint.className = 'packDropWater';
      hint.textContent = '松手丢弃「' + discardName(D.item) + '」· 无法找回';
      document.body.appendChild(hint);
      D.waterHint = hint;
    }
  }
}

function finishPackDrag(cx, cy) {
  const D = packDrag;
  if (!D.active) return;
  const wasStarted = D.started;
  if (wasStarted) updatePackDrag(cx, cy);
  if (D.el.dataset.side || D.mode === 'quick') D.el.wasDragged = wasStarted;
  const quickKey = D.el.dataset.quickKey || D.item?.tankRef?.name || D.item?.type;
  const { mode, item, supplyType, gx, gy, gridValid, dropZone, hook, bay, loadoutEl, itemsRef } = D;
  cleanupPackDrag();
  if (!wasStarted) return;
  if (dropZone instanceof Element) {
    QuickBar.drop(dropZone.parentElement, quickKey, Number(dropZone.dataset.slot));
    return;
  }
  if (mode === 'quick' || dropZone === 'quickMargin' || dropZone === 'stay') return;
  const mount = bay ? SIDE_MOUNTS.findIndex(m => m.key === bay.dataset.mount) : -1;

  if (mode === 'loadout') {
    if (dropZone) {
      if (supplyType) addLoadoutItem(loadoutEl, itemsRef, supplyType, mount);
      else if (mount >= 0) {
        const other = itemsRef.find(it => isTankItem(it.type) && it.y === mount);
        if (other) other.y = item.y;
        item.y = mount;
        syncLoadoutFromItems(itemsRef);
        audio.gear('place',.8);
        renderPack(loadoutEl);
      }
      return;
    }
    if (supplyType) {
      if (gx >= 0 && gridValid && canAddPack(game.loadout, supplyType)) {
        itemsRef.push(PackGrid.makeItem(supplyType, gx, gy));
        syncLoadoutFromItems(itemsRef);
        audio.gear(isTankItem(supplyType)?'tank-on':'place');
        renderPack(loadoutEl);
      } else if (gx >= 0) audio.gear('reject');
    } else if (item) {
      if (gx >= 0 && gridValid) {
        item.x = gx; item.y = gy;
        syncLoadoutFromItems(itemsRef);
        audio.gear('place',.8);
        renderPack(loadoutEl);
      } else if (gx < 0) {
        // 拖出格子即从配置中移除
        const idx = itemsRef.indexOf(item);
        if (idx >= 0) itemsRef.splice(idx, 1);
        syncLoadoutFromItems(itemsRef);
        audio.gear(isTankItem(item.type)?'tank-off':'lift');
        renderPack(loadoutEl);
      } else audio.gear('reject');
    }
    return;
  }

  if (mode === 'dive' && item) {
    const d = game.diver;
    if (dropZone === 'mount' && item.tankRef) {
      const other = sideMounts(d)[mount], from = mountOf.get(item.tankRef);
      if (other) mountOf.set(other.t, from);
      mountOf.set(item.tankRef, mount);
      audio.gear('place',.8);
      renderDivePack();
    } else if (dropZone === 'breathe' && isTankItem(item.type) && item.tankRef) {
      switchToTankIndex(d.tanks.indexOf(item.tankRef));
    } else if (dropZone === 'stage' && isTankItem(item.type) && item.tankRef) {
      stageTank(item.tankRef, hook);
    } else if (dropZone === 'light' && item.type === 'bat') {
      swapBattery(item, 'primary');
    } else if (dropZone === 'dpv' && item.type === 'dpv') {
      toggleDpv();
    } else if (dropZone === 'dpv' && item.type === 'bat') {
      swapBattery(item, 'dpv');
    } else if (dropZone === 'discard') {
      discardPackItem(item);
    } else if (dropZone === 'use') {
      usePackItem(item);
    } else if (gx >= 0 && gridValid) {
      item.x = gx; item.y = gy;
      audio.gear('place',.8);
      renderDivePack();
    }
  }
}

addEventListener('pointermove', (e) => { if (packDrag.active) updatePackDrag(e.clientX, e.clientY); });
addEventListener('pointerup', (e) => { if (packDrag.active) finishPackDrag(e.clientX, e.clientY); });
addEventListener('pointercancel', () => { if (packDrag.active) cleanupPackDrag(); });

// 还能不能往配置里加这种装备（数量上限；侧挂瓶另有总数上限）
function canAddPack(lo, key) {
  const it = PACK_ITEMS[key];
  if ((lo[key] || 0) >= it.max || packUsed(lo) + it.cost > PACK_CAP) return false;
  if (isTankItem(key) && loadoutTanks(lo) >= STAGE_MAX) return false;
  return true;
}
function syncLoadoutFromItems(items) {
  game.loadoutTrimmed = false;
  game.loadout = {...PackGrid.toLoadout(items),diluent:game.loadout.diluent,setpoint:game.loadout.setpoint};
  game.loadoutGrid = PackGrid.toLayout(items);
  if (game.world && game.state !== 'diving') writeSave();
}

function addLoadoutItem(el, items, key, mount = -1) {
  if (!canAddPack(game.loadout, key)) return;
  const it = PACK_ITEMS[key];
  if (isTankItem(key)) {
    // 直接挂到指定的侧挂位；那里已有气瓶或没有指定时，挂到第一个空位。
    const taken = items.some(i => isTankItem(i.type) && i.y === mount);
    items.push(PackGrid.makeItem(key, -1, mount >= 0 && !taken ? mount : freeMount(items)));
    syncLoadoutFromItems(items);
    audio.gear('tank-on');
    renderPack(el);
    return;
  }
  const slot = PackGrid.findSlot(items, it.w, it.h);
  const entry = PackGrid.makeItem(key, slot?.x ?? 0, slot?.y ?? 0);
  if (!slot && !PackGrid.compact([...items, entry])) return;
  items.push(entry);
  syncLoadoutFromItems(items);
  audio.gear('place');
  renderPack(el);
}

// 自配气瓶逐瓶设定配比。选常用配比是快捷入口，也可以直接填百分比。
let mixDepth = 40;                                    // 自配气按这个深度算氧分压和氮醉
function mixEditorHTML(items) {
  const tanks = items.filter(it => it.type === 'stageMix');
  if (!tanks.length) return '';
  const pct = v => Math.round(v * 100);
  return `<div class="mixEditor">${tanks.map((it, i) => {
    const g = GASES[it.gas], o2 = pct(g.fO2), he = pct(g.fHe);
    const known = MIX_CHOICES.some(([a, b]) => mixId(a, b) === it.gas);
    return `<div class="loopSetup" data-mix="${i}"><b>自配瓶 ${i + 1}</b>
      <label>配比 <select data-mix-preset aria-label="自配瓶 ${i + 1} 常用配比">${known ? '' : '<option value="" selected>自定义</option>'}${MIX_CHOICES.map(([a, b]) => {
        const id = mixId(a, b);
        return `<option value="${id}" ${id === it.gas ? 'selected' : ''}>${GASES[id].mix}</option>`;
      }).join('')}</select></label>
      <label>O₂ <input type="number" data-mix-o2 min="${MIX_O2[0]}" max="${MIX_O2[1]}" step="1" value="${o2}" aria-label="自配瓶 ${i + 1} 氧气百分比">%</label>
      <label>He <input type="number" data-mix-he min="0" max="${Math.min(game.coop ? MIX_HE_COOP : MIX_HE, 100 - o2)}" step="1" value="${he}" aria-label="自配瓶 ${i + 1} 氦气百分比">%</label>
      <span>N₂ ${100 - o2 - he}%</span><small>适用 ${g.range}</small><small class="mixAt ${mixAt(g, mixDepth).bad ? 'loopDanger' : ''}">${mixAt(g, mixDepth).text}</small></div>`;
  }).join('')}<div class="loopSetup"><b>气体计算</b><label>目标深度 <input type="number" data-mix-depth min="0" max="300" step="1" value="${mixDepth}" aria-label="目标深度"> m</label></div><p>适用深度按氧分压、氮醉和呼吸阻力估算。岸站规划会把带着的自配气一起算进去。</p>${game.coop ? '<p>联机时氦最多 95%</p>' : ''}</div>`;
}
function bindMixEditor(el, items) {
  const depth = el.querySelector('[data-mix-depth]');
  if (depth) depth.onchange = () => {
    if (Number.isFinite(depth.valueAsNumber)) mixDepth = clamp(Math.round(depth.valueAsNumber), 0, 300);
    renderPack(el);
    el.querySelector('[data-mix-depth]')?.focus({preventScroll:true});
  };
  const tanks = items.filter(it => it.type === 'stageMix');
  el.querySelectorAll('[data-mix]').forEach(row => {
    const it = tanks[+row.dataset.mix], o2 = row.querySelector('[data-mix-o2]'), he = row.querySelector('[data-mix-he]');
    const set = (gas, focus) => {
      it.gas = game.coop ? coopMix(gas) : gas;
      syncLoadoutFromItems(items); renderPack(el);
      el.querySelector(`[data-mix="${row.dataset.mix}"] [${focus}]`)?.focus({preventScroll:true});
    };
    row.querySelector('[data-mix-preset]').onchange = e => { if (e.target.value) set(e.target.value, 'data-mix-preset'); };
    o2.onchange = () => set(mixId(Number.isFinite(o2.valueAsNumber) ? o2.valueAsNumber : GASES[it.gas].fO2 * 100, he.valueAsNumber), 'data-mix-o2');
    he.onchange = () => set(mixId(Number.isFinite(o2.valueAsNumber) ? o2.valueAsNumber : GASES[it.gas].fO2 * 100, he.valueAsNumber), 'data-mix-he');
  });
}
function renderPack(el) {
  if (!el) return;
  const preview = new Diver(game.loadout, game.loadoutGrid);
  const items = [...preview.inv, ...preview.worn];
  game.loadoutGrid = PackGrid.toLayout(items);
  const lo = game.loadout, used = packUsed(lo);
  const supply = Object.entries(PACK_ITEMS);
  const nTanks = loadoutTanks(lo);
  const totalL = preview.tanks.filter(t=>!t.loop).reduce((sum,t) => sum + t.L * t.bar, 0);
  el.innerHTML = `<div class="pack">
    ${game.loadoutTrimmed ? `<p class="note">原配置超出 ${PACK_CAP} 格，已重新摆放装备。可从下方补给列表调整。</p>` : ''}
    ${preview.loop ? `<div class="loopSetup loopPrep">
      <b>CCR</b>
      <label>稀释气 <select data-loop="diluent">${Object.entries(CCR.presets).map(([k,v])=>`<option value="${k}" ${preview.loop.gas===k?'selected':''}>${v.label} · ≤${v.max} m</option>`).join('')}</select></label>
      <label>目标氧分压 SP ${casualDive()?CCR.defaultSP+' bar':`<select data-loop="setpoint">${setpointOptions(preview.loop)}</select>`}</label>
      <span>吸收罐 · 标称 ${CCR.lifetime} 分钟</span>
      <small class="${nTanks?'':'loopDanger'}">${nTanks?'应急瓶 × '+nTanks+' · 核对返程气量':'未携带应急瓶'}</small>
      <button class="sm" data-bail>配齐应急气</button>
    </div>`:''}
    ${mixEditorHTML(items)}
    <div class="packLayout">
      ${rigHTML(preview, el.id)}
      <div class="packGridCol">
        <div class="packHead"><span>背包　<b>${used}/${PACK_CAP}</b></span><span class="packBar" style="--capacity:${PACK_CAP}"><i style="width:${used / PACK_CAP * 100}%"></i></span>
          <span data-tip="${lo.ccr?'应急瓶共':'主背瓶与'} ${nTanks} 个侧挂瓶的总气量<br>侧挂瓶越多，游速越慢，越容易卡在窄洞中">${lo.ccr?'应急':'总气量'} ${Math.round(totalL)} L</span></div>
        ${packGridHTML(preview.inv, 'loadout')}
      </div>
    </div>
    <div class="supplyTray">
      ${supply.map(([key, it]) => {
        const canAdd = canAddPack(lo, key);
        return `<div class="supplyCard">
          <div class="supplyGrab ${canAdd ? '' : 'disabled'}" data-supply="${key}">
            ${packItemSVG(key)}
            <div class="supplyTxt"><b>${key === 'ccr' ? 'CCR 主机' : it.name}</b></div>
          </div>
          ${lo[key] && TINTS[(key==='reel'?'ropeColor':key+'Color')] ? tintPickerHTML((key==='reel'?'ropeColor':key+'Color')) : ''}<div class="supplyCtl"><button class="sm" aria-label="减少${it.name}" data-k="${key}" data-d="-1" ${lo[key] <= 0 ? 'disabled' : ''}>－</button><span>${lo[key]}</span><button class="sm" aria-label="增加${it.name}" data-k="${key}" data-d="1" ${!canAdd ? 'disabled' : ''}>＋</button></div>
        </div>`;
      }).join('')}
    </div>
    ${QuickBar.editorHTML()}
  </div>`;

  el.querySelectorAll('[data-loop]').forEach(node=>node.onchange=()=>{
    lo[node.dataset.loop]=node.dataset.loop==='setpoint'?Number(node.value):node.value;
    syncLoadoutFromItems(items); renderPack(el);
  });
  if (el.id === 'packBox') TankKits.render(el, items);
  bindMixEditor(el, items);
  bindTintPicker(el);
  const bail=el.querySelector('[data-bail]');
  if (bail) bail.onclick=()=>{
    const order=['stage','stageTx','stageDeep'].slice(0,['air','tx','deep'].indexOf(preview.loop.gas)+1);
    const next={...lo};
    for (const k of order) next[k]=Math.max(1,next[k]||0);
    if (packUsed(next)>PACK_CAP || loadoutTanks(next)>STAGE_MAX) return UI.toast('请为应急瓶腾出空间','warn');
    syncLoadoutFromItems(PackGrid.fromLoadout(next)); renderPack(el);
    UI.toast('已配各深度段基础气瓶 · 仍需在岸站核对撤离用气');
  };
  bindPackTips(el, false);
  QuickBar.bind(el, preview);
  const gridEl = el.querySelector('.packGrid');
  el.querySelectorAll('button[data-k]').forEach(b => b.onclick = (e) => {
    e.stopPropagation();
    const key = b.dataset.k;
    if (Number(b.dataset.d) > 0) return addLoadoutItem(el, items, key);
    const idx = items.map(x => x.type).lastIndexOf(key);
    if (idx < 0) return;
    items.splice(idx, 1);
    syncLoadoutFromItems(items);
    audio.gear(isTankItem(key)?'tank-off':'lift');
    renderPack(el);
  });
  el.querySelectorAll('.packItem,.bay[data-side]').forEach(node => {
    const id = Number(node.dataset.id);
    const item = node.dataset.side ? preview.worn.find(x => x.tankRef === preview.tanks[node.dataset.side]) : items.find(x => x.id === id);
    const rm = node.querySelector('.piRm');
    // 侧挂位本身是按钮，点 × 时浏览器会把点击算到按钮上，按下时先记住点的是哪里。
    let onRemove = false;
    const remove = (e) => {
      e.stopPropagation();
      const idx = items.indexOf(item);
      if (idx >= 0) items.splice(idx, 1);
      syncLoadoutFromItems(items);
      audio.gear(isTankItem(item.type)?'tank-off':'lift');
      renderPack(el);
    };
    if (rm) node.onclick = e => { if (onRemove) remove(e); };
    node.addEventListener('pointerdown', (e) => {
      onRemove = !!e.target.closest('.piRm');
      if (e.target.closest('.piRm') || e.button > 0) return;
      e.preventDefault(); e.stopPropagation();
      const r = node.getBoundingClientRect();
      Object.assign(packDrag, { active: true, started: false, mode: 'loadout', item, supplyType: '', el: node, gridEl, loadoutEl: el, itemsRef: items, ox: e.clientX - r.left, oy: e.clientY - r.top, sx: e.clientX, sy: e.clientY });
    });
  });
  el.querySelectorAll('.supplyGrab[data-supply]').forEach(node => {
    const key = node.dataset.supply;
    node.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || !canAddPack(lo, key)) return;
      e.preventDefault(); e.stopPropagation();
      Object.assign(packDrag, { active: true, started: false, mode: 'loadout', item: null, supplyType: key, el: node, gridEl, loadoutEl: el, itemsRef: items, ox: 20, oy: 20, sx: e.clientX, sy: e.clientY });
    });
  });
}

function discardName(item) {
  return item.tankRef?.name || PACK_ITEMS[item.type].name;
}

// 只移除本次潜水随身携带的实物，不生成水下掉落物，不改变岸上的配装。
async function discardPackItem(item) {
  const d = game.diver;
  if (!game.packOpen || (!d.inv.includes(item) && !d.worn.includes(item))) return;
  if (item.type==='ccr') return UI.toast('CCR 主机只能在岸上卸下','warn');
  const name = discardName(item);
  if (!SETTINGS.discardConfirmed) {
    // 浏览器顶层对话框需要系统光标。关闭背包时再按原流程锁回视角。
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    if (!await stationConfirm(`丢弃「${name}」？`, '装备将立即消失，无法找回。确认后，再把物品拖出装备窗口会直接丢弃。双击仍可使用，侧挂瓶可拖到引导绳上存放。','确认丢弃')) return;
    if (!game.packOpen || d!==game.diver || (!d.inv.includes(item) && !d.worn.includes(item))) return;
    SETTINGS.discardConfirmed = true;
    try { saveSettings(); } catch { /* 存储不可用时，本次游戏内仍然记住选择。 */ }
  }
  let switched = false;
  if (isTankItem(item.type)) {
    const idx = d.tanks.indexOf(item.tankRef);
    if (idx < 1) return;
    switched = d.detachTank(idx);
  } else {
    switch (item.type) {
      case 'dpv':
        d.hasDpv = d.dpvOn = d.dpvHeld = d.dpvAutoStowed = false;
        d.dpvThrust = d.dpvBat = 0;
        break;
      case 'bat': d.spareBat--; break;
      case 'glow': d.glows -= item.sticks ?? GLOW_PACK; break;
      case 'reel':
        if (d.reel.laying && d.inv.findLast(it => it.type === 'reel') === item) stopReel();
        // 收尾时最后一段线可能刚好用尽这一卷。
        if (d.inv.includes(item)) d.reel.left = Math.max(0, d.reel.left - d.reelMeters(item));
        break;
    }
    const index = d.inv.indexOf(item);
    if (index >= 0) d.inv.splice(index, 1);
  }
  hudTimer = 0;
  audio.gear('discard');
  if (switched) tankSwitchToast(d.tanks[d.active]);
  else UI.toast('已丢弃' + name, 'warn');
  renderDivePack();
}

function usePackItem(item) {
  const d = game.diver;
  if (!item) return;
  if (isTankItem(item.type) && item.tankRef) switchToTankIndex(d.tanks.indexOf(item.tankRef));
  else if (item.type === 'ccr') toggleCCR();
  else if (item.type === 'dpv') toggleDpv();
  else if (item.type === 'bat') swapBattery(item);
  else if (item.type === 'reel') { if (d.reel.laying) stopReel(); else startReel(); }
  else if (item.type === 'glow') dropGlow(item);
  else if (item.type === 'sign') Signs.open(item);
}

function setpointOptions(l) {
  return CCR.setpoints.map(v=>`<option value="${v}" ${v===l.sp?'selected':''}>${v===CCR.AUTO?'自动 · 随下潜和 CNS 调整':CCR.spText(v)+' bar'+(v?'':' · 默认')}</option>`).join('');
}
function loopAdvice(d) {
  const l=d.loop, port=l.starved || (d.bar>0 && CCR.diluentBar(l)<15)?'offDil':'offO2';
  const canFeed=!l.leak && !l.flood && !l.injectionFault && l.scrub>0 &&
    (port==='offDil' || d.bar<15) && ((l[port] && !CCR.feedBlock(l,port,null,d.depth)) ||
      d.tanks.some(t=>t!==l[port] && CCR.compatible(port,t) && !CCR.feedBlock(l,port,t,d.depth)));
  const bailout=d.bestTankFor(d.depth)>=0?(IS_TOUCH?'换气':K('swap'))+' 转开放式':'无合适应急瓶';
  return canFeed?'背包接'+(port==='offDil'?'稀释气':'纯氧')+' · '+bailout:bailout;
}
// 回路数据只在循环呼吸时有效。切到 OC 后保留接法，但不显示假想的回路氧分压。
function updateLoopPanel(ov,d) {
  const l=d.loop, g=d.ccrOn?d.gasDef:null, po2=d.gaugePo2;
  const put=(key,text,danger=false,caution=false)=>{
    const el=ov.querySelector(`[data-live="${key}"]`);
    if (!el) return;
    if (el.textContent!==text) el.textContent=text;
    el.classList.toggle('loopDanger',danger);
    el.classList.toggle('loopCaution',!danger && caution);
  };
  const fault=d.loopAlarm || CCR.failure(l) || (l.leak?'回路漏气':'');
  const unsafe=!!g && (po2<.16 || po2>1.6);
  let state=g?'循环中':'回路待用';
  if (fault) state=fault;
  else if (unsafe) state=po2<.16?'氧分压过低':'氧分压过高';
  else if (g && l.flushLeft) state='冲洗 · 补氧中';
  else if (g && po2<CCR.target(l,d.depth)-.06) state='补氧中';
  else if (g && po2>CCR.target(l,d.depth)+.06) state='高于目标';
  else if (g && g.target>CCR.dryP(d.depth)) state='浅水限压';
  put('tabPo2',g?po2.toFixed(2):'停用',!!fault || unsafe,!!g && po2>1.4);
  put('controller',(g?'CCR':'开放式 OC')+' · '+state,!!fault || unsafe,!!g && state!=='循环中');
  put('loopGas',g?(l.offDil?'稀释 '+g.mix+' · ':'')+'O₂ '+Math.round(g.fO2*100)+'% · He '+Math.round(g.fHe*100)+'% · N₂ '+Math.round(g.fN2*100)+'% · CO₂ '+(g.fCO2*100).toFixed(2)+'% · '+densityLabel(g,d.depth):'');
  put('loopValue',g?po2.toFixed(2):'—',unsafe,!!g && po2>1.4);
  if (g) CCR.cells(l).forEach((v,i)=>put('cell'+i,v.toFixed(2),false,CCR.cellOdd(l,i)));
  for (const [port,value] of [['offO2',CCR.oxygenBar(l)],['offDil',CCR.diluentBar(l)]])
    put(port,Math.round(value)+' bar · 可供 '+Math.floor(CCR.stock(l,port,d.depth))+' L',value<15,value<50);
  put('supplies','吸收罐 '+CCR.scrubText(l),l.scrub<=27,l.scrub<=54);
  const {dedicated,shared}=d.bailoutBreakdown;
  put('bailout',d.bailoutL>0?'本深度 OC 独立 '+Math.floor(dedicated)+' L'+(shared?' · 共用 '+Math.floor(shared)+' L':''):'本深度无可用 OC',!d.bailoutL);
  const flush=ov.querySelector('#loopFlush');
  if (flush) {
    const cost=CCR.flushCost(d.depth), short=CCR.stock(l,'offDil',d.depth)<cost+Math.max(0,CCR.capacity(d.depth,l)-CCR.total(l));
    flush.disabled=!g || !!CCR.failure(l) || l.leak || !!l.flushLeft || short;
    put('flush',l.flushLeft?'补氧中':short?'稀释气不足':'冲洗 −'+Math.ceil(cost)+' L');
  }
}
function loopPanel(d) {
  const l=d.loop;
  const source=(port,label)=>{
    const options=d.tanks.map((t,i)=>{
      if (i && !CCR.compatible(port,t)) return '';
      const selected=i ? l[port]===t : !l[port];
      const name=i?(IS_TOUCH?t.name+(GASES[t.gas].custom?' '+GASES[t.gas].mix:''):'外接 '+t.name+(port==='offDil' && t.gas!=='air'?' · '+GASES[t.gas].mix:'')):'机内'+(port==='offDil'?' '+CCR.presets[l.gas].label:'');
      const reason=CCR.feedBlock(l,port,i?t:null,d.depth);
      return `<button data-feed="${port}" value="${i}" aria-pressed="${selected}" ${reason?'disabled':''}>${name}${reason?' · '+reason:''}</button>`;
    }).join('');
    return `<div role="group" aria-label="${label}"><span>${label} <strong data-live="${port}"></strong></span>${options}</div>`;
  };
  return `<div class="loopSetup loopFeeds">
    <div class="loopMonitor">
      <div><span>模拟回路 PO₂ · bar</span><strong data-live="loopValue"></strong></div>
      ${d.ccrOn ? [0,1,2].map(i=>`<div><span>探头 ${i+1}${CCR.cellOdd(l,i)?' !':''}</span><strong data-live="cell${i}"></strong></div>`).join('') :
        '<span>回路已停用</span>'}
    </div>
    <div class="loopPorts">${source('offO2','供氧')}${source('offDil','稀释')}</div>
    <div class="loopActions">
      ${!casualDive()?`<div id="loopControl" role="group" aria-label="目标氧分压">目标 SP${CCR.setpoints.map(v=>
        `<button data-sp="${v}" aria-pressed="${l.sp===v}" ${!d.ccrOn || CCR.failure(l)?'disabled':''}>${CCR.spText(v)}</button>`).join('')}</div>`:
        `<span>目标 SP　${CCR.target(l).toFixed(2)} bar</span>`}
      <div><span data-live="supplies"></span>${casualDive()?'<small>换稀释气自动冲洗</small>':'<button id="loopFlush" data-live="flush"></button>'}</div>
    </div>
    ${IS_TOUCH ? '<div class="loopInfo"><span data-live="loopGas"></span><span data-live="bailout"></span></div>' : ''}
  </div>`;
}
function toggleCCR() {
  const d = game.diver;
  if (!d.hasCCR) return;
  if (d.ccrOn) swapTank();
  else switchToTankIndex(0);
}

function togglePack(force) {
  if (game.packOpen && $('stationConfirm').open) $('stationConfirm').close('cancel');
  const open = force != null ? force : !game.packOpen;
  if (open && (game.state !== 'diving' || game.observer || game.coop?.pending?.peer || CoopTrade.active)) return;
  if (game.packOpen === open) return;
  game.packOpen = open;
  if (open) {
    if (game.mapOpen) toggleMap(false);
    game.keys = {};
    lastPackSig = ''; packTab = 'gear';
    $('packOverlay').classList.remove('hidden');
    renderDivePack();
    audio.gear('open',.8);
  } else {
    audio.gear('close',.7);
    hidePackTip();
    cleanupPackDrag();
    $('packOverlay').classList.add('hidden');
    if (game.state === 'diving' && !game.paused && !game.mapOpen) lockPointer();
  }
  PanelCursor.sync();
  updateClickHint();
  if (IS_TOUCH && $('tPack')) $('tPack').classList.toggle('lit', open);
}

function renderDivePack(soft = false) {
  const ov = $('packOverlay');
  if (!ov || !game.packOpen) return;
  const d = game.diver, L = d.light;
  const np = new THREE.Vector3();
  const nearLine = LineIndex.nearest(d.pos, 2.2, np);
  const view = nearLine && ropeWindow(nearLine, np);
  const sig = (view?.index ?? -1) + '#' + game.staged.length + '#' + d.inv.map(i => `${i.id}:${i.x},${i.y}:${i.sticks || 0}`).join('|') + '#' +
    sideMounts(d).map(m => m ? m.i : '').join() + '#' + d.active + '#' + L.mode + '#' + L.backupIdx + '#' + (d.reel.laying ? 1 : 0) + '#' + (nearLine ? 1 : 0) + '#' + (d.dpvOn ? 1 : 0) + '#' + (d.dpvHeld ? 1 : 0) + '#' + d.dpvFault + '#' + d.dpvStrikes + '#' + !!d.tow + '#' + (d.dpvBat <= 0 ? 1 : 0) + '#' + d.spareBat + '#' + d.tanks.length + '#' + (gasSuits(d.tanks[d.active].gas, d.depth) ? 1 : 0) + '#' + d.ccrOn;
  const feedSig=d.loop ? d.tanks.map((t,i)=>t.gas==='ean'?'':CCR.feedBlock(d.loop,t.gas==='o2'?'offO2':'offDil',i?t:null,d.depth)).join('|')
    +'#'+!!d.loop.bar+'#'+CCR.failure(d.loop)+'#'+[0,1,2].map(i=>+CCR.cellOdd(d.loop,i)).join('') : '';
  if (soft && sig+feedSig === lastPackSig && lastRope === view?.line) {
    // 只原地刷新数字和进度条，避免打断点击或拖动
    QuickBar.update(ov.querySelector('.quickBar'), d);
    const update = (key, value) => {
      const el = ov.querySelector(`[data-live="${key}"]`);
      if (el) el.textContent = value;
    };
    d.tanks.forEach((t,i) => {
      const key = i ? 'side-' + i : 'back';
      update(key, Math.max(0,Math.round(t.bar)) + ' bar');
      if (!i) return;
      ov.querySelector(`[data-live="${key}"]`)?.classList.toggle('low', t.bar < 50);
      ov.querySelector(`[data-live="fit-${i}"]`)?.classList.toggle('bad', !gasSuits(t.gas, d.depth));
    });
    for (const i of [1,2]) update('reserve-' + i, Math.round(L.bat[i]) + '%');
    const meter = (key, pct) => {
      const el = ov.querySelector(`[data-live-bar="${key}"]`);
      if (!el) return;
      el.style.width = clamp(pct,0,100) + '%';
      el.className = rigLevel(pct);
    };
    if (d.loop) updateLoopPanel(ov,d);
    if (d.loop) update('dil','稀释 '+Math.round(d.loop.dilBar)+' bar');
    meter('back', d.tanks[0].bar / (d.loop?CCR.pressure:START_BAR) * 100);
    update('pri-bat', Math.round(L.bat[0]) + '%');
    meter('pri-bat', L.bat[0]);
    update('dpv-bat', Math.round(d.dpvBat) + '%');
    meter('dpv-bat', d.dpvBat);
    const dpvGridEl = ov.querySelector('[data-live="dpv-grid-bat"]');
    if (dpvGridEl) dpvGridEl.textContent = `${Math.round(d.dpvBat)}% · ${d.driveStatus}`;
    const dpvGridBarEl = ov.querySelector('[data-live-bar="dpv-grid-bat"]');
    if (dpvGridBarEl) dpvGridBarEl.style.width = clamp(d.dpvBat, 0, 100) + '%';
    for (const it of d.inv) {
      if (it.type === 'reel') {
        const rem = d.reelMeters(it);
        const re = ov.querySelector(`[data-live="reel-${it.id}"]`);
        if (re) re.textContent = `${d.reel.left <= 0 ? 0 : Math.round(rem)} m`;
      }
    }
    return;
  }
  lastPackSig = sig+feedSig;
  lastRope = view?.line;
  const hooks = view ? ropeHooks(view) : [];

  const usedCells = d.inv.reduce((s, it) => s + it.w * it.h, 0);
  const scrollTop = ov.querySelector('.packBody')?.scrollTop || 0;
  const tabs = IS_TOUCH && d.loop;
  ov.innerHTML = `<div class="packModal"${tabs ? ` data-tab="${packTab}"` : ''}><div class="kitTray">
    <div class="packTop">
      <div class="packTitle"><span>潜水装备</span>${d.loop?`<small data-live="controller"></small>${tabs ? '' : '<small data-live="loopGas"></small>'}`:''}</div>
      ${tabs ? `<div class="packTabs">${[['gear','装备'],['loop','回路 <b data-live="tabPo2"></b>']].map(([k, label]) => `<button type="button" data-pack-tab="${k}" aria-pressed="${packTab === k}">${label}</button>`).join('')}</div>` : ''}
      ${d.loop && !tabs?'<span data-live="bailout" data-tip="当前深度能直接呼吸的侧挂余气，外接会共用。撤离全程需求请在岸站核算"></span>':''}
      ${d.inv.some(it => it.type === 'reel') ? tintPickerHTML('ropeColor') : ''}${d.glows ? tintPickerHTML('glowColor') : ''}
      <div class="packDiscard" data-tip="也可以拖出装备窗口丢弃。丢弃后物品会直接消失。">拖到此处丢弃</div>
      <button class="sm packClose" id="packCloseBtn" aria-label="返回潜水" data-tip="${IS_TOUCH ? '返回潜水' : bi('返回潜水','Resume dive') + ' · ' + K('pack') + ' / Esc'}">×</button>
    </div>
    <div class="packBody">
      ${d.tow?'<button class="sm" id="releaseTow">解除队友拖带</button>':''}
      ${d.hasDpv && (d.dpvFault || d.dpvStrikes) ? `<div class="motorAlert">推进器 · ${d.dpvFault==='缠线'?'缠线，先停稳 <button class="sm" id="untangle">解缠</button>':d.dpvFault?'撞损，需上岸检修':'受过重击，再次重撞会失去动力'}</div>`:''}
      ${d.loop?loopPanel(d):''}
      <div class="packLayout">
      ${view ? ropeHTML(hooks) : ''}
      ${rigHTML(d)}
      <div class="packGridCol">
        <div class="packHead"><span>背包　<b>${usedCells}/${PACK_CAP}</b></span><span class="packBar" style="--capacity:${PACK_CAP}"><i style="width:${usedCells / PACK_CAP * 100}%"></i></span></div>
        ${packGridHTML(d.inv, 'dive')}
      </div>
    </div>
  </div>${QuickBar.editorHTML()}</div></div>`;
  const release=ov.querySelector('#releaseTow'), untangle=ov.querySelector('#untangle');
  if (release) release.onclick=()=>CoopTrade.releaseTow();
  if (untangle) untangle.onclick=()=>{
    if (!d.untangle()) return UI.toast('先停止游动，等速度降下来','warn');
    UI.toast('已解缠，恢复低速'); renderDivePack();
  };
  if (d.loop) updateLoopPanel(ov,d);
  const flush=ov.querySelector('#loopFlush');
  if (flush) {
    flush.onclick=()=>{
      if (d.loop.flushLeft) return;
      if (!CCR.flush(d.loop,d.depth)) return UI.toast('无法冲洗 · 检查稀释气余量或回路故障','warn');
      d.po2=d.gasDef.po2; d.planTimer=0; audio.exhale(.65,.65); renderDivePack();
    };
  }
  ov.querySelectorAll('[data-sp]').forEach(node=>node.onclick=()=>{
    d.loop.sp=Number(node.dataset.sp); CCR.adapt(d.loop,d.cns,d.depth); d.po2=d.gasDef.po2; d.planTimer=0; audio.click(.1);
    renderDivePack();
  });
  ov.querySelectorAll('[data-feed]').forEach(node=>node.onclick=()=>{
    if (d.connectLoop(node.dataset.feed,Number(node.value))) audio.gear('gas');
    else UI.toast('气瓶不可用','warn');
    renderDivePack();
  });
  ov.querySelectorAll('[data-pack-tab]').forEach(b => b.onclick = () => { audio.click(.1); setPackTab(b.dataset.packTab); });
  bindRope(ov, hooks);
  bindPackTips(ov, true);
  bindTintPicker(ov);
  QuickBar.bind(ov, d);
  ov.querySelector('.packBody').scrollTop = scrollTop;
  const gridEl = ov.querySelector('.packGrid');
  ov.onclick = (e) => { if (e.target === ov) togglePack(false); };
  $('packCloseBtn').onclick = () => togglePack(false);
  $('btnSwitchBack').onclick = () => { if (d.active) switchToTankIndex(0); };
  ov.querySelectorAll('[data-side]').forEach(node => {
    const idx = Number(node.dataset.side);
    const item = d.worn.find(it => it.tankRef === d.tanks[idx]);
    node.onclick = e => { if ((!node.wasDragged || !e.detail) && idx !== d.active) switchToTankIndex(idx); };
    node.onpointerdown = e => {
      if (!item || e.button > 0) return;
      node.wasDragged = false;
      if (e.isTrusted) node.setPointerCapture(e.pointerId);
      e.stopPropagation();
      Object.assign(packDrag, { active:true, started:false, mode:'dive', item, el:node, gridEl,
        sx:e.clientX, sy:e.clientY });
    };
  });
  const ccr = $('btnToggleCCR'); if (ccr) ccr.onclick = toggleCCR;
  const dpvb = $('btnToggleDpvCard'); if (dpvb) dpvb.onclick = () => toggleDpv();
  const gear = $('btnDpvGear'); if (gear) gear.onclick = shiftDpv;
  const dpvSw = $('btnSwapDpvLightBat'); if (dpvSw) dpvSw.onclick = () => exchangeDpvLightBattery();
  $('btnTogglePri').onclick = () => toggleLight('primary', true);
  ov.querySelectorAll('.backupBtn[data-bkp]').forEach(b => b.onclick = () => toggleBackupLamp(Number(b.dataset.bkp)));

  ov.querySelectorAll('.packItem').forEach(node => {
    const id = Number(node.dataset.id);
    const item = d.inv.find(x => x.id === id);
    if (!item) return;
    node.addEventListener('dblclick', (e) => { e.preventDefault(); e.stopPropagation(); usePackItem(item); });
    node.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      e.preventDefault(); e.stopPropagation();
      if (e.isTrusted) node.setPointerCapture(e.pointerId);
      const r = node.getBoundingClientRect();
      Object.assign(packDrag, { active: true, started: false, mode: 'dive', item, supplyType: '', el: node, gridEl, ox: e.clientX - r.left, oy: e.clientY - r.top, sx: e.clientX, sy: e.clientY });
    });
  });
}

// ---------- 侧挂瓶：换气、系在引导绳上（存档保留）、下次取回 ----------
let stageParts = null;
function stageAssets() {
  if (stageParts) return stageParts;
  const pm = (o) => { const m = patchMaterial(new THREE.MeshStandardMaterial(o), { caustic: false }); ALL_PATCHED.push(m); return m; };
  stageParts = {
    body: new THREE.CapsuleGeometry(0.092, 0.5, 4, 14), band: new THREE.CylinderGeometry(0.095, 0.095, 0.13, 14),
    valve: new THREE.CylinderGeometry(0.028, 0.032, 0.1, 10), reg: new THREE.BoxGeometry(0.07, 0.05, 0.06),
    tether: new THREE.CylinderGeometry(0.006, 0.006, 1, 5),
    // 自动曝光按岩壁测光，近处的小物件很容易过曝 —— 颜色要压暗
    mAl: pm({ color: 0x33373b, roughness: 0.66, metalness: 0.15 }),
    mBand: { air: pm({ color: 0x4f5456, roughness: 0.85 }), tx: pm({ color: 0x5e500a, roughness: 0.85 }),
      deep: pm({ color: 0x62280c, roughness: 0.85 }), ean: pm({ color: 0x155438, roughness: 0.85 }),
      o2: pm({ color: 0x204965, roughness: 0.85 }), mix: pm({ color: 0x44306b, roughness: 0.85 }) },
    mDark: pm({ color: 0x1c1d1f, roughness: 0.6 }), mCord: pm({ color: 0xc9761a, roughness: 0.8 }),
  };
  return stageParts;
}
// np：绳子上的系点；dir：绳子方向
function addStaged(np, bar, L, dir, gas = 'air', placedDive = game.dives) {
  const A = stageAssets();
  const g = new THREE.Group();
  const body = new THREE.Mesh(A.body, A.mAl), band = new THREE.Mesh(A.band, A.mBand[GASES[gas]?.custom ? 'mix' : gas] || A.mBand.air);
  band.position.y = 0.05;
  const valve = new THREE.Mesh(A.valve, A.mDark); valve.position.y = 0.39;
  const reg = new THREE.Mesh(A.reg, A.mDark); reg.position.set(0.04, 0.43, 0);
  g.add(body, band, valve, reg);
  // 侧挂瓶用瓶颈上的挂扣系在绳上，瓶底自然下垂：瓶颈（阀门）永远朝上。
  // 绳子平缓时瓶身顺着绳子斜挂约 40°；绳子越陡瓶身越直立，并错开到绳子旁边，免得绳子从瓶身里穿过去
  const up = new THREE.Vector3(0, 1, 0);
  const hz = new THREE.Vector3(dir.x, 0, dir.z);
  const steep = Math.abs(dir.y) / Math.max(1e-6, dir.length());
  if (hz.lengthSq() < 1e-6) hz.set(1, 0, 0);
  hz.normalize();
  const dh = hz.clone().multiplyScalar(0.77 * (1 - steep)).addScaledVector(up, 0.64 + 0.36 * steep).normalize();
  // 挂在绳子下面约 0.3 m；下面是岩石就抬高一点
  const c = stageCenter(np);
  c.addScaledVector(new THREE.Vector3(-hz.z, 0, hz.x), 0.14 * steep);
  // 极短或已消失的旧绳段无处平移时，保留旧瓶并错开吊绳长度。
  while (game.staged.some(st => st.pos.distanceTo(c) < 0.98)) c.y -= 1.02;
  g.position.copy(c);
  g.quaternion.setFromUnitVectors(up, dh);
  g.rotateY(Math.random() * 6.28);
  // 瓶颈到系点的一小段短绳
  const neck = new THREE.Vector3(0, 0.36, 0).applyQuaternion(g.quaternion).add(c);
  const tether = new THREE.Mesh(A.tether, A.mCord);
  tether.position.copy(neck).lerp(np, 0.5);
  tether.scale.y = Math.max(0.05, neck.distanceTo(np));
  tether.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), np.clone().sub(neck).normalize());
  worldGroup.add(g, tether);
  // 挂好就不再动。全服共探里有上千个，每帧逐个重算位置、逐个判断要不要画，光这一项就要两三毫秒
  for (const o of [g, tether]) { o.updateMatrixWorld(true); o.matrixWorldAutoUpdate = false; o.visible = c.distanceToSquared(camera.position) < STAGE_SEEN ** 2; }
  const st = { np: np.clone(), dir: dir.clone(), pos: c, bar, L, gas, placedDive, mesh: g, tether };
  game.staged.push(st);
  return st;
}
// 八十米外的气瓶在水下看不见，和荧光棒用同一个距离
const STAGE_SEEN = 80;
function cullStaged(p) {
  for (const st of game.staged) st.mesh.visible = st.tether.visible = st.pos.distanceToSquared(p) < STAGE_SEEN * STAGE_SEEN;
}
function nearStaged(p, r) {
  let best = null, bd = r * r;
  for (const st of game.staged) { const dd = st.pos.distanceToSquared(p); if (dd < bd) { bd = dd; best = st; } }
  return best;
}
// ---------- 潜水员遗体（溺亡/放弃潜水后留于水底，地图不显示，下次路过可搜寻未用完的装备） ----------
const CORPSE_CAUSE_LABEL = {
  drown: '气体耗尽溺亡',
  dcs: '减压病',
  dcs_surface: '严重减压病',
  cns: '氧中毒抽搐',
  hypoxia: '低氧昏迷',
  co2: '二氧化碳中毒（碳醉）',
  abort: '中途放弃潜水',
};
let _corpseSeq = 1;
function captureCorpseLoot(d) {
  const tanks = [];
  for (let i = 1; i < d.tanks.length; i++) {
    const t = d.tanks[i];
    if (t.bar >= 5) tanks.push({ gas: t.gas || 'air', bar: +t.bar.toFixed(1), L: t.L || STAGE_L });
  }
  const dpv = d.hasDpv && !d.dpvFault ? { bat: Math.round(Math.max(0, d.dpvBat)) } : null;
  const bat = (d.spareBat || 0) + (d.light.bat[0] >= 45 ? 1 : 0);
  const reel = Math.round(d.reel.left) >= 10 ? Math.round(d.reel.left) : 0;
  const glow = d.glows > 0 ? d.glows : 0;
  return { tanks, dpv, bat, reel, glow };
}
function corpseLootCount(loot) {
  if (!loot) return 0;
  return (loot.tanks ? loot.tanks.length : 0) + (loot.dpv ? 1 : 0) + (loot.bat > 0 ? 1 : 0) + ((loot.reel || 0) >= 5 ? 1 : 0) + (loot.glow > 0 ? 1 : 0);
}
function leaveCorpse(cause = 'drown') {
  const d = game.diver;
  if (!game.world || d.pos.y >= -1.2) return null;
  // 沉落并贴合洞底岩面/淤泥床
  let x = d.pos.x, y = d.pos.y, z = d.pos.z;
  const fl = marchY(x, y, z, -1, 18);
  if (fl != null) y = fl + 0.08;
  const g = [0, 1, 0];
  for (let k = 0; k < 5 && WF.field(x, y + 0.16, z) < 0.24; k++) {
    WF.grad(x, y + 0.16, z, g, 0.25);
    x += g[0] * 0.16; y += g[1] * 0.16; z += g[2] * 0.16;
  }
  const data = {
    id: Date.now() % 1000000 + (_corpseSeq++),
    x, y, z, yaw: d.yaw,
    cause, diveNum: game.dives || 1,
    depth: Math.max(0, -y),
    time: Date.now(), inspected: false, ccr: d.hasCCR,
    loot: captureCorpseLoot(d),
  };
  const cp = addCorpseFromData(data);
  // 最多保留 12 具遗体（超出时优先移除最早已被搜空的遗体）
  while (game.corpses.filter(c => !c.net).length > 12) {
    let rmIdx = game.corpses.findIndex(c => !c.net && corpseLootCount(c.loot) === 0);
    if (rmIdx < 0) rmIdx = game.corpses.findIndex(c => !c.net);
    const rm = game.corpses.splice(rmIdx, 1)[0];
    if (rm && rm.mesh) disposeCorpse(rm.mesh);
  }
  return cp;
}
function addCorpseFromData(raw) {
  if (!raw || raw.x == null || raw.y == null || raw.z == null) return null;
  const loot = raw.loot || {};
  const norm = {
    id: raw.id || (_corpseSeq++),
    pos: new THREE.Vector3(raw.x, raw.y, raw.z),
    yaw: Number.isFinite(raw.yaw) ? raw.yaw : 0,
    cause: raw.cause || 'drown',
    diveNum: raw.diveNum || 1,
    depth: Number.isFinite(raw.depth) ? raw.depth : Math.max(0, -raw.y),
    time: raw.time || Date.now(),
    inspected: !!raw.inspected,
    ccr: !!raw.ccr,
    loot: {
      tanks: Array.isArray(loot.tanks) ? loot.tanks.filter(t => t && t.bar >= 5).map(t => ({ gas: t.gas || 'air', bar: +t.bar, L: t.L || STAGE_L })) : [],
      dpv: loot.dpv ? { bat: clamp(Math.round(loot.dpv.bat || 0), 0, 100) } : null,
      bat: Math.max(0, parseInt(loot.bat || 0, 10)),
      reel: Math.max(0, Math.round(loot.reel || 0)),
      glow: Math.max(0, parseInt(loot.glow || 0, 10)),
    },
    mesh: null,
  };
  norm.mesh = buildCorpseMesh(norm);
  seatCorpse(norm);
  worldGroup.add(norm.mesh);
  game.corpses.push(norm);
  return norm;
}
// 贴合地面法线倾斜（避免斜坡悬空，也防止倒扣）
function seatCorpse({ mesh, pos, yaw }) {
  mesh.position.copy(pos);
  // 人有两米长。沿身体量几处地面的高低，再决定俯仰和侧倾，手脚不会埋进坡里，也不会翘在半空。
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const ground = (x, z) => {
    const wx = pos.x + x * cs + z * sn, wz = pos.z - x * sn + z * cs;
    let y = pos.y + .75, v = WF.field(wx, y, wz);
    if (v < .1) return null;
    for (; v > .02; v = WF.field(wx, y, wz)) {
      y -= Math.max(.03, v * .6);
      if (y < pos.y - 1.3) return null;
    }
    return y - pos.y;
  };
  const along = [-1.05, -.6, -.1, .4, .9, 1.45].map(z => [z, ground(0, z)]).filter(p => p[1] !== null);
  let slope = 0, level = 0;
  if (along.length > 1) {
    const n = along.length, mz = along.reduce((s, p) => s + p[0], 0) / n, my = along.reduce((s, p) => s + p[1], 0) / n;
    slope = clamp(along.reduce((s, p) => s + (p[0] - mz) * (p[1] - my), 0) / along.reduce((s, p) => s + (p[0] - mz) ** 2, 1e-6), -.8, .8);
    level = my - slope * mz;
    // 贴着最高的一处放平，凸起不会穿过身体。
    level += clamp(Math.max(...along.map(([z, y]) => y - slope * z - level)), 0, .16) * .7;
  }
  const a = ground(-.34, 0), b = ground(.34, 0);
  const lean = a === null || b === null ? 0 : clamp((b - a) / .68, -.6, .6);
  mesh.position.y += clamp(level, -.6, .4);
  mesh.quaternion.setFromEuler(new THREE.Euler(-Math.atan(slope), yaw, Math.atan(lean), 'YXZ'));
  settleCorpse(mesh);
  // 推进器落在一旁，按它自己脚下的地面摆高低。
  const { model } = mesh.userData, spot = model.dpv.position;
  const floor = ground(spot.x, spot.z + model.mesh.position.z);
  mesh.updateMatrixWorld(true);
  const at = model.mesh.localToWorld(spot.clone());
  if (floor !== null) { at.y = pos.y + floor + .13; spot.copy(model.mesh.worldToLocal(at)); }
}
function nearCorpse(p, r = 2.5) {
  let best = null, bd = r * r;
  for (const cp of game.corpses) {
    if (!Rescue.free(cp)) continue;
    const dd = cp.pos.distanceToSquared(p);
    if (dd < bd) { bd = dd; best = cp; }
  }
  return best;
}
function updateCorpses(dt) {
  if (!game.corpses.length) return;
  const p = game.diver.pos, t = game.t;
  const diving = game.state === 'diving' && !game.paused;
  for (const cp of game.corpses) {
    const d2 = cp.pos.distanceToSquared(p);
    // 高精度模型只在看得到的距离内绘制。
    if (!cp.net) cp.mesh.visible = d2 < 45 * 45;
    if (d2 < 450) swayCorpse(cp.mesh, t);
    if (diving && !cp.inspected && d2 < 30.25) {
      cp.inspected = true;
      audio.cave('rumble', 0.45);
      UI.toast('淤泥中静静躺着一具潜水员遗体（第 ' + cp.diveNum + ' 次下潜）', 'warn', 5500);
      writeSave();
    }
  }
}
function openCorpseModal(cp) {
  if (!cp || game.state !== 'diving' || game.paused) return;
  if (game.packOpen) togglePack(false);
  if (game.mapOpen) toggleMap(false);
  cp.inspected = true;
  game.corpseOpen = cp;
  game.keys = {};
  if (document.pointerLockElement) document.exitPointerLock();
  if (IS_TOUCH) $('tLook').style.pointerEvents = 'none';
  $('corpseModal').classList.remove('hidden');
  renderCorpseModal();
  updateClickHint();
}
function closeCorpseModal() {
  if (!game.corpseOpen && $('corpseModal').classList.contains('hidden')) return;
  game.corpseOpen = null;
  $('corpseModal').classList.add('hidden');
  if (IS_TOUCH) $('tLook').style.pointerEvents = 'auto';
  if (game.state === 'diving' && !game.paused && !game.packOpen && !game.mapOpen) lockPointer();
  updateClickHint();
}
function lootCorpseItem(cp, kind, idx = 0, silent = false) {
  const d = game.diver, l = cp.loot;
  if (kind === 'tank') {
    const t = l.tanks[idx];
    if (!t) return false;
    if (d.stages >= STAGE_MAX) { if (!silent) UI.toast('身上已经挂了 ' + d.stages + ' 个侧挂瓶，挂不下了', 'warn'); return false; }
    l.tanks.splice(idx, 1);
    const gas = t.gas || 'air';
    const tank = { name: '', short: '', L: t.L || STAGE_L, bar: t.bar, gas };
    d.wear(tank);
    if (!silent) { audio.gear('tank-on'); UI.toast('从遗体取回' + tank.name + '（' + (GASES[gas].custom ? GASES[gas].mix : GASES[gas].short) + ' · ' + Math.round(t.bar) + ' bar）'); }
    return true;
  }
  if (kind === 'dpv') {
    if (!l.dpv) return false;
    if (!d.hasDpv) {
      const def = PACK_ITEMS.dpv;
      let slot = PackGrid.findSlot(d.inv, def.w, def.h);
      if (!slot && PackGrid.compact(d.inv)) slot = PackGrid.findSlot(d.inv, def.w, def.h);
      if (!slot) { if (!silent) UI.toast('背包没有 2×2 空位放水下推进器', 'warn'); return false; }
      d.inv.push(PackGrid.makeItem('dpv', slot.x, slot.y));
      d.hasDpv = true; d.dpvOn = true; d.dpvBat = l.dpv.bat; d.dpvFault = ''; d.dpvStrikes=d.dpvSnag=0; d.dpvBatWarned = false;
      l.dpv = null;
      if (!silent) { audio.gear('tank-on'); UI.toast('从遗体拾取水下推进器（电量 ' + Math.round(d.dpvBat) + '%）'); }
      return true;
    } else if (casualDive() && l.dpv.bat > d.dpvBat + 2) {
      const old = Math.round(d.dpvBat);
      d.dpvBat = l.dpv.bat; d.dpvBatWarned = false;
      l.dpv.bat = old;
      if (!silent) { audio.gear('place'); UI.toast('与遗体推进器互换电池（现电量 ' + Math.round(d.dpvBat) + '%）'); }
      return true;
    }
    if (!silent) UI.toast('你已经携带了推进器，且当前电量更高');
    return false;
  }
  if (kind === 'bat') {
    if (!(l.bat > 0)) return false;
    const def = PACK_ITEMS.bat;
    let slot = PackGrid.findSlot(d.inv, def.w, def.h);
    if (!slot && PackGrid.compact(d.inv)) slot = PackGrid.findSlot(d.inv, def.w, def.h);
    if (slot) {
      d.inv.push(PackGrid.makeItem('bat', slot.x, slot.y));
      d.spareBat++; l.bat--;
      if (!silent) { audio.gear('place'); UI.toast('从遗体拾取 1 块通用电池'); }
      return true;
    }
    // 背包满时若主灯或推进器电量不足，可直接换上满电电池
    if (casualDive() && d.hasDpv && d.dpvBat < 85 && d.dpvBat <= d.light.bat[0]) {
      d.dpvBat = 100; d.dpvBatWarned = false; l.bat--;
      if (!silent) { audio.gear('place'); UI.toast('背包已满，已直接为推进器换上遗体的满电电池'); }
      return true;
    }
    if (d.light.bat[0] < 85) {
      d.light.bat[0] = 100; d.batWarned = false; l.bat--;
      if (!silent) { audio.gear('place'); UI.toast('背包已满，已直接为主灯换上遗体的满电电池'); }
      return true;
    }
    if (!silent) UI.toast('背包已满，放不下更多通用电池', 'warn');
    return false;
  }
  if (kind === 'reel') {
    if ((l.reel || 0) < 5) return false;
    // 先补满已有未满卷，再用空 1×1 格装整卷
    const curReels = d.inv.filter(it => it.type === 'reel').length;
    const freeInCur = Math.max(0, curReels * REEL_UNIT - d.reel.left);
    let cap = freeInCur;
    const extraNeed = Math.max(0, l.reel - freeInCur);
    let addedSlots = 0;
    const wantSlots = Math.ceil(extraNeed / REEL_UNIT);
    for (let k = 0; k < wantSlots; k++) {
      let slot = PackGrid.findSlot(d.inv, 1, 1);
      if (!slot && PackGrid.compact(d.inv)) slot = PackGrid.findSlot(d.inv, 1, 1);
      if (!slot) break;
      d.inv.push(PackGrid.makeItem('reel', slot.x, slot.y));
      addedSlots++;
      cap += REEL_UNIT;
    }
    const take = Math.min(l.reel, Math.floor(cap));
    if (take <= 0) { if (!silent) UI.toast('背包已满，放不下更多线轴', 'warn'); return false; }
    d.reel.left += take;
    l.reel = Math.max(0, l.reel - take);
    if (!silent) { audio.gear('place'); UI.toast('从遗体取回 ' + take + ' m 引导绳线轴'); }
    return true;
  }
  if (kind === 'glow') {
    if (!(l.glow > 0)) return false;
    let take = 0;
    // 优先把已拆封的包补满，再占用新格子。
    for (const it of d.inv) {
      if (it.type === 'glow' && it.sticks < GLOW_PACK && l.glow > 0) {
        const add = Math.min(GLOW_PACK - it.sticks, l.glow);
        it.sticks += add; d.glows += add; l.glow -= add; take += add;
      }
    }
    while (l.glow > 0) {
      let slot = PackGrid.findSlot(d.inv, 1, 1);
      if (!slot && PackGrid.compact(d.inv)) slot = PackGrid.findSlot(d.inv, 1, 1);
      if (!slot) break;
      const add = Math.min(GLOW_PACK, l.glow);
      const it = PackGrid.makeItem('glow', slot.x, slot.y);
      it.sticks = add;
      d.inv.push(it);
      d.glows += add; l.glow -= add; take += add;
    }
    if (take <= 0) { if (!silent) UI.toast('背包已满，放不下更多荧光棒', 'warn'); return false; }
    if (!silent) { audio.gear('lift'); UI.toast('从遗体拾取 ' + take + ' 支荧光棒'); }
    return true;
  }
  return false;
}
function lootCorpseAll(cp) {
  let got = 0;
  for (let i = cp.loot.tanks.length - 1; i >= 0; i--) if (lootCorpseItem(cp, 'tank', i, true)) got++;
  if (cp.loot.dpv && lootCorpseItem(cp, 'dpv', 0, true)) got++;
  while (cp.loot.bat > 0 && lootCorpseItem(cp, 'bat', 0, true)) got++;
  if ((cp.loot.reel || 0) >= 5 && lootCorpseItem(cp, 'reel', 0, true)) got++;
  if (cp.loot.glow > 0 && lootCorpseItem(cp, 'glow', 0, true)) got++;
  syncCorpseVisuals(cp);
  writeSave();
  renderCorpseModal();
  if (got > 0) { audio.gear('tank-on'); UI.toast('已从遗体取回 ' + got + ' 项装备'); }
  else UI.toast('当前背包已满或没有可拾取的装备', 'warn');
}
function renderCorpseModal() {
  const cp = game.corpseOpen, card = $('corpseCard');
  if (!cp || !card) return;
  const d = game.diver, l = cp.loot;
  const causeTxt = CORPSE_CAUSE_LABEL[cp.cause] || SEA && SEA.causes[cp.cause] || '遇难';
  const rows = [];
  l.tanks.forEach((t, i) => {
    const g = GASES[t.gas] || GASES.air;
    rows.push(`<div class="lootRow">
      <div class="lInfo"><b>${g.name}侧挂瓶（${g.mix}）</b><small>余压 ${Math.round(t.bar)} bar · 适用 ${g.range}</small></div>
      <button type="button" class="sm primary" data-lk="tank" data-li="${i}">拾取</button>
    </div>`);
  });
  if (l.dpv) {
    const swap = casualDive() && d.hasDpv && l.dpv.bat > d.dpvBat + 2;
    rows.push(`<div class="lootRow">
      <div class="lInfo"><b>水下推进器</b><small>剩余电量 ${l.dpv.bat}%${d.hasDpv ? (swap ? ' · 可互换更高电量电池' : ' · 你已携带推进器') : ' · 需 2×2 背包空位'}</small></div>
      <button type="button" class="sm primary" data-lk="dpv">${swap ? '换电' : '拾取'}</button>
    </div>`);
  }
  if (l.bat > 0) {
    rows.push(`<div class="lootRow">
      <div class="lInfo"><b>通用电池 ×${l.bat}</b><small>主灯与水下推进器通用（每次拾取 1 块）</small></div>
      <button type="button" class="sm primary" data-lk="bat">拾取 1 块</button>
    </div>`);
  }
  if ((l.reel || 0) >= 5) {
    rows.push(`<div class="lootRow">
      <div class="lInfo"><b>线轴剩余绳长</b><small>可用 ${l.reel} m</small></div>
      <button type="button" class="sm primary" data-lk="reel">拾取</button>
    </div>`);
  }
  if (l.glow > 0) {
    rows.push(`<div class="lootRow">
      <div class="lInfo"><b>荧光棒 ×${l.glow}</b><small>剩余可用 ${l.glow} 支</small></div>
      <button type="button" class="sm primary" data-lk="glow">拾取</button>
    </div>`);
  }
  const hasAny = rows.length > 0;
  card.innerHTML = cp.net ? Rescue.card(cp, rows) : `<h2>潜水员遗体</h2>
    <div class="corpseSub">第 ${cp.diveNum} 次下潜 · ${causeTxt} · 深度 ${cp.depth.toFixed(1)} m</div>
    ${hasAny ? `<div class="lootList">${rows.join('')}</div>` : '<div class="lootEmpty">遗体上已经没有可用装备了。</div>'}
    <div class="btnRow">
      ${hasAny ? '<button type="button" id="btnLootAll" class="primary">一键拾取可带装备</button>' : ''}
      <button type="button" id="btnCorpseClose">离开（E / Esc）</button>
    </div>`;
  for (const b of card.querySelectorAll('[data-lk]')) {
    b.onclick = () => {
      const ok = lootCorpseItem(cp, b.dataset.lk, parseInt(b.dataset.li || '0', 10));
      if (ok) { syncCorpseVisuals(cp); writeSave(); renderCorpseModal(); }
    };
  }
  if ($('btnLootAll')) $('btnLootAll').onclick = () => lootCorpseAll(cp);
  if ($('btnHaul')) $('btnHaul').onclick = () => { closeCorpseModal(); Rescue.take(cp); };
  $('btnCorpseClose').onclick = () => closeCorpseModal();
}
$('corpseModal').addEventListener('click', (e) => { if (e.target === $('corpseModal')) closeCorpseModal(); });

function pickStaged(st, confirmed = false) {
  if (!game.staged.includes(st)) return;
  const d = game.diver;
  if (d.stages >= STAGE_MAX) { UI.toast('身上已经挂了 ' + d.stages + ' 个侧挂瓶，挂不下了', 'warn'); return; }
  if (game.coop && !confirmed) return Coop.request('take',st);
  worldGroup.remove(st.mesh, st.tether);
  game.staged.splice(game.staged.indexOf(st), 1);
  const gas = st.gas || 'air';
  const tank = { name: '', short: '', L: st.L, bar: st.bar, gas };
  if (game.coop) tank.netKey = st.netKey;
  d.wear(tank);
  audio.gear('tank-on');
  UI.toast('取下' + tank.name + '（' + (GASES[gas].custom ? GASES[gas].mix : GASES[gas].short) + ' · ' + Math.round(st.bar) + ' bar · 适用 ' + GASES[gas].range + '）');
  if(!game.coop) { CareerDive.pickup(st); writeSave(); }
  if (game.packOpen) renderDivePack();
}

function openStagePicker() {
  const d = game.diver, list = $('stageChoices');
  game.stagePickerOpen = true;
  game.keys = {};
  if (IS_TOUCH) resetTouch();
  if (document.pointerLockElement) document.exitPointerLock();
  list.replaceChildren(...d.tanks.slice(1).map((tank, i) => {
    const button = document.createElement('button');
    button.className = 'stageChoice';
    const gas = GASES[tank.gas] || GASES.air;
    button.innerHTML = `<kbd>${i + 1}</kbd><span>${tank.name}<small>${gas.mix}${i + 1 === d.active ? ' · 当前呼吸' : ''}</small></span><strong>${Math.max(0, Math.round(tank.bar))} bar</strong>`;
    button.onclick = () => { closeStagePicker(); stageTank(tank); };
    return button;
  }));
  $('stagePicker').classList.remove('hidden');
  if (!IS_TOUCH) list.firstElementChild?.focus();
  updateClickHint();
}

function closeStagePicker() {
  Signs.close();
  if (!game.stagePickerOpen) return;
  game.stagePickerOpen = false;
  $('stagePicker').classList.add('hidden');
  if (game.state === 'diving' && !game.paused && !game.packOpen && !game.mapOpen) lockPointer();
  updateClickHint();
}

$('stagePickerCancel').onclick = closeStagePicker;
$('stagePicker').onclick = (e) => { if (e.target === $('stagePicker')) closeStagePicker(); };

function stageTank(specificTank = null, target = null) {
  const d = game.diver;
  if (!d.stages) { UI.toast('身上没有侧挂瓶'); return; }
  const np = new THREE.Vector3();
  const near = LineIndex.nearest(d.pos, 2.2, np);
  if (!near) { UI.toast('附近没有引导绳 —— 气瓶要系在绳上，下次才找得到', 'warn'); return; }
  if (!specificTank && d.stages > 1) { openStagePicker(); return; }
  const idx = specificTank ? d.tanks.indexOf(specificTank) : 1;
  if (idx < 1) return;
  if (fumbled('扣上挂扣')) return;
  const view = ropeWindow(near, np);
  const free = ropeHooks(view).filter(h => h.free);
  const hook = target ? free.find(h => h.np.distanceTo(target.np) < 0.001)
    : free.sort((a,b) => Math.abs(a.s - view.center) - Math.abs(b.s - view.center))[0];
  if (!hook) {
    UI.toast('挂点不可用，请沿绳移动或取回气瓶', 'warn');
    if (game.packOpen) renderDivePack();
    return;
  }
  const t = d.tanks[idx], tName = t.name;
  if (game.coop) return Coop.request('put',t,hook);
  if (d.detachTank(idx)) tankSwitchToast(d.tanks[d.active]);
  const placed=addStaged(hook.np,t.bar,t.L,hook.dir,t.gas||'air');
  placed.line=view.line; CareerDive.place(placed);
  audio.gear('tank-off');
  UI.toast(tName + '已挂上引导绳' + CareerDive.cacheHint(hook.np, t.bar));
  writeSave();
  if (game.packOpen) renderDivePack();
}
// 换气提示：气瓶名、余量、气体和适用深度；这个深度不适合时直接说该怎么办
function tankSwitchToast(t) {
  if (wristMode()) return;
  const d = game.diver, g = GASES[t.gas] || GASES.air;
  if (t.loop) return UI.toast(d.ccrOn?'已恢复 CCR 回路':'已失去供气，请换应急瓶','warn');
  const ok = gasSuits(t.gas, d.depth);
  UI.toast('换到' + (t.back ? '主背瓶' : t.name) + '（' + g.short + ' · ' + Math.round(t.bar) + ' bar · 适用 ' + g.range + '）' + (ok ? '' : ' —— ' + gasMismatchAdvice(d)), ok ? '' : 'warn', ok ? 4200 : 5200);
}
function switchToTankIndex(idx) {
  const d = game.diver;
  const bailout=d.ccrOn && idx>0;
  const t = d.switchToTank(idx);
  if (!t) { UI.toast(d.hasCCR && idx===0?'回路不可用，请使用应急气瓶':'该气瓶已空', 'warn'); return false; }
  if (bailout) {
    audio.exhale(.85,1.25);
    bubbles.spawn(d.pos.clone(),18,.06); d.stress=Math.min(1,d.stress+.12);
  }
  audio.gear('gas');
  tankSwitchToast(t);
  if (game.packOpen) renderDivePack();
  return true;
}
function swapTank() {
  const d = game.diver;
  if (d.ccrOn) {
    const idx=d.bestTankFor(d.depth);
    if (idx<0) return UI.toast('没有适合当前深度的应急瓶','bad');
    return switchToTankIndex(idx);
  }
  if (d.hasCCR && !d.tanks.some((t,i)=>i!==d.active && !t.loop && t.bar>3)) return switchToTankIndex(0);
  // 当前气体不适合这个深度、身上又有合适的气瓶时，直接换过去；否则按顺序换到下一个有气的气瓶
  const best = gasSuits(d.tanks[d.active].gas, d.depth) ? -1 : d.bestTankFor(d.depth, d.active);
  const t = best >= 0 ? d.switchToTank(best) : d.switchTank();
  if (!t) { UI.toast(d.stages ? '没有其他可轮换的气瓶，请检查余气和减压气适用深度' : '只有主背瓶，没有可以换的气瓶', 'warn'); return; }
  audio.gear('gas');
  tankSwitchToast(t);
  if (game.packOpen) renderDivePack();
}
// 气体与深度不匹配时该怎么做（只给操作，不解说）
function gasMismatchAdvice(d) {
  const best = d.bestTankFor(d.depth, d.active);
  if (best >= 0) return '按 ' + K('swap') + ' 换到' + (d.tanks[best].back ? '主背瓶' : d.tanks[best].name);
  const g = d.gasDef;
  if (d.gasUnder > 0) {
    const other = d.tanks.findIndex((t, i) => !t.loop && i !== d.active && t.bar > 3 && GASES[t.gas].min < g.min);
    return other >= 0 ? '按 ' + K('swap') + ' 换回' + (d.tanks[other].back ? '主背瓶' : d.tanks[other].name) : g.range === DILUENT_ONLY ? '马上换别的气' : '往下潜到 ' + Math.ceil(lowLimit(g)) + ' m 以下';
  }
  if (d.depth < g.min) return '能呼吸，但会拖长减压';
  return '往上游到 ' + g.max + ' m 以内';
}
// CNS 偏高时怎么把氧分压降下来。减压途中不能靠上升解决。
function oxygenAdvice(d) {
  const P=ambP(d.depth), rest=t=>{ const po2=GASES[t.gas].fO2*P; return po2>=PO2_LOW && po2<=.6; };
  const i=d.tanks.findIndex((t,i)=>!t.loop && (d.ccrOn || i!==d.active) && t.bar>3 && rest(t));
  if (i>=0) return '换到'+(d.tanks[i].back?'主背瓶':d.tanks[i].name)+'歇一段，等 CNS 回落';
  if (d.ccrOn && CCR.target(d.loop)>.7) return '在背包里把目标氧分压调到 0.70';
  const low=d.tanks.some((t,i)=>!t.loop && i!==d.active && t.bar>3 && GASES[t.gas].fO2*P>=PO2_LOW && GASES[t.gas].fO2*P<d.po2-.1);
  if (low) return '换含氧更低的气瓶';
  return d.plan.firstStop && d.depth<=d.plan.firstStop+3 ? '没有可换的气，做完这一站再上升' : '往上游，降低氧分压';
}
function consumeSpareBat(d, specificItem = null) {
  d.spareBat--;
  if (specificItem && d.inv.includes(specificItem)) {
    const idx = d.inv.indexOf(specificItem);
    if (idx >= 0) d.inv.splice(idx, 1);
  } else {
    const idx = d.inv.map(x => x.type).lastIndexOf('bat');
    if (idx >= 0) d.inv.splice(idx, 1);
  }
}
function exchangeDpvLightBattery() {
  const d = game.diver, L = d.light;
  if (!casualDive() || !d.hasDpv) return;
  const tmp = d.dpvBat;
  d.dpvBat = L.bat[0];
  L.bat[0] = tmp;
  d.dpvBatWarned = d.dpvBat < 12;
  d.batWarned = L.bat[0] < 12;
  if (L.bat[0] > 0 && L.mode === 'off') L.mode = 'primary';
  audio.gear('place');
  UI.toast(`已互换通用电池：推进器 ${Math.round(d.dpvBat)}% · 主灯 ${Math.round(L.bat[0])}%`);
  if (game.packOpen) renderDivePack();
}
function swapBattery(specificItem = null, target = 'auto') {
  const d = game.diver, L = d.light;
  const dest = target === 'auto' ? (casualDive() && d.dpvHeld ? 'dpv' : 'primary') : target;
  if (dest === 'dpv') {
    if (!casualDive()) { UI.toast('动力电池仅上岸充电','warn'); return; }
    if (!d.hasDpv) { UI.toast('未携带水下推进器', 'warn'); return; }
    if (d.spareBat > 0 || (specificItem && d.inv.includes(specificItem))) {
      if (d.dpvBat > 80) { UI.toast('推进器还有 ' + Math.round(d.dpvBat) + '% 电，先不用换'); return; }
      consumeSpareBat(d, specificItem);
      d.dpvBat = 100; d.dpvBatWarned = false;
      if (L.mode === 'backup') L.mode = 'primary';
      audio.gear('place');
      UI.toast('为推进器换上新通用电池（还剩 ' + d.spareBat + ' 块）');
      if (game.packOpen) renderDivePack();
      return;
    }
    if (L.bat[0] > d.dpvBat + 10) { exchangeDpvLightBattery(); return; }
    UI.toast('没有可更换的通用电池了', 'warn');
    return;
  }
  if (d.spareBat > 0 || (specificItem && d.inv.includes(specificItem))) {
    if (L.bat[0] > 80) { UI.toast('主灯还有 ' + Math.round(L.bat[0]) + '% 电，先不用换'); return; }
    consumeSpareBat(d, specificItem);
    L.bat[0] = 100; d.batWarned = false; L.mode = 'primary';
    audio.gear('place');
    UI.toast('为主灯换上新通用电池（还剩 ' + d.spareBat + ' 块）');
    if (game.packOpen) renderDivePack();
    return;
  }
  if (casualDive() && d.hasDpv && d.dpvBat > L.bat[0] + 10) { exchangeDpvLightBattery(); return; }
  UI.toast('没有可更换的通用电池了', 'warn');
}
function shiftDpv() {
  const d=game.diver;
  if (!d.hasDpv || casualDive() || d.dpvFault || !d.dpvBat) return;
  const count=d.dpvBat<=12?1:d.dpvBat<=25?2:3;
  d.dpvGear=(DPV_GEARS.indexOf(d.driveGear)+1)%count;
  audio.gear('switch');
  UI.toast(d.driveStatus+' · '+d.driveGear.speed+' m/min'+(count<3?' · 低电限速':''));
}
function toggleDpv() {
  const d = game.diver;
  if (!d.hasDpv) { UI.toast('未携带水下推进器', 'warn'); return; }
  d.dpvOn = !d.dpvOn;
  audio.gear('place');
  if (d.dpvOn) {
    if (d.onLine) UI.toast('松开引导绳后自动取出推进器');
    else UI.toast(`按住 ${IS_TOUCH ? '「推进」' : K('boost')} 推进 · ${casualDive()?'自动换挡':(IS_TOUCH?'点挡位':K('dpvGear'))+'换挡'} · 左手照明`);
  } else {
    UI.toast('推进器已收起');
  }
  if (game.packOpen) renderDivePack();
}

// ---------- 触屏操作 ----------
const touch = { f: 0, s: 0, stickId: null, lookId: null, sx: 0, sy: 0, lx: 0, ly: 0 };
game.touch = touch;
const STICK_R = 54;
// 摇杆位置由按键布局决定；只有按在圆盘上或紧挨着它才算推摇杆，左屏其余地方照常转视角
const STICK_HIT = 1.7;
function stickIdlePos() { return TouchLayout.stick(); }
function moveStick(x, y) {
  let dx = x - touch.sx, dy = y - touch.sy;
  const L = Math.hypot(dx, dy), R = STICK_R * TouchLayout.scale();
  if (L > R) { dx *= R / L; dy *= R / L; }
  const dz = (v) => Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88;
  touch.s = dz(dx / R); touch.f = dz(-dy / R);
  placeStick(touch.sx, touch.sy, dx, dy, true);
}
function placeStick(x, y, kx, ky, active) {
  const st = $('tStick'); st.style.left = x + 'px'; st.style.top = y + 'px';
  $('tKnob').style.transform = `translate(${kx}px, ${ky}px)`;
  st.classList.toggle('idle', !active);
}
function resetTouch() {
  touch.twist=null; touch.turn=0;
  touch.f = touch.s = 0; touch.stickId = touch.lookId = null;
  for (const b of document.querySelectorAll('#touchUI [data-hold]')) { if (Keys.has(b.dataset.hold)) Keys.hold(b.dataset.hold, false); game.keys[b.dataset.hold] = false; b.classList.remove('on'); }
  const [x, y] = stickIdlePos(); placeStick(x, y, 0, 0, false);
}
function syncDiveUI() {
  const diving = game.state === 'diving';
  const walking = Dock.walking();
  document.body.classList.toggle('onDeck', walking);
  $('dockHud').classList.toggle('hidden', !walking);
  const observing = diving && !!game.observer;
  document.body.classList.toggle('observing', observing);
  const wrist = hasWrist() && diving;
  document.body.classList.toggle('wrist-mode', wristMode() && (diving || game.state === 'dying'));
  if (!wrist || game.paused || game.packOpen || game.mapOpen || game.corpseOpen || game.stagePickerOpen) releaseWrist();
  $('tWrist').classList.toggle('hidden', !wrist);
  Wrist.syncHint();
  syncRollTip();
  UI.setText('btnResume', game.state === 'shore' ? '返回岸上' : observing ? '继续观察' : '继续潜水');
  $('btnPGauges').classList.toggle('hidden', game.state === 'shore');
  UI.setText('btnAbort', game.coop ? '离开合作远征' : observing ? '结束观察' : '放弃本次潜水');
  $('hud').classList.toggle('hidden', !game.hud || !diving);
  if(!diving || !game.hud || !casualDive() || game.paused || observing) $('returnGuide').classList.add('hidden');
  QuickBar.sync(diving && game.hud && !observing && !game.paused && !game.mapOpen && !game.packOpen && !game.stagePickerOpen && !game.corpseOpen, game.diver);
  if (!IS_TOUCH) return;
  $('tMap').querySelector('.tl').textContent = observing ? '地图' : '草图';
  $('tMap').classList.toggle('hidden', !observing && !DIFF().map);   // 完全拟真：水下没有草图
  const touchUI = $('touchUI');
  const wasVisible = !touchUI.classList.contains('hidden');
  const playing = diving || walking;
  touchUI.classList.toggle('hidden', !playing);
  document.body.classList.toggle('playing', playing);
  if (wasVisible !== playing) { resetTouch(); TouchLayout.apply(); }
  if (diving && !touch.greeted) TouchLayout.greet();
  touch.greeted = diving;
}
// ---------- 全屏 ----------
const deskWin = window.caveWindow && typeof window.caveWindow.setFullscreen === 'function' ? window.caveWindow : null;
let deskFs = false;
const fsMedia = matchMedia('(display-mode: fullscreen)');
const FS_ENTER_ICON = 'M3 9V4h6m6 0h6v5m0 6v5h-6m-6 0H3v-5';
const FS_EXIT_ICON = 'M9 4v5H3m18 0h-6V4m0 16v-5h6M3 15h6v5';
const fsApiEnabled = () => {
  const el = document.documentElement;
  if (!(el.requestFullscreen || el.webkitRequestFullscreen)) return false;
  return document.fullscreenEnabled !== false && document.webkitFullscreenEnabled !== false;
};
const FS_OK = !!deskWin || fsApiEnabled();
const isDomFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const isBrowserFullscreen = () => !deskWin && !isDomFullscreen() && fsMedia.matches;
const isFullscreen = () => (deskWin ? (deskFs || isDomFullscreen()) : (isDomFullscreen() || fsMedia.matches));
const STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let fsNotice = '', fsManualPending = false;
function showFsNotice(msg) {
  fsNotice = msg || '';
  const hint = $('fsHint');
  if (hint) {
    if (fsNotice) { hint.textContent = fsNotice; hint.classList.remove('hidden'); }
    else if (FS_OK || !IS_TOUCH || STANDALONE) { hint.textContent = ''; hint.classList.add('hidden'); }
  }
  if (msg && $('menu')?.classList.contains('hidden') && typeof UI !== 'undefined' && UI.showToast) {
    UI.showToast(msg, 'warn', 4200);
  }
}
function updateFullscreenUI(clearNotice = false) {
  if (clearNotice && fsNotice) showFsNotice('');
  const fs = isFullscreen();
  const label = fs ? '退出全屏' : '全屏';
  for (const b of document.querySelectorAll('.fsBtn')) {
    b.classList.toggle('fsHidden', !FS_OK || (b.id === 'tFull' && fs));
    if (b.id !== 'tFull') {
      (b.querySelector('span') || b).textContent = label;
      b.title = label;
      b.setAttribute('aria-label', label);
      const p = b.querySelector('svg path');
      if (p) p.setAttribute('d', fs ? FS_EXIT_ICON : FS_ENTER_ICON);
    }
  }
  const hint = $('fsHint');
  if (!FS_OK && IS_TOUCH && !STANDALONE && !fsNotice) { hint.textContent = '此浏览器不支持网页全屏（如 iPhone）：可在 Safari 点「分享 → 添加到主屏幕」，从桌面图标打开即为全屏。'; hint.classList.remove('hidden'); }
}
function exitDomFullscreen(onDone) {
  const ex = document.exitFullscreen || document.webkitExitFullscreen;
  if (!ex) { if (onDone) onDone(); return; }
  try {
    const p = ex.call(document);
    if (p && p.then) p.then(() => { if (onDone) onDone(); }, () => { if (onDone) onDone(); });
    else if (onDone) setTimeout(onDone, 120);
  } catch (e) { if (onDone) onDone(); }
}
function toggleFullscreen() {
  if (deskWin) {
    const target = !isFullscreen();
    if (!target && isDomFullscreen()) exitDomFullscreen();
    deskWin.setFullscreen(target).then(on => {
      deskFs = !!on;
      updateFullscreenUI(true);
    }).catch(() => showFsNotice('未能切换全屏，请按 F11 试试。'));
    return;
  }
  if (!isFullscreen()) { enterFullscreen(true); return; }
  if (isBrowserFullscreen()) {
    updateFullscreenUI();
    showFsNotice('当前为浏览器 F11 全屏，网页无法直接退出，请按 F11 退出。');
    return;
  }
  exitDomFullscreen(() => {
    setTimeout(() => {
      updateFullscreenUI();
      if (isBrowserFullscreen()) showFsNotice('当前仍处于浏览器 F11 全屏，请按 F11 退出。');
      else if (!isFullscreen()) showFsNotice('');
    }, 120);
  });
}
if (deskWin) {
  deskWin.onFullscreen(on => { deskFs = !!on; updateFullscreenUI(true); });
  deskWin.isFullscreen().then(on => { deskFs = !!on; updateFullscreenUI(); }).catch(() => {});
}
document.addEventListener('fullscreenchange', () => updateFullscreenUI(true));
document.addEventListener('webkitfullscreenchange', () => updateFullscreenUI(true));
document.addEventListener('fullscreenerror', () => {
  if (fsManualPending && !isFullscreen()) {
    fsManualPending = false;
    showFsNotice(IS_TOUCH ? '未能进入全屏，请重试。' : '当前窗口未能切换全屏，请按 F11 试试。');
  }
});
if (fsMedia.addEventListener) fsMedia.addEventListener('change', () => updateFullscreenUI(true));
else if (fsMedia.addListener) fsMedia.addListener(() => updateFullscreenUI(true));
updateFullscreenUI();
// 手机上开始/继续潜水时自动尝试全屏
function goFullscreen() { if (IS_TOUCH) enterFullscreen(); }
function lockLandscape() {
  try { const q = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (q && q.catch) q.catch(() => {}); } catch (e) {}
}
function enterFullscreen(manual = false) {
  if (deskWin) {
    deskWin.setFullscreen(true).then(on => { deskFs = !!on; updateFullscreenUI(true); }).catch(() => {
      if (manual) showFsNotice('未能切换全屏，请按 F11 试试。');
    });
    return;
  }
  const el = document.documentElement;
  const rf = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!rf || !fsApiEnabled()) {
    if (manual) showFsNotice('当前环境不支持网页全屏，请按 F11 或在独立浏览器窗口打开。');
    return;
  }
  if (isFullscreen()) { updateFullscreenUI(); lockLandscape(); return; }
  const fail = () => {
    fsManualPending = false;
    if (manual && !isFullscreen()) showFsNotice(IS_TOUCH ? '未能进入全屏，请重试。' : '当前窗口未能切换全屏，请按 F11 试试。');
  };
  const tryPlain = () => {
    fsManualPending = manual;
    try {
      const p2 = rf.call(el);
      if (p2 && p2.then) p2.then(() => { fsManualPending = false; showFsNotice(''); lockLandscape(); }, fail);
      else { fsManualPending = false; lockLandscape(); }
    } catch (e) { fail(); }
  };
  fsManualPending = false;
  try {
    const p = rf.call(el, { navigationUI: 'hide' });
    if (p && p.then) p.then(() => { fsManualPending = false; showFsNotice(''); lockLandscape(); }, tryPlain);
    else { fsManualPending = false; lockLandscape(); }
  } catch (e) { tryPlain(); }
}
// 竖屏提示上的「全屏并横屏」：安卓浏览器全屏后可以直接锁定横屏；iPhone 不支持网页全屏，按钮不显示
if (FS_OK) { $('rotateGo').hidden = false; $('rotateGo').onclick = (e) => { e.stopPropagation(); enterFullscreen(); }; }
const _tb = {};
// 触屏按钮的文字与状态：只改 .tl 文字、图标和 lit / dim / act，不动按钮自己的形状类
const TB_ICON = { 抓绳: 'rope', 松绳: 'rope', 出水: 'exit', 取瓶: 'tank', 搜寻: 'find', 交接: 'swap', 解拖: 'drop', 放下: 'drop', 回起点: 'home', 推进: 'prop', 冲刺: 'fin', 加速: 'fin' };
function tbSet(id, text, cls) {
  const el = $(id); if (!el) return;
  const key = text + '|' + cls; if (_tb[id] === key) return; _tb[id] = key;
  (el.querySelector('.tl') || el).textContent = text;
  if (id === 'tAct' || id === 'tBoost') el.querySelector('use').setAttribute('href', '#ti-' + (TB_ICON[text] || (id === 'tAct' ? 'hand' : 'fin')));
  const has = ' ' + (cls || '') + ' ';
  for (const c of ['lit', 'dim', 'act']) el.classList.toggle(c, has.includes(' ' + c + ' '));
}
function tbShow(id, on) { const el = $(id); if (el && el.classList.contains('hidden') === on) el.classList.toggle('hidden', !on); }
function updateTouchButtons(d, atCen, nearLine, stN, cpN) {
  const grab = !!(nearLine && nearLine.dist < 1.6);
  if (d.tow) tbSet('tAct','解拖','lit');
  else if (game.coop && CoopTrade.target()) tbSet('tAct','交接','lit');
  else if (game.school && (game.school.act() || !game.school.grips())) tbSet('tAct', game.school.act() || '交互', game.school.act() ? 'lit' : '');
  else if (wristMode()) tbSet('tAct', '交互', '');
  else tbSet('tAct', DiveGuide.needsRelease ? '松绳' : DiveGuide.needsGrip ? '抓绳' : atCen ? '出水' : stN ? '取瓶' : cpN ? '搜寻' : d.onLine ? '松绳' : grab ? '抓绳' : Rescue.haul ? '放下' : '交互', atCen || stN || cpN || grab || d.onLine || Rescue.haul ? 'lit' : 'dim');
  $('tAct').classList.toggle('guideKey', DiveGuide.needsGrip || DiveGuide.needsRelease);
  // 换气固定在右手操作区底行。余量、挂瓶和回路状态不应让上升中的按钮移位。
  const gasWrong = d.outOfGas || d.gasUnder > 1 || d.gasOver > 2 || !!d.loopAlarm;
  tbShow('tTank',true);
  tbSet('tTank', '换气', gasWrong && !wristMode() ? 'lit' : '');
  tbShow('tStage', !!(d.stages && nearLine && nearLine.dist < 2.2));
  const loose = LineRetrieve.loose;
  tbShow('tRetrieve', LineRetrieve.ready || !!loose);
  tbSet('tRetrieve', LineRetrieve.progress ? '收绳 ' + Math.round(LineRetrieve.progress * 100) + '%' : LineRetrieve.ready ? '按住收绳' : '收' + loose,
    LineRetrieve.progress || LineRetrieve.picking ? 'act' : '');
  if (SchoolEvents.get('snag')) { tbShow('tRetrieve', true); tbSet('tRetrieve', bi('按住剪绳','Hold to cut'), 'lit'); }
  tbShow('tGear',d.dpvHeld && !casualDive());
  tbSet('tGear',d.dpvFault || d.driveGear.name,d.dpvFault?'lit':'');
  tbSet('tBoost', d.dpvHeld ? '推进' : '冲刺', d.dpvThrust > 0 ? 'act' : '');
  tbSet('tCalm', '稳呼吸', sqState.stuck > 0 || d.co2 > .7 ? 'lit' : '');
  const real = buoyReal();
  tbShow('tInf', real); tbShow('tDef', real);
}
function setupTouch() {
  document.body.classList.add('touch');
  $('mapHint').textContent = '潜水板草图 · 拖动平移 · ＋/－ 缩放';
  $('returnGuide').classList.add('tb', 'chip');
  $('tCtx').appendChild($('returnGuide'));
  // 托盘上方的提示叠：减压卡（可点）→ 操作提示 → 气瓶与浮力。放在一列里，空的自动收起，不会互相压住
  const stack = document.createElement('div');
  stack.id = 'tStack';
  stack.append($('decoCard'), $('prompt'), $('status'));
  $('touchUI').insertBefore(stack, $('tDock'));
  for (const id of ['tDock', 'tSys']) $(id).addEventListener('pointerdown', TouchLayout.wake, true);
  for (const b of document.querySelectorAll('#touchUI [data-hold], #touchUI [data-tap]')) {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      try { b.setPointerCapture(e.pointerId); } catch (err) {}
      b.classList.add('on');
      if (b.dataset.hold) { if (Keys.has(b.dataset.hold)) Keys.hold(b.dataset.hold, true); else game.keys[b.dataset.hold] = true; }
      if (b.dataset.tap) { doAction(b.dataset.tap); if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) try { navigator.vibrate(8); } catch (err) {} }
    });
    const up = () => { b.classList.remove('on'); if (b.dataset.hold) { if (Keys.has(b.dataset.hold)) Keys.hold(b.dataset.hold, false); else game.keys[b.dataset.hold] = false; } };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // 键盘和触屏均为单次切换。
  // 已挪进触屏层的提示叠（在 HUD 之上、排在视角拖动层之后），否则点到的是拖动层
  const dc = $('decoCard');
  dc.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    try { dc.setPointerCapture(e.pointerId); } catch (err) {}
    toggleDecoSkip(game.diver);
  });
  const look = $('tLook');
  look.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const [cx, cy] = stickIdlePos();
    const inStick = Math.hypot(e.clientX - cx, e.clientY - cy) < STICK_R * TouchLayout.scale() * STICK_HIT;
    if (inStick && touch.stickId == null) {
      touch.stickId = e.pointerId; touch.sx = cx; touch.sy = cy;
      moveStick(e.clientX, e.clientY);
    } else if (!inStick && touch.lookId == null) {
      touch.lookId = e.pointerId; touch.lx = e.clientX; touch.ly = e.clientY;
    } else if (!inStick && !touch.twist && Attitude.active(game.diver)) {
      touch.twist={id:e.pointerId,x:e.clientX,y:e.clientY};
    } else return;
    try { look.setPointerCapture(e.pointerId); } catch (err) {}
  });
  look.addEventListener('pointermove', (e) => {
    const b=touch.twist;
    if (b && (e.pointerId===touch.lookId || e.pointerId===b.id)) {
      const x=b.x-touch.lx, y=b.y-touch.ly;
      if (e.pointerId===b.id) { b.x=e.clientX; b.y=e.clientY; }
      else { touch.lx=e.clientX; touch.ly=e.clientY; }
      const nx=b.x-touch.lx, ny=b.y-touch.ly;
      if (!game.paused && Attitude.active(game.diver) && Math.min(x*x+y*y,nx*nx+ny*ny)>256)
        touch.turn=(touch.turn||0)+Math.atan2(y*nx-x*ny,x*nx+y*ny);
      return;
    }
    if (e.pointerId === touch.stickId) {
      moveStick(e.clientX, e.clientY);
    } else if (e.pointerId === touch.lookId) {
      const dx = e.clientX - touch.lx, dy = e.clientY - touch.ly;
      touch.lx = e.clientX; touch.ly = e.clientY;
      if ((game.state !== 'diving' && !Dock.walking()) || game.paused) return;
      const d = game.diver, sn = 0.0042 * SETTINGS.sens;
      if (Attitude.look(d,-dx*sn,-dy*sn*(SETTINGS.invertY ? -1 : 1))) return;
      d.yaw -= dx * sn;
      d.pitch = clamp(d.pitch - dy * sn * (SETTINGS.invertY ? -1 : 1), -1.5, 1.5);
    }
  });
  const end = (e) => {
    if (e.pointerId === touch.stickId) { touch.stickId = null; touch.f = touch.s = 0; const [x, y] = stickIdlePos(); placeStick(x, y, 0, 0, false); }
    if (e.pointerId===touch.lookId) {
      const b=touch.twist; touch.lookId=b?.id ?? null;
      if (b) { touch.lx=b.x; touch.ly=b.y; touch.twist=null; }
    } else if (e.pointerId===touch.twist?.id) touch.twist=null;
  };
  look.addEventListener('pointerup', end); look.addEventListener('pointercancel', end); look.addEventListener('lostpointercapture', end);
  addEventListener('resize', () => {
    TouchLayout.apply();
  });
  resetTouch();
}
if (IS_TOUCH) { setupTouch(); TouchLayout.apply(); }
addEventListener('resize', () => {
  resize();
  updateClickHint();
  updateFullscreenUI();
  requestGameFrame();
  if (game.state === 'menu' || (game.state === 'shore' && Dock.busy)) HoloMap.resize();
});
// 切到后台：自动暂停、挂起声音；回来时恢复声音（iOS 也可能在来电后中断音频）
document.addEventListener('visibilitychange', () => {
  resetDesktopLook(45);
  if (document.hidden) {
    game.atlas.reset();
    game.coop?.release();
    stopGameFrames();
    if (game.state === 'diving' && !game.paused && !DEBUG) pause();
    if (audio.ctx) audio.ctx.suspend();
  } else {
    if (audio.ctx) audio.ctx.resume();
    updateClickHint();
    requestGameFrame();
  }
  syncIdleMusic();
});
addEventListener('pointerdown', () => { if (audio.ctx && audio.ctx.state !== 'running' && !document.hidden) audio.ctx.resume(); }, true);
// 浏览器要求先有一次用户操作才能出声。联机出发会刷新页面并直接到岸上，所以菜单和岸上的第一次点击或按键都初始化音频。
const unlockMenuAudio = () => { if (!audio.ok && ['menu', 'shore'].includes(game.state) && !document.hidden) audio.init(); };
addEventListener('pointerdown', unlockMenuAudio, true); addEventListener('keydown', unlockMenuAudio, true);
// 菜单和面板里的按键声。处理函数自己放过声音的不再重复；触屏的游泳按键不出声。
addEventListener('click', e => {
  const b = e.target.closest?.('button,select,[role="button"],input[type="checkbox"]');
  if (!b || b.closest('#touchUI')) return;
  const at = performance.now(), leaf = b.closest('.atlasIndex,.leafTabs,.bookIndex nav,.hTabs,#updateLog,.achievementBook nav') && b.id !== 'setClose';
  setTimeout(() => { if (!(audio.gearAt >= at)) audio.gear(leaf ? 'page' : 'button', .8); }, 0);
}, true);

if (DEBUG) {
  window.__dbg = {
    get shadowCleared(){ return shadowLast.bare; },
    adaptive, Pond, OpenSky, SunShadow, get visibility(){return caveVisibility;}, get chunks(){return chunkMeshes;}, rayData, WF, U, camera, scene, post, flashlight, corona, bounce, renderer, THREE, audio, get exposure() { return exposure; }, eye() { const b = new Uint8Array(4); renderer.readRenderTargetPixels(post.eyeRT[post.eyeI], 0, 0, 1, 1, b); return Math.pow(2, ((b[0] + b[1] / 255) / 255) * 10 - 6); }, silt: () => silt, fish: () => fish, deepLife: () => deepLife, wallLife: () => wallLife,
    ray(maxD = 60) { const d = game.diver; const f = d.forward(new THREE.Vector3()); let t = 0; for (let k = 0; k < 200 && t < maxD; k++) { const p = d.pos.clone().addScaledVector(f, t); const v = WF.field(p.x, p.y, p.z); if (v < 0.05) return +t.toFixed(2); t += Math.max(0.1, v * 0.8); } return null; },
    step(n = 10, dt = 1 / 30) { for (let i = 0; i < n; i++) frame(dt); return { state: game.state, pos: game.diver.pos.toArray().map(v => +v.toFixed(2)), info: renderer.info.render }; },
    sq: () => sqState, squeezeAt, planChunks, SaveFile, Signs, Rescue, PackGrid, stageTank, pickStaged, leaveCorpse, nearCorpse, openCorpseModal, closeCorpseModal, openSlotsPanel, loadAllSlots, swapTank, swapBattery, exchangeDpvLightBattery, switchToTankIndex, toggleDpv, togglePack, toggleMap, setMapMode, resetMapView, renderDivePack, renderPack, doAction, dpvRig, handLight, UI, HoloMap, Nav, decoFF, lineFeel, setDifficulty,
    warmPanels, PhotoLab, SoundBank, DiveProfile, CareerVault, CareerDive, earnAchievement, Deco, ffBlock, CoopMap, LineIndex, LineRetrieve, RemoteDivers, rebuildLaidLines, removeGlow, writeSave, Nav, TouchLayout,
    I18N, SchoolBoard, SchoolEvents, Coop, School, SCHOOL_COURSES, SchoolRecord, SchoolCoach, SchoolHose, NamePlates, startReel, stopReel, dropGlow, cineSkip, startDive, get shore(){return shores[game.lastCenote];}, get lines(){return game.lines;}, get world(){return game.world;},
    Attitude, Dock, DivePlanner, RestClock, surfaceCard, surfaceOut, beginDiving, toggleDecoSkip, get settings(){return SETTINGS;},
    tp(x, y, z, yaw = 0, pitch = 0) { resetDesktopLook(); const d = game.diver; d.pos.set(x, y, z); /* 瞬移没有下潜过程，回路直接按新深度配平 */ if (d.loop) { const l=CCR.create(d.loop.gas,d.loop.sp,d.depth); Object.assign(d.loop,{contents:l.contents,readings:l.readings,depth:d.depth}); } if (game.curTrail) { game.curTrail = [[x, y, z]]; if (game.pendingSurvey) game.pendingSurvey.start=0; else game.trails.push(game.curTrail); } d.yaw=yaw; d.pitch=pitch; cullTimer=0; Attitude.reset(d); d.vel.set(0,0,0); d.lastDepth=d.depth; d.ascRate=0; },
  };
}

boot().catch(e => { console.error(e); loadError('初始化失败：' + (e && e.message ? e.message : e) + '<br>请确认浏览器支持 WebGL2，并尝试刷新。'); });
