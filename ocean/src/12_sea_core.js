// =====================================================================
//  帕劳 · 入口：是否进入第二水域、素材读取
//  文件名 NN_sea_*.js，与 src/ 一起按编号拼接，共用同一个模块作用域。
//  所有全局名以 sea / Sea / SEA 开头，build.js 据此检查首页和下载版没有混入。
// =====================================================================
const SEA_SEED = 7170419;               // 固定地图。洞穴种子是 10000000 以上的八位数，不会相同

// 直接打开 /palau/ 网址的，也算选了这张图，之后换存档、回菜单都留在这里。
try { if (SEA_EDITION === 'web' && !['coop.departure.v1', 'coop.invite.v1', 'cave.school'].some(k => sessionStorage.getItem(k))) localStorage.setItem(REGION_KEY, 'sea'); } catch (e) {}
SEA = nextRegion() === 'sea' ? {} : null;

// 平板和手机给一个网页的内存只有一两 GB，超了系统会直接把页面关掉。原尺寸的贴图全读进来要近 2 GB，
// 所以移动设备读小一号的，解码和上传也排着队来。0 原样，1 移动设备，2 上次没载入完就被关掉，再减一档。
const SEA_LEAN = (() => {
  const KEY = 'cave.sea.lean', LOAD = 'cave.sea.loading';
  let level = MOBILE_RENDER || (navigator.deviceMemory || 8) <= 4 ? 1 : 0, died = false;
  try {
    if (level && SEA) { died = !!localStorage.getItem(LOAD); if (died) localStorage.setItem(KEY, '2'); if (localStorage.getItem(KEY) === '2') level = 2; localStorage.removeItem(LOAD); }
  } catch (e) {}
  // 载入时留个记号，载入完再过半分钟才擦掉。正常离开和切到后台都会擦，被系统关掉时来不及
  let on = false;
  const mark = v => { if (level) try { if (v) localStorage.setItem(LOAD, '1'); else localStorage.removeItem(LOAD); } catch (e) {} };
  addEventListener('pagehide', () => { if (on) mark(false); });
  document.addEventListener('visibilitychange', () => { if (on) mark(!document.hidden); });
  return { get level() { return level; }, died, start() { on = true; mark(true); }, done() { setTimeout(() => { on = false; mark(false); }, 30000); },
    lost() { if (level) try { localStorage.setItem(KEY, '2'); } catch (e) {} } };
})();
// 贴图边长上限。画质低的电脑也用不上 2048
const seaTexMax = () => SEA_LEAN.level === 2 ? 256 : SEA_LEAN.level ? 512 : /^(low|medium)$/.test(SETTINGS.quality) ? 1024 : 4096;

// 素材都在脚本之外的 <script type="text/plain" data-sea="名字"> 里。取一次就从页面移除。
// 网站上的版本只在里面写网址（data-src），文件单独下载，存在本机，下次进来不用再下。
const SeaPack = {
  tags: null,
  tag(name) {
    if (!this.tags) this.tags = new Map([...document.querySelectorAll('script[data-sea]')].map(el => [el.dataset.sea, el]));
    return this.tags.get(name);
  },
  has(name) { return !!this.tag(name); },
  names(re) { this.tag(''); return [...this.tags.keys()].filter(n => re.test(n)); },
  // 文件按内容命名，下过的存进浏览器的长期仓库。普通网页缓存一紧张就会被清掉，手机上尤其勤，六十多兆又得重下。
  // size 和 total 只算真正要从网上取的，本机有的不算下载。
  got: new Map(), size: 0, total: 0, shelf: null, puts: [],
  file: el => el.dataset.src.split('/').pop(),
  place: file => new URL(PALAU.base + 'pack/' + file, location.origin).href,
  async fetch(el) {
    const n = +el.dataset.n, at = this.place(this.file(el)), shelf = await (this.shelf ||= PalauPack.open());
    const kept = await shelf?.match(at).then(r => r?.blob()).catch(() => null);
    if (kept?.size === n) return kept;
    const r = await fetch(el.dataset.src); if (!r.ok) throw new Error('HTTP ' + r.status);
    const a = await r.blob(); if (a.size !== n) throw new Error('大小不对 ' + a.size);
    this.size += n; this.onpull?.();
    if (shelf) this.puts.push(shelf.put(at, new Response(a)).catch(() => {}));      // 存不下就算了，不影响这次玩
    return a;       // 留成 Blob，下载好还没用到的不占网页自己的内存
  },
  pull(el) {
    const name = el.dataset.sea;
    if (!this.got.has(name)) this.got.set(name, (async () => {
      for (let i = 0; ; i++) try { return await this.fetch(el); }
      catch (e) { if (i > 2) throw new Error('素材没有下载完整 ' + name + '：' + e.message); await new Promise(f => setTimeout(f, 700 << i)); }
    })());
    return this.got.get(name);
  },
  // 进图时把要下载的排成一队，同时取 12 个；先用到的由 bytes 插队
  async queue(tell) {
    this.tag(''); const all = [...this.tags.values()].filter(el => el.dataset.src), list = [...all]; if (!all.length) return;
    const shelf = await (this.shelf ||= PalauPack.open());
    const kept = async () => {
      try { return new Set(shelf ? (await shelf.keys()).map(r => r.url.split('/').pop()) : []); }
      catch { return new Set(); }
    };
    const have = await kept();
    this.total = all.reduce((n, el) => n + (have.has(this.file(el)) ? 0 : +el.dataset.n), 0); this.onpull = () => tell(this.size, this.total); this.onpull();
    PalauPack.note({ at: Date.now(), full: PalauPack.last?.full });
    const next = async () => { for (let el; (el = list.shift());) if (this.tags.has(el.dataset.sea)) await this.pull(el).catch(() => {}); };
    await Promise.all(Array.from({length: 12}, next));
    if (!shelf) return;
    // 存齐了：清掉旧版本留下的文件，再请浏览器别在空间紧张时先删它。火狐会为此弹窗问玩家，就不问了
    await Promise.all(this.puts); const want = new Set(all.map(this.file)), now = await kept(), full = [...want].every(f => now.has(f));
    PalauPack.note({ at: Date.now(), full });
    if (full) for (const f of now) if (!want.has(f)) shelf.delete(this.place(f)).catch(() => {});
    if (full && !/Firefox/.test(navigator.userAgent)) navigator.storage?.persist?.().catch(() => {});
  },
  async blob(name) {
    const el = this.tag(name);
    if (!el) throw new Error('缺少素材 ' + name);
    let a;
    if (el.dataset.src) { a = await this.pull(el); this.got.delete(name); }
    else { const s = atob(el.textContent), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); a = new Blob([b]); }
    el.remove(); this.tags.delete(name);
    return el.dataset.z == null ? a : new Response(a.stream().pipeThrough(new DecompressionStream('deflate'))).blob();
  },
  async bytes(name) { return new Uint8Array(await (await this.blob(name)).arrayBuffer()); },
  json(name) { const el = this.tag(name); return el ? JSON.parse(el.textContent) : null; },
  // max 是边长上限，超过的在解码时就缩小
  async image(name, flip = true, max = 0) {
    const file = await this.blob(name), opt = {imageOrientation: flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none'};
    if (max) {
      const h = new DataView(await file.slice(0, 30).arrayBuffer()), kind = h.getUint8(15), n = kind === 88 ? [1 + (h.getUint32(24, true) & 0xffffff), 1 + (h.getUint32(26, true) >>> 8)]
        : kind === 76 ? [1 + (h.getUint32(21, true) & 0x3fff), 1 + (h.getUint32(21, true) >>> 14 & 0x3fff)] : [h.getUint16(26, true) & 0x3fff, h.getUint16(28, true) & 0x3fff], k = max / Math.max(...n);
      if (k < 1) Object.assign(opt, {resizeWidth: Math.round(n[0] * k), resizeHeight: Math.round(n[1] * k), resizeQuality: 'medium'});
    }
    return createImageBitmap(file.slice(0, file.size, 'image/webp'), opt);
  },
};
