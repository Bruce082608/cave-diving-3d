// =====================================================================
//  第二水域「归墟之海」的入口与预告
//  网页版和公开下载版只有这里的预告。本地版（SEA_EDITION）集齐第一水域八枚主成就后可以进入，
//  作者在自己电脑上调试时可以提前进。画面都截自游戏实景，见 ocean/tools/teaser.cjs。
// =====================================================================
const RegionBoard = (() => {
  const SEEN = 'cave.region.seen', SCENES = [
    ['coast', ['月牙湾', 'Crescent Cove'], ['石灰岩峭壁下的木栈桥，脚下就是礁湖。', 'A wooden pier under limestone cliffs, with the lagoon at your feet.']],
    ['reef', ['千色礁', 'Garden of a Thousand Colours'], ['阳光穿过水面，在珊瑚和鱼群上来回晃动。', 'Sunlight ripples over coral and passing schools of fish.']],
    ['wall', ['坠蓝崖', 'The Blue Fall'], ['海床在这里断开，直落百米。', 'The seabed ends here and drops a hundred metres.']],
    ['pot', ['方壶', 'Fanghu Blue Hole'], ['环礁正中的大蓝洞，四壁通向水下迷宫。', 'A great blue hole at the heart of the atoll, its walls opening into a flooded maze.']],
    ['cave', ['潮音洞', 'Cave of Tides'], ['天窗漏下的光柱，照进礁石深处的大厅。', 'Shafts of light reach the halls deep inside the reef.']],
    ['deep', ['归墟', 'Guixu'], ['所有的海水，最终都流向那里。', 'Every sea flows there in the end.']],
  ];
  let at = 0, timer = 0;
  const open8 = () => hasAllAchievements(game.achievements);
  // Steam 正式版不留后门，只在自己电脑上直接打开的本地版里提供
  const early = () => SEA_EDITION && !(DesktopBridge.isDesktop && DesktopBridge.steam.available);

  function go(sea) {
    writeSave();
    try { if (sea) localStorage.setItem(REGION_KEY, 'sea'); else localStorage.removeItem(REGION_KEY); } catch (e) {}
    if (QS.has('sea')) { QS.delete('sea'); history.replaceState(null, '', location.pathname + (QS.size ? '?' + QS : '')); }
    CareerVault.reload();
  }
  function show(i, user) {
    at = (i + SCENES.length) % SCENES.length;
    const [id, name, note] = SCENES[at], view = $('panelCard').querySelector('.regionView');
    if (!view) { clearInterval(timer); return; }
    view.querySelectorAll('.regionShot').forEach((el, k) => el.classList.toggle('on', k === at));
    view.querySelectorAll('.regionStrip button').forEach((el, k) => el.setAttribute('aria-pressed', String(k === at)));
    view.querySelector('.regionPlace b').textContent = bi(...name); view.querySelector('.regionPlace span').textContent = bi(...note);
    if (user) { clearInterval(timer); timer = setInterval(() => show(at + 1), 9000); }
  }
  function open() {
    try { localStorage.setItem(SEEN, '1'); } catch (e) {}
    const done = open8(), n = mainAchievementCount(game.achievements), enter = SEA_EDITION && (done || early());
    const state = !SEA_EDITION ? bi('即将在 Steam 上线', 'Coming to Steam') : done ? bi('已开放', 'Unlocked') : bi('尚未开放', 'Locked');
    const need = done ? bi('第一水域的八枚成就已集齐', 'All eight medals of the first waters collected') : bi('集齐第一水域的八枚成就后开放', 'Opens once you collect all eight medals of the first waters');
    openPanel(`<section class="regionView" aria-label="${bi('归墟之海', 'Sea of Guixu')}">
      ${SCENES.map(([id]) => `<div class="regionShot" style="background-image:var(--prop-region-${id})"></div>`).join('')}
      <div class="regionShade"></div>
      <button class="sm" id="setClose">${bi('返回', 'Back')}</button>
      <div class="regionText">
        <p class="regionKick">${bi('第二水域', 'The Second Waters')}<em class="${SEA_EDITION ? done ? 'open' : '' : 'soon'}">${state}</em></p>
        <h2>${bi('归墟之海', 'Sea of Guixu')}</h2>
        <blockquote>${bi('渤海之东，不知几亿万里，有大壑焉，实惟无底之谷，其下无底，名曰归墟。', 'East of the Bohai, countless miles away, lies a great abyss, a valley without a floor. Its name is Guixu.')}<cite>${bi('《列子·汤问》', 'Liezi')}</cite></blockquote>
        <p>${bi('洞穴之外，是一整片海。从月牙湾跳进礁湖，越过堡礁，沿断崖下潜。礁石底下，还有六公里长的水下迷宫在等你。', 'Beyond the caves lies an open sea. Dive from Crescent Cove into the lagoon, cross the barrier reef and follow the wall down. Six kilometres of flooded maze wait beneath the reef.')}</p>
        <div class="regionMedals">${ACHIEVEMENT_IDS.map(id => `<span title="${ACHIEVEMENTS[id].name}">${medalArt(id, !game.achievements.has(id))}</span>`).join('')}<small>${need}　${n} / 8</small></div>
        ${enter ? `<button type="button" class="primary" id="regionGo">${done ? bi('前往归墟之海', 'Enter the Sea of Guixu') : bi('提前进入（本地版）', 'Enter early (local build)')}</button>` : ''}
      </div>
      <p class="regionPlace"><b></b><span></span></p>
      <nav class="regionStrip" aria-label="${bi('实景画面', 'Scenes')}">${SCENES.map(([id, name]) => `<button type="button" style="background-image:var(--prop-region-${id})" aria-label="${bi(...name)}"></button>`).join('')}</nav>
    </section>`, () => { clearInterval(timer); audio.gear('close', .8); label(); }, 'region');
    audio.gear('open');
    $('panelCard').querySelectorAll('.regionStrip button').forEach((b, i) => { b.onclick = () => { audio.gear('page'); show(i, true); }; });
    if ($('regionGo')) $('regionGo').onclick = () => go(true);
    show(0, true);
  }
  function label() {
    const b = $('btnRegion');
    b.querySelector('span').textContent = SEA ? bi('无光之域', 'The Lightless Realm') : bi('归墟之海', 'Sea of Guixu');
    $('regionLabel').textContent = SEA ? bi('回到第一水域的洞穴', 'Back to the caves of the first waters')
      : !SEA_EDITION ? bi('第二水域 · 即将在 Steam 上线', 'The Second Waters · Coming to Steam') : open8() ? bi('第二水域 · 已开放', 'The Second Waters · Unlocked') : bi('第二水域 · 集齐八枚成就后开放', 'The Second Waters · Opens with all eight medals');
    let seen = true; try { seen = !!localStorage.getItem(SEEN); } catch (e) {}
    b.classList.toggle('fresh', !seen && !SEA);
  }
  $('btnRegion').onclick = () => SEA ? go(false) : open();
  // 集齐八枚主成就的那一刻
  function opened() {
    achievementNotice(SEA_EDITION ? bi('第二水域「归墟之海」已开放', 'The Sea of Guixu is now open') : bi('八枚成就集齐 · 「归墟之海」即将在 Steam 上线', 'All eight medals · The Sea of Guixu is coming to Steam'));
  }
  return { open, label, go, opened, SCENES };
})();
