// 第二水域的图鉴与成就，跟着个人生涯保存。这里只管存取与合并，不认识条目内容：
// 网页版没有第二水域，也要把别处带来的记录原样留着，不能在写回时丢掉。
// 第二水域每个存档位另存一份，home 是所属洞穴的种子。这里只回答某个存档位有没有这份进度。
const REGION_SAVE_KEY = 'wuguang_cave_ocean_v2';
function regionProgress(index) {
  try {
    const r = JSON.parse(localStorage.getItem(REGION_SAVE_KEY) || 'null')?.[index];
    return r && r.dives > 0 && r.home === loadAllSlots()[index]?.seed ? r : null;
  } catch (e) { return null; }
}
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
