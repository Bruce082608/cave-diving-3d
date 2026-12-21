// =====================================================================
//  Steam 与桌面版界面增强：
//  1) 主菜单 & 暂停菜单「退出游戏」按钮、主菜单语言一键切换、设置页语言与重启按钮
//  2) Steam 桌面端隐藏 GitHub 催星条
//  3) 桌面联机增强：Steam 好友房 / 局域网房切换、邀请 Steam 好友、接收 Steam 好友邀请
//  4) Steam 成就启动全量补同步 + Rich Presence 状态同步
// =====================================================================
(() => {
  const isDesktop = DesktopBridge.isDesktop;

  // Add subtle styles (strictly NO left-vertical-bar text boxes per project UI rules).
  const style = document.createElement('style');
  style.textContent = `
    #btnLangQuick{white-space:nowrap}
    #btnQuitDesktop{opacity:.82}
    #btnQuitDesktop:hover{opacity:1;border-color:rgba(255,140,120,.55);color:#ffd2c8}
    #steamModeRow{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px;color:var(--silt)}
    #steamModeRow .seg{display:flex;border:1px solid var(--edge,var(--hair3));border-radius:4px;overflow:hidden}
    #steamModeRow .seg button{flex:none;border:0;border-radius:0;min-height:0;padding:5px 12px;background:transparent;color:var(--silt);font-size:13px}
    #steamModeRow .seg button[aria-pressed="true"]{background:#46e0cd2e;color:var(--line)}
    .desktopRestartRow{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:8px}
    .desktopRestartRow .note{margin:0;flex:1 1 260px}
    #btnPQuit{color:#ffc4b8}
    #steamInviteBar{position:fixed;right:18px;top:18px;z-index:210;width:min(360px,calc(100vw - 36px));
      padding:14px 16px;border-radius:8px;border:1px solid #6fb9a9a8;background:linear-gradient(155deg,#0c2b2df8,#04161af8);
      box-shadow:0 14px 44px #000b;color:var(--line);font:14px/1.55 var(--f-sans)}
    #steamInviteBar h3{margin:0 0 6px;font:600 16px/1.3 var(--f-serif);color:#8ee5cd}
    #steamInviteBar p{margin:0 0 10px;color:var(--silt);font-size:13px}
    #steamInviteBar .acts{display:flex;gap:8px}
    #steamInviteBar .acts button{flex:1;padding:7px 10px;font-size:13px}
  `;
  document.head.append(style);

  // 1) Main Menu: Language quick toggle (available everywhere) + Desktop Quit button + Hide GitHub banner
  function mountMainMenuExtras() {
    if (isDesktop) {
      const shout = $('menuShout');
      if (shout) shout.style.display = 'none';
    }

    const foot = $('titleFoot');
    if (foot && !$('btnLangQuick') && typeof I18N !== 'undefined') {
      const btn = document.createElement('button');
      btn.id = 'btnLangQuick';
      btn.type = 'button';
      const syncLabel = () => {
        btn.textContent = I18N.lang === 'en' ? '中文 / EN' : 'EN / 中文';
        btn.title = I18N.lang === 'en' ? 'Switch Language (English / 中文)' : '切换语言（简体中文 / English）';
      };
      syncLabel();
      btn.onclick = () => {
        const next = I18N.lang === 'en' ? 'zh' : 'en';
        I18N.setPreference(next);
        syncLabel();
      };
      I18N.onChange(syncLabel);
      foot.append(btn);
    }

    const homeNav = $('homeNav');
    if (isDesktop && homeNav && !$('btnQuitDesktop') && typeof window.caveWindow?.quit === 'function') {
      const quit = document.createElement('button');
      quit.id = 'btnQuitDesktop';
      quit.type = 'button';
      quit.textContent = '退出游戏';
      quit.onclick = async () => {
        try { if (typeof flushSave === 'function') flushSave(); } catch {}
        window.caveWindow.quit();
      };
      homeNav.append(quit);
    }

    // Pause menu: Quit to Desktop button in Electron mode
    const pauseFooter = document.querySelector('#pause footer');
    if (isDesktop && pauseFooter && !$('btnPQuit') && typeof window.caveWindow?.quit === 'function') {
      const q = document.createElement('button');
      q.id = 'btnPQuit';
      q.type = 'button';
      q.textContent = '退出桌面';
      q.onclick = async () => {
        const ok = typeof stationConfirm === 'function'
          ? await stationConfirm('退出到桌面？', '将保存可记录的进度并关闭游戏。', '确认退出')
          : true;
        if (!ok) return;
        try { if (typeof flushSave === 'function') flushSave(); } catch {}
        window.caveWindow.quit();
      };
      pauseFooter.append(q);
    }
  }

  // 2) Settings panel enhancement: Language selector + Desktop "Restart Game" wording & button
  function enhanceSettingsPanel() {
    const card = $('panelCard');
    if (!card) return;
    const setQ = card.querySelector('#setQ');
    if (!setQ) return; // Not the settings panel

    // Inject Language selector at top of Display section
    if (!card.querySelector('#setLang') && typeof I18N !== 'undefined') {
      const displaySection = setQ.closest('section');
      const firstRow = setQ.closest('.row');
      if (displaySection && firstRow) {
        const cur = I18N.getPreference();
        const row = document.createElement('div');
        row.className = 'row';
        row.innerHTML = `<span>语言 / Language</span><select id="setLang">
          <option value="auto" ${cur === 'auto' ? 'selected' : ''}>自动（跟随系统 / Steam）</option>
          <option value="zh" ${cur === 'zh' ? 'selected' : ''}>简体中文</option>
          <option value="en" ${cur === 'en' ? 'selected' : ''}>English</option>
        </select>`;
        displaySection.insertBefore(row, firstRow);
        const sel = row.querySelector('#setLang');
        sel.onchange = () => I18N.setPreference(sel.value);
      }
    }

    // In Electron desktop mode, change "刷新页面后…" to "重启游戏后…" + add Restart button
    if (isDesktop && !card.querySelector('#btnDesktopRestart')) {
      const notes = [...card.querySelectorAll('p.note')];
      const reloadNote = notes.find(p => /刷新页面后|reload/i.test(p.textContent || ''));
      if (reloadNote) {
        const wrap = document.createElement('div');
        wrap.className = 'desktopRestartRow';
        reloadNote.textContent = '重启游戏后，画质和部分显示修改会完全生效（洞壁与钟乳石的细分、粒子数量在载入时生成）。';
        const btn = document.createElement('button');
        btn.id = 'btnDesktopRestart';
        btn.type = 'button';
        btn.className = 'sm';
        btn.textContent = '立即重启';
        btn.onclick = () => {
          try { if (typeof flushSave === 'function') flushSave(); } catch {}
          window.caveWindow.relaunch();
        };
        reloadNote.parentNode.insertBefore(wrap, reloadNote);
        wrap.append(reloadNote, btn);
      }
    }

    if (typeof I18N !== 'undefined' && I18N.lang === 'en') I18N.translateTree(card);
  }

  const panelEl = $('panel');
  if (panelEl) {
    new MutationObserver(() => enhanceSettingsPanel()).observe(panelEl, { childList: true, subtree: true, attributes: true });
  }

  // 3) Steam Co-op UI Upgrades (Steam Friends / Public Lobbies + Steam Friend Invite + Incoming Invites)
  let steamInviteCard = null;
  function showSteamInvitePrompt(code) {
    if (!code || !window.caveNet) return;
    if (game?.coop?.room?.id === code) return;
    if (steamInviteCard) steamInviteCard.remove();
    const el = steamInviteCard = document.createElement('section');
    el.id = 'steamInviteBar';
    el.setAttribute('role', 'alertdialog');
    const inDive = game.state === 'diving' && !game.observer;
    el.innerHTML = `<h3>Steam 组队邀请</h3>
      <p>${inDive ? '收到好友的洞潜远征邀请。加入会中断当前潜水，已探索与布线会保留。' : '收到 Steam 好友的洞潜远征邀请，是否立即加入房间？'}</p>
      <div class="acts"><button type="button" class="primary" data-a="join">接受并加入</button><button type="button" data-a="no">稍后</button></div>`;
    el.addEventListener('keydown', e => e.stopPropagation());
    el.querySelector('[data-a="no"]').onclick = () => { el.remove(); steamInviteCard = null; };
    el.querySelector('[data-a="join"]').onclick = () => {
      el.remove(); steamInviteCard = null;
      if (document.pointerLockElement) document.exitPointerLock();
      if (game.state === 'menu' && !game.observer && typeof CoopUI !== 'undefined') {
        CoopUI.join(code);
      } else {
        try { sessionStorage.setItem('steam.pending.invite', JSON.stringify({ code, at: Date.now() })); } catch {}
        try { if (typeof flushSave === 'function') flushSave(); } catch {}
        location.reload();
      }
    };
    document.body.append(el);
    if (typeof I18N !== 'undefined' && I18N.lang === 'en') I18N.translateTree(el);
  }

  function enhanceSteamCoop() {
    if (!isDesktop || !window.caveNet) return;
    let steamReady = false;
    let createMode = 'steam';

    let applyingCoop = false;
    function setTextIfDiff(el, text) {
      if (!el) return;
      const orig = el.dataset?.i18nOrig;
      if (orig === text) return;
      if (el.textContent !== text) el.textContent = text;
    }

    function applySteamCoopDOM() {
      if (applyingCoop) return;
      applyingCoop = true;
      try {
        const dialog = $('coopDialog');
        if (!dialog) return;

        // Pre-fill Steam display name if nickname is empty
        const nick = $('coopNick');
        if (nick && !nick.value && DesktopBridge.steam.name && !nick.dataset.steamFilled) {
          nick.dataset.steamFilled = '1';
          nick.value = DesktopBridge.steam.name.slice(0, 12);
          nick.dispatchEvent(new Event('change'));
        }

        if (steamReady) {
          // Insert Steam / LAN creation toggle inside #coopCreateForm
          const createForm = $('coopCreateForm');
          if (createForm && !$('steamModeRow')) {
            const row = document.createElement('div');
            row.id = 'steamModeRow';
            row.innerHTML = `<span>联机方式</span><div class="seg" role="group" aria-label="联机方式">
              <button type="button" id="modeSteam" aria-pressed="true">Steam 联机</button>
              <button type="button" id="modeLan" aria-pressed="false">局域网</button></div>`;
            const head = createForm.querySelector('.createHead');
            head?.insertAdjacentElement('afterend', row);
            const pick = m => {
              createMode = m;
              window.caveNet.setMode?.(m);
              $('modeSteam')?.setAttribute('aria-pressed', String(m === 'steam'));
              $('modeLan')?.setAttribute('aria-pressed', String(m === 'lan'));
              const btn = $('coopLan');
              if (btn) btn.textContent = m === 'steam' ? '创建 Steam 房' : '创建局域网房';
              if (typeof I18N !== 'undefined' && I18N.lang === 'en') I18N.translateTree(createForm);
            };
            $('modeSteam').onclick = () => pick('steam');
            $('modeLan').onclick = () => pick('lan');
            pick('steam');
          }

          const lobbyTitle = $('lobbyTitle');
          if (lobbyTitle && (lobbyTitle.textContent === '局域网公开房间' || lobbyTitle.dataset.i18nOrig === '局域网公开房间')) {
            setTextIfDiff(lobbyTitle, 'Steam 与局域网公开房间');
          }
          const joinHint = $('coopJoinHint');
          if (joinHint && !joinHint.dataset.steamHint) {
            joinHint.dataset.steamHint = '1';
            setTextIfDiff(joinHint, '私密房间不在大厅显示；粘贴 Steam 房间码或局域网加入码，也可直接接受 Steam 好友邀请。');
          }
          const coopCode = $('coopCode');
          if (coopCode && !coopCode.dataset.steamPh) {
            coopCode.dataset.steamPh = '1';
            coopCode.placeholder = '粘贴 Steam 房间码或局域网加入码';
          }
        }

        // Inside an active Steam room, show and bind the "Invite Steam Friends" button!
        const inviteBtn = $('coopInvite');
        const inSteamRoom = !!(steamReady && game?.coop?.room && /^\d{16,20}$/.test(game.coop.room.id));
        if (inviteBtn && inSteamRoom) {
          const r = game.coop.room;
          const full = r.members.length >= (r.capacity || 4);
          if (inviteBtn.hidden) inviteBtn.hidden = false;
          if (inviteBtn.disabled !== full) inviteBtn.disabled = full;
          setTextIfDiff(inviteBtn, full ? '房间已满' : '邀请 Steam 好友');
          if (!inviteBtn.dataset.steamBound) {
            inviteBtn.dataset.steamBound = '1';
            inviteBtn.title = '打开 Steam 好友邀请弹窗';
            inviteBtn.addEventListener('click', e => {
              if (!steamReady || !/^\d{16,20}$/.test(game?.coop?.room?.id || '')) return;
              e.stopImmediatePropagation();
              window.caveNet.invite?.().catch(err => {
                const errEl = $('coopError');
                if (errEl) errEl.textContent = err?.message || '无法打开 Steam 好友邀请';
              });
            }, true);
          }
        }

        if (typeof I18N !== 'undefined' && I18N.lang === 'en') I18N.translateTree(dialog);
      } finally {
        applyingCoop = false;
      }
    }

    // Watch Steam invite events & check launch-time pending invite
    window.caveNet.onEvent(e => {
      if (e?.type === 'invite' && e.source === 'steam' && e.code) {
        showSteamInvitePrompt(e.code);
      }
      if (e?.type === 'room') setTimeout(applySteamCoopDOM, 30);
    });

    DesktopBridge.onSteamReady(info => {
      steamReady = !!info?.available;
      if (steamReady) {
        window.caveNet.setMode?.('steam');
        applySteamCoopDOM();
      }
    });

    // Check if we reloaded to accept a Steam invite or launched via +connect_lobby
    setTimeout(async () => {
      try {
        const raw = sessionStorage.getItem('steam.pending.invite');
        if (raw) {
          sessionStorage.removeItem('steam.pending.invite');
          const parsed = JSON.parse(raw);
          if (parsed?.code && Date.now() - parsed.at < 120000 && typeof CoopUI !== 'undefined') {
            CoopUI.join(parsed.code);
            return;
          }
        }
      } catch {}
      try {
        const st = await window.caveNet.status();
        if (st?.steam) {
          steamReady = true;
          applySteamCoopDOM();
        }
        if (st?.invite && game.state === 'menu' && !game.coop?.room) {
          showSteamInvitePrompt(st.invite);
        }
      } catch {}
    }, 900);

    // Re-apply Steam labels whenever co-op dialog opens or updates
    const watchDialog = () => {
      const dialog = $('coopDialog');
      if (!dialog) { setTimeout(watchDialog, 400); return; }
      applySteamCoopDOM();
      new MutationObserver(() => applySteamCoopDOM()).observe(dialog, { attributes: true, subtree: true, childList: true });
    };
    watchDialog();
  }

  // 4) Periodic Steam Rich Presence & full achievement catch-up sync
  function startSteamPresenceAndSync() {
    if (!window.caveSteam) return;
    DesktopBridge.onSteamReady(info => {
      if (!info?.available) return;
      if (game?.achievements?.size) DesktopBridge.syncAchievements([...game.achievements]);
    });
    let lastStatus = '';
    setInterval(() => {
      if (!DesktopBridge.steam.available) return;
      if (game?.achievements?.size) DesktopBridge.syncAchievements([...game.achievements]);
      let status = 'In Main Menu';
      if (game?.state === 'diving') {
        const depth = Math.max(0, Math.round(game.diver?.depth || 0));
        status = game.coop?.room ? `Co-op Cave Dive (${depth}m)` : `Cave Diving (${depth}m)`;
      } else if (game?.state === 'shore') {
        status = game.coop?.room ? 'At Cenote Dock (Co-op)' : 'Preparing at Cenote Dock';
      } else if (game?.coop?.room) {
        status = 'In Co-op Lobby';
      }
      if (status !== lastStatus) {
        lastStatus = status;
        window.caveSteam.setRichPresence(status).catch(() => {});
      }
    }, 5000);
  }

  // Run after DOM & main boot
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      mountMainMenuExtras();
      enhanceSteamCoop();
      startSteamPresenceAndSync();
    });
  } else {
    mountMainMenuExtras();
    enhanceSteamCoop();
    startSteamPresenceAndSync();
  }
})();
