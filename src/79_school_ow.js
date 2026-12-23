// 开放水域潜水员：四节课、一场实操考试、一份笔试。每节课里都藏着一次突发状况。
SCHOOL_COURSES.ow = (() => {
  const { kbd, key, at, deep, m1, bar, hover, STOP, HASTE, jump, rate, depth, shareGas, pool, inPack, leave, up, clock, safetyStop, gasQuestion } = SchoolKit;

  const lift = c => bi('浮力 ', 'Buoyancy ') + (c.d.lift >= 0 ? '+' : '−') + Math.abs(c.d.lift).toFixed(1) + ' L　' + m1(c.d.depth);
  const together = (lo, hi, t, s, more) => ({ t, act: 'shareUp', to: (lo + hi) / 2, s, hold: 1.2, coach: () => ({ near: 1.5 }), check: c => c.sharing && deep(c.d, lo, hi),
    live: c => rate(c) + bi('　间距 ', '　Gap ') + m1(SchoolCoach.gap), ...more });
  const lessons = [
    { id: '1', name: ['下水和面镜', 'First dive and mask'],
      goals: [['跳水、游动、下潜', 'Jump in, swim and descend'], ['面镜进水，自己排干净', 'Clear a flooded mask'], ['和潜伴走散了，怎么会合', 'Meet up again after losing your buddy']],
      steps: () => [
        { ...jump, t: bi('跳进水里', 'Jump in'), s: IS_TOUCH ? bi('左侧摇杆走动，右侧滑动转头。走进平台尽头的黄框，点「跳水」。', 'Left stick walks, swipe right to look. Step into the yellow box and tap Jump.')
          : bi(`${kbd('fwd')} 前进，移动鼠标转头。走进平台尽头的黄框，按 ${kbd('interact')} 跳水。`, `${kbd('fwd')} walks, the mouse looks around. Step into the yellow box and press ${kbd('interact')} to jump.`) },
        { t: bi('跟教练下到 6 米', 'Follow down to 6 m'), s: bi(`看着教练${IS_TOUCH ? '推摇杆' : '按住 ' + kbd('fwd')}，视线朝哪就往哪游。按住 ${key.down()} 下潜。一直保持呼吸，永远不要憋气。`, `Look at your instructor and ${IS_TOUCH ? 'push the stick' : 'hold ' + kbd('fwd')}. You swim where you look. Hold ${key.down()} to descend. Keep breathing and never hold your breath.`),
          focus: 'computer', coach: () => ({ at: at(13, -.4, 6) }), check: c => Math.min(1, c.d.depth / 5.5) * (SchoolCoach.gap < 5 ? 1 : .8), live: depth },
        { alarm: true, act: 'mask', t: bi('面镜进水了！', 'Your mask is flooding!'), s: bi(`别去扯它。抬头看向水面，按住 ${key.calm()}，用鼻子慢慢呼气，水会从下沿排出去。`, `Leave it on. Look up toward the surface, hold ${key.calm()} and breathe out through your nose. The water drains from the bottom edge.`),
          start: c => c.event.start('mask'), coach: () => ({ near: 2.6 }), check: c => !c.event.get('mask'), live: c => c.d.pitch > .2 ? c.d.calm ? bi('正在排水', 'Draining') : bi('现在稳住呼吸', 'Now hold Calm') : bi('头再抬高一点', 'Look up more') },
        { t: bi('跟教练游一段', 'Follow your instructor'), s: bi('跟在教练身后，别离底太近。脚蹼踢到水底会扬起泥沙。', 'Stay behind your instructor and off the bottom. Fins stir up silt.'), act: 'follow', lead: true,
          start(c) { c.path = [at(15.5, .5, 7), at(16, 1.25, 8)]; c.leg = 0; },
          coach: c => ({ at: c.path[Math.min(c.leg, 1)], lead: true }),
          check(c) { if (c.leg < 2 && SchoolCoach.pos.distanceTo(c.path[c.leg]) < 1.4 && SchoolCoach.gap < 6) c.leg++; return c.leg / 2; } },
        { alarm: true, act: 'wait', t: bi('教练不见了！', 'Your instructor is gone!'), s: bi('泥沙一扬起来，人就看不见了。别乱游，停在原地转一圈，找找他的气泡。', 'The silt rose and your instructor vanished. Do not swim off. Stay put and turn around, looking for bubbles.'),
          start(c) { c.event.start('silt', { sec: 6 }); c.event.start('alone'); c.turned = 0; c.last = c.d.yaw; },
          check(c, dt) { c.turned += Math.min(.2, Math.abs(Math.atan2(Math.sin(c.d.yaw - c.last), Math.cos(c.d.yaw - c.last)))); c.last = c.d.yaw; return Math.min(c.t / 5, .3 + c.turned / 4); } },
        { ...up({ coach: null }), t: bi('走散就去水面会合', 'Meet at the surface'), s: bi(`找不到人，就慢慢上升，到水面会合。按住 ${key.up()}，边升边呼气，不要冲刺。`, `If you cannot find each other, rise slowly and meet at the surface. Hold ${key.up()}, breathe out, do not sprint.`), end: c => { c.event.stop('alone'); SchoolCoach.place(at(14, .3, .1)); } },
        leave(),
      ] },
    { id: '2', name: ['气瓶和仪表', 'Tanks and gauges'], kit: { stage: 1 }, from: pool(16, -.4, 9), allow: ['pack', 'swap', 'quick'],
      goals: [['看懂潜水电脑和压力表', 'Read your computer and gauge'], ['在背包里换气瓶，再用快捷键换回来', 'Switch tanks in the pack, then by key'], ['主气瓶爆管，靠另一瓶活下来', 'Survive a burst main tank on the spare']],
      steps: () => [
        { t: bi('下到 14 米，看电脑', 'Go to 14 m and read the computer'), focus: 'computer', s: bi('大数字是深度。「免减压时间」是还能停留的分钟数，越深减得越快，归零就不能直接出水。', 'The big number is depth. No-deco time is how many minutes you can stay. It drops faster with depth, and at zero you can no longer go straight up.'), hold: 1.5,
          coach: () => ({ at: at(20.5, -.4, 13.8) }), check: c => deep(c.d, 13, 15.8), live: depth },
        { focus: 'pressure', t: bi('读压力表', 'Read the gauge'), ask: c => ({ ...gasQuestion(c), q: bi('看压力表。满瓶是 230 bar，现在大约还剩多少？', 'Look at the gauge. Full is 230 bar. About how much is left?'),
          why: bi('大号数字就是余压。掉到 50 bar 之前，必须已经回到水面。', 'The big number is your remaining pressure. Be at the surface before it reaches 50 bar.') }) },
        inPack(bi('从侧挂瓶吸气', 'Breathe from the side tank'), ['点一下挂在身侧的空气瓶，就换成吸它的气。', 'Click the air tank clipped to your side to breathe from it.'], '#packOverlay .bay[data-side]', c => c.d.active > 0),
        { act: 'swapBack', t: bi('用按键换回来', 'Switch back by key'), s: bi(`背包不用每次都开。按 ${key.swap()} 就能在气瓶之间轮换，换回主背瓶。`, `You need not open the pack every time. Press ${key.swap()} to cycle tanks and go back to your main one.`), check: c => c.d.active === 0, live: c => bi('正在吸 ', 'Breathing ') + Math.round(c.d.bar) + ' bar' },
        { t: bi('抬腕看表', 'Check your wrist'), s: bi(`按住 ${kbd('mouse', '看表', 'Watch')} 抬起左腕。完全拟真难度没有屏幕仪表，只能这样看。`, `Hold ${kbd('mouse', '看表', 'Watch')} to raise your wrist. On Realistic difficulty this is your only display.`), hold: .7, check: () => Wrist.raised },
        { alarm: true, focus: 'pressure', act: 'swapTo', t: bi('主气瓶爆管了！', 'Your main tank burst!'), s: bi(`气正从背后狂泄，几秒就会见底。按 ${key.swap()} 换到侧挂瓶。`, `Gas is pouring out behind you and will be gone in seconds. Press ${key.swap()} for the side tank.`),
          start(c) { c.d.tanks[0].bar = Math.min(c.d.tanks[0].bar, 75); c.event.start('leak', { rate: 8, floor: 0, tank: c.d.tanks[0] }); }, check: c => c.d.active > 0 && c.d.bar > 50, live: c => bi(`主瓶 ${bar(c.d)} bar`, `Main ${bar(c.d)} bar`) },
        { ...up(), t: bi('带着剩下的气回去', 'Take what is left and go'), s: bi(`丢了一瓶气，这一潜就结束了。按住 ${key.up()} 上升到 5 米，升速别超过 12 米/分。`, `One tank gone ends the dive. Hold ${key.up()} and rise to 5 m, slower than 12 m/min.`), act: 'shareUp', check: c => c.d.depth < 6 },
      ] },
    { id: '3', name: ['中性浮力', 'Neutral buoyancy'], from: pool(14.5, -.4, 10),
      goals: [['充气、放气，找到不沉不浮的状态', 'Inflate and vent until neutral'], ['不踢水悬停', 'Hover without kicking'], ['充气阀卡死，阻止失控上升', 'Stop a runaway ascent from a stuck inflator']],
      steps: () => [
        { t: bi('充气到不沉不浮', 'Inflate until you float level'), s: bi(`水压压扁了浮力背心，你在往下沉。短促地按 ${key.inf()} 充气，过头了按 ${key.def()} 放气，让浮力接近 0。`, `Pressure has squeezed your BCD and you are sinking. Tap ${key.inf()} to add air, ${key.def()} to release it, until buoyancy is near 0.`), hold: 1,
          start: c => { c.d.bcd = Math.max(0, c.d.bcd - 6); }, check: c => Math.abs(c.d.lift) < .45 && !c.d.kicking && c.d.depth > 4, live: lift },
        { ...hover(10), t: bi('悬停 10 秒', 'Hover for 10 s'), s: bi('手脚都别动，深度变化不超过 1 米。漂走了就点一下充气或放气。考试要做 20 秒。', 'Keep still, within 1 m. Tap inflate or deflate if you drift. The exam asks for 20 seconds.') },
        { t: bi('升到 6 米，再配平一次', 'Rise to 6 m and trim again'), s: bi(`越往上，背心里的气越膨胀，人会越升越快。边升边按 ${key.def()} 放气。`, `The BCD expands as you rise and speeds you up. Vent with ${key.def()} on the way.`), hold: 1,
          coach: () => ({ at: at(14, -.4, 5.8) }), check: c => deep(c.d, 5, 7) && Math.abs(c.d.lift) < .45 && !c.d.kicking, live: lift },
        { alarm: true, act: 'inflator', t: bi('充气阀卡住了！', 'Your inflator is stuck!'), s: bi(`气一直往背心里灌，你正被拽向水面。按 ${kbd('interact', '拔管', 'Unplug')} 拔掉充气管，再按住 ${key.def()} 放气。`, `Gas keeps pouring into your BCD and drags you up. Press ${kbd('interact', '拔管', 'Unplug')} to disconnect the hose, then hold ${key.def()} to vent.`),
          start: c => c.event.start('inflator', { rate: 3.6 }), hold: 1.2, check: c => !c.event.get('inflator') && c.d.lift < .6 && Math.abs(c.d.ascRate) < 5, live: rate },
      ] },
    { id: '4', name: ['没气了怎么办', 'Out of gas'], from: pool(20, -.4, 14),
      goals: [['从潜伴那里接过备用二级头', 'Take your buddy\'s spare regulator'], ['共用一瓶气，控制住上升速度', 'Share gas and control your ascent'], ['在 5 米做安全停留', 'Make a safety stop at 5 m']],
      steps: () => [
        shareGas(bi('吸不到气了！', 'No gas!'), bi(`别往水面冲。你能憋 30 秒：游向教练，靠近后按 ${key.take()} 接过他的备用二级头。`, `Do not bolt for the surface. You have 30 seconds. Swim to your instructor and press ${key.take()} to take the spare regulator.`), { start: () => SchoolCoach.place(at(14, -.4, 13)) }),
        together(8, 11, bi('一起升到 10 米', 'Ascend together to 10 m'), bi('软管只有两米长，保持在一臂之内。升速超过 12 米/分电脑会报警，听到就松手。', 'The hose is only two metres long, so stay within arm\'s reach. Above 12 m/min the computer beeps. Let go when it does.')),
        shareGas(bi('又断了，这次看不见人', 'Gone again, and you cannot see'), bi('刚换回自己的气瓶，气又断了，泥沙也起来了。先找到教练的灯！', 'You were just back on your own tank when it failed again, and silt is rising. Find your instructor\'s light!'), { start: c => { c.event.start('silt', { sec: 6 }); }, coach: c => ({ near: c.sharing ? 1.5 : 5 }) }),
        together(4, 6, bi('升到 5 米', 'Up to 5 m'), bi('越慌越要慢。贴紧教练，一起停在 5 米。', 'The more frightened you are, the slower you go. Stay close and stop together at 5 m.')),
        { ...safetyStop, coach: () => ({ near: 1.4 }), t: bi('安全停留 3 分钟', '3-minute safety stop'), s: bi('让氮气多排掉一些，每次潜水都要做。这里时钟走得快，十来秒就好。', 'Let more nitrogen out. Do this on every dive. The clock runs fast here, so it takes about ten seconds.') },
        up({ coach: () => ({ near: 1.4 }), t: bi('回到水面', 'To the surface'), s: bi('最后 5 米压力变化最大，要升得最慢。', 'Pressure changes most in the last 5 m, so go slowest here.'), end: c => c.reopen() }),
      ] },
  ];

  // ---------- 实操考试 ----------
  const items = {
    check: ['潜前检查', 'Pre-dive check'],
    down: ['下潜与限深', 'Descent and depth limit'],
    trim: ['悬停 20 秒', '20-second hover'],
    gas: ['余气意识', 'Gas awareness'],
    air: ['供气中断', 'Out-of-gas response'],
    up: ['上升与安全停留', 'Ascent and safety stop'],
  };
  const exam = need => [
    { on: 'shore', grade: 'check', t: bi('潜前检查', 'Pre-dive check'), ask: () => ({ once: true,
      q: bi('你已经查过浮力背心、配重、卸扣，也看了面镜和脚蹼。跳水前还漏了哪一项？', 'You checked the BCD, weights, releases, mask and fins. What did you miss?'),
      opts: [bi('打开气瓶阀，试吸几口并看余压', 'Open the valve, take test breaths and read the gauge'), bi('打开主灯', 'Switch on the light'), bi('把背心的气全部放掉再跳', 'Empty the BCD before jumping'), bi('屏住一口气', 'Take and hold a deep breath')], ok: 0,
      why: bi('下水前必须确认气瓶开着、气味正常、余压足够。', 'Always confirm the valve is open, the gas tastes normal and the pressure is enough.') }) },
    { ...jump, t: bi('考试开始', 'Exam begins'), s: bi(`考试中不再提示操作。上限 18 米，不得进入洞口。准备好后按 ${kbd('interact', '跳水', 'Jump')} 跳水。`, `No hints from here on. Limit 18 m. Stay out of the cave. Press ${kbd('interact', '跳水', 'Jump')} when ready.`) },
    { grade: 'down', always: true, t: bi('下潜', 'Descend'), s: bi('下到 14 米以下，全程不超过 18 米。', 'Go below 14 m and never past 18 m.'), hold: 2, limit: 150,
      coach: () => ({ near: 3.4 }), check: c => deep(c.d, 14, 18), fail: bi('没有在规定时间内到达 14 米', 'Did not reach 14 m in time'), note: c => bi('最大深度 ', 'Max depth ') + m1(c.d.maxDepth) },
    { ...hover(20), grade: 'trim', t: bi('中性浮力悬停', 'Neutral hover'), s: bi('停在当前深度附近，不踢水悬停 20 秒，深度变化不超过 1 米。限时 2 分钟。', 'Hover near this depth for 20 seconds without kicking, within 1 m. You have 2 minutes.'), limit: 120,
      coach: () => ({ near: 3.4 }), fail: bi('没有完成连续 20 秒的悬停', 'No continuous 20-second hover'), note: c => c.tries ? bi(`第 ${c.tries + 1} 次完成`, `Done on try ${c.tries + 1}`) : bi('一次完成', 'First try') },
    { grade: 'gas', blind: true, t: bi('余气抽查', 'Gas check'), coach: () => ({ near: 3.4 }), ask: c => ({ ...gasQuestion(c), once: true, why: bi('误差要在 20 bar 以内。平时就要定时看表，心里有数。', 'You must be within 20 bar. Check your gauge regularly so you always know.') }) },
    { t: bi('跟着考官游', 'Follow the examiner'), s: bi('跟在考官身后，保持正常的潜伴距离。', 'Follow the examiner at a normal buddy distance.'), only: 'air',
      start(c) { c.path = [at(17, .5, 12), at(17, 1.2, 12), at(17, .3, 12)]; c.leg = 0; c.wait = 5 + Math.random() * 6; },
      coach: c => ({ at: c.path[c.leg % 3], lead: true }),
      check(c) { if (SchoolCoach.pos.distanceTo(c.path[c.leg % 3]) < 1.2) c.leg++; return c.t > c.wait; } },
    { grade: 'air', t: bi('供气中断', 'Gas failure'), s: bi('处理它。', 'Deal with it.'), start: c => c.shut(), limit: 26, coach: c => ({ near: c.sharing ? 1.5 : 3.6 }),
      check(c, dt) { if (c.sharing) { c.took ??= c.t; c.kept = (c.kept || 0) + dt; } else c.kept = 0; return (c.kept || 0) / 10; },
      late: c => !c.sharing && !c.took, end: c => c.reopen(),
      fail: bi('没有及时接到备用二级头，由考官递给你', 'Did not reach the spare regulator in time'), note: c => bi(`${Math.round(c.took)} 秒接上气`, `On gas in ${Math.round(c.took)} s`) },
    { t: bi('上升出水', 'Ascend and exit'), s: bi('控制升速，在 5 米做 3 分钟安全停留，再回到水面出水。余压不得低于 50 bar。', 'Control your speed, make a 3-minute stop at 5 m, then surface and exit with at least 50 bar.'), grade: 'up', act: 'examUp', always: true, exit: true,
      start(c) { c.fast = 0; c.stop = 0; }, coach: () => ({ near: 3 }),
      check(c, dt) { if (c.d.ascRate > 12.5) c.fast += dt; if (deep(c.d, 3.8, 6.2)) c.stop += dt * TS / 60 * HASTE; return false; },
      out(c) {
        const bar = Math.round(c.d.tanks[0].bar);
        if (c.fast > 2.5) return c.fail('up', bi(`升速超标 ${c.fast.toFixed(0)} 秒`, `Too fast for ${c.fast.toFixed(0)} s`));
        if (c.stop < STOP) return c.fail('up', bi(`安全停留只做了 ${clock(c.stop)}`, `Safety stop only ${clock(c.stop)}`));
        if (bar < 50) return c.fail('up', bi(`出水余压 ${bar} bar，低于 50 bar`, `Surfaced with ${bar} bar, below 50`));
        c.pass('up', bi(`停留 ${clock(c.stop)}，出水余压 ${bar} bar`, `Stop ${clock(c.stop)}, surfaced with ${bar} bar`));
      } },
  ].filter(s => s.always || !(s.grade || s.only) || need.includes(s.grade || s.only));

  // ---------- 笔试：每次从题库抽 5 题 ----------
  const quiz = [
    { q: ['上升时，最重要的呼吸原则是什么？', 'What matters most about breathing on ascent?'], ok: 0,
      a: [['保持正常呼吸，绝不憋气', 'Breathe normally and never hold your breath'], ['深吸一口气憋住，省气', 'Hold a deep breath to save gas'], ['尽量少呼吸', 'Breathe as little as possible'], ['快速大口喘气', 'Breathe fast and hard']],
      why: ['上升时水压变小，肺里的空气会膨胀。憋气可能造成肺部过度膨胀损伤，这是最严重的潜水事故之一。', 'Air in your lungs expands as pressure drops. Holding your breath can cause a lung over-expansion injury, one of the most serious diving accidents.'] },
    { q: ['10 米深处的压力大约是水面的几倍？', 'How does pressure at 10 m compare with the surface?'], ok: 1,
      a: [['一样', 'The same'], ['2 倍', 'Twice'], ['5 倍', 'Five times'], ['10 倍', 'Ten times']],
      why: ['每下降 10 米，压力约增加 1 个大气压。在 10 米，每口气用掉的气量也约是水面的 2 倍。', 'Each 10 m adds about one atmosphere. At 10 m every breath uses about twice as much gas as at the surface.'] },
    { q: ['你在 15 米，发现压力表指着 50 bar。首先该做什么？', 'You are at 15 m and your gauge reads 50 bar. What first?'], ok: 2,
      a: [['再逛 5 分钟', 'Explore for 5 more minutes'], ['用最快速度冲上水面', 'Rush to the surface'], ['告诉潜伴，立刻开始有控制地上升', 'Tell your buddy and start a controlled ascent'], ['关掉气瓶阀省气', 'Shut the valve to save gas']],
      why: ['50 bar 是出水时应当留下的余量。这时还在 15 米已经偏晚，要马上结束潜水，但仍要控制升速。', '50 bar is what you should surface with. End the dive now, but still control your speed.'] },
    { q: ['你忽然吸不到气，潜伴就在 2 米外。', 'You suddenly get no gas. Your buddy is 2 m away.'], ok: 0,
      a: [['打手势，接过潜伴的备用二级头，一起上升', 'Signal, take the spare regulator and ascend together'], ['独自冲上水面', 'Bolt to the surface alone'], ['原地等气恢复', 'Wait for the gas to return'], ['扯下潜伴嘴里的二级头', 'Grab the regulator from your buddy\'s mouth']],
      why: ['潜伴的备用二级头就是为这一刻准备的。共用气源后两人一起上升，结束潜水。', 'The spare regulator is there for exactly this. Share gas, ascend together and end the dive.'] },
    { q: ['上升时电脑开始报警，升速显示 15 米/分。', 'Your computer beeps on ascent: 15 m/min.'], ok: 3,
      a: [['快到水面了，不用管', 'Ignore it, the surface is close'], ['给背心充气', 'Inflate the BCD'], ['憋住气', 'Hold your breath'], ['停下来，放掉背心里膨胀的气，等报警消失', 'Stop, release expanding BCD air and wait for silence']],
      why: ['升得太快会增加减压病风险。背心里的空气一路膨胀，要边升边放气。', 'Fast ascents raise the risk of decompression sickness. BCD air expands on the way up, so vent as you go.'] },
    { q: ['标准的安全停留怎么做？', 'What is a standard safety stop?'], ok: 1,
      a: [['在 15 米停 1 分钟', '1 minute at 15 m'], ['在 5 米停 3 分钟', '3 minutes at 5 m'], ['在水面漂 3 分钟', '3 minutes on the surface'], ['在 1 米停 10 秒', '10 seconds at 1 m']],
      why: ['5 米停 3 分钟能让身体多排出一些氮气，也让你在最后一段上升前稳住速度。', 'Three minutes at 5 m lets more nitrogen leave and steadies you before the final ascent.'] },
    { q: ['下潜时发现越沉越快，该怎么办？', 'You are sinking faster and faster. What do you do?'], ok: 2,
      a: [['用力向上踢', 'Kick hard upward'], ['放掉背心里的气', 'Vent the BCD'], ['短促地给背心充气，恢复中性浮力', 'Add short bursts of air until neutral'], ['抱住一块石头', 'Hold on to a rock']],
      why: ['越深，背心里的空气被压得越小，浮力越差。少量多次充气，每次停一下看效果。', 'Depth compresses BCD air and reduces lift. Add a little at a time and wait to see the effect.'] },
    { q: ['下潜到 3 米，耳朵开始疼。', 'At 3 m your ears start to hurt.'], ok: 0,
      a: [['停止下潜，上升一点，重新平衡耳压', 'Stop, go up a little and equalize again'], ['忍着，继续下就好了', 'Push on, it will pass'], ['用力猛鼓气，直到不疼', 'Blow as hard as you can'], ['加速下潜', 'Descend faster']],
      why: ['疼痛说明耳压没有平衡。硬撑或猛鼓气都可能伤到耳朵，平衡不了就结束这一潜。', 'Pain means unequal pressure. Forcing it can injure your ear. If you cannot equalize, end the dive.'] },
    { q: ['你有开放水域证书，看到洞口立着「停！前方是洞穴」。', 'You hold an Open Water card and see a STOP sign at a cave.'], ok: 3,
      a: [['只进去看一眼', 'Take a quick look inside'], ['有手电就能进', 'Enter if you have a light'], ['跟着别人进', 'Follow someone in'], ['不进去。洞里不能直接上升到水面，需要专门训练', 'Stay out. You cannot surface directly in a cave without special training']],
      why: ['洞穴里出了问题没法直接往上走。没有受过洞潜训练的潜水员，经验再多也不该进去。', 'In a cave you cannot simply go up. Divers without cave training should never enter, however experienced.'] },
    { q: ['水下和潜伴走散了。', 'You lose your buddy underwater.'], ok: 1,
      a: [['继续按计划潜水', 'Carry on with the dive'], ['原地找不超过 1 分钟，找不到就慢慢上升，在水面会合', 'Search for no more than a minute, then ascend and meet at the surface'], ['在水底等到气用完', 'Wait on the bottom until your gas runs low'], ['越游越远去找', 'Swim further and further away']],
      why: ['双方都遵守同一条规矩，就一定能在水面碰头。这条规矩只适用于开放水域，洞穴里有另外的做法。', 'If both follow the same rule you will meet at the surface. This is for open water only. Caves have their own procedure.'] },
    { q: ['只做了一次免减压潜水，至少隔多久才能坐飞机？', 'After a single no-deco dive, how long before flying?'], ok: 2,
      a: [['随时可以', 'Any time'], ['2 小时', '2 hours'], ['12 小时', '12 hours'], ['多喝水就行', 'Just drink water']],
      why: ['机舱气压比地面低，体内残留的氮气可能形成气泡。单次免减压潜水后至少等 12 小时，多次潜水要更久。', 'Cabin pressure is lower than at ground level and leftover nitrogen can bubble. Wait at least 12 hours, longer after repeated dives.'] },
    { q: ['「免减压时间」剩 3 分钟，说明什么？', 'Your no-deco time shows 3 minutes. What does it mean?'], ok: 0,
      a: [['再过 3 分钟，就不能直接出水了', 'In 3 minutes you can no longer surface directly'], ['气只够用 3 分钟', 'You have 3 minutes of gas'], ['要在这里停 3 分钟', 'You must stop here for 3 minutes'], ['这一潜已经 3 分钟了', 'You have been diving for 3 minutes']],
      why: ['它是在当前深度还能停留的时间。上升到浅处，数字会变大。', 'It is how long you can stay at this depth. It grows when you move shallower.'] },
  ];
  return { lessons, items, exam, quiz, questions: 5, need: 4, limit: 18,
    about: ['从第一次下水学起：面镜、气瓶、仪表、浮力，还有吸不到气的那一刻该怎么办。', 'Start from your very first dive: mask, tanks, gauges, buoyancy, and what to do when the gas stops.'] };
})();
