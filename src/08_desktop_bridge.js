// =====================================================================
//  Desktop / Steam 桥接层（Electron 云存档镜像、Steam 成就同步、外链安全打开）
//  在非桌面环境（网页 / 离线单文件 HTML）下全部静默跳过。
// =====================================================================
const DesktopBridge = (() => {
  const isDesktop = !!(window.caveWindow && window.caveWindow.desktop);
  const CLOUD_KEYS = new Set([
    'wuguang_cave_slots_v3',
    'wuguang_cave_active_slot_v3',
    'wuguang_cave_profile_v1',
    'wuguang_cave_settings_v1',
    'wuguang_cave_ocean_v1',
    'wuguang_cave_ocean_v2',
    'wuguang_cave_region_v1',
    'wuguang_coop_name_v1',
    'wuguang_coop_public_v1',
    'cave.chart.players',
    'cave.chart.labels',
    'wuguang_cave_lang_v1',
  ]);
  const syncedAchievements = new Set();
  let steamInfo = { available: false, language: '', name: '', appId: 0, steamDeck: false, cloudEnabled: false };
  const readyCallbacks = [];

  function syncProfileAchievements(rawJson) {
    if (!window.caveSteam || typeof rawJson !== 'string') return;
    try {
      const data = JSON.parse(rawJson);
      const list = Array.isArray(data?.achievements) ? data.achievements : [];
      const fresh = list.filter(id => typeof id === 'string' && !syncedAchievements.has(id));
      if (!fresh.length) return;
      for (const id of fresh) syncedAchievements.add(id);
      window.caveSteam.syncAchievements(fresh).catch(() => {
        for (const id of fresh) syncedAchievements.delete(id);
      });
    } catch {}
  }

  // Hook localStorage writes to mirror save/settings/profile keys to plain JSON files
  // under <userData>/saves/ so Steam Auto-Cloud syncs cleanly without Chromium LevelDB locks.
  if (window.caveSaves || window.caveSteam) {
    try {
      const origSet = Storage.prototype.setItem;
      const origRemove = Storage.prototype.removeItem;
      Storage.prototype.setItem = function (k, v) {
        origSet.call(this, k, v);
        if (this === window.localStorage) {
          const key = String(k), val = String(v);
          if (window.caveSaves && CLOUD_KEYS.has(key)) window.caveSaves.set(key, val);
          if (key === 'wuguang_cave_profile_v1') syncProfileAchievements(val);
        }
      };
      Storage.prototype.removeItem = function (k) {
        origRemove.call(this, k);
        if (this === window.localStorage && window.caveSaves && CLOUD_KEYS.has(String(k))) {
          window.caveSaves.remove(String(k));
        }
      };
    } catch {}
  }

  // Open whitelisted external credit/help links cleanly in Electron / Steam Overlay.
  if (isDesktop && typeof window.caveWindow.openExternal === 'function') {
    document.addEventListener('click', e => {
      const a = e.target?.closest?.('a[href]');
      if (!a) return;
      const href = a.getAttribute('href') || '';
      if (/^https:\/\//i.test(href)) {
        e.preventDefault();
        window.caveWindow.openExternal(href).catch(() => {});
      }
    });
  }

  // Fetch Steam runtime info once on startup and sync existing unlocked achievements.
  const infoPromise = window.caveSteam?.info
    ? window.caveSteam.info().then(info => {
        if (info && typeof info === 'object') steamInfo = { ...steamInfo, ...info };
        if (steamInfo.available) {
          try { syncProfileAchievements(localStorage.getItem('wuguang_cave_profile_v1')); } catch {}
        }
        for (const fn of readyCallbacks.splice(0)) {
          try { fn(steamInfo); } catch {}
        }
        return steamInfo;
      }).catch(() => steamInfo)
    : Promise.resolve(steamInfo);

  return {
    isDesktop,
    get steam() { return steamInfo; },
    ready: infoPromise,
    onSteamReady(fn) {
      if (steamInfo.available || !window.caveSteam) { try { fn(steamInfo); } catch {} }
      else readyCallbacks.push(fn);
    },
    syncAchievements(ids) {
      if (!window.caveSteam || !Array.isArray(ids)) return;
      const fresh = ids.filter(id => typeof id === 'string' && !syncedAchievements.has(id));
      if (!fresh.length) return;
      for (const id of fresh) syncedAchievements.add(id);
      window.caveSteam.syncAchievements(fresh).catch(() => {
        for (const id of fresh) syncedAchievements.delete(id);
      });
    },
  };
})();
