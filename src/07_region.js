// =====================================================================
//  水域登记处。第一水域「无光之域」随所有版本发布。
//  第二水域「帕劳」尚未公开，代码只编进作者电脑上的本地版。网页版和公开下载版里
//  没有它，SEA 恒为 null，主菜单只显示预告。SEA_EDITION 由 build.js 写在本文件前面。
// =====================================================================
// 'event' 是限时共探用的网页：只能凭大厅发的归队票据进入，离开就回首页。
const REGION_KEY = 'wuguang_cave_region_v1';
const LIMITED_MAP = { key: 'palau', id: 'PALAUSEA', relay: 'palau', base: '/palau/', name: ['帕劳', 'Palau'], size: 70 };
// 帕劳的素材下过一次就存进浏览器的长期仓库，读写在帕劳那边。这里只管两件事：大厅里说明还要不要下载；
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
