// =====================================================================
//  选图页：主菜单点「开始探索」先到这里，选好地图再选难度。
//  六个位置，前两张有名字，后四张占位。第二张「帕劳」在网站上是单独的页面，谁都可以进；
//  下载版里没有它，只告诉玩家去网站玩。Steam 正式版要集齐第一张图的八枚主成就才开放。
//  画面都截自游戏：region-dark 是标题镜头，其余六张见 ocean/tools/teaser.cjs。
// =====================================================================
const RegionBoard = (() => {
  const NEXT = 'cave.region.next';       // 换图、换存档都要刷新页面，回来以后接着走。值是 go 或 maps
  const MAPS = [
    { id: 'cave', name: ['无光之域', 'The Lightless Realm'], order: ['第一张图', 'Map One'], shots: [['dark']],
      text: ['丛林深处有几座天坑，底下连着没有光的水下迷宫。沿引导绳往里走，把地图一点点画出来，再活着回来。', 'Deep in the jungle, a few sinkholes open into a flooded maze without light. Follow the guideline in, chart it piece by piece, and come back alive.'] },
    { id: 'sea', name: ['帕劳', 'Palau'], order: ['第二张图', 'Map Two'],
      where: ['西太平洋 · 北纬 7°08′ 东经 134°14′', 'Western Pacific · 7°08′N 134°14′E'], based: ['礁形和主要潜点依据真实的帕劳，另有游戏虚构的洞穴', 'The reef and main sites follow the real Palau, with fictional caves added for the game'],
      text: ['一串长满丛林的石灰岩岛。从鲤鱼岛跳进礁湖，穿过德国水道，沿大断层下潜。冰河时代的雨水在礁石底下蚀出溶洞，后来海水上涨，成了六公里长的水下迷宫。', 'Limestone islands thick with jungle. Dive from Carp Island into the lagoon, pass German Channel and follow the Big Drop-off down. Ice-age rain hollowed out the rock beneath the reef; the rising sea made it six kilometres of flooded maze.'],
      shots: [
        ['coast', ['鲤鱼岛', 'Carp Island'], ['石灰岩峭壁下的木栈桥，脚下就是礁湖。', 'A wooden pier under limestone cliffs, with the lagoon at your feet.']],
        ['reef', ['恩格梅利斯礁', 'Ngemelis Reef'], ['阳光穿过水面，在珊瑚和鱼群上来回晃动。', 'Sunlight ripples over coral and passing schools of fish.']],
        ['wall', ['大断层', 'Big Drop-off'], ['礁盘在这里断开，崖壁直落深海。', 'The reef ends here and the wall drops into deep water.']],
        ['pot', ['蓝洞', 'Blue Holes'], ['礁盘顶上四个洞口，阳光一束束落进大洞室。', 'Four holes in the reef top drop shafts of sunlight into a great cavern.']],
        ['cave', ['吊灯洞', 'Chandelier Cave'], ['浮到洞室的水面上，头顶是冰河时代长成的钟乳石。', 'Surface inside the chamber beneath stalactites that grew in the ice ages.']],
        ['deep', ['德国水道', 'German Channel'], ['水道口外的沙台上，蝠鲼常来让小鱼清理身体。', 'On the sand outside the channel, mantas come to be cleaned by small fish.']],
      ] },
    ...[['第三张图', 'Map Three'], ['第四张图', 'Map Four'], ['第五张图', 'Map Five'], ['第六张图', 'Map Six']].map(order => ({ order })),
  ];
  // 占位图：四种不同的等深线
  const CONTOUR = [
    'M-10 92C30 60 52 98 92 74s66-46 118-30M-10 72C26 42 56 76 94 52s60-40 116-28M-10 50C30 24 58 54 96 32s62-34 114-24M-10 28C34 8 60 32 98 14s56-22 112-18',
    'M100 18c34 0 58 14 58 34s-26 36-60 36-56-16-56-36 24-34 58-34M100 30c24 0 42 9 42 23s-19 25-44 25-40-11-40-25 18-23 42-23M99 42c14 0 25 5 25 12s-11 14-26 14-23-6-23-14 10-12 24-12',
    'M-10 20 40 34 74 22l44 20 40-14 52 12M-10 44l46 12 40-10 42 20 42-12 50 10M-10 68l50 10 36-8 44 18 40-10 50 8M-10 92l54 6 32-6 48 14 36-8 50 6',
    'M30-10c14 34-12 52 8 82s-6 34 2 50M66-10c10 30-10 54 10 80s-2 36 6 52M104-10c6 30-8 50 12 78s0 36 8 54M144-10c4 28-6 48 12 74s2 38 8 58M184-10c2 26-4 46 10 70s4 40 6 62',
  ];
  const LOCK = '<svg class="regionLock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7.5a5 5 0 0 1 10 0V10h.6c.8 0 1.4.6 1.4 1.4v7.2c0 .8-.6 1.4-1.4 1.4H6.4c-.8 0-1.4-.6-1.4-1.4v-7.2c0-.8.6-1.4 1.4-1.4zm2 0h6V7.5a3 3 0 0 0-6 0z"/></svg>';
  let at = 0, scene = 0, timer = 0, door = false, saved = false;
  const home = location.hostname === 'cavediving3d.com';
  const here = () => SEA ? 'sea' : 'cave';
  const open8 = () => hasAllAchievements(game.achievements);
  // Steam 正式版只认八枚成就
  const gated = () => SEA_EDITION && !SEA && DesktopBridge.isDesktop && DesktopBridge.steam.available && !open8();
  const canGo = id => id === 'cave' || id === 'sea' && !gated() && !!(SEA_EDITION || door);
  const flag = v => { try { if (v) sessionStorage.setItem(NEXT, v); else sessionStorage.removeItem(NEXT); } catch (e) {} };

  function status(m) {
    if (!m.id) return ['', bi('敬请期待', 'To be charted')];
    if (m.id === here()) return ['open', bi('当前地图', 'Current map')];
    if (canGo(m.id)) return ['open', bi('可以下潜', 'Open')];
    return gated() ? ['soon', LOCK + bi('集齐八枚成就后开放', 'Needs all eight medals')] : ['soon', home ? bi('暂时关闭', 'Closed for now') : bi('在网页版开放', 'Open on the website')];
  }
  // 当前存档位在这张图里走到了哪一步
  function progress(id) {
    const s = id === 'sea' ? regionProgress(game.slot) : loadAllSlots()[game.slot], no = bi('存档 0', 'Save 0') + (game.slot + 1);
    if (!s?.dives) return `<b>${no}</b><span>${bi('这张图还没有下过水', 'No dives on this map yet')}</span>`;
    return `<b>${no}</b><span>${bi('难度 ', 'Difficulty: ')}<i>${(DIFFICULTIES[s.difficulty] || DIFFICULTIES.normal).name}</i></span><span>${bi('下潜 ' + s.dives + ' 次', s.dives + (s.dives > 1 ? ' dives' : ' dive'))}</span><span>${bi('已探索 ', 'Explored ')}${((s.exploreFrac || 0) * 100).toFixed(1)}%</span>`;
  }
  function info(m) {
    const [cls, state] = status(m), go = canGo(m.id);
    return `<p class="regionKick">${bi(...m.order)}<em class="${cls}">${state}</em></p>
      <h2>${bi(...m.name)}</h2>
      ${m.where ? `<p class="regionWhere">${bi(...m.where)}</p>` : ''}
      <p>${bi(...m.text)}</p>
      ${m.based ? `<p class="regionBased">${bi(...m.based)}</p>` : ''}
      ${go ? '' : gated() ? `<div class="regionMedals">${ACHIEVEMENT_IDS.map(id => `<span title="${ACHIEVEMENTS[id].name}">${medalArt(id, !game.achievements.has(id))}</span>`).join('')}<small>${bi('集齐「无光之域」的八枚成就后开放', 'Opens once you collect all eight medals of the Lightless Realm')}　<i>${mainAchievementCount(game.achievements)} / 8</i></small></div>`
        : `<p class="regionNote">${home ? bi('正在维护，请稍后再来', 'Down for maintenance. Please come back later') : bi('这张图不在下载版里，请到 ', 'This map is not in the downloaded game. Play it at ') + `<a href="https://cavediving3d.com/" target="_blank" rel="noopener">cavediving3d.com</a>${bi(' 游玩', '')}`}</p>`}
      ${go ? `<div class="regionSave">${progress(m.id)}${m.id === 'sea' && !SEA_EDITION && !saved ? `<span>${bi(`首次进入约下载 ${PALAU.size} MB`, `First visit downloads about ${PALAU.size} MB`)}</span>` : ''}</div><div class="regionActs"><button type="button" class="primary" id="regionGo">${bi('选择这张地图', 'Dive this map')}</button><button type="button" id="regionSlots">${bi('更换存档', 'Change save')}</button><span class="regionErr" role="alert"></span></div>` : ''}`;
  }
  function shot(i, user) {
    const list = MAPS[at].shots, root = $('panelCard').querySelector('.regionView');
    if (!root) { clearInterval(timer); return; }
    scene = (i + list.length) % list.length;
    const [id, name, note] = list[scene];
    root.querySelectorAll('.regionShot').forEach(el => el.classList.toggle('on', el.dataset.shot === id));
    root.querySelector('.regionPlace').innerHTML = name ? `<b>${bi(...name)}</b><span>${bi(...note)}</span><nav aria-label="${bi('实景画面', 'Scenes')}">${list.map(([, n], k) => `<button type="button" aria-label="${bi(...n)}" aria-pressed="${k === scene}"></button>`).join('')}</nav>` : '';
    root.querySelectorAll('.regionPlace button').forEach((b, k) => { b.onclick = () => { audio.gear('page'); shot(k, true); $('panelCard').querySelectorAll('.regionPlace button')[k].focus({ preventScroll: true }); }; });
    if (user) { clearInterval(timer); if (list.length > 1) timer = setInterval(() => shot(scene + 1), 8000); }
  }
  function pick(i) {
    at = i;
    const m = MAPS[i], root = $('panelCard').querySelector('.regionView');
    root.querySelectorAll('.regionMap').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    root.querySelector('.regionText').innerHTML = info(m);
    if ($('regionGo')) {
      $('regionGo').onclick = () => enter(m.id);
      $('regionSlots').onclick = () => { clearInterval(timer); openSlotsPanel(() => open(m.id)); };
    }
    shot(0, true);
  }
  function open(id = here()) {
    openPanel(`<section class="regionView" aria-label="${bi('选择地图', 'Choose a map')}">
      ${MAPS.flatMap(m => m.shots || []).map(([s]) => `<div class="regionShot" data-shot="${s}" style="background-image:var(--prop-region-${s})"></div>`).join('')}
      <div class="regionShade"></div>
      <h1>${bi('选择地图', 'Choose a map')}</h1>
      <button class="sm" id="setClose">${bi('返回', 'Back')}</button>
      <div class="regionText" aria-live="polite"></div>
      <div class="regionPlace"></div>
      <nav class="regionStrip" aria-label="${bi('地图', 'Maps')}">${MAPS.map((m, i) => {
        const [cls, state] = status(m);
        return m.id ? `<button type="button" class="regionMap" data-map="${m.id}" style="background-image:linear-gradient(0deg,#020d16e6 0,#020d1666 52%,#020d1600 100%),var(--prop-region-${m.shots[m.id === 'sea' ? 1 : 0][0]})"><b>${bi(...m.name)}</b><small class="${cls}">${state}</small></button>`
          : `<button type="button" class="regionMap empty" disabled><svg viewBox="0 0 200 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d="${CONTOUR[i - 2]}"/></svg><b>${bi(...m.order)}</b><small>${state}</small></button>`;
      }).join('')}</nav>
    </section>`, () => { clearInterval(timer); audio.gear('close', .8); $('btnContinue').focus({ preventScroll: true }); }, 'region');
    audio.gear('open');
    $('panelCard').querySelectorAll('.regionMap[data-map]').forEach((b, i) => {
      b.onclick = () => { if (at === i) return; audio.gear('page'); pick(i); };
      b.ondblclick = () => $('regionGo')?.click();
    });
    if (!door) ask();
    pick(Math.max(0, MAPS.findIndex(m => m.id === id)));
    ($('regionGo') || $('panelCard').querySelector(`[data-map="${MAPS[at].id}"]`)).focus({ preventScroll: true });
  }
  async function enter(id) {
    const button = $('regionGo');
    if (!button || button.disabled || !canGo(id)) return;
    // 每次改选、重新打开或去更换存档都会换掉按钮。迟到的回复只能更新发出请求的那一页。
    const current = () => button === $('regionGo') && !$('panel').classList.contains('hidden') && MAPS[at].id === id;
    if (id === here()) { clearInterval(timer); $('panel').classList.add('hidden'); startExpedition(() => open(id)); return; }
    let to = SEA_EDITION === 'web' ? '/' : '';
    if (id === 'sea' && !SEA_EDITION) {
      const note = $('panelCard').querySelector('.regionErr'), label = button.textContent;
      button.disabled = true; button.textContent = bi('正在连接…','Connecting…'); note.textContent = '';
      try { to = await PalauDoor.enter(); }
      catch (e) { if (current()) note.textContent = e.message; return; }
      finally { button.disabled = false; button.textContent = label; }
      if (!current()) return;
    }
    if (writeSave() === false && (!await confirmUnsavedReload() || !current())) return;
    clearInterval(timer); flag('go');
    try { if (id === 'sea') localStorage.setItem(REGION_KEY, 'sea'); else localStorage.removeItem(REGION_KEY); } catch (e) {}
    if (QS.has('sea')) { QS.delete('sea'); history.replaceState(null, '', location.pathname + (QS.size ? '?' + QS : '')); }
    CareerVault.reload(to);
  }
  // 首页问一次网站有没有开帕劳。选图页已经打开时当场更新
  async function ask() {
    if (SEA_EDITION) return;
    [door, saved] = await Promise.all([PalauDoor.state().then(e => !!e, () => false), PalauPack.saved()]);
    const card = $('panelCard').querySelector('.regionMap[data-map=sea] small'); if (!card || $('panel').classList.contains('hidden')) return;
    [card.className, card.innerHTML] = status(MAPS[1]); if (MAPS[at].id === 'sea' && !$('regionGo')?.disabled) pick(at);
  }
  // 换图或换存档刷新页面以后接着原来的步骤
  function arrive() {
    let next = null; try { next = sessionStorage.getItem(NEXT); } catch (e) {}
    flag(null); ask();
    if (next === 'go') startExpedition(() => open());
    else if (next === 'maps') open();
  }
  // 集齐八枚主成就的那一刻。只有 Steam 正式版的帕劳是这时才开放的
  function opened() {
    if (SEA_EDITION && !SEA && DesktopBridge.isDesktop && DesktopBridge.steam.available) achievementNotice(bi('第二张图「帕劳」已开放', 'The second map, Palau, is now open'));
  }
  return { open, enter, arrive, opened, back: () => flag('maps'), MAPS };
})();
