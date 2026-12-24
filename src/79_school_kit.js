// =====================================================================
//  潜水学校的步骤工具箱：九门课共用的动作、突发场面和判定。
//  步骤字段：t 标题，s 说明，read 只需读完，ask 提问，check 达成条件（返回真假或 0–1 进度），hold 需要保持的秒数，
//  live 实时读数，coach 教练的动作，focus 点亮的仪表，exit 需要出水，alarm 突发状况；
//  gear 在岸上装备台做，pack 在背包里做，mark 是要圈出来的控件（选择器），teach 表示高级课程里也立刻给出做法；
//  grade 是考核项目，limit 是限时秒数，always 表示补考时也要走一遍；act 标出这一步要做的动作，供自动测试使用。
//  课程与考核参照公开的潜水培训标准，按游戏的操作和 6 倍生理时间改写，不能代替真实培训。
// =====================================================================
const bi = (zh, en) => I18N.lang === 'en' ? en : zh;
const SCHOOL_COURSES = {};
const SchoolKit = (() => {
  const kbd = (id, zh, en) => '<kbd>' + (IS_TOUCH ? bi(zh, en) : id === 'mouse' ? bi('鼠标左键', 'Left mouse') : K(id)) + '</kbd>';
  // 触屏没有对应按键的动作，直接说按钮名
  const key = { line: () => kbd('interact', '抓绳', 'Grab'), exit: () => kbd('interact', '出水', 'Exit'), take: () => kbd('interact', '接气', 'Take'), sprint: () => kbd('boost', '冲刺', 'Sprint'), jump: () => kbd('interact', '跳水', 'Jump'),
    calm: () => kbd('calm', '稳呼吸', 'Calm'), up: () => kbd('up', '上浮', 'Up'), down: () => kbd('down', '下潜', 'Down'), fwd: () => kbd('fwd', '摇杆 ↑', 'Stick ↑'),
    pack: () => kbd('pack', '背包', 'Pack'), battery: () => kbd('battery', '电池', 'Battery'), boost: () => kbd('boost', '推进', 'Drive'), gear: () => kbd('dpvGear', '挡位', 'Gear'), dpv: () => kbd('dpv', '推进器', 'Scooter'), inf: () => kbd('inflate', '充气', 'Inflate'), def: () => kbd('deflate', '放气', 'Deflate'), swap: () => kbd('swap', '换气', 'Switch'), reel: () => kbd('reel', '线轴', 'Reel'),
    clip: () => kbd('stage', '系瓶', 'Clip'), backup: () => kbd('backup', '备用灯', 'Backup'), glow: () => kbd('glow', '荧光棒', 'Glowstick'), deco: () => kbd('deco', '减压卡', 'Deco card'), cut: () => kbd('retrieve', '按住剪绳', 'Cut') };
  // 以天坑中心为原点的位置：r 离中心多远，a 与岸站方向的夹角，y 深度。
  const at = (r, a, y) => {
    const s = shores[0], c = Math.cos(a) * r, k = Math.sin(a) * r;
    return new THREE.Vector3(s.center.x + s.u.x * c + s.v.x * k, -y, s.center.z + s.u.z * c + s.v.z * k);
  };
  const node = i => { const n = game.world.nodes[i]; return new THREE.Vector3(n.x, n.y, n.z); };
  const deep = (d, a, b) => d.depth >= a && d.depth <= b;
  const m1 = x => x.toFixed(1) + ' m';
  const clock = min => Math.floor(min) + ':' + String(Math.floor(min * 60 % 60)).padStart(2, '0');
  const bar = d => Math.round(d.tanks[0].bar);
  const out = p => Math.max(0, Math.hypot(p.x, p.z) - game.world.cenotes[0].R + 1);     // 离开阔水域还有多远
  const depth = c => bi('当前深度 ', 'Depth ') + m1(c.d.depth);
  const rate = c => bi(`升速 ${Math.max(0, c.d.ascRate).toFixed(0)} m/分　深度 ${m1(c.d.depth)}`, `Ascent ${Math.max(0, c.d.ascRate).toFixed(0)} m/min　Depth ${m1(c.d.depth)}`);
  const away = c => bi(`离开阔水域 ${Math.round(out(c.d.pos))} m　余压 ${Math.round(c.d.bar)} bar`, `Open water ${Math.round(out(c.d.pos))} m　Gas ${Math.round(c.d.bar)} bar`);

  // 悬停：不踢水、不趴在水底，深度偏离不超过 1 米。任何一项破了就从头计时。
  const grounded = d => WF.field(d.pos.x, d.pos.y, d.pos.z) < 1;
  const hover = sec => ({ act: 'hover',
    start(c) { c.anchor = null; c.tries = 0; },
    check(c, dt) {
      const d = c.d;
      if (d.kicking || d.depth < 3 || grounded(d)) { if (c.kept > 3) c.tries++; c.anchor = null; c.kept = 0; return 0; }
      if (c.anchor === null) { c.anchor = d.depth; c.kept = 0; }
      if (Math.abs(d.depth - c.anchor) > 1) { if (c.kept > 3) c.tries++; c.anchor = d.depth; c.kept = 0; }
      c.kept += dt;
      return c.kept / sec;
    },
    live(c) {
      if (grounded(c.d)) return bi('离水底或岩壁太近，先游开一点', 'Too close to the bottom or wall. Swim clear first');
      const off = c.anchor === null ? 0 : c.anchor - c.d.depth;
      return bi(`已悬停 ${Math.floor(c.kept || 0)} / ${sec} 秒　偏离 ${off >= 0 ? '+' : '−'}${m1(Math.abs(off))}`,
        `Hovering ${Math.floor(c.kept || 0)} / ${sec} s　Drift ${off >= 0 ? '+' : '−'}${m1(Math.abs(off))}`);
    },
  });
  // 5 米停留 3 分钟。停得住就行，时钟快走，现实里约 6 秒。
  const STOP = 3, HASTE = 5;
  const safetyStop = { act: 'stop',
    start(c) { c.stop = 0; },
    check(c, dt) { if (deep(c.d, 3.8, 6.2)) c.stop += dt * TS / 60 * HASTE; return c.stop / STOP; },
    live: c => bi(`停留 ${clock(Math.min(STOP, c.stop))} / 3:00　当前 ${m1(c.d.depth)}`, `Stop ${clock(Math.min(STOP, c.stop))} / 3:00　Depth ${m1(c.d.depth)}`),
  };
  // 问当前余压。选项相差 40 bar，真实读数总在正确选项的 20 bar 以内，并且都落在 10 到满瓶之间。
  const gasQuestion = c => {
    const real = Math.round(c.d.tanks[0].bar / 10) * 10;
    const low = Math.max(0, 3 - Math.floor((START_BAR + 5 - real) / 40)), high = Math.min(3, Math.floor((real - 10) / 40));
    const k = low + Math.floor(Math.random() * (Math.max(low, high) - low + 1));
    return { q: bi('不看压力表，你现在大约还剩多少气？', 'Without looking at the gauge, about how much gas do you have?'),
      opts: [0, 1, 2, 3].map(i => Math.max(10, real + (i - k) * 40) + ' bar'), ok: k, real };
  };

  const jump = { on: 'shore', jump: true, check: () => game.state !== 'shore' };
  const dive = () => ({ ...jump, t: ['下水', 'Enter the water'], s: [`按 ${key.jump()} 跳水。`, `Press ${key.jump()} to jump in.`] });
  const examJump = max => ({ ...jump, t: ['考试开始', 'Exam begins'], s: [`考试中不再提示操作，深度上限 ${max} 米。准备好后按 ${key.jump()} 跳水。`, `No hints from here on. Depth limit ${max} m. Press ${key.jump()} when ready.`] });
  const read = (t, s, more) => ({ read: true, t, s, ...more });
  const ask = (q, opts, ok, why, more) => ({ t: ['考考你', 'Quick check'], ask: () => ({ q, opts, ok, why, once: !!more?.grade }), ...more });
  // 跟着教练走一段。path 返回路点，学员落后时教练会等，学员抢在前面也算数。
  const lead = c => ({ at: c.path[Math.min(c.leg, c.path.length - 1)], lead: true, pass: c.leg < c.path.length - 1 });
  const trail = c => { while (c.leg < c.path.length && SchoolCoach.pos.distanceTo(c.path[c.leg]) < 1.5 && (SchoolCoach.gap < 7 || SchoolCoach.passed)) c.leg++; return c.leg / c.path.length; };
  const follow = (path, more) => ({ act: 'follow', lead: true, coach: lead, check: trail,
    live: c => bi(`深度 ${m1(c.d.depth)}　余压 ${bar(c.d)} bar`, `Depth ${m1(c.d.depth)}　Gas ${bar(c.d)} bar`),
    ...more, start(c) { c.path = path(); c.leg = 0; more?.start?.(c); } });
  const nearest = path => path.reduce((b, p, i) => p.distanceTo(SchoolCoach.pos) < path[b].distanceTo(SchoolCoach.pos) ? i : b, 0);
  // 下水后赶去上课的地方：和 follow 一样，另外提醒可以冲刺
  const travel = (path, t, s, more) => follow(path, { t, s: hurry(s), ...more });
  const hurry = s => [`${s[0]}赶路时按住 ${key.sprint()} 冲刺。`, `${s[1]} Hold ${key.sprint()} to sprint.`];
  // 沿水道取一段路点。from、to 是 0–1 的比例。
  const way = (ids, from = 0, to = 1) => () => { const r = schoolRoute(...ids), n = r.length - 1; return r.slice(Math.round(n * from), Math.round(n * to) + 1).filter((_, i, a) => i % 2 === 0 || i === a.length - 1); };
  const toShaft = more => travel(() => [at(16, 1.9, 11), ...way([0, 8], .35, 1)()], ['跟教练到竖井口', 'Follow to the shaft'], ['竖井在天坑底下，直通百米深处。', 'The shaft lies below the cenote floor and drops a hundred metres.'], more);
  // 在天坑里跟教练下到 y 米
  const descend = (y, more) => ({ t: [`跟教练下到 ${y} 米`, `Follow down to ${y} m`], s: hurry([`看着教练往下游，也可以按住 ${key.down()} 下潜。`, `Look at your instructor and swim down, or hold ${key.down()}.`]), focus: 'computer',
    coach: () => ({ at: at(y > 12 ? 20 : 14.5, -.4, y) }), check: c => deep(c.d, y - 1, y + 2), live: depth, ...more });
  // 岸上装备台、水下背包里的一步
  const bench = (t, s, mark, check, more) => ({ on: 'shore', gear: true, act: 'gear', mark, t, s, check, ...more });
  const openBench = () => bi(`按 ${kbd('interact', '装备台', 'Gear')} 打开装备台。`, `Press ${kbd('interact', '装备台', 'Gear')} to open the gear station.`);
  const inPack = (t, s, mark, check, more) => ({ pack: true, act: 'pack', mark, t, s: [`按 ${key.pack()} 打开背包。${s[0]}`, `Open the pack with ${key.pack()}. ${s[1]}`], check, coach: () => ({ near: 2.7 }), ...more });
  // 回到开阔水域。grip 要求一路握着绳。
  const home = (t, s, more) => ({ act: 'home', t, s, coach: () => ({ near: 2.3 }), live: away,
    ...more, start(c) { c.from = Math.max(1, out(c.d.pos)); c.on = 0; more?.start?.(c); },
    check(c, dt) {
      if (c.d.onLine) { c.on += dt; c.loose = 0; }
      else if (more?.grip && (c.loose = (c.loose || 0) + dt) > 3.5 && out(c.d.pos) > 3) { c.loose = -6; UI.toast(bi('看不见的时候，手不能离开绳子', 'When you cannot see, never let go of the line'), 'warn', 2600); }
      const left = out(c.d.pos) - (School.run?.exam ? 0 : Math.max(8, c.from * .3));      // 上课时出洞走完七成就算会了，考试要真正回到阔水域
      return left <= 0 ? 1 : Math.min(.98, 1 - left / c.from);
    } });
  const go = (a, b, t, s, more) => ({ act: 'depth', lo: a, hi: b, hold: 1, t, s, live: depth, check: c => deep(c.d, a, b), ...more });
  // 惊慌：心跳和呼吸失控，视野收窄。停下来按住稳呼吸才能压下去。
  const panic = (t, s, more) => ({ act: 'calm', alarm: true, t, s, ...more,
    start(c) { c.event.start('panic', { level: more?.level }); more?.start?.(c); }, check: c => !c.event.get('panic'),
    live: c => bi(`心率 ${Math.round(c.d.heart)}　先别动，按住稳呼吸`, `Heart rate ${Math.round(c.d.heart)}　Stop and hold Calm`) });
  const shareGas = (t, s, more) => ({ act: 'share', alarm: true, t, s, coach: c => ({ near: c.sharing ? 1.5 : 4 }), check: c => c.sharing,
    live: () => SchoolCoach.hidden ? '' : bi('距离教练 ', 'Instructor ') + m1(SchoolCoach.gap), ...more, start(c) { c.shut(); more?.start?.(c); } });
  const swap = (gas, t, s, more) => ({ act: 'swap', gas, t, s, check: c => !c.d.ccrOn && c.d.gasDef.id === (typeof gas === 'function' ? gas() : gas), live: c => bi('正在呼吸 ', 'Breathing ') + c.d.gasDef.mix + '　' + m1(c.d.depth), ...more });
  const lamp = (t, s, more) => ({ act: 'lamp', alarm: true, t, s, check: c => c.d.activeLightKind !== 'off', ...more, start(c) { c.event.start('lamp'); more?.start?.(c); } });
  const grab = (t, s, more) => ({ act: 'grab', t, s, check: c => c.d.onLine, ...more });
  const laid = d => { const l = d.reel.line; return l ? l.pts.reduce((s, p, i) => i ? s + p.distanceTo(l.pts[i - 1]) : 0, 0) : 0; };
  // 减压停留的读数
  const stops = c => { const p = c.d.plan; return p.firstStop > 0 ? bi(`下一站 ${p.firstStop} m 停 ${Math.max(1, Math.ceil(p.firstTime))}′　当前 ${m1(c.d.depth)}`, `Next stop ${p.firstStop} m for ${Math.max(1, Math.ceil(p.firstTime))}′　Now ${m1(c.d.depth)}`)
    : bi(`减压已完成　当前 ${m1(c.d.depth)}`, `Deco complete　Now ${m1(c.d.depth)}`); };
  const leave = (more) => ({ exit: true, act: 'exit', t: ['出水', 'Leave the water'], coach: () => ({ at: at(14.5, .3, .2) }), check: () => false,
    s: [`浮到水面，按 ${key.exit()} 游向扶梯上岸。`, `Float to the surface and press ${key.exit()} to climb out.`], ...more });
  const up = (more) => ({ act: 'surface', t: ['回到水面', 'Return to the surface'], s: [`按住 ${key.up()} 慢慢上浮，边升边呼气。`, `Hold ${key.up()} and rise slowly, breathing out.`],
    coach: () => ({ at: at(14.5, .3, .5) }), check: c => c.d.depth < .9, live: rate, ...more });
  // 考试的最后一项：控制升速，做完停留，留足余气出水。deco 为真时改查减压。
  const examUp = (min, deco) => ({ t: ['上升出水', 'Ascend and exit'], act: deco ? 'deco' : 'examUp', grade: 'up', always: true, exit: true, coach: () => ({ near: 3 }),
    s: deco ? [`完成全部减压停留再出水，到站可按 ${key.deco()} 快进。余压不得低于 ${min} bar。`, `Complete every deco stop before surfacing. ${key.deco()} fast-forwards a stop. Surface with at least ${min} bar.`]
      : [`控制升速，在 5 米做 3 分钟安全停留，再出水。余压不得低于 ${min} bar。`, `Control your speed, make a 3-minute stop at 5 m, then surface with at least ${min} bar.`],
    start(c) { c.fast = 0; c.stop = 0; c.broke = 0; },
    check(c, dt) { if (c.d.ascRate > 12.5 && !decoFF.on) c.fast += dt; if (deep(c.d, 3.8, 6.2)) c.stop += dt * TS / 60 * HASTE; if (c.d.violation > .5) c.broke += dt; return false; },
    out(c) {
      const left = Math.round(Math.max(...c.d.tanks.filter(t => !t.loop || c.d.ccrOn).map(t => t.bar)));
      if (c.fast > 3) return c.fail('up', bi(`升速超标 ${c.fast.toFixed(0)} 秒`, `Too fast for ${c.fast.toFixed(0)} s`));
      if (deco && (c.d.ceil > .3 || c.broke > 3)) return c.fail('up', bi('没有做完减压停留', 'Missed decompression'));
      if (!deco && c.stop < STOP) return c.fail('up', bi(`安全停留只做了 ${clock(c.stop)}`, `Safety stop only ${clock(c.stop)}`));
      if (left < min) return c.fail('up', bi(`出水余压 ${left} bar，低于 ${min} bar`, `Surfaced with ${left} bar, below ${min}`));
      c.pass('up', deco ? bi(`减压全部完成，余压 ${left} bar`, `Deco complete, ${left} bar left`) : bi(`停留 ${clock(c.stop)}，出水余压 ${left} bar`, `Stop ${clock(c.stop)}, surfaced with ${left} bar`));
    } });
  const need = (steps, list) => steps.filter(s => s.always || !(s.grade || s.only) || list.includes(s.grade || s.only));
  return { kbd, key, at, node, deep, m1, clock, bar, out, depth, rate, away, hover, STOP, HASTE, safetyStop, gasQuestion, jump, dive, examJump, read, ask, lead, trail, nearest, follow, travel, way, toShaft, descend, bench, openBench, inPack, home, go, panic,
    shareGas, swap, lamp, grab, laid, stops, leave, up, examUp, need };
})();
