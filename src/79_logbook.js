// 实际轨迹的深度剖面，横轴按最近一次有记录的下潜的采样顺序排列。
function logSketch(save) {
  const own = save?.lastRoute?.num === save?.dives && save?.lastRoute?.pts;
  const trail = own?.length >= 6 ? own : save?.trails?.findLast(t => t.length >= 6);
  if (trail) {
    const count = Math.floor(trail.length / 3);
    const depth = i => Math.max(0, -trail[i * 3 + 1] / (trail === own ? 10 : 1));
    let max = 1;
    for (let i = 0; i < count; i++) max = Math.max(max, depth(i));
    const n = Math.min(count, trail === own ? 1200 : 500);
    const profile = Array.from({ length:n }, (_,i) => {
      const f = i/(n-1);
      return `${(38+f*336).toFixed(1)},${(26+depth(Math.round(f*(count-1)))*84/max).toFixed(1)}`;
    }).join(' ');
    return `<svg class="sketch" viewBox="0 0 390 135" role="img" aria-label="最近一次下潜深度剖面">
      <path fill="#26676a22" d="M38 26 H374 V110 H38Z"/>
      <path stroke="currentColor" fill="none" opacity=".55" d="M38 18 V110 H380 M38 26H380 M38 68H380" stroke-dasharray="4 3"/>
      <polyline points="${profile}" fill="none" stroke="currentColor" stroke-width="2"/>
      <g fill="currentColor" font-size="12"><text x="38" y="15">最近下潜　/　深度剖面</text>
      <text x="6" y="30">0 m</text><text x="0" y="112">${max.toFixed(1)} m</text></g></svg>`;
  }
  // 尚未记录轨迹时印在页上的洞潜插画。
  return `<svg class="sketch" viewBox="0 0 390 144" aria-hidden="true">
    <defs><pattern id="graphite" width="4" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(26)">
      <path stroke="currentColor" opacity=".6" stroke-width="1.3" d="M0 0v5"/></pattern></defs>
    <g stroke="currentColor" stroke-linejoin="round" fill="url(#graphite)">
    <path d="M8 24l23 2 13-5 33 5 29-5 6 16-4 11 12 18-5 13-15 7-8-7-11 16-23 2-4-12-13 2-13-20-20 6M382 14l-18 5-39-4-46 10-71-3-16 12 6 13 23 4 7-6 10 8 19 3 9 15 6-21 5 9 11-2 6-9 19-2 16-14 16 3 6-4 30 1"/>
    <path d="M9 114l46-5 24 4 10-3 47 8 11 5 43-3 45-14 23 9 56-25 8 5 12-18 22-1 23-5M31 121l57-5 18 6 71 9 55-18 22 9 58-23 13 3 14-16 45-6"/>
    <path d="M114 34h74m-66 5h11m18 0h29m-44 4h10m7 1h7M16 31l42-1 12 7 25-5 5 18 12 17-6 9M203 36l74-5 18 6 22-9 41-4" fill="none"/>
    </g>
    <g fill="currentColor" transform="translate(185 86) rotate(-9)">
      <circle cx="24" cy="0" r="6"/><rect x="-16" y="-11" width="35" height="7" rx="3"/>
      <path d="M-16-3h35l6 8 15-2v3L22 9 8 4h-22l-21 6-12-9-18 2 15-7 15 8zM-5 1l-30-4-9-12-17-3 22-1 7 11z"/>
      <path d="M31 0l93-26v33z" opacity=".14"/>
      <g fill="none" stroke="currentColor"><circle cx="22" cy="-13" r="2"/><circle cx="17" cy="-20" r="3"/><circle cx="23" cy="-26" r="1"/></g>
    </g>
    <path stroke="#99462c" stroke-dasharray="5 3" fill="none" d="M122 31l9 36-17 28 54 12 60-10 65-16 43-20 45 1"/>
  </svg>`;
}

function logDifficulty(s) {
  if (!s) return '未建档';
  if (!s.difficulty && !s.dives) return bi('待选','Not set');
  return (DIFFICULTIES[s.difficulty] || DIFFICULTIES.normal).name;
}
function logbookHTML(slots, selected, regions, sea) {
  const number = i => String(i+1).padStart(2,'0');
  const broken = i => StoredSlots.broken(slots,i) || StoredSlots.broken(regions,i);
  const damaged = bi('读取异常','Unreadable');
  const percent = s => ((s.exploreFrac || 0)*100).toFixed(1)+'%';
  const region = regions[selected], s = sea ? region : slots[selected];
  const index = slots.map((slot,i) => {
    const record = sea && regions[i] || slot;
    const title = broken(i) ? damaged : !record ? '未建档' : record === regions[i] ? bi('帕劳','Palau') : '洞穴 #'+Number(slot.seed);
    return `<button data-leaf="${i}" aria-pressed="${selected === i}" aria-label="存档位 ${i+1}${broken(i) ? '，'+damaged : record ? '，探索 '+percent(record) : '，空'}">
    <i>${number(i)}</i><span>存档位 ${i+1} ${i === game.slot && record ? '<em>当前</em>' : ''}
    <small>${title}</small></span>
    <strong>${broken(i) ? '!' : record ? percent(record) : '＋'}</strong></button>`;
  }).join('');
  const date = region ? `<div class="leafDate withMaps" role="group" aria-label="${bi('查看地图记录','View map records')}">
    <button type="button" data-record-map="cave" aria-pressed="${!sea}">${bi('洞穴','Cave')}</button>
    <button type="button" data-record-map="sea" aria-pressed="${sea}">${bi('帕劳','Palau')}</button>
    ${sea ? '' : `<span>#${Number(s.seed)}</span>`}<time>${fmtSaveTime(s.updatedAt)}</time></div>` :
    `<div class="leafDate">${s ? `洞穴 #${Number(s.seed)}　 /　 ${fmtSaveTime(s.updatedAt)}` : '尚无潜水记录'}</div>`;
  const stats = s ? [
    ['探索进度',percent(s)], ['已到地点',s.namedTotal ? `${s.discoveredNamed || 1} / ${s.namedTotal}` : (s.discovered || [0]).length],
    ['下潜次数',s.dives || 0], ['最大深度',s.maxDepthEver ? s.maxDepthEver.toFixed(1)+' m' : '—'],
    ['存放气瓶',s.staged?.length || 0], ['水下遗体',s.corpses?.length || 0]
  ] : [];
  return `<div class="bookIndex"><div class="stationCode">KARST　 /　 ARCHIVE</div><h2>存档管理</h2>
    <nav aria-label="存档索引">${index}</nav>
    <button id="setClose" class="sm">返回</button></div>
  <article class="logLeaf" aria-live="polite">
    <header><span class="stationCode">DIVE LOG　 /　 ${number(selected)}</span>
    <em>${broken(selected) ? damaged : logDifficulty(s)}</em></header>
    <h2>存档位 ${selected+1}</h2>
    ${broken(selected) ? '' : date}
    ${logSketch(s)}
    ${broken(selected) ? `<p>${bi('这个位置有部分数据无法读取，原件已保留。可以导出原文件，再尝试导入其他空位。',
      'Some data could not be read. The original is intact. Export it and try importing into an empty slot.')}</p>
    <footer><button data-slot-backup>${bi('导出原文件','Export original')}</button><span class="leafNote" role="status"></span></footer>`
    : s ? `<dl>${stats.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <footer>${selected === game.slot ? '<strong>✓ 当前使用</strong>' : `<button class="primary" data-slot-load="${selected}">切换载入</button>`}
    <button data-slot-reset="${selected}">重随新图</button><button class="danger" data-slot-del="${selected}">删除</button></footer>
    <div class="leafFiles"><button data-slot-out="${selected}">导出存档</button><button data-slot-in="${selected}">导入存档</button><span class="leafNote" role="status"></span></div>` :
    `<p>选择难度后，生成一座新的随机洞穴。<br>每个存档独立保存地图、潜水进度、引导绳、气瓶和遗体记录。</p>
    <footer><button class="primary" data-slot-new="${selected}">＋ 新建随机存档</button></footer>
    <div class="leafFiles"><button data-slot-in="${selected}">导入存档</button><span class="leafNote" role="status"></span></div>`}
  </article>
  <div class="leafTabs" aria-hidden="true">${slots.map((_,i) =>
    `<button data-leaf="${i}" aria-pressed="${selected === i}" tabindex="-1">${number(i)}</button>`).join('')}</div>`;
}
