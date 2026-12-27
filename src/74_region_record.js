// 第二水域的图鉴与成就，跟着个人生涯保存。这里只管存取与合并，不认识条目内容：
// 网页版没有第二水域，也要把别处带来的记录原样留着，不能在写回时丢掉。
// 第二水域每个存档位另存一份，home 是所属洞穴的种子。这里只回答某个存档位有没有这份进度。
const REGION_SAVE_KEY = 'wuguang_cave_ocean_v2';
// JSON 能解析也可能有损坏的记录，例如 cells 变成了对象，进游戏时没法遍历。
// 把有问题的一格单独留存。其余位置照常读写，原件只供玩家导出。
const StoredSlots = (() => {
  const damaged = new WeakMap();
  const arrays = ['cells','discovered','discSq','trails','laid','staged','corpses','zones'];
  const numbers = ['maxDepthEver','dives','lastCenote','totalDist','exploreFrac','updatedAt'];
  function usable(s) {
    return Number.isSafeInteger(s.seed) && s.seed!==0 &&
      arrays.every(k=>s[k]==null || Array.isArray(s[k])) &&
      numbers.every(k=>s[k]==null || Number.isFinite(s[k])) &&
      (!s.trails || s.trails.every(Array.isArray)) && (!s.laid || s.laid.every(Array.isArray)) &&
      (!s.staged || s.staged.every(t=>t && typeof t==='object' && (t.d==null || Array.isArray(t.d)))) &&
      (!s.gen || Array.isArray(s.gen) && s.gen.every(g=>!g || Array.isArray(g.p)));
  }
  function decode(text) {
    const raw=JSON.parse(text);
    if (!Array.isArray(raw)) throw Error('无法读取存档');
    const slots=raw.slice(0,MAX_SLOTS);
    slots.forEach((s,i)=>{
      if (s==null || usable(s)) return;
      if (!damaged.has(slots)) damaged.set(slots,new Map());
      damaged.get(slots).set(i,s);
      slots[i]=null;
    });
    return slots;
  }
  function encode(slots,removeEmpty=false) {
    const copy=slots.slice(0,MAX_SLOTS);
    for (const [i,s] of damaged.get(slots)||[]) {
      if (copy[i]!=null) throw Error('不能覆盖无法读取的存档');
      copy[i]=s;
    }
    return removeEmpty && copy.every(s=>s==null) ? null : JSON.stringify(copy);
  }
  const broken=(slots,i)=>!!damaged.get(slots)?.has(i);
  const original=(slots,i)=>damaged.get(slots)?.get(i) ?? slots[i];
  return {decode,encode,broken,original,usable};
})();
function loadRegionSlots() {
  const text = localStorage.getItem(REGION_SAVE_KEY);
  if (text == null) return [];
  return StoredSlots.decode(text);
}
function matchingRegions(slots) {
  try {
    const saved = loadRegionSlots();
    for (let i=0; i<saved.length; i++) if (!slots[i] || saved[i]?.v!==2 || saved[i].home!==slots[i].seed) saved[i]=null;
    return saved;
  } catch { return []; }
}
function regionProgress(index) { return matchingRegions(loadAllSlots())[index] || null; }
const RegionRecord = (() => {
  const ID = /^[A-Za-z]\w{0,31}$/, PHOTO = /^data:image\/(webp|jpeg);base64,[a-zA-Z0-9+/=]+$/;
  const date = v => Number.isFinite(v) && v > 0 && v < 8640000000000000 ? v : null;
  function clean(raw) {
    const out = { atlas: new Map(), medals: new Map() };
    for (const r of Array.isArray(raw?.atlas) ? raw.atlas.slice(0, 200) : []) {
      if (!ID.test(r?.id) || !Number.isFinite(r.depth)) continue;
      out.atlas.set(r.id, { id: r.id, depth: r.depth, date: date(r.date), photo: typeof r.photo === 'string' && r.photo.length <= 9000 && PHOTO.test(r.photo) ? r.photo : null });
    }
    for (const r of Array.isArray(raw?.medals) ? raw.medals.slice(0, 100) : []) if (ID.test(r?.id)) out.medals.set(r.id, { id: r.id, date: date(r.date) });
    return out;
  }
  // 条目取首见，照片缺了互相补
  function join(a, b) {
    for (const key of ['atlas', 'medals']) for (const [id, r] of b[key]) {
      const old = a[key].get(id), first = !old || r.date && (!old.date || r.date < old.date) ? r : old;
      a[key].set(id, key === 'atlas' ? { ...first, photo: first.photo || old?.photo || r.photo || null } : first);
    }
    return a;
  }
  const plain = d => ({ atlas: [...d.atlas.values()], medals: [...d.medals.values()] });
  let data = clean(null);
  return {
    union: (a, b) => plain(join(clean(a), clean(b))),
    merge(raw) { data = join(data, clean(raw)); },
    dump: () => plain(data),
    behind(raw) { const old = clean(raw); return [...data.atlas.keys()].some(id => !old.atlas.has(id)) || [...data.medals.keys()].some(id => !old.medals.has(id)); },
    get atlas() { return data.atlas; }, get medals() { return data.medals; },
    add(key, r) { if (data[key].has(r.id)) return false; data[key].set(r.id, r); DiveProfile.touch(); return true; },
    photo(id, photo) { const r = data.atlas.get(id); if (r && !r.photo && photo) { r.photo = photo; DiveProfile.touch(); } },
  };
})();
