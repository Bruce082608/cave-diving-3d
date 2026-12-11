// =====================================================================
//  成就：每个存档独立记录；隐藏成就达成后才显示条目详情
// =====================================================================
const ACHIEVEMENTS = {
  firstDive: { name: '初次下潜', detail: '完成入水，开始第一次潜水。' },
  safeReturn: { name: '平安归来', detail: '完成一次潜水并安全出水。' },
  newExit: { name: '别有洞天', detail: '发现第二处天坑。' },
  layLine: { name: '一线归途', detail: '亲手布设至少 5 米引导绳。' },
  stageTank: { name: '水下补给站', detail: '将一只有余气的侧挂瓶系在引导绳上。' },
  stagedPickup: { name: '分段远征', detail: '取回早先一次下潜留下的有余气侧挂瓶。' },
  hundredMeters: { name: '百米之下', detail: '在水下到达 100 米深。' },
  abyssEmissary: { name: '深渊使者', detail: '首次抵达永寂深渊的岩底。', hidden: true },
};
const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENTS);

function restoreAchievements(save, world) {
  const known = Array.isArray(save.achievements) ? save.achievements : [];
  const earned = new Set(known.filter(id => Object.hasOwn(ACHIEVEMENTS, id)));
  // 旧存档可以从已留存的记录补发成就。
  if (save.dives > 0) earned.add('firstDive');
  if ((save.discovered || []).some(id => world.nodes[id]?.type === 'cenote' && id !== 0)) earned.add('newExit');
  if (save.maxDepthEver >= 100) earned.add('hundredMeters');
  if ((save.staged || []).some(tank => tank.bar > 3)) earned.add('stageTank');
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
  if (game.achievements.has(id)) return false;
  game.achievements.add(id);
  const notice = document.createElement('div');
  notice.className = 'achievementNotice';
  notice.textContent = '成就解锁 · ' + ACHIEVEMENTS[id].name;
  $('achievementNotices').appendChild(notice);
  setTimeout(() => notice.remove(), 6500);
  return true;
}

function achievementsHTML(earned) {
  return `<div class="achievementBook">
    <h2>成就</h2>
    <p class="achievementSummary">当前存档已解锁 <strong>${earned.size} / ${ACHIEVEMENT_IDS.length}</strong></p>
    <ul class="achievementList">
      ${ACHIEVEMENT_IDS.map(id => {
        const a = ACHIEVEMENTS[id], unlocked = earned.has(id);
        const secret = a.hidden && !unlocked;
        return `<li class="${unlocked ? 'unlocked' : ''}">
          <div><b>${secret ? '隐藏成就' : a.name}</b><span>${secret ? '达成后显示详情' : a.detail}</span></div>
          <small>${unlocked ? '已解锁' : '未解锁'}</small>
        </li>`;
      }).join('')}
    </ul>
  </div>`;
}
