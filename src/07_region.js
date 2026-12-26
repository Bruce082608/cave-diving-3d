// =====================================================================
//  水域登记处。第一水域「无光之域」随所有版本发布。
//  第二水域「帕劳」的代码和素材都大，不放进首页和下载版，那里 SEA 恒为 null。
//  网站上它单独占 /palau/ 这个页面，独自下潜和全服共探都在里面。
//  SEA_EDITION 由 build.js 写在本文件前面：false 是首页和下载版，'web' 是 /palau/，true 是带着全部素材的本地版。
// =====================================================================
const REGION_KEY = 'wuguang_cave_region_v1';
const PALAU = { key: 'palau', id: 'PALAUSEA', relay: 'palau', base: '/palau/', size: 70 };
// 刷新以后该进哪张图。联机出发按票据里写的走；接受邀请和潜水学校都用洞穴；其余看上次选的是哪张
function nextRegion() {
  try {
    const trip = JSON.parse(sessionStorage.getItem('coop.departure.v1') || 'null');
    if (trip) return trip.region === PALAU.key ? 'sea' : 'cave';
    if (['coop.invite.v1', 'steam.pending.invite', 'cave.school'].some(k => sessionStorage.getItem(k))) return 'cave';
    if (QS.has('sea')) return QS.get('sea') !== '0' ? 'sea' : 'cave';
    return localStorage.getItem(REGION_KEY) === 'sea' ? 'sea' : 'cave';
  } catch (e) { return 'cave'; }
}
// 去帕劳的门。state 问网站有没有开，返回共探房间的近况；没有这张图的站点和下载版返回 null
const PalauDoor = {
  async state() {
    if (!/^https?:$/.test(location.protocol)) return null;
    const r = await fetch(PALAU.base + 'event', { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    const e = r.ok && await r.json();
    return e?.open === true ? e : null;
  },
  // 返回要去的网址。头一次要下载七十兆，同时下载的人太多时请后来的等一等；素材存齐了的直接进
  async enter() {
    if (!await PalauPack.saved()) {
      const r = await fetch(PALAU.base + 'enter', { method: 'POST', signal: AbortSignal.timeout(10000) }).catch(() => null);
      if (r?.status === 503) throw Error(bi('现在下载帕劳的人太多，请过半分钟再试', 'Too many downloads right now. Try again in 30 seconds'));
      if (!r?.ok) throw Error(bi('帕劳暂时进不去，请稍后再试', 'Palau is unavailable right now. Please try again later'));
    }
    return PALAU.base + location.search;
  },
};
// 帕劳的素材下过一次就存进浏览器的长期仓库，读写在帕劳那边。这里只管两件事：还要不要提醒玩家下载多大；
// 一个月没再去就清掉，不白占玩家的硬盘。记录 {at: 上次进入, full: 是否存齐}
const PalauPack = {
  name: 'palau-pack', key: 'cave.palau.pack',
  // 本地打开的网页和不加密的网址没有这个仓库，返回 null，照旧每次去取
  open() { return typeof caches === 'undefined' ? Promise.resolve(null) : caches.open(this.name).catch(() => null); },
  note(v) { try { if (v) localStorage.setItem(this.key, JSON.stringify(v)); else localStorage.removeItem(this.key); } catch (e) {} },
  get last() { try { return JSON.parse(localStorage.getItem(this.key)) || null; } catch (e) { return null; } },
  async saved() { return !!this.last?.full && typeof caches !== 'undefined' && await caches.has(this.name).catch(() => false); },
  async tidy() { if (this.last && Date.now() - this.last.at > 30 * 86400000) { this.note(null); await caches.delete(this.name).catch(() => {}); } },
};
let SEA = null;     // 本次进入的是第二水域时，指向它的全部接口
const regionGLSL = (part, glsl) => SEA ? SEA.glsl(part, glsl) : glsl;
