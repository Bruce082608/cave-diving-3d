// =====================================================================
//  「操作与潜水知识」面板：操作 / 潜水知识 / 难度 三个分页
//  截图来自 HELP_IMG（src/16_help_img.js），示意图用内联 SVG 现画，数值跟随游戏常量
// =====================================================================
const Help = (() => {
  let tab = 'ops';
  const img = (k, alt) => `<img class="hShot" src="${HELP_IMG[k]}" alt="${alt}" draggable="false">`;
  const kb = (k) => `<kbd>${K(k)}</kbd>`;

  // 图文卡片：图在上，标题 + 两三句要点在下
  const card = (shot, alt, title, lines, key = '') => `
    <article class="hCard">
      ${shot ? img(shot, alt) : ''}
      <div class="hBody">
        <h4>${key ? `<span class="hKey">${key}</span>` : ''}${title}</h4>
        <ul>${lines.map(l => `<li>${l}</li>`).join('')}</ul>
      </div>
    </article>`;
  // 没有截图的小知识卡
  const tip = (icon, title, text) => `<div class="hTip"><i aria-hidden="true">${icon}</i><div><b>${title}</b><span>${text}</span></div></div>`;

  // ---------- 操作 ----------
  const HUD_MARKS = [
    [1, 2.6, 76.7, '潜水电脑', '深度、潜水时间、免减压时间、PO₂ 与 CNS'],
    [2, 87.2, 78.3, '压力表', '当前气瓶剩余 bar，绿 → 黄 → 红'],
    [3, 66.8, 4.2, '罗盘', '你正面朝的方向'],
    [4, 41, 10.6, '操作提示', '此刻能做什么、该按哪个键'],
    [5, 53.2, 57.8, '线箭头', '握绳时指向最近的出口'],
    [6, 35.8, 88.6, '状态栏', '电量、各气瓶、剩余线长、浮力'],
    [7, 64.7, 95.2, '快捷栏', `数字键 <kbd>1</kbd>–<kbd>6</kbd> 直接使用`],
    [8, 84.4, 13.1, '按键速查', `${kb('hud')} 可隐藏整套 HUD`],
    [9, 12.8, 2.8, '探索进度', '已发现地点与已探索比例'],
  ];
  function hudFigure() {
    return `<figure class="hHud">
      ${img('hud', '潜水画面：握住引导绳时的界面')}
      ${HUD_MARKS.map(([n, x, y, t]) => `<span class="hDot" style="left:${x}%;top:${y}%" title="${t}">${n}</span>`).join('')}
    </figure>
    <ol class="hLegend">${HUD_MARKS.map(([n, , , t, d]) => `<li><span class="hDot">${n}</span><b>${t}</b><span>${d}</span></li>`).join('')}</ol>
    <p class="hNote">所有难度都可按住鼠标左键（触屏按住「看表」）抬起左腕，松开放下。主灯握在左手，看表时光束会跟着转向右前方。完全拟真模式仅在左腕显示潜水电脑和瓶压，没有 ① ② 和提示类文字。</p>`;
  }

  // 键盘示意：按功能分组上色，悬停显示说明。键位跟随玩家设置。
  const KEY_ROWS = [
    ['Esc', '·', '1', '2', '3', '4', '5', '6'],
    ['Tab:w15', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
    ['Caps:w18', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
    ['Shift:w23', 'Z', 'X', 'C', 'V', 'B', 'N', 'M'],
    ['Alt:w15', 'Space:w60', '·', '↑', '↓'],
  ];
  const CAP_CODE = { Esc: 'Escape', Tab: 'Tab', Caps: 'CapsLock', Shift: 'ShiftLeft', Alt: 'AltLeft', Space: 'Space', '↑': 'ArrowUp', '↓': 'ArrowDown' };
  // 某个键上绑了哪些动作（单键和 Shift 组合都算）
  function capInfo(k) {
    const code = CAP_CODE[k] || (/^\d$/.test(k) ? 'Digit' + k : 'Key' + k);
    if (code === 'Escape') return { color: '#a9b4ae', desc: game.coop ? '个人菜单' : '暂停' };
    if (/^Digit[1-6]$/.test(code)) return { color: Keys.groups.gear.color, desc: '快捷格 ' + k };
    if (code === 'AltLeft') return { color: Keys.groups.gas.color, desc: 'Alt + 数字：按编号选气瓶' };
    const acts = Keys.actions.filter(a => Keys.parse(Keys.get(a.id)).code === code);
    if (!acts.length) return null;
    return { color: Keys.groups[acts[0].group].color,
      desc: acts.map(a => Keys.label(a.id) + '：' + a.name).join('；') };
  }
  function keyboard() {
    const rows = KEY_ROWS.map(r => `<div class="hRow">${r.map(c => {
      if (c === '·') return '<span class="hGap"></span>';
      const [k, w] = c.split(':w');
      const g = capInfo(k);
      const label = k === 'Space' ? '空格' : k;
      const style = [g ? '--c:' + g.color : '', w ? `flex:${w / 10} 0 0` : ''].filter(Boolean).join(';');
      return `<span class="hCap${g ? '' : ' off'}"${style ? ` style="${style}"` : ''}${g ? ` title="${g.desc}"` : ''}>${label}</span>`;
    }).join('')}</div>`).join('');
    const extra = { move: '<span><kbd>← / →</kbd>也可滚转，鼠标侧键微调</span>', gas: '<span><kbd>Alt + 数字</kbd>按编号选气瓶</span>',
      gear: '<span><kbd>1–6</kbd>快捷格</span>' };
    const groups = Object.entries(Keys.groups).map(([id, g]) => `
      <div class="hGroup" style="--c:${g.color}"><b>${g.name}</b>${Keys.actions.filter(a => a.group === id).map(a =>
        `<span><kbd>${Keys.label(a.id)}</kbd>${a.name}</span>`).join('')}${extra[id] || ''}</div>`).join('');
    return `<div class="hKeyboard" aria-hidden="true">${rows}</div>
      <div class="hGroups">${groups}</div>
      <p class="hNote">鼠标转头，朝哪看就往哪游。用触摸板时可在设置里打开「触摸板平滑」。</p>
      <h3>自定义键位</h3>${keymapHTML()}`;
  }
  // 触屏：画一块横屏手机，标出各区域
  // 触屏：画一块横屏手机，按实际布局标出各区域
  function touchLayout() {
    const zones = [
      ['tl', '潜水电脑', '深度 · 时间 · 免减压；下方是充气 / 放气 / 稳呼吸'],
      ['tr', '压力表', '当前气瓶余压；左边是全屏、暂停'],
      ['ctx', '情境键', '换气键常驻，系瓶、看表和返航按需显示'],
      ['bl', '左手摇杆', '固定在左下，按住圆盘拖动'],
      ['look', '视角区', '单指转头，双指拧动滚转'],
      ['br', '右手大键', '交互（发亮可用）· 上浮 / 下潜 · 冲刺'],
      ['bc', '底部托盘', '草图 · 六个快捷装备 · 背包'],
    ];
    return `<div class="hPhone">${zones.map(([c, t, d]) => `<div class="hZone ${c}"><b>${t}</b><span>${d}</span></div>`).join('')}</div>
      <p class="hNote">只支持横屏，建议全屏游玩。在「设置 → 操作」里可以改按键大小、不透明度、左右手互换，也能把每个按键拖到顺手的位置。「交互」发亮时才可用，按钮上的字会变成「抓绳 / 出水 / 取瓶」等当前动作。快捷格右上角是剩余数量，点按即用，金色表示正在使用。画面卡顿时把画质调到「低」。</p>`;
  }

  function opsPane() {
    return `
    <h3>屏幕上都有什么</h3>
    ${IS_TOUCH ? touchLayout() : hudFigure()}
    <h3>木平台整备</h3>
    <p class="hNote">${IS_TOUCH ? '用左摇杆走动，靠近目标后点右下角出现的按钮。' : '用 WASD 走动，靠近目标按 F，Esc 返回。'}在笔记本的「潜水规划」三维图上点选已知路线或地点，查看红色最短路线、用气和配装；「三维地图」还可做定深估算。装备台可调整背包。走进平台尽头的黄色方框，${IS_TOUCH ? '点「跳水」' : '按 F 跳水'}。</p>
    ${IS_TOUCH ? '' : `<h3>键位一览</h3><div id="hKeys">${keyboard()}</div>`}
    <p class="hNote">正常与完全拟真可自由翻转。${IS_TOUCH ? '在视角区双指旋转身体。' : `按住 ${kb('rollL')} / ${kb('rollR')} 或 ← / → 滚转，鼠标侧键微调。正常模式按住 ${kb('level')} 回正。`}默认不自动回正，可在设置中开启；完全拟真不回正，休闲保持水平。过窄洞先对准通道，再侧身让气瓶避开岩棱；卡住可后退调整。</p>
    <h3>常用动作，一张图看懂</h3>
    <div class="hCards">
      ${card('tunnel', '沿着白色引导绳游进洞道', '握住引导绳', [
        `靠近主绳按 ${kb('interact')} 抓住，再按一次松手`,
        `握绳时 ${kb('fwd')} / ${kb('back')} 沿绳前后移动`,
        '屏幕中间的线箭头指向最近的出口'], kb('interact'))}
      ${card('reel', '从主绳拉出一条金色的自布线', '线轴布线', [
        `在引导绳旁按 ${kb('reel')}，线头系在绳上`,
        '游到哪里，金色的线就跟到哪里',
        `再按 ${kb('reel')} 系好收线，每卷 ${REEL_UNIT} m`,
        `握住布设的绳，按住 ${kb('retrieve')} 收回线轴；松开绳时，按住它收回身边的荧光棒和告示牌`,
        `带上告示牌，按 ${kb('sign')} 写几句话。面前有岩壁就钉在壁上，否则立在洞底，牌子会一直留着`,
        '联机时，谁布的绳、荧光棒和告示牌都能收'], kb('reel'))}
      ${card('stage', '侧挂瓶系在引导绳上', '挂瓶补给', [
        `按 ${kb('stage')} 把侧挂瓶系在附近的绳上`,
        `下一潜游到这里按 ${kb('interact')} 取回`,
        '存档会一直保留，适合分段远征'], kb('stage'))}
      ${card('pack', '背包与人物装备图', '背包与快捷栏', [
        `${IS_TOUCH ? '点「背包」' : '按 ' + kb('pack')} 打开 ${PACK_W}×${PACK_H} 格背包`,
        '侧挂瓶挂在身上五个侧挂位，不占背包格，岸上装备台就能挂满',
        '点侧挂瓶换气，拖到别的侧挂位可以换位配平',
        '把物品拖到下方快捷格，拖两个格子可互换'], IS_TOUCH ? '' : kb('pack'))}
      ${card('map2d', '潜水板上的 2D 草图', '潜水板草图', [
        `${IS_TOUCH ? '点「草图」' : '按 ' + kb('map')} 打开，只画你游过的地方`,
        '按 3 切换 2D 平面 / 3D 立体，按 L 显示或隐藏告示牌文字',
        '在岸上也能随时打开，不用走到电脑前',
        '白虚线是主绳，金线是自布线，红虚线是窄洞'], IS_TOUCH ? '' : kb('map'))}
      ${casualDive() ? card('map2d','返航箭头','返回最近出口',[
        '休闲模式自动记录来路。余气紧张时会提示返航',
        '返回出口会沿已探索水路引导，气瓶需要自己切换',
        '免减压时间显示 ∞，可以直接出水'],kb('homeNav')) : card('deco', '屏幕中央的减压站卡片', '减压站', [
        '进入提示的停留层即可快进，完全拟真模式看腕表',
        `${IS_TOUCH ? '点减压卡' : '按 ' + kb('deco')} 只快进本站，再次操作取消`,
        '可边游动边快进。开放式气瓶余量不够整站也能开始，耗尽时停止，需手动换气'], kb('deco'))}
    </div>`;
  }

  // ---------- 潜水知识 ----------
  // 压力表示意：满瓶 → 返程线（用掉三分之一）→ 储备 → 警戒
  function gaugeSvg() {
    const full = START_BAR, turn = Math.round(START_BAR * 2 / 3), low = 50, max = 300;
    const R = 62, cx = 80, cy = 92;
    const ang = v => Math.PI * (1.15 - 1.3 * v / max);
    const pt = (v, r = R) => [cx + r * Math.cos(ang(v)), cy - r * Math.sin(ang(v))];
    const arc = (a, b, c) => { const [x0, y0] = pt(a), [x1, y1] = pt(b); return `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)} A${R} ${R} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" stroke="${c}" stroke-width="9" fill="none"/>`; };
    const lab = (v, t, c, r = R + 16) => { const [x, y] = pt(v, r); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" fill="${c}" text-anchor="middle">${t}</text>`; };
    const [nx, ny] = pt(full * 0.82, R - 14);
    return `<svg class="hSvg" viewBox="0 0 160 128" role="img" aria-label="压力表分段示意">
      ${arc(0, low, '#ff5544')}${arc(low, turn, '#f4cf7a')}${arc(turn, full, '#86e3a6')}
      ${lab(low, low, '#ff8f80')}${lab(turn, turn, '#f4cf7a')}${lab(full, full, '#86e3a6')}
      <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="#ece6d2" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${cy}" r="4" fill="#ece6d2"/>
      <text x="${cx}" y="${cy + 26}" fill="#8e9a90" text-anchor="middle">bar</text>
    </svg>`;
  }
  // 越深越费气：耗气倍数 = 绝对压力
  function depthCostSvg() {
    const ds = [0, 10, 20, 30, 60, 100];
    const w = 22, gap = 8, base = 96, scale = 7.2;
    return `<svg class="hSvg" viewBox="0 0 ${ds.length * (w + gap) + 4} 118" role="img" aria-label="不同深度每口气的耗气倍数">
      ${ds.map((d, i) => { const p = 1 + d / 10, h = p * scale, x = 4 + i * (w + gap);
        return `<rect x="${x}" y="${base - h}" width="${w}" height="${h}" rx="3" fill="${d <= 30 ? '#7cc8ff' : d <= 60 ? '#f4cf7a' : '#ff8a4c'}" opacity=".85"/>
        <text x="${x + w / 2}" y="${base - h - 4}" fill="#ece6d2" text-anchor="middle">×${p}</text>
        <text x="${x + w / 2}" y="${base + 14}" fill="#8e9a90" text-anchor="middle">${d}m</text>`; }).join('')}
    </svg>`;
  }
  // 气体适用深度：竖向深度尺
  function gasLadder() {
    const rows = Object.values(GASES).map(g => `
      <div class="hGas" style="--c:${g.color}">
        <span class="hDepth">${g.range}</span>
        <b>${g.name}</b><span class="hMix">${g.mix}</span>
      </div>`).join('');
    return `<div class="hLadder">${rows}</div>`;
  }

  function knowPane() {
    const rules = ['永远沿着引导绳', '三分之一气体原则', '不要临时起意', '轻踢，别搅泥沙', '减压站不是摆设', '慌了就停'];
    return `
    <ol class="hRules">${rules.map(r => `<li>${r}</li>`).join('')}</ol>

    <h3>开放式用气与三分之一原则</h3>
    <div class="hSplit">
      <figure class="hDiagram">${gaugeSvg()}<figcaption>压力表三段颜色</figcaption></figure>
      <ul class="hPoints">
        <li><b class="ok">绿色</b> 去程可用：满瓶 ${START_BAR} bar 用掉三分之一就该<b>转身</b></li>
        <li><b class="warn">黄色</b> 留给返程和意外，不要再往里游</li>
        <li><b class="bad">红色</b> 低于 50 bar 会报警；吸空后只能憋气约 30 秒</li>
        <li>用力游、紧张、心率高，都会让呼吸变快、耗气变多</li>
      </ul>
    </div>
    <div class="hSplit">
      <figure class="hDiagram">${depthCostSvg()}<figcaption>每口气耗气倍数</figcaption></figure>
      <ul class="hPoints">
        <li>越深，每口气吸进去的气体越多</li>
        <li>10 m 是水面的 2 倍，30 m 是 4 倍，100 m 是 11 倍</li>
        <li>深处的「三分之一」消失得比你想的快得多</li>
      </ul>
    </div>

    <h3>气体：每种气只管一段深度</h3>
    <div class="hSplit">
      ${gasLadder()}
      <ul class="hPoints">
        <li>开放式减压可用 EAN50（0–21 m）和纯氧（0–6 m）。手动点瓶会直接切换，超深使用会加速氧暴露</li>
        <li><b>比适用深度深</b>：氮醉、碳醉加重得更快</li>
        <li><b>太浅</b>：标准三混不到 ${Math.ceil(lowLimit(GASES.tx))} m、深潜三混不到 ${Math.ceil(lowLimit(GASES.deep))} m 时含氧太少，会慢慢缺氧，<b>没有任何气饿感</b></li>
        <li>推荐深度以外的气体，只要此处氧分压在 0.18–1.6 之间，也能用来减压和快进</li>
        <li>电脑顶部的气体名闪烁 = 当前气体不适合，按 ${kb('swap')} 换气</li>
        <li>CCR 的模拟控制器通过三枚探头的中值调节供氧，氧分压不是立即跳到设定值。<b>PO₂</b> 是回路当前氧分压，<b>SP</b> 是目标值，单位均为 bar。腕表 DIL 是稀释气，C1、C2、C3 对应背包里的三枚模拟氧探头。休闲和正常会用黄色和叹号标出读数不合群的探头，完全拟真要自己比对，两枚一致就相信多数。越深，回路含氧比例通常越低，电脑会按回路实际氮、氦比例逐段更新组织负荷。浅水受环境压力限制，深水还要留意稀释气本身的含氧量</li>
        <li>回路维护氧、氮、氦、二氧化碳库存，吸收罐捕集二氧化碳后消耗容量。下降补稀释气，上浮自动泄压。手动给浮力背心充气、冲洗回路、漏气也会消耗稀释气。冲洗置换回路气体，换接稀释气瓶不会瞬间改变已有气体。冲洗无法修复硬件。休闲换稀释瓶时余量足够会自动冲洗</li>
        <li>仪表的 g/L 是气体密度，按 0°C、1 个标准大气压的参考值随压力估算。超过 5.2 和 6.2 时分别标黄、标红。密度越高，剧烈游动越容易积累 CO₂</li>
        <li>应急 OC 只统计当前深度可直接吸的侧挂余量。外接会消耗这份储备。休闲模式显示吸收罐剩余的标称分钟数，运动越剧烈，余量下降越快。正常模式按近期平均负荷估算续航，完全拟真只显示累计时间</li>
        <li>打开背包，在 <b>供氧</b> 选纯氧瓶，在 <b>稀释</b> 选空气或三混瓶。外接与开放式共用瓶内余气。卸下外瓶会接回机内对应气瓶。外接无法修复进水、供氧故障或失效的吸收剂</li>
        <li>绿灯正常，黄灯检查余量，红灯检查回路。撞击可能造成漏气或进水。正常和完全拟真可在背包调目标氧分压，「自动」档浅水 0.7、下潜后 1.28，CNS 到 60% 和 80% 时逐级降低。完全拟真的腕表显示三枚探头读数和累计使用时间</li>
        <li>另带适合沿途深度的应急瓶。按 ${kb('swap')} 转开放式，点击主机可恢复正常回路。回路损坏后无法复用</li>
      </ul>
    </div>

    <h3>先规划，再复盘</h3>
    <div class="hSplit wide">
      ${img('planner', '潜水规划：路线、用气、减压和分批备气')}
      <ul class="hPoints">
        <li>在岸站「潜水规划」里拖动三维图旋转，${IS_TOUCH ? '双指缩放和平移' : '滚轮缩放，右键拖动平移'}。点另一座已连通的天坑可单程出水；点洞厅或已知路线则原路折返。</li>
        <li>正常模式从计划的天坑入水后，水下地图会标出目的地和深度，但不会自动导航。要取消标记，把目的地下拉框改回「选择目的地」。</li>
        <li>在「剖面与运行表」里查看预计深度、换气时刻和减压停留</li>
        <li>在「用气与装备」里查看备气点和趟数。选「按此步配装」准备备气潜水，选「按计划配装」准备目标潜水</li>
        <li>备气潜水和目标潜水按顺序计算，水面间隔影响下一潜的组织负荷与氧暴露</li>
        <li>完全拟真模式还能手动改耗气率、游速、深处下降速度、储备原则和应急系数</li>
      </ul>
    </div>
    <div class="hSplit wide">
      ${img('divelog', '潜水日志：每一潜的剖面、换气点和气瓶用量')}
      <ul class="hPoints">
        <li>出水报告或岸站电脑的潜水日志可以回看最近带回的个人轨迹。拖动滑块查看沿途深度</li>
        <li>全服共探在地图上默认显示其他玩家，点「玩家」即可开关，选择会保存在本机</li>
        <li>每一潜自动记下深度剖面、减压天花板、换气点，以及存放和取回的气瓶</li>
        <li>${IS_TOUCH ? '点剖面' : '鼠标移到剖面上'}能看每个时刻的深度和气体；虚线是出发前的计划</li>
        <li>气瓶表列出每个瓶从多少 bar 用到多少、用了多少升、带回水面还是留在洞里</li>
        <li>规划会用你最近几潜的实测耗气率和游速，潜得越多算得越准</li>
      </ul>
    </div>

    <h3>身体会背叛你</h3>
    ${casualDive()?`<p>休闲档无需减压，仪表中的 ∞ 表示不限免减压时间。按 ${kb('homeNav')} 导航至最近已知出口。返程估算只计算随身气源，沿途要自己换瓶。余气不足仍会遇难。</p>`:''}
    <div class="hCards">
      ${card('deco', '减压站提示卡', '减压 · 正常和完全拟真', [
        '游戏分别模拟 16 组组织中的氮和氦（Bühlmann ZH-L16C，GF 40/85），换气后仍会保留原有负荷。估算仅供游戏使用',
        '「免减压时间」归零后，必须在指定深度停站',
        '越过减压天花板、上升超过约 12 m/分、带着义务出水，都会得减压病'])}
      ${card('narcosis', '深水里的氮醉幻觉', '氮醉与碳醉', [
        '空气 30 m 以下开始氮醉，60 m 视野扭曲，100 m 以下出现幻觉',
        `用力蹬、恐慌、挤窄洞会积累 CO₂（碳醉），停下按住 ${kb('calm')} 稳呼吸`,
        '氧分压高于 0.6 会累积 CNS%。正常和完全拟真超过 100% 后，肌肉开始抽动，视野变窄，氧分压越高越快抽搐溺亡。换吸空气歇一段，CNS 会回落'])}
    </div>
    <div class="hTips">
      ${tip('↑', '上升眩晕 · 正常和完全拟真', `持续超过约 12 m/分，耳压来不及平衡：耳鸣、天旋地转。停下、下沉一两米或按住 ${kb('calm')} 就会缓过来。`)}
      ${tip('◐', '浮力随深度变', `越深潜水服越被压扁、越往下沉；上升时背心里的气膨胀、越浮越快。用 ${kb('inflate')} / ${kb('deflate')} 保持中性浮力。`)}
      ${tip('⏱', '时间压缩 6 倍', '现实 10 分钟 ≈ 潜水 1 小时。所有天坑都能出水，出水后补满气瓶、电池和线轴。')}
      ${tip('◷', '岸上休息', '出水后拖动指针选择 0–24 小时，默认 12 小时。确认后才推进昼夜并更新组织与 CNS。岸站电脑可再次休息。带减压义务出水会先救援恢复一个游戏日。')}
    </div>
    ${tip('≋', '100 m 以下：高压神经综合征（HPNS）', `下降太快，神经跟不上水压：手和灯光一直在抖，肌肉会突然抽一下，严重时会短暂打盹，抓绳、挂瓶、系线也会失手。深处每下降二三十米停一停；手一抖就停止下降，加重就往上游 10–20 m。在同一深度停留，身体会慢慢适应。`)}

    <h3>洞穴本身的危险</h3>
    <div class="hCards">
      ${card('silt', '泥沙腾起，灯光一片白', '淤泥', [
        '蹬蹼或碰壁会扬起泥云，能见度瞬间归零',
        `看不见时按 ${kb('interact')} 抓住引导绳，摸着线箭头往外走`,
        '推进器的尾流会更快、更广地搅起淤泥'])}
      ${card('squeeze', '只容一人挤过的窄洞', '极限窄洞', [
        '宽度一米出头，在草图上标红，进去蹬不开蹼',
        `卡住了先别慌：${kb('back')} 往后退一点，或按住 ${kb('calm')} 慢慢扭出来`,
        '身上侧挂瓶越多越容易卡住，推进器会自动收起'])}
    </div>
    ${tip('DPV','动力与返程',`按住 ${kb('boost')} 推进，${kb('dpv')} 收放，右手控速时仍可用左手照明和看表。休闲自动换挡，其他难度按 ${kb('dpvGear')} 换挡。背包挡位旁的数字是当前动力还能维持的游戏分钟。高速贴绳时留意琥珀色警灯，缠线后停稳并从背包解缠。撞损后要上岸检修。岸站的用气页可以比较故障撤离方案。联机时面对面按 ${kb('interact')} 邀请拖带，队友接受后即可牵引，再按一次可松开。`)}
    <h3>出事以后</h3>
    <div class="hSplit wide">
      ${img('death', '遇难报告：死因、深度曲线和下一潜建议')}
      <ul class="hDeaths">
        <li><b>断气溺亡</b>听到低压报警就换瓶或沿绳返回</li>
        <li><b>减压病</b>慢慢上升，做完每一站</li>
        <li><b>氧中毒</b>盯住 PO₂ 和 CNS，按深度用气</li>
        <li><b>二氧化碳中毒</b>深处少冲刺，喘不过气就停</li>
        <li><b>缺氧昏迷</b>上浮前换回适合浅水的气体</li>
        <li><b>高压神经综合征</b>100 m 以下慢慢下，手抖就停</li>
        <li class="hNote">遇难后会看到死因和下一潜建议。遗体和剩余装备留在洞里，下次路过可以搜回来。</li>
      </ul>
    </div>`;
  }

  // ---------- 难度 ----------
  function diffPane() {
    const cur = DIFF().id;
    const cols = [
      ['casual', 'map2d', '可沿已知路线返航，余气紧张时自动显示方向'],
      ['normal', 'hud', '随时看草图，没有导航，靠绳子、罗盘和记忆认路'],
      ['real', 'wrist', '抬腕看表，水下没有地图和文字提示，只有电脑的警报声'],
    ];
    const rows = [
      ['潜水电脑与瓶压', '屏幕两角与左腕', '屏幕两角与左腕', '仅左腕'],
      ['水下看草图', '✓', '✓', '✗ 回岸上再看'],
      ['测绘保存', '自动', '自动', '安全出水或抵达另一座天坑'],
      ['地图标记与导航', '✓', '✗', '✗'],
      ['握绳知道出口方向', '✓', '✓', '只能摸线箭头'],
      ['滚转', '保持水平', '可开启自动回正', '不自动回正'],
      ['主灯续航', '45 分钟', '15 分钟', '15 分钟'],
      ['减压快进', '无需减压', '到站轻按', '到站轻按，查看腕表'],
      ['推进器', '自动换挡，可换电', '手动换挡，岸上充电', '手动换挡，岸上充电'],
      ['推进器故障', '无机械故障', '重复重撞会损坏', '重撞损坏，高速贴绳会缠线'],
      ['双故障推演', '关闭', '可选', '自动'],
      ['CCR 目标氧分压', '自动维持默认值', '岸上和水下均可调', '岸上和水下均可调'],
      ['提示与建议', '✓', '✓', '✗'],
      ['浮力', '简化', '写实（可改）', '写实（锁定）'],
    ];
    const ids = ['casual', 'normal', 'real'];
    return `
    <p class="hLead">三档均需<b>手动换气</b>，基础耗气相同。休闲无需减压，紧张积累更慢，气体不匹配、氧中毒、碳醉与高压神经症状不会直接致死。断气或耗尽 CCR 耗材后仍需及时切换气源。难度在建档时选定，之后不能改（「重随新图」可以重选）。</p>
    <div class="hDiffs">${cols.map(([id, shot, d]) => `
      <article class="hDiff${id === cur ? ' cur' : ''}">
        ${img(shot, DIFFICULTIES[id].name + '模式画面')}
        <h4>${DIFFICULTIES[id].name}${id === cur ? '<small>当前存档</small>' : ''}</h4>
        <p>${d}</p>
      </article>`).join('')}</div>
    <table class="hCompare">
      <tr><td></td>${ids.map(id => `<th${id === cur ? ' class="cur"' : ''}>${DIFFICULTIES[id].name}</th>`).join('')}</tr>
      ${rows.map(([t, ...v]) => `<tr><td>${t}</td>${v.map((x, i) => `<td class="${x.startsWith('✓') ? 'y' : x.startsWith('✗') ? 'n' : ''}${ids[i] === cur ? ' cur' : ''}">${x}</td>`).join('')}</tr>`).join('')}
    </table>
    ${tip('◎', '自由观察模式', '集齐 8 个主成就后解锁：在完整地图上点选地点导航，可开穿墙和全局照明，随便看。')}`;
  }

  const TABS = [['ops', '操作'], ['know', '潜水知识'], ['diff', '难度']];
  function html(start) {
    if (start) tab = start;
    return `<div class="help">
      <header class="stationHead"><h2>操作与潜水知识</h2><span class="stationCode">FIELD MANUAL</span><button class="sm" id="setClose">返回</button></header>
      <div class="hTabs" role="tablist">${TABS.map(([id, t]) => `<button type="button" role="tab" data-help-tab="${id}" aria-selected="${id === tab}">${t}</button>`).join('')}</div>
      <section class="hPane" data-help-pane="ops"${tab === 'ops' ? '' : ' hidden'}>${opsPane()}</section>
      <section class="hPane" data-help-pane="know"${tab === 'know' ? '' : ' hidden'}>${knowPane()}</section>
      <section class="hPane" data-help-pane="diff"${tab === 'diff' ? '' : ' hidden'}>${diffPane()}</section>
    </div>`;
  }
  $('panelCard').addEventListener('click', (e) => {
    const b = e.target.closest('[data-help-tab]');
    if (!b) return;
    tab = b.dataset.helpTab;
    const root = b.closest('.help');
    root.querySelectorAll('[data-help-tab]').forEach(x => x.setAttribute('aria-selected', x === b));
    root.querySelectorAll('[data-help-pane]').forEach(p => { p.hidden = p.dataset.helpPane !== tab; });
    $('panelCard').scrollTop = 0;
    root.querySelector('[data-help-pane]:not([hidden])').scrollTop = 0;
  });
  // 改键后刷新键盘示意
  function refreshKeys() { const el = document.getElementById('hKeys'); if (el) el.innerHTML = keyboard(); }
  return { html, refreshKeys };
})();
function helpHTML(start) { return Help.html(start); }
