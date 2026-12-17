// =====================================================================
//  成就：每个存档独立记录
// =====================================================================
const ACHIEVEMENTS = {
  firstDive: { name: '初次下潜', detail: '完成入水，开始第一次潜水。' },
  safeReturn: { name: '平安归来', detail: '完成一次潜水并安全出水。' },
  newExit: { name: '别有洞天', detail: '发现第二处天坑。' },
  layLine: { name: '一线归途', detail: '亲手布设至少 5 米引导绳。' },
  stageTank: { name: '水下补给站', detail: '将一只有余气的侧挂瓶系在引导绳上。' },
  stagedPickup: { name: '分段远征', detail: '取回早先一次下潜留下的有余气侧挂瓶。' },
  hundredMeters: { name: '百米之下', detail: '在水下到达 100 米深。' },
  abyssEmissary: { name: '凝视深渊', detail: '抵达约 301 米深的永寂深渊岩底。' },
};
const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENTS);
const HIDDEN_ACHIEVEMENTS = {
  catfishHunter: { name: '巨型鲶鱼猎手', detail: '追上被灯光惊动的巨型鲶鱼。' }
};

function mainAchievementCount(earned) {
  return ACHIEVEMENT_IDS.filter(id => earned.has(id)).length;
}

function hasAllAchievements(earned) {
  return ACHIEVEMENT_IDS.every(id => earned.has(id));
}

function restoreAchievements(save, world) {
  const known = Array.isArray(save.achievements) ? save.achievements : [];
  const earned = new Set(known.filter(id => Object.hasOwn(ACHIEVEMENTS, id) || Object.hasOwn(HIDDEN_ACHIEVEMENTS, id)));
  // 旧存档可以从已留存的记录补发成就。
  if (save.dives > 0) earned.add('firstDive');
  if ((save.discovered || []).some(id => world.nodes[id]?.type === 'cenote' && id !== 0)) earned.add('newExit');
  if (save.maxDepthEver >= 100) earned.add('hundredMeters');
  if ((save.staged || []).some(tank => !tank.supply && tank.bar > 3)) earned.add('stageTank');
  if ((save.laid || []).some(coords => {
    let length = 0;
    for (let i = 3; i + 2 < coords.length; i += 3) {
      length += Math.hypot(coords[i] - coords[i - 3], coords[i + 1] - coords[i - 2], coords[i + 2] - coords[i - 1]);
    }
    return length >= 5;
  })) earned.add('layLine');
  return earned;
}

function earnAchievement(id) {
  if (game.observer || game.achievements.has(id)) return false;
  game.achievements.add(id);
  achievementNotice('成就解锁 · ' + (ACHIEVEMENTS[id] || HIDDEN_ACHIEVEMENTS[id]).name);
  if (ACHIEVEMENTS[id] && hasAllAchievements(game.achievements)) achievementNotice('主成就全部达成 · 主菜单已解锁自由观察模式');
  return true;
}

function achievementNotice(text) {
  if (wristMode()) return;
  const notice = document.createElement('div');
  notice.className = 'achievementNotice';
  notice.textContent = text;
  $('achievementNotices').appendChild(notice);
  setTimeout(() => notice.remove(), 6500);
}

function catfishMedal() {
  return `<svg viewBox="0 0 120 120" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <defs><linearGradient id="medalGold" x1="0" x2=".35" y1="0" y2="1">
      <stop stop-color="#a96e32"/><stop offset=".29" stop-color="#fff0ae"/>
      <stop offset=".58" stop-color="#d69441"/><stop offset=".78" stop-color="#ffe49c"/>
      <stop offset="1" stop-color="#aa6e33"/>
    </linearGradient></defs>
    <g stroke="url(#medalGold)">
      <circle cx="60" cy="60" r="57" stroke-width="2" stroke-dasharray=".25 4.46"/>
      <circle cx="60" cy="60" r="52" stroke-width="1"/>
      <path stroke-width="1.6" d="M42 31Q60 23 78 31M42 89Q60 97 78 89"/>
      <path stroke-width="2.6" fill="#173b40" d="M26 60C31 44 49 39 64 44S84 53 95 42Q90 54 96 66Q86 57 74 62C56 71 41 76 26 60Z"/>
      <path stroke-width="2" d="M48 45Q56 36 66 38L63 43M51 67Q58 72 68 69L76 62M49 51Q58 57 49 68M55 57Q65 53 73 56L57 62M26 60Q36 63 45 59M32 61C18 62 18 75 31 79M40 61C50 60 56 79 40 83M32 65Q29 71 35 74M37 66Q44 70 41 76"/>
      <circle cx="39" cy="53" r="2.6" fill="currentColor"/>
    </g>
    <path fill="currentColor" d="M60 12l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z M60 96l2 4 5 2-5 2-2 4-2-4-5-2 5-2Z"/>
  </svg>`;
}

function achievementsHTML(earned) {
  const count = mainAchievementCount(earned);
  const hidden = earned.has('catfishHunter') && HIDDEN_ACHIEVEMENTS.catfishHunter;
  return `<div class="achievementBook">
    <header class="stationHead"><h2>成就收藏</h2><span class="stationCode">CAVE DIVING　 /　 ${count} OF ${ACHIEVEMENT_IDS.length}</span><button class="sm" id="setClose">返回</button></header>
    <ul class="achievementList">
      ${ACHIEVEMENT_IDS.map((id,i) => {
        const a = ACHIEVEMENTS[id], unlocked = earned.has(id);
        return `<li class="${unlocked ? 'unlocked' : 'locked'}">
          <div class="medal" aria-hidden="true" style="background-position:${(i%4)*100/3}% ${Math.floor(i/4)*100}%"></div>
          <b>${a.name}</b><small>${unlocked ? '已解锁' : '未解锁'}</small><span>${a.detail}</span>
        </li>`;
      }).join('')}
    </ul>
    <div hidden class="secretMedal ${hidden ? 'unlocked' : 'locked'}">
      <i aria-hidden="true">${hidden ? catfishMedal() : '?'}</i>
      <b>${hidden ? hidden.name : '？？？'}</b><span>${hidden ? hidden.detail : '隐藏成就 · 未解锁'}</span>
    </div>
    <footer>
      <span>主成就 ${count} / ${ACHIEVEMENT_IDS.length} · ${hasAllAchievements(earned) ? '自由观察模式已解锁' : '集齐后解锁自由观察模式'}</span>
      <nav aria-label="成就翻页"><output id="medalPage">1 / 2</output>
        <button type="button" id="medalTurn">隐藏成就 ›</button>
      </nav>
    </footer>
  </div>`;
}

function openAchievements() {
  openPanel(achievementsHTML(game.achievements), null, 'cabinet');
  const book = document.querySelector('.achievementBook');
  const main = book.querySelector('.achievementList'), secret = book.querySelector('.secretMedal');
  const turn = $('medalTurn');
  function showSecret(visible) {
    main.hidden = visible;
    secret.hidden = !visible;
    $('medalPage').textContent = visible ? '2 / 2' : '1 / 2';
    turn.textContent = visible ? '‹ 主成就' : '隐藏成就 ›';
  }
  turn.onclick = () => showSecret(secret.hidden);
  book.onkeydown = event => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      showSecret(event.key === 'ArrowRight');
    }
  };
}
