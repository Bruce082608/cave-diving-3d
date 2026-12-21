/* 挂点用沿绳里程定位。线轴布线时只需补算新增长度。 */
const ropeLengths = new WeakMap();
const HOOK_STEP = 1.12;
function ropeWindow(near, point) {
  const { line, i, a } = near.seg;
  let arc = ropeLengths.get(line);
  if (!arc) { arc = [0]; ropeLengths.set(line, arc); }
  const pts = line.pts;
  for (let j = arc.length; j < pts.length; j++)
    arc.push(arc[j - 1] + pts[j - 1].distanceTo(pts[j]));
  const center = arc[i] + a.distanceTo(point);
  return { line, arc, center, index: Math.round(center / HOOK_STEP) };
}

function stageCenter(np) {
  const c = np.clone();
  c.y -= 0.3;
  for (let i = 0; i < 4 && WF.field(c.x, c.y, c.z) < 0.14; i++) c.y += 0.06;
  return c;
}

// 瓶体连阀门都在半径 0.47 m 内。转弯、交叉及岩壁抬高后也检查实际中心距。
function stageClear(np, c) {
  return game.staged.every(st => st.np.distanceTo(np) >= 1 && st.pos.distanceTo(c) >= 0.99);
}

function ropeHooks(view, radius = 2) {
  const { line, arc, index } = view, pts = line.pts;
  const hooks = [];
  let j = 1;
  for (let k = Math.max(0, index - radius); k <= index + radius; k++) {
    const s = k * HOOK_STEP;
    if (s > arc.at(-1)) break;
    while (j < arc.length && (arc[j] < s || arc[j] === arc[j - 1])) j++;
    if (j === arc.length) break;
    const a = pts[j - 1], b = pts[j];
    const np = a.clone().lerp(b, (s - arc[j - 1]) / (arc[j] - arc[j - 1]));
    const dir = b.clone().sub(a).normalize();
    hooks.push({ np, dir, s, free: stageClear(np, stageCenter(np)) });
  }
  // 旧存档中的任意系点也能取回。与其他绳交叉时只展示当前绳上的瓶。
  for (const st of game.staged) {
    if (st.line && st.line !== line) continue;
    let best = null, dist = 0.035;
    for (let i = 1; i < arc.length; i++) {
      if (arc[i] < (index - radius - .5) * HOOK_STEP || arc[i - 1] > (index + radius + .5) * HOOK_STEP) continue;
      const p = new THREE.Line3(pts[i - 1], pts[i]).closestPointToPoint(st.np, true, new THREE.Vector3());
      if (p.distanceTo(st.np) < dist) {
        best = arc[i - 1] + p.distanceTo(pts[i - 1]);
        dist = p.distanceTo(st.np);
      }
    }
    if (best == null || Math.abs(Math.round(best / HOOK_STEP) - index) > radius) continue;
    const h = hooks.find(h => !h.st && Math.abs(h.s - best) <= HOOK_STEP / 2);
    if (h) Object.assign(h, { st, free: false });
    else hooks.push({ s: best, st, free: false });
  }
  return hooks.sort((a,b) => a.s - b.s);
}

function ropeHTML(hooks) {
  const slots = hooks.map(({ st, free }, i) => {
    if (st) {
      const g = GASES[st.gas] || GASES.air;
      const label = (st.supply ? '岸站补给 · ' : '') + g.short + ' · ' + Math.round(st.bar) + ' bar';
      return `<button class="hook stored" data-pick="${i}" data-tip="${label} · ${g.mix} · ${g.range}<br>点击取回" aria-label="取回${label}">${tankSVG(g.id)}<small style="color:${g.color}">${g.tag}${Math.round(st.bar)}</small></button>`;
    }
    if (!free) return `<div class="hook blocked" data-tip="与相邻气瓶距离过近"><span>×</span></div>`;
    return `<div class="hook dropZone" data-hook="${i}" data-drop="stage" data-accepts="${Object.keys(TANK_ITEM_GAS)}" data-tip="将侧挂瓶拖到此处存放"><span>+</span></div>`;
  });
  return `<section class="ropeRack"><div class="ropeName">引导绳 <small>已存 ${game.staged.length} 瓶</small></div><div class="ropeSlots">${slots.join('')}</div></section>`;
}

function bindRope(ov, hooks) {
  ov.querySelectorAll('[data-hook]').forEach(el => el.hook = hooks[el.dataset.hook]);
  ov.querySelectorAll('[data-pick]').forEach(el => el.onclick = () => {
    const st = hooks[el.dataset.pick].st;
    if (game.staged.includes(st)) pickStaged(st);
  });
}

// 提示挂在 body，避开滚动容器裁切。拖动时只保留目标高亮。
const packTip = document.createElement('div');
packTip.id = 'packTip';
packTip.hidden = true;
document.body.appendChild(packTip);
let packTipTimer;
function hidePackTip() {
  clearTimeout(packTipTimer);
  packTip.hidden = true;
}
function bindPackTips(root, dive) {
  hidePackTip();
  root.querySelectorAll('.packItem,.supplyGrab,[data-tip]').forEach(el => {
    const type = el.dataset.type || el.dataset.supply;
    const def = PACK_ITEMS[type];
    el.removeAttribute('title');
    if (dive && wristMode()) return;
    const show = () => {
      if (!el.isConnected || packDrag.started) return;
      let html = el.dataset.tip;
      if (def) {
        const action = dive ? (type==='ccr'?'双击切换呼吸系统，主机仅可在岸上卸下':def.gas ? '拖到气源换气，拖到绳上存放，拖出窗口丢弃' : '双击使用，拖出窗口丢弃') :
          (el.dataset.supply ? (def.gas || type === 'ccr' || type === 'dpv' ? '拖入装备槽或背包，也可点 ＋ 添加' : '拖入背包或点 ＋ 添加') : '拖出背包移除');
        const gas = GASES[el.dataset.gas || def.gas];
        const desc = gas && (dive || el.dataset.gas) ? gas.mix + ' · 开放式适用 ' + gas.range : def.desc;
        html = `<b><small>${def.w} × ${def.h}</small>${def.name}</b>${desc}<em>${action}</em>`;
      }
      const art = el.querySelector('.gearArt')?.outerHTML || (el.hasAttribute('data-bkp') ? packItemSVG('backup') : '');
      packTip.innerHTML = art + html;
      packTip.hidden = false;
      const r = el.getBoundingClientRect(), w = packTip.offsetWidth, h = packTip.offsetHeight;
      let x = r.left + (r.width - w) / 2, y = r.top - h - 8;
      if (y < 8) {
        y = r.bottom + 8;
        if (y + h > innerHeight - 8 && Math.max(r.left, innerWidth - r.right) >= w + 16) {
          x = r.left >= w + 16 ? r.left - w - 8 : r.right + 8;
          y = r.top + (r.height - h) / 2;
        }
      }
      packTip.style.left = clamp(x, 8, innerWidth - w - 8) + 'px';
      packTip.style.top = clamp(y, 8, innerHeight - h - 8) + 'px';
    };
    el.onpointerenter = e => {
      if (e.pointerType === 'mouse' && !packDrag.active) show();
    };
    el.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') packTipTimer = setTimeout(show, 420);
    });
    el.onpointerleave = hidePackTip;
  });
}
addEventListener('pointerup', hidePackTip, true);
addEventListener('pointercancel', hidePackTip, true);
addEventListener('scroll', hidePackTip, true);
addEventListener('keydown', hidePackTip);
addEventListener('pointerdown', hidePackTip, true);

function restoreStaged(st) {
  let np = new THREE.Vector3(st.x, st.y, st.z);
  let dir = new THREE.Vector3(...(st.d || [1, 0, 0]));
  const point = new THREE.Vector3(), near = LineIndex.nearest(np, .08, point);
  if (near && !stageClear(np, stageCenter(np))) {
    const view = ropeWindow(near, point);
    const hook = ropeHooks(view, 12).filter(h => h.free)
      .sort((a,b) => Math.abs(a.s - view.center) - Math.abs(b.s - view.center))[0];
    if (hook) { np = hook.np; dir = hook.dir; }
  }
  const tank = addStaged(np, st.bar, st.L, dir, st.gas || 'air', st.placedDive || 0);
  tank.line = near?.seg.line;
  tank.supply = !!st.supply;
  tank.cacheReady = st.cacheReady===true;
}

// 出发平台的固定补给绳。与玩家布线分开保存，取走的瓶不会在下次下水时补满。
function installSupplyLine(shore) {
  const top = shore.drop.clone().addScaledVector(shore.v, .85).setY(-.1);
  const pts = Array.from({length:7}, (_,i) => top.clone().setY(top.y-i*HOOK_STEP));
  const line = {pts, permanent:true, exitAtStart:true};
  game.lines.push(line);
  LineIndex.addLine(line);
  const mesh = registerRopeMesh(new THREE.Mesh(
    buildRopeGeometry([{ pts, radius: 0.0085, s0: 0 }]),
    ropeMaterial(0xe6b244, 0.35)
  ));
  const hw = ropeHardwareAssets();
  const buoy = new THREE.Mesh(hw.buoyGeo, hw.buoyMat);
  buoy.position.copy(pts[0]).setY(-0.02);
  const topKnot = new THREE.Mesh(hw.knotGeo, hw.laidKnotMat);
  topKnot.position.copy(pts[0]); topKnot.scale.setScalar(1.25);
  const bot = pts[pts.length - 1];
  const weight = new THREE.Mesh(hw.weightGeo, hw.weightMat);
  weight.position.set(bot.x, bot.y - 0.07, bot.z);
  const botKnot = new THREE.Mesh(hw.knotGeo, hw.laidKnotMat);
  botKnot.position.copy(bot); botKnot.scale.setScalar(1.2);
  worldGroup.add(mesh, buoy, topKnot, weight, botKnot);
  return line;
}
function stockSupplyLine(line) {
  const view = ropeWindow({seg:{line,i:0,a:line.pts[0]}},line.pts[0]);
  let count = 0;
  for (const hook of ropeHooks(view,6)) {
    if (!hook.free || hook.s < 2*HOOK_STEP || WF.field(hook.np.x,hook.np.y-.3,hook.np.z)<.5) continue;
    const st = addStaged(hook.np, STAGE_BAR, STAGE_L, hook.dir, 'air', 0);
    Object.assign(st,{line,supply:true,netKey:'station:'+count,version:1});
    if (++count === 3) break;
  }
}

// 正面装备示意图。人物、引线和装备槽共享 560 × 520 的坐标系。
function diverDiagram(scope) {
  return `<svg class="diverDiagram" viewBox="0 0 560 520" aria-hidden="true">
    <defs>
      <marker id="${scope}Arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 8 4 0 8 2 4Z" fill="#9fdacb"/></marker>
      <g id="${scope}Half">
        <path d="M280 19Q258 19 257 43L259 62 264 75 260 83 232 94Q220 99 218 118L212 154 206 177Q198 191 195 213L190 233 183 245 181 260 185 267 190 263 194 251 195 264 201 256 203 240 220 205 226 188 238 151 241 177 236 205Q230 233 236 268L245 316 244 345Q242 366 252 404L251 429 238 449 211 490 215 501 251 505 268 466 272 431 269 405 275 360 273 326 280 261Z"/>
        <path fill="#061216" stroke="#325055" d="M229 100V84Q232 75 241 75H251V87L232 94ZM240 141L237 180 228 202 224 196Z"/>
        <path fill="none" stroke="#23383c" stroke-width="5" d="M244 91Q245 132 264 172L258 200M239 206H280M246 325L273 323M253 415L269 417"/>
        <path fill="none" stroke="#416060" d="M235 112L225 151 216 177M203 232L193 229M241 219L249 267 254 312M258 447L238 495M248 440L221 492M239 480L260 467"/>
        <path fill="#0d2024" stroke="#527072" d="M249 143L261 139 264 148 252 152Z M242 203H253V210H242Z"/>
      </g>
    </defs>
    <g stroke="#8bc3bd" stroke-opacity=".15" fill="none">
      <circle cx="280" cy="228" r="186" stroke-dasharray="2 7"/><circle cx="280" cy="228" r="139"/>
      <path d="M280 0V520M92 228H468" stroke-dasharray="4 6"/>
    </g>
    <g fill="#03090b" stroke="#4c7173" stroke-width="1.2" stroke-linejoin="round">
      <use href="#${scope}Half"/><use href="#${scope}Half" transform="translate(560 0) scale(-1 1)"/>
      <path fill="#03090b" stroke="none" d="M278 20H282V260H278Z"/>
      <path fill="#11272b" d="M259 44Q280 38 301 44L298 56 287 59 280 54 273 59 262 56Z"/>
      <path fill="none" d="M264 47L277 45M283 45L296 47M269 69Q239 70 239 104T261 136H299M258 184H302" />
      <circle cx="280" cy="69" r="8"/><path d="M275 69H285M277 72H283"/>
      <rect x="272" y="200" width="16" height="12" rx="2" fill="#0b1619"/>
    </g>
    <g fill="none" stroke="#9fdacb" stroke-width="1.3" marker-end="url(#${scope}Arrow)">
      <path d="M258 49H216L195 65H161"/><path d="M240 124H209L191 164H176"/>
      <path d="M318 169H343L373 84H399"/>
      <path d="M191 250L183 269V330H161"/><path d="M369 250L387 268V330H399"/>
    </g>
    <g stroke="#ace9d9" stroke-width="2" fill="#123433">
      <circle cx="258" cy="49" r="3.5"/><circle cx="240" cy="124" r="3.5"/><circle cx="318" cy="169" r="3.5"/>
      <circle cx="191" cy="250" r="3.5"/><circle cx="369" cy="250" r="3.5"/>
    </g>
  </svg>`;
}

function rigLevel(value) {
  return value < 15 ? 'critical' : value < 40 ? 'low' : '';
}
function rigHTML(d, scope = 'dive') {
  const preview = scope !== 'dive';
  // 隐藏的菜单和潜水面板会同时留在 DOM 中。预览不注册潜水操作。
  const control = (id, action, info) => preview
    ? `disabled data-tip="${info}"`
    : `id="${id}" data-tip="${action}"`;
  const L = d.light, primary = L.mode === 'primary';
  const tankTypes = Object.keys(TANK_ITEM_GAS).join(',');
  const meter = (key, value) => `<span class="rigMeter"><i class="${rigLevel(value)}" data-live-bar="${key}" style="width:${clamp(value,0,100)}%"></i></span>`;
  const bar = t => Math.max(0, Math.round(t.bar));
  const side = d.tanks.slice(1).map((t, i) => {
    const gas = GASES[t.gas];
    const label = d.tanks.some(other => other !== t && !other.back && GASES[other.gas]?.short === gas.short) ? t.short : gas.short;
    return `<button ${preview ? 'disabled' : ''} data-side="${i+1}" aria-label="${t.name} · ${gas.mix} · ${gas.range}" aria-pressed="${d.active === i+1}" data-tip="${t.name} · ${gas.mix} · ${gas.range}${preview ? '' : '<br>点击换气，或拖到引导绳存放'}">
      ${tankSVG(t.gas)}<span style="color:${gas.color};white-space:nowrap">${label}</span><strong class="${t.bar < 50 ? 'low' : ''}" data-live="side-${i+1}">${bar(t)} bar</strong></button>`;
  }).join('');
  const mask = packItemSVG(d.ccrOn ? 'ccr' : 'mask');
  const lamp = packItemSVG('primary');
  return `<section class="diverRig">
    ${diverDiagram(scope)}
    <button class="rigSlot rigMask dropZone" data-drop="use" data-accepts="ccr" aria-pressed="${d.ccrOn}"
      ${d.hasCCR ? control('btnToggleCCR', '点击切换开放式与 CCR 循环呼吸', '携带 CCR 时下潜自动开启循环呼吸') : 'disabled data-tip="默认携带开放式呼吸面罩"'}>
      <span class="rigName">呼吸系统</span><span class="rigLine">${mask}${d.ccrOn ? 'CCR 循环' : '开放式呼吸'}</span>
    </button>
    <button class="rigSlot rigBack" aria-pressed="${!d.active}"
      ${d.hasCCR ? control('btnSwitchBack','查看循环状态 · 点击恢复可用回路','独立供氧和稀释气各 3 L × 200 bar') : control('btnSwitchBack', `主背瓶 · 空气 · ${GASES.air.range}<br>${d.active ? '点击切回主背瓶' : '当前供气中'}`, `主背瓶 · 空气 · ${GASES.air.range}<br>每次下潜自动配备，容量 ${TANK_L} L`)}>
      <span class="rigName">${d.hasCCR?'机内氧气':'主背瓶'}<span>${preview ? '默认携带' : d.active ? '切回' : d.loop?.offO2 ? '备用' : '供气中'}</span></span>
      <span class="mainGas">
        <span class="mainCylinders">${packItemSVG(d.hasCCR?'ccr':'back')}</span>
        <span><strong data-live="back">${bar(d.tanks[0])} bar</strong><small>${d.hasCCR ? '<span data-live="dil">稀释 '+bar({bar:d.loop.dilBar})+' bar</span>' : preview ? '不占背包格' : '空气 · ' + TANK_L + ' L'}</small></span>
      </span>
      ${meter('back',d.tanks[0].bar/(d.hasCCR?CCR.pressure:START_BAR)*100)}
    </button>
    <div class="rigSlot rigSide dropZone" data-drop="breathe" data-accepts="${tankTypes}">
      <span class="rigName" data-tip="${preview ? '从补给中添加侧挂瓶，每瓶占 2 格' : '拖入侧挂瓶或点击瓶子换气'}">侧挂瓶 <b>${d.stages}/${STAGE_MAX}</b></span>
      ${side || '<span class="rigVacant">未携带</span>'}
    </div>
    <div class="rigSlot rigLight dropZone" data-drop="light" data-accepts="${preview ? '' : 'bat'}" >
      <span class="rigName" data-tip="${preview ? '默认携带主灯和两支备用灯' : '拖入通用电池更换'}">手电筒</span>
      <button class="rigLine" aria-pressed="${primary}" ${control('btnTogglePri', primary ? '关闭主灯' : '开启主灯', '主灯 · 默认携带')}>${lamp}<strong data-live="pri-bat">${Math.round(L.bat[0])+'%'}</strong></button>
      ${meter('pri-bat', L.bat[0])}
      <div class="rigAux">${[1,2].map(i=>`<button class="backupBtn" ${preview ? 'disabled' : ''} data-bkp="${i}" aria-pressed="${L.mode==='backup' && L.backupIdx===i}" data-tip="${preview ? '' : '切换'}备用灯 ${i}">备${i} <span data-live="reserve-${i}">${Math.round(L.bat[i])}%</span></button>`).join('')}</div>
    </div>
    <div class="rigSlot rigMotor dropZone" data-drop="dpv" data-accepts="${preview ? 'dpv' : d.hasDpv && casualDive() ? 'bat,dpv' : ''}">
      <span class="rigName" data-tip="${preview ? '水下推进器占 2×2 格' : '右手操控 · 续航按当前挡位显示游戏分钟'}">推进器</span>
      ${d.hasDpv ? `<button class="rigLine" aria-pressed="${d.dpvOn}" ${control('btnToggleDpvCard',d.dpvOn ? '收起推进器' : '右手操控推进器','拖带式推进器 · 左手持灯')}>${packItemSVG('dpv')}<strong data-live="dpv-bat">${Math.round(d.dpvBat)}%</strong></button>
      ${meter('dpv-bat', d.dpvBat)}
      ${preview ? '' : `<div class="rigAux">${casualDive()?'<button id="btnSwapDpvLightBat" data-tip="与主灯互换电池">互换电池</button>':'<button id="btnDpvGear" data-tip="低速、巡航、高速循环切换 · 动力电池仅上岸充电">换挡</button>'}</div>`} ` : '<span class="rigVacant">未携带</span>'}
    </div>
  </section>`;
}
