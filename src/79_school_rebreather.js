// 循环呼吸器：从装机、面罩切换、设定点，到冲洗、外接供气和故障撤离；最后带着它去一百米。
(() => {
  const { key, deep, m1, depth, ask, bench, dive, examJump, toShaft, descend, inPack, way, follow, travel, home, go, panic, lamp, stops, rate, examUp, need } = SchoolKit;
  const near = n => () => ({ near: n }), loop = () => game.diver.loop;
  const po2 = c => c.d.ccrOn ? bi('回路氧分压 ', 'Loop PO₂ ') + c.d.gaugePo2.toFixed(2) : bi('开放式　', 'Open circuit　') + c.d.gasDef.mix + ' ' + Math.round(c.d.bar) + ' bar';
  // 撤离：离开回路，改吸应急瓶。开放式的气还得适合这个深度。
  const off = c => !c.d.ccrOn && !c.d.outOfGas && c.d.bar > 5 && c.d.gasDef.min <= c.d.depth + 1 && c.d.gasDef.max >= c.d.depth - 3;
  const bail = (t, s, start, more) => ({ act: 'bail', alarm: true, t, s, hold: 1.5, coach: near(2.6), check: off, live: po2, ...more, start });
  const X = () => key.swap();
  const rise = (y, t, s, more) => ({ act: 'surface', t, s, coach: near(2.4), check: c => c.d.depth < y, live: rate, ...more });
  const setSP = v => { const n = v.toFixed(2); return inPack([`把目标氧分压调到 ${n}`, `Set the target to ${n}`], ['在「目标 SP」里点 <b>' + n + '</b>。浅水用 0.70，到了深处调到 1.20，吸进的氮更少，免减压时间更长。', 'Under the target SP, tap <b>' + n + '</b>. Use 0.70 in the shallows and 1.20 at depth: you take in less nitrogen and get more time.'], `[data-sp="${v}"]`, () => loop().sp === v, { act: 'setSP', sp: v, live: po2 }); };
  // 机内某一路快见底，改接侧挂瓶
  const plug = (port, t, s, more) => inPack(t, s, `[data-feed="${port}"]:not([value="0"])`, () => !!loop()[port], { act: 'plug', port, live: () => bi('机内余压 ', 'Onboard ') + Math.round(port === 'offO2' ? loop().bar : loop().dilBar) + ' bar', ...more });
  const KEYS = ['line', 'swap', 'quick', 'pack', 'deco', 'battery', 'glow'];
  const cells = l => l.readings.slice(0, 2).map(v => v.toFixed(2)).concat((l.readings[0] + .32).toFixed(2));
  const wait = (min, t, s, more) => ({ act: 'wait', t, s, hold: 2, coach: near(2.6), check: () => true, end: c => c.skip(min), live: c => bi(`停留中，时间快进 ${min} 分钟　`, `Skipping ${min} minutes　`) + m1(c.d.depth), ...more });
  const decoUp = (t, s, more) => ({ act: 'deco', t, s, coach: near(2.6), live: stops, check: c => c.d.plan.firstStop === 0 && !c.d.plan.pending && !c.d.plan.invalid && c.d.ceil <= 0 && c.d.depth < 6.6, ...more });

  // =============== CCR 潜水员 ===============
  const FULL = { ccr: 1, setpoint: .7, stage: 2, stageO2: 1, glow: 1 };
  const ready = () => { const l = game.loadout; return l.ccr > 0 && l.setpoint === .7 && l.stage > 0 && l.stageO2 > 0; };
  SCHOOL_COURSES.ccr = { overhead: true, limit: 32, questions: 5, need: 4, kit: FULL, allow: KEYS,
    about: ['循环呼吸器把你呼出的气洗干净，补上氧，再还给你。没有气泡，能待几个小时，也会悄无声息地出错。', 'A rebreather scrubs what you exhale, tops up the oxygen and hands it back. No bubbles, hours of gas, and failures that make no sound.'],
    lessons: [
      { id: '1', name: ['没有气泡', 'No bubbles'], kit: {}, goals: [['装上 CCR、设好氧分压、配齐应急瓶', 'Fit the CCR, set the oxygen and add bailout'], ['用面罩在循环和开放式之间切换', 'Switch between loop and open circuit at the mask'], ['吸收剂耗尽，立刻离开回路', 'Leave the loop when the scrubber dies']],
        steps: () => [
          bench(['背上 CCR 主机', 'Put on the CCR'], ['在补给列表里给「CCR 主机」点 <b>＋</b>。它会取代背上的双瓶。', 'Tap <b>＋</b> on the CCR in the supply list. It replaces the twin tanks on your back.'], '[data-k="ccr"][data-d="1"]', () => game.loadout.ccr > 0),
          bench(['设好目标氧分压', 'Set the target oxygen'], ['机器会自动补氧，把回路里的氧分压保持在这个数。把 SP 选成 <b>0.70</b>，适合从浅水出发。', 'The machine adds oxygen to hold this value in the loop. Set SP to <b>0.70</b>, right for starting shallow.'], '[data-loop="setpoint"]', () => game.loadout.setpoint === .7, { act: 'setpoint' }),
          bench(['配应急瓶', 'Add bailout gas'], ['CCR 坏了，你就只剩应急瓶。点「配齐应急气」，永远不要不带它下水。', 'If the CCR fails, bailout gas is all you have. Tap the bailout button, and never dive without it.'], '[data-bail]', () => game.loadout.stage > 0),
          dive(),
          { t: ['听，没有气泡', 'Listen: no bubbles'], s: ['呼出的气留在回路里。体积不变，所以吸气和呼气不再让你上下浮动。跟教练到 14 米。', 'Your breath stays in the loop, so breathing no longer moves you up and down. Follow your instructor to 14 m.'], hold: 1, coach: () => ({ at: SchoolKit.at(20.5, -.4, 13.8) }), check: c => deep(c.d, 13, 16), live: po2 },
          inPack(['用面罩切到开放式', 'Switch the mask to open circuit'], ['点身上的「呼吸系统」，也就是你的面罩。它是总开关：一边是循环回路，一边是应急瓶。', 'Click the mask on your body. It is the main switch: loop on one side, bailout tank on the other.'], '#btnToggleCCR', c => !c.d.ccrOn, { act: 'mask2', live: po2 }),
          inPack(['再切回循环', 'Back to the loop'], ['再点一次面罩，回到循环呼吸。每次切换都要看一眼读数。', 'Click the mask again to return to the loop. Glance at the readout every time you switch.'], '#btnToggleCCR', c => c.d.ccrOn, { act: 'mask2', live: po2 }),
          setSP(1.2),
          bail(['吸收剂耗尽了！', 'The scrubber is spent!'], [`二氧化碳正在回路里堆积，头痛、气喘会来得很快。按 ${X()} 离开回路，改吸应急瓶。`, `CO₂ is building up in the loop. Headache and panting come fast. Press ${X()} to leave the loop for your bailout tank.`], () => { loop().scrub = 0; }),
          rise(6.5, ['带着应急气上升', 'Ascend on bailout'], ['气泡又回来了，气也重新掉得很快。离开回路，潜水就结束了。', 'The bubbles are back and gas drops fast again. Once you leave the loop, the dive is over.'], { act: 'shareUp' }),
        ] },
      { id: '2', name: ['相信哪个数字', 'Which number to trust'], kit: { ccr: 1, setpoint: .7, stage: 1 }, goals: [['看出哪个氧探头坏了', 'Spot the faulty oxygen cell'], ['用稀释气冲洗回路', 'Flush the loop with diluent'], ['供氧阀卡开，几秒内撤离', 'Bail out within seconds when oxygen runs away']],
        steps: () => [dive(), descend(14, { live: po2 }),
          { t: ['三个探头打架了', 'The cells disagree'], act: 'ask', start: () => { loop().sensor = true; loop().sensorFaults[2] = 'bias'; },
            ask: () => { const v = cells(loop()); return { q: [`探头读数：${v.join(' / ')}。真实的氧分压最可能是多少？`, `Cell readings: ${v.join(' / ')}. What is the real oxygen pressure most likely to be?`], opts: [[`约 ${v[0]}`, `About ${v[0]}`], [`约 ${v[2]}`, `About ${v[2]}`], ['三个数的总和', 'The sum of all three'], ['都不可信，直接浮上去', 'None. Shoot to the surface']], ok: 0,
              why: ['两个探头一致，另一个偏高。机器和你都该听多数的，然后冲洗一次来验证。', 'Two agree and one reads high. You and the machine both go with the majority, then verify with a flush.'] }; } },
          { ...inPack(['冲洗一次来验证', 'Flush to verify'], ['点「冲洗」。空气稀释气的含氧是已知的，灌满回路后，哪个探头跟着变，哪个就是好的。', 'Tap the flush button. The oxygen in air diluent is known, so a healthy cell follows it when the loop fills.'], '#loopFlush', c => loop().flushes > c.n, { act: 'flush', live: po2 }), start: c => { c.n = loop().flushes; } },
          setSP(1.2),
          bail(['氧分压在狂飙！', 'Oxygen is running away!'], [`供氧阀卡开了，纯氧正不停灌进来。冲洗追不上它。立刻按 ${X()}，离开回路！`, `The oxygen valve is stuck open and pure oxygen pours in. Flushing cannot keep up. Press ${X()} and get off the loop now!`], () => { loop().solenoidFault = 'open'; }, { teach: true }),
          rise(6.5, ['控制住上升', 'Control your ascent'], [`回路还在自己膨胀，会把你往上拽。边升边按 ${key.def()} 放气。`, `The loop keeps swelling and drags you up. Vent with ${key.def()} as you rise.`], { act: 'shareUp' }),
        ] },
      { id: '3', name: ['外接供气', 'Plugging in'], kit: { ccr: 1, setpoint: 1.2, stage: 1, stageO2: 1 }, goals: [['机内氧气见底，外接纯氧瓶', 'Plug in an oxygen tank'], ['稀释气见底，外接空气瓶', 'Plug in an air tank as diluent'], ['回路进水，丢下机器撤离', 'Abandon a flooded loop']],
        steps: () => [dive(), descend(14, { live: po2 }),
          plug('offO2', ['机内氧气快没了', 'Onboard oxygen is low'], ['在「供氧」一栏点外接的纯氧瓶。纯氧自己吸最深只能到 6 米，接进回路就能在深处用，因为机器会掺着给你。', 'In the oxygen row, tap the external oxygen tank. Breathed directly it is safe only to 6 m, but the loop dilutes it, so you can use it deep.'], { alarm: true, start: () => { loop().bar = 13; } }),
          plug('offDil', ['稀释气也快没了', 'Diluent is low too'], ['在「稀释」一栏点外接的空气瓶。下潜时回路会被压扁，全靠稀释气撑起来。', 'In the diluent row, tap the external air tank. Descending squeezes the loop, and diluent fills it back out.'], { alarm: true, start: () => { loop().dilBar = 12; } }),
          bail(['回路进水了！', 'The loop is flooding!'], [`水碰到吸收剂会变成灼人的碱液，这一口绝不能吸进去。按 ${X()} 撤离！`, `Water turns the scrubber into a caustic slurry. Do not take that breath. Press ${X()} to bail out!`], c => { loop().flood = true; c.event.start('silt', { sec: 6 }); }),
          panic(['机器死了，你还活着', 'The machine died. You did not'], [`应急瓶里还有气。按住 ${key.calm()}，先把呼吸压下来，不然它撑不了多久。`, `There is gas in your bailout. Hold ${key.calm()} and slow your breathing, or it will not last.`], { level: .85, teach: true }),
          rise(6.5, ['升到 6 米', 'Rise to 6 m'], ['升速别超过 12 米/分。', 'Slower than 12 m/min.'], { act: 'shareUp' }),
        ] },
      { id: '4', name: ['洞里的撤离', 'Bailout in the cave'], goals: [['洞深处回路失效', 'Lose the loop deep inside'], ['应急瓶也断气，换下一瓶', 'Lose the bailout tank too'], ['零能见度摸绳出洞', 'Follow the line out blind']], kit: { ccr: 1, setpoint: 1.2, stage: 2, glow: 1 },
        steps: () => [dive(),
          travel(way([0, 1, 2], .15, 1), ['沿主绳到风铃厅', 'Follow to the first room'], ['用循环几乎不耗气，人会不知不觉走得太远。能走多远，要按应急瓶算。', 'The loop uses almost no gas, so divers drift too far in. Plan distance by your bailout tanks instead.'], { live: po2 }),
          bail(['处理它', 'Deal with it'], [`回路里的二氧化碳在升高。按 ${X()} 离开回路。`, `CO₂ is climbing in the loop. Press ${X()} to get off it.`], c => { loop().scrub = 0; c.event.start('silt'); }),
          { act: 'lostGas', alarm: true, teach: true, t: ['应急瓶也断了！', 'The bailout tank died too!'], s: [`这就是要带两瓶的原因。再按 ${X()} 换下一瓶，手别离开主绳。`, `This is why you carry two. Press ${X()} again, and stay on the line.`],
            start: c => { const t = c.d.tanks[c.d.active]; if (!t.loop) { t.bar = 0; c.d.outOfGas = true; audio.clank(1); } }, hold: 1.5, coach: near(2.3), check: off, live: po2 },
          home(['摸着绳回家', 'Home by touch'], [`什么都看不见。按 ${key.line()} 抓住主绳，只剩这一瓶，别喘。`, `You can see nothing. Press ${key.line()} to take the line. This is your last tank, so breathe slowly.`], { alarm: true, teach: true, grip: true, end: c => c.event.stop('silt') }),
        ] },
    ],
    items: { setup: ['装机与应急气', 'Setup and bailout'], sp: ['调整设定点', 'Setpoint'], feed: ['外接供气', 'External supply'], bail: ['故障撤离', 'Bailout'], up: ['上升与余气', 'Ascent and reserve'] },
    examKit: list => list.includes('setup') ? {} : FULL,
    exam: list => need([
      bench(['装好你的 CCR', 'Set up your CCR'], ['CCR 主机，SP 0.70，至少一瓶空气应急瓶、一瓶纯氧。', 'A CCR at SP 0.70, at least one air bailout tank and one oxygen tank.'], '', ready, { act: 'setup', grade: 'setup', limit: 120, fail: ['没有按时装好', 'Not set up in time'], note: () => bi('主机、设定点、应急瓶齐全', 'Unit, setpoint and bailout complete') }),
      { ...examJump(32), start() { if (!ready()) { Object.assign(game.loadout, FULL); game.loadoutGrid = null; } } },
      descend(14, { live: po2, t: ['下到 14 米', 'Descend to 14 m'], s: ['跟考官下到 14 米。', 'Follow the examiner to 14 m.'] }),
      { ...inPack(['把 SP 调到 1.20', 'Set SP to 1.20'], ['', ''], '', () => loop().sp === 1.2, { act: 'setSP', sp: 1.2, live: po2 }), s: ['', ''], grade: 'sp', limit: 40, fail: ['没有按时调好设定点', 'Setpoint not changed in time'], note: () => 'SP 1.20' },
      { ...plug('offO2', ['氧气告急', 'Oxygen is low'], ['', '']), s: ['', ''], alarm: true, grade: 'feed', limit: 40, start: () => { loop().bar = 13; }, fail: ['没有及时接上纯氧瓶', 'Oxygen not plugged in time'], note: () => bi('已外接纯氧', 'Oxygen plugged in') },
      bail(['处理它', 'Deal with it'], ['', ''], c => { loop().flood = true; c.event.start('silt', { sec: 6 }); }, { grade: 'bail', limit: 12, hold: 1, fail: ['没有及时离开回路', 'Too slow to leave the loop'], note: c => bi(`${Math.round(c.t)} 秒撤离`, `Off the loop in ${Math.round(c.t)} s`) }),
      examUp(50),
    ], list),
    quiz: [
      { q: ['CCR 为什么能待那么久？', 'Why does a CCR last so long?'], ok: 1, a: [['气瓶特别大', 'The tanks are huge'], ['呼出的气洗掉二氧化碳后重新使用', 'Exhaled gas is scrubbed and reused'], ['潜水员少呼吸', 'The diver breathes less'], ['从水里提取氧', 'It extracts oxygen from water']], why: ['每口气只消耗一点点氧。开放式把剩下的都吐成了气泡。', 'Each breath uses only a little oxygen. Open circuit blows the rest away as bubbles.'] },
      { q: ['吸收剂耗尽后，继续留在回路里会怎样？', 'The scrubber is spent and you stay on the loop.'], ok: 2, a: [['只是有点热', 'You just feel warm'], ['氧气用得更省', 'You save oxygen'], ['二氧化碳中毒，气喘、昏迷', 'CO₂ poisoning: panting, then blackout'], ['没有影响', 'Nothing']], why: ['二氧化碳会让你越喘越急，最后连换气的力气都没有。', 'CO₂ makes you pant harder and harder until you cannot even switch.'] },
      { q: ['供氧阀卡在打开的位置，第一步是？', 'The oxygen valve sticks open. First step?'], ok: 0, a: [['离开回路，改吸应急瓶', 'Leave the loop for bailout gas'], ['再观察一分钟', 'Watch it for a minute'], ['把 SP 调低', 'Lower the setpoint'], ['往下潜', 'Go deeper']], why: ['氧分压几秒就会冲过 1.6，调 SP 对卡死的阀没有用。', 'PO₂ passes 1.6 within seconds. The setpoint cannot close a jammed valve.'] },
      { q: ['三个探头读 1.19、1.21、0.74。', 'The cells read 1.19, 1.21 and 0.74.'], ok: 3, a: [['取平均值', 'Take the average'], ['相信最低的', 'Trust the lowest'], ['相信最高的', 'Trust the highest'], ['相信一致的两个，冲洗验证', 'Trust the two that agree, then flush to verify']], why: ['冲洗后含氧已知，能看出谁在说谎。', 'After a flush the oxygen is known, so the liar shows.'] },
      { q: ['稀释气是做什么用的？', 'What is diluent for?'], ok: 1, a: [['给电池降温', 'To cool the battery'], ['下潜时填满被压扁的回路，并稀释氧气', 'To refill the squeezed loop on descent and thin the oxygen'], ['给浮力背心加香味', 'To scent the BCD'], ['上升时加速', 'To speed up the ascent']], why: ['它也是冲洗用的气，所以必须能在当前深度安全呼吸。', 'It is also your flush gas, so it must be breathable at your depth.'] },
      { q: ['用 CCR 进洞，最远能走多远取决于？', 'On a CCR, what limits how far you go into a cave?'], ok: 0, a: [['应急瓶够不够从最远处游出来', 'Whether bailout gas gets you out from the farthest point'], ['吸收剂能撑几小时', 'Hours of scrubber'], ['机内氧气的余量', 'Onboard oxygen'], ['灯的亮度', 'How bright your light is']], why: ['回路随时可能失效。那一刻，你就是一个带着几瓶气的开放式潜水员。', 'The loop can fail at any time. From then on you are an open-circuit diver with a few tanks.'] },
      { q: ['为什么说回路缺氧特别危险？', 'Why is low oxygen in the loop so dangerous?'], ok: 2, a: [['水会变冷', 'The water gets cold'], ['气泡太大', 'The bubbles are too big'], ['没有憋气感，直接昏迷', 'You feel nothing before you black out'], ['会让人大笑', 'It makes you laugh']], why: ['憋气感来自二氧化碳，而二氧化碳已被洗掉了。只有盯着读数才能发现。', 'Air hunger comes from CO₂, which the scrubber removes. Only the readout can warn you.'] },
    ] };

  // =============== CCR 深潜员 ===============
  const DEEP = { ccr: 1, diluent: 'tx', setpoint: 1.2, stage: 1, stageTx: 2, stageEAN: 1, stageO2: 1, glow: 1 };
  const down = (ids, t, s, more) => follow(way(ids), { t, s, live: c => m1(c.d.depth) + '　' + po2(c), ...more });
  const toTwentyOne = (t, s, more) => go(18.5, 21.8, t, s, { live: stops, act: 'decoTo', coach: near(2.6), ...more });
  const flooded = c => { loop().flood = true; c.event.start('lamp'); };
  const lit = c => off(c) && c.d.activeLightKind !== 'off';
  const kill = c => { const t = c.d.tanks[c.d.active]; if (!t.loop) { t.bar = 0; c.d.outOfGas = true; audio.clank(1); } };
  SCHOOL_COURSES.ccrdeep = { overhead: true, quiet: true, limit: 104, questions: 5, need: 4, kit: DEEP, allow: KEYS,
    about: ['最后一张证书。一台机器带你到一百米，几瓶应急气负责在它失效时把你带回来。', 'The last card. One machine takes you to a hundred metres, and a few bailout tanks bring you back when it fails.'],
    lessons: [
      { id: '1', name: ['三混稀释气', 'Trimix diluent'], limit: 60, kit: { ccr: 1, setpoint: 1.2, stageEAN: 1, stageO2: 1, glow: 1 }, goals: [['给回路换上三混稀释气', 'Fit trimix diluent'], ['有减压义务时灭灯', 'Lose your light with a ceiling above'], ['留在回路上做完减压', 'Decompress on the loop']],
        steps: () => [
          bench(['换三混稀释气', 'Choose trimix diluent'], ['空气稀释气只到 30 米。把「稀释气」选成 <b>TX 10/60</b>，能用到 100 米。', 'Air diluent is good to 30 m. Set the diluent to <b>TX 10/60</b>, good to 100 m.'], '[data-loop="diluent"]', () => game.loadout.diluent === 'tx', { act: 'diluent' }),
          bench(['配齐各深度的应急瓶', 'Bailout for every depth'], ['点「配齐应急气」。三混管深处，空气管中间，EAN50 和纯氧管减压。', 'Tap the bailout button. Trimix covers the deep part, air the middle, EAN50 and oxygen the stops.'], '[data-bail]', () => game.loadout.stage > 0 && game.loadout.stageTx > 0),
          dive(), toShaft({ live: po2 }),
          down([8, 9], ['下到 44 米', 'Descend to 44 m'], ['不用换气，回路会按深度自己调。你只管看读数。', 'No gas switches. The loop adapts to depth while you watch the readout.']),
          wait(25, ['停留 25 分钟', 'Stay 25 minutes'], ['开放式早就没气了，你的氧气只少了一点点。', 'Open circuit would be empty by now. You have used a sip of oxygen.']),
          lamp(['处理它', 'Deal with it'], [`按 ${key.backup()} 开备用灯。`, `Press ${key.backup()} for your backup light.`], { coach: near(2.6) }),
          toTwentyOne(['升到 21 米', 'Rise to 21 m'], ['留在回路上，不用换高氧。SP 1.20 就是在每个深度都给你合适的高氧。', 'Stay on the loop. SP 1.20 already gives you the right rich mix at every depth.']),
          decoUp(['在回路上做完减压', 'Finish deco on the loop'], [`到站按 ${key.deco()} 快进。`, `Press ${key.deco()} at a stop to fast-forward.`]),
        ] },
      { id: '2', name: ['百米，无声', 'A hundred metres of silence'], goals: [['用回路下到一百米', 'Reach 100 m on the loop'], ['探头和灯同时出错', 'Handle a cell and a light failure together'], ['减压途中氧气告急', 'Run low on oxygen during deco']],
        steps: () => [dive(), toShaft({ live: po2 }),
          down([8, 9], ['穿过四十米厅', 'Pass the 40 m room'], ['继续向下。', 'Keep going down.']), down([9, 10], ['下到百米厅', 'Descend to 100 m'], ['快到底时放慢，深处降得太快手会发抖。', 'Slow down near the bottom. Falling too fast this deep makes your hands shake.']),
          { ...lamp(['处理它', 'Deal with it'], [`先按 ${key.backup()} 恢复照明，再看探头：两个一致就继续相信回路。`, `Press ${key.backup()} for light first, then check the cells. If two agree, keep trusting the loop.`], { coach: near(2.6), start: () => { loop().sensor = true; loop().sensorFaults[2] = 'bias'; } }) },
          panic(['稳住', 'Steady'], [`一百米深处，只有你和机器的嘀嗒声。按住 ${key.calm()}。`, `A hundred metres down, just you and the ticking of the machine. Hold ${key.calm()}.`], { level: .9 }),
          toTwentyOne(['升到 21 米', 'Rise to 21 m'], [`深处就有减压站，到站按 ${key.deco()} 快进。`, `Stops begin deep. ${key.deco()} fast-forwards them.`]),
          plug('offO2', ['处理它', 'Deal with it'], ['机内氧气见底，在「供氧」一栏接上纯氧瓶。', 'Onboard oxygen is nearly gone. Plug in the oxygen tank in the oxygen row.'], { alarm: true, start: () => { loop().bar = 13; } }),
          decoUp(['做完减压', 'Finish your deco'], ['一分钟都不能省。', 'Not a minute can be skipped.']),
        ] },
      { id: '3', name: ['最长的回家路', 'The longest way home'], goals: [['百米处回路进水，灯也灭了', 'Flooded loop and no light at 100 m'], ['上升途中应急瓶断气', 'Lose a bailout tank on the way up'], ['靠开放式换四次气回到水面', 'Get home on open circuit, tank by tank']],
        steps: () => [dive(), toShaft({ live: po2 }),
          down([8, 9], ['穿过四十米厅', 'Pass the 40 m room'], ['记住每瓶应急气在哪一侧。', 'Remember which side each bailout tank hangs on.']), down([9, 10], ['下到百米厅', 'Descend to 100 m'], ['继续向下。', 'Keep going down.']),
          bail(['处理它', 'Deal with it'], [`先呼吸，再照明：按 ${X()} 换到三混应急瓶，再按 ${key.backup()} 开灯。`, `Breathe first, see second: press ${X()} for trimix bailout, then ${key.backup()} for light.`], flooded, { check: lit }),
          { ...go(55, 72, ['离开井底', 'Leave the bottom'], ['开放式在一百米每分钟要吸掉两百多升。别停，往上走。', 'Open circuit burns over two hundred litres a minute at 100 m. Do not linger. Go up.'], { act: 'climb', to: 64, coach: near(2.6), live: c => m1(c.d.depth) + '　' + po2(c) }) },
          { act: 'lostGas', alarm: true, t: ['处理它', 'Deal with it'], s: [`这瓶三混断了。按 ${X()} 换到另一瓶三混。`, `That trimix just died. Press ${X()} for the other one.`], start: kill, hold: 1.5, coach: near(2.6), check: c => off(c), live: po2 },
          toTwentyOne(['升到 21 米', 'Rise to 21 m'], ['只剩一瓶三混。到了 30 米以浅可以换空气，把三混省下来。', 'One trimix left. Above 30 m you may switch to air and save it.']),
          { ...SchoolKit.swap('ean', ['换高氧减压气', 'Switch to EAN50'], [`核对深度，按 ${X()} 换到 EAN50。`, `Verify depth and press ${X()} for EAN50.`]), coach: near(2.6) },
          decoUp(['最后的停留', 'The last stops'], ['到 6 米换纯氧。机器已经死了，是你自己把自己带回来的。', 'Oxygen at 6 m. The machine is dead. You brought yourself home.']),
        ] },
    ],
    items: { check: ['稀释气限深', 'Diluent limit'], down: ['回路下潜与限深', 'Loop descent and limit'], bail: ['百米撤离', 'Bailout at 100 m'], lost: ['应急瓶失效', 'Lost bailout tank'], up: ['减压与余气', 'Decompression and reserve'] },
    exam: list => need([
      { ...ask(['要去 100 米，稀释气应该选？', 'Which diluent for 100 m?'], [['TX 10/60', 'TX 10/60'], ['空气', 'Air'], ['EAN50', 'EAN50'], ['纯氧', 'Pure oxygen']], 0, ['空气稀释气只到 30 米：再深氧和氮都太多。', 'Air diluent stops at 30 m. Deeper, it holds too much oxygen and nitrogen.'], { on: 'shore', grade: 'check', t: ['稀释气', 'Diluent'] }), act: 'ask' },
      examJump(104), toShaft({ live: po2, t: ['到竖井口', 'To the shaft'], s: ['跟考官到竖井口。', 'Follow the examiner to the shaft.'] }),
      { ...follow(() => [...way([8, 9])(), ...way([9, 10])()], { t: ['下到一百米', 'Descend to 100 m'], s: ['留在回路上，全程不超过 104 米。', 'Stay on the loop. Never pass 104 m.'] }), grade: 'down', always: true, limit: 420, live: c => m1(c.d.depth) + '　' + po2(c), fail: ['没有按时到达', 'Did not arrive in time'], note: c => bi('最大深度 ', 'Max depth ') + m1(c.d.maxDepth) },
      bail(['处理它', 'Deal with it'], ['', ''], flooded, { always: true, check: lit, hold: 1, grade: 'bail', limit: 15, fail: ['没有及时撤离并恢复照明', 'Too slow to bail out and restore light'], note: c => bi(`${Math.round(c.t)} 秒撤离`, `Bailed out in ${Math.round(c.t)} s`) }),
      { ...go(55, 72, ['离开井底', 'Leave the bottom'], ['升到 70 米以浅。', 'Rise above 70 m.'], { act: 'climb', to: 64, always: true, coach: near(2.6) }) },
      { act: 'lostGas', alarm: true, grade: 'lost', limit: 15, t: ['处理它', 'Deal with it'], s: ['', ''], start: kill, hold: 1, coach: near(2.6), check: off, fail: ['没有及时换到另一瓶三混', 'No second trimix in time'], note: c => bi(`${Math.round(c.t)} 秒换瓶`, `Switched in ${Math.round(c.t)} s`) },
      examUp(30, true),
    ], list),
    quiz: [
      { q: ['百米处回路进水，应该先做什么？', 'Your loop floods at 100 m. What first?'], ok: 1, a: [['拍掉水继续用', 'Shake it out and carry on'], ['换到能在 100 米呼吸的应急瓶', 'Switch to bailout gas breathable at 100 m'], ['先开灯找原因', 'Turn on a light to investigate'], ['直接上浮', 'Head straight up']], why: ['先保证下一口气，再管灯，再管上升。', 'Secure the next breath, then light, then the ascent.'] },
      { q: ['在 100 米能直接吸 EAN50 应急吗？', 'Can you bail out to EAN50 at 100 m?'], ok: 3, a: [['可以，含氧高', 'Yes, plenty of oxygen'], ['可以，但要快', 'Yes, but be quick'], ['只要深呼吸', 'With deep breaths'], ['不行，氧分压超过 5，马上抽搐', 'No. Oxygen exceeds 5 bar and you convulse']], why: ['每一段深度都要有对应的应急瓶。', 'Every depth band needs its own bailout tank.'] },
      { q: ['用回路减压，为什么不用换 EAN50？', 'Why no switch to EAN50 when decompressing on the loop?'], ok: 0, a: [['机器在每个深度都保持高氧分压', 'The machine keeps oxygen high at every depth'], ['不需要减压', 'No deco is needed'], ['EAN50 太重', 'EAN50 is too heavy'], ['为了省电', 'To save battery']], why: ['固定的氧分压，等于每一米都在吸最合适的混合气。', 'Constant oxygen pressure means the best mix at every metre.'] },
      { q: ['应急瓶的气量应该按什么算？', 'How do you size bailout gas?'], ok: 2, a: [['按平静时的呼吸', 'By relaxed breathing'], ['按机内氧气', 'By onboard oxygen'], ['按最坏的地点出事、又慌又喘时算', 'For a failure at the worst place while stressed'], ['带一瓶就够', 'One tank is always enough']], why: ['出事时耗气会翻倍，还要做完全部减压。', 'Gas use doubles in trouble, and you still owe every stop.'] },
      { q: ['两个探头坏了，三个读数各不相同。', 'Two cells failed and all three readings differ.'], ok: 0, a: [['不再相信回路，撤离', 'Stop trusting the loop and bail out'], ['选中间那个', 'Pick the middle one'], ['取平均', 'Average them'], ['关掉报警', 'Silence the alarm']], why: ['不知道自己吸的是什么，就不能继续吸。', 'If you do not know what you breathe, do not breathe it.'] },
      { q: ['快到百米时为什么要放慢？', 'Why slow down as you near 100 m?'], ok: 1, a: [['省氧气', 'To save oxygen'], ['降太快会手抖、恶心，回路也来不及补气', 'Fast descents bring tremors, and the loop cannot refill in time'], ['怕吵醒鱼', 'Not to wake the fish'], ['让电脑降温', 'To cool the computer']], why: ['稀释气要不断填进被压缩的回路，身体也需要适应高压。', 'Diluent must refill the shrinking loop, and your body needs time to adapt.'] },
      { q: ['三张最难的课都学过了，什么时候该取消潜水？', 'With every course behind you, when should you cancel a dive?'], ok: 2, a: [['永远不用', 'Never'], ['队友同意时', 'When the team votes for it'], ['任何时候，只要感觉不对', 'Any time something feels wrong'], ['只有设备坏了', 'Only when gear breaks']], why: ['证书只证明你学过，不保证你这一次能回来。', 'A card proves you trained. It does not promise you return.'] },
    ] };
})();
