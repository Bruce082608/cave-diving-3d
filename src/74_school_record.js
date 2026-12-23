// 潜水学校的学籍：上过的课、通过的考核、证书和联机时佩戴的头衔。跟着个人生涯保存，换存档、换地图都在。
// 按难度排列。needs 是报考前要先拿到的证书。
const SCHOOL_CERTS = [
  { id: 'ow', name: '开放水域潜水员', short: '开放水域', en: 'Open Water Diver', enShort: 'Open Water', depth: 18 },
  { id: 'cavern', name: '洞口潜水员', short: '洞口', en: 'Cavern Diver', enShort: 'Cavern', depth: 30, needs: ['ow'] },
  { id: 'intro', name: '初级洞穴潜水员', short: '初级洞穴', en: 'Intro Cave Diver', enShort: 'Intro Cave', depth: 30, needs: ['cavern'] },
  { id: 'mix', name: '混合气潜水员', short: '混合气', en: 'Mixed Gas Diver', enShort: 'Mixed Gas', depth: 45, needs: ['ow'] },
  { id: 'ccr', name: 'CCR 潜水员', short: 'CCR', en: 'CCR Diver', enShort: 'CCR', depth: 30, needs: ['mix'] },
  { id: 'cave', name: '完全洞穴潜水员', short: '完全洞穴', en: 'Full Cave Diver', enShort: 'Full Cave', depth: 40, needs: ['intro'] },
  { id: 'deco', name: '减压潜水员', short: '减压', en: 'Decompression Diver', enShort: 'Deco', depth: 45, needs: ['cave'] },
  { id: 'deep', name: '深洞三混潜水员', short: '深洞三混', en: 'Deep Cave Trimix Diver', enShort: 'Deep Trimix', depth: 100, needs: ['deco'] },
  { id: 'ccrdeep', name: 'CCR 深洞潜水员', short: 'CCR 深洞', en: 'Deep CCR Diver', enShort: 'Deep CCR', depth: 100, needs: ['ccr', 'deep'] },
];
const SchoolRecord = (() => {
  const CERT = /^[a-z]{2,8}$/, MARK = /^[a-z]{2,8}(\.[a-z0-9]{1,12}){1,2}$/, NO = /^[A-Z0-9-]{4,24}$/;
  const empty = () => ({ done: [], certs: {}, wear: '', wearAt: 0 });
  // 不认识的证书来自更新的版本，照样留着。
  function clean(raw) {
    const out = empty();
    if (!raw || typeof raw !== 'object') return out;
    out.done = [...new Set((Array.isArray(raw.done) ? raw.done : []).filter(id => typeof id === 'string' && MARK.test(id)))].slice(0, 400);
    for (const [id, c] of Object.entries(raw.certs && typeof raw.certs === 'object' ? raw.certs : {}).slice(0, 40))
      if (CERT.test(id) && Number.isFinite(c?.at) && c.at > 0 && NO.test(c.no)) out.certs[id] = { at: c.at, no: c.no };
    if (raw.wear === 'off' || CERT.test(raw.wear)) out.wear = raw.wear;
    if (Number.isFinite(raw.wearAt) && raw.wearAt > 0) out.wearAt = raw.wearAt;
    return out;
  }
  // 只增不减。同一张证书保留最早的一份，头衔选择以较新的为准。
  function union(a, b) {
    a = clean(a); b = clean(b);
    const out = { done: [...new Set([...a.done, ...b.done])], certs: { ...a.certs } };
    for (const [id, c] of Object.entries(b.certs)) if (!out.certs[id] || c.at < out.certs[id].at) out.certs[id] = c;
    const late = b.wearAt > a.wearAt ? b : a;
    out.wear = late.wear; out.wearAt = late.wearAt;
    return out;
  }
  let data = empty();
  const known = id => SCHOOL_CERTS.find(c => c.id === id);
  const keep = () => DiveProfile.touch();
  return {
    union,
    merge(raw) { data = union(data, raw); },
    dump: () => JSON.parse(JSON.stringify(data)),
    // 存储里缺少本页已有的记录时需要补写
    behind(raw) {
      const old = clean(raw);
      return data.done.some(id => !old.done.includes(id)) || Object.keys(data.certs).some(id => !old.certs[id]) || data.wearAt > old.wearAt;
    },
    has: id => data.done.includes(id),
    mark(id) { if (MARK.test(id) && !data.done.includes(id)) { data.done.push(id); keep(); } },
    cert: id => data.certs[id] || null,
    issue(id, at = Date.now()) {
      if (data.certs[id]) return data.certs[id];
      const day = new Date(at).toISOString().slice(2, 10).replace(/-/g, '');
      data.certs[id] = { at, no: `WG-${id.toUpperCase()}-${day}-${String(Math.floor(Math.random() * 1e4)).padStart(4, '0')}` };
      data.wear = id; data.wearAt = at;
      keep();
      return data.certs[id];
    },
    // 正在佩戴的头衔。没选过时用最高的一张。
    title() {
      if (data.wear === 'off') return '';
      if (data.wear && data.certs[data.wear] && known(data.wear)) return data.wear;
      return SCHOOL_CERTS.findLast(c => data.certs[c.id])?.id || '';
    },
    wear(id) { data.wear = id || 'off'; data.wearAt = Date.now(); keep(); },
    name(id, short = false) {
      const c = known(id), en = I18N.lang === 'en';
      return !c ? '' : short ? (en ? c.enShort : c.short) : en ? c.en : c.name;
    },
  };
})();
