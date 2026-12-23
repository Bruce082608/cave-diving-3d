// 减压与深洞三混：时间和气体本身就是敌人。
(() => {
  const { key, at, deep, m1, bar, depth, dive, examJump, read, ask, follow, way, spot, go, panic, swap, lamp, stops, leave, examUp, need, kbd } = SchoolKit;
  const HELITROX = 'm21-35', near = n => () => ({ near: n });
  const picks = () => bi(IS_TOUCH ? '点「换气」轮换，也可以在背包里点气瓶。' : `按 ${key.swap()} 轮换，或按 <kbd>Alt</kbd> + 数字直接选，也可以按 ${key.pack()} 在背包里点气瓶。`, IS_TOUCH ? 'Tap Switch to cycle tanks, or tap a tank in the pack.' : `Press ${key.swap()} to cycle, or <kbd>Alt</kbd> + a number. You can also click a tank in the pack (${key.pack()}).`);
  const toShaft = more => follow(() => [at(16, 1.9, 11), ...way([0, 8], .35, 1)()], { t: ['跟教练到竖井口', 'Follow to the shaft'], s: ['天坑底下还有一口井，直通百米深处。', 'Below the cenote floor a shaft drops a hundred metres.'], ...more });
  const sink = (ids, t, s, more) => follow(way(ids), { t, s, ...more });
  // 减压上升：余下的停留由玩家自己执行，可以快进
  const decoUp = (t, s, more) => ({ act: 'deco', t, s, coach: near(2.6), live: stops, check: c => c.d.plan.firstStop === 0 && !c.d.plan.pending && c.d.ceil <= 0 && c.d.depth < 6.6, ...more });
  const lost = (gas, c) => { const t = c.d.tanks.find(t => t.gas === gas); if (t) t.bar = 0; if (c.d.tanks[c.d.active] === t) c.d.outOfGas = true; audio.clank(1); };
  const wait = (min, t, s, more) => ({ act: 'wait', t, s, hold: 4, coach: near(2.6), check: () => true, end: c => c.skip(min), live: c => bi(`停留中，时间快进 ${min} 分钟　`, `Skipping ${min} minutes　`) + m1(c.d.depth), ...more });

  // =============== 减压潜水员 ===============
  const TANKS = { stageMix: 1, mixes: [HELITROX], stageEAN: 1, stageO2: 1, glow: 1 }, KEYS = ['line', 'swap', 'quick', 'pack', 'deco', 'battery', 'glow'];
  SCHOOL_COURSES.deco = { overhead: true, quiet: true, limit: 48, questions: 5, need: 4, kit: TANKS, allow: KEYS,
    about: ['待得够久，水面就不再是出口。学会带着四种气体，一站一站把自己还给空气。', 'Stay long enough and the surface stops being an exit. Carry four gases and earn your way back, stop by stop.'],
    lessons: [
      { id: '1', name: ['看不见的天花板', 'The invisible ceiling'], goals: [['看懂减压站和天花板', 'Read deco stops and the ceiling'], ['在 21 米换高氧，在 6 米换纯氧', 'Switch to EAN50 at 21 m and oxygen at 6 m'], ['有减压义务时灭灯，忍住不往上冲', 'Lose your light with a ceiling above and resist bolting']],
        steps: () => [dive(), toShaft(),
          swap(HELITROX, ['换上底部气体', 'Switch to bottom gas'], [`空气只适合 30 米以浅。换到 TX 21/35，它含氦，氮醉轻得多。${picks()}`, `Air is only good to 30 m. Switch to TX 21/35. Its helium keeps your head clear. ${picks()}`]),
          sink([8, 9], ['下到 42 米', 'Descend to 42 m'], ['沿竖井往下。耳边会越来越静。', 'Down the shaft. It gets quieter and quieter.'], { limit: undefined }),
          wait(16, ['在四十米厅停留', 'Stay in the 40 m room'], ['你和教练在这里工作了 16 分钟。氮和氦正在一点点溶进身体。', 'You work here for 16 minutes while nitrogen and helium seep into your tissues.']),
          read(['水面已经关上了', 'The surface has closed'], ['看潜水电脑：免减压时间没有了，换成了「减压站」和「天花板」。浅于天花板，血液里就会冒出气泡。现在任何事都得在水下解决。', 'Look at your computer. No-deco time is gone, replaced by a stop and a ceiling. Go shallower and your blood fizzes. Every problem must now be solved underwater.'], { focus: 'computer' }),
          lamp(['灯灭了！', 'Your light died!'], [`四十米深，头顶有天花板，四周漆黑。现在冲上去会要命。先按 ${key.backup()}。`, `Forty metres down, a ceiling above and darkness all around. Bolting up could kill you. Press ${key.backup()} first.`]),
          panic(['想逃，但不能逃', 'You want to run, but you cannot'], [`身体在喊着往上冲，电脑却说不行。按住 ${key.calm()}，相信数字，不相信恐惧。`, `Your body screams to go up. The computer says no. Hold ${key.calm()} and trust the numbers, not the fear.`], { level: .85 }),
          go(18.5, 21.8, ['上升到 21 米', 'Ascend to 21 m'], ['慢慢上升，留意第一站的深度，别越过天花板。', 'Rise slowly. Watch the first stop and never pass the ceiling.'], { live: stops, coach: near(2.6) }),
          swap('ean', ['换高氧减压气', 'Switch to EAN50'], [`到 21 米以浅才能吸 EAN50，再深就会氧中毒。先看深度，再看瓶身，然后换气。${picks()}`, `EAN50 is safe only above 21 m. Deeper it can cause convulsions. Check depth, check the label, then switch. ${picks()}`]),
          decoUp(['一站一站往上', 'Stop by stop'], [`到站后按 ${key.deco()} 可以快进。到 6 米换成纯氧，减压会快得多。`, `Press ${key.deco()} at a stop to fast-forward. Switch to oxygen at 6 m to speed things up.`]),
          leave()] },
      { id: '2', name: ['丢了减压气', 'Lost deco gas'], goals: [['换气前核对深度和气体', 'Verify depth and gas before switching'], ['减压气失效时重新安排停留', 'Replan when deco gas fails'], ['气越来越少，还得等', 'Wait it out while gas runs low']],
        from: spot([8, 9], 0),
        steps: () => [swap(HELITROX, ['换上底部气体', 'Switch to bottom gas'], [`下竖井之前换到 TX 21/35。${picks()}`, `Switch to TX 21/35 before the shaft. ${picks()}`]),
          sink([8, 9], ['下到 42 米', 'Descend to 42 m'], ['跟紧教练。', 'Stay close.']),
          wait(13, ['停留 13 分钟', 'Stay 13 minutes'], ['负荷正在累积。', 'The load builds up.']),
          go(18.5, 21.8, ['上升到 21 米', 'Ascend to 21 m'], ['准备换 EAN50。', 'Get ready for EAN50.'], { live: stops, coach: near(2.6) }),
          { act: 'lostGas', alarm: true, t: ['EAN50 的二级头坏了！', 'The EAN50 regulator failed!'], s: ['刚吸第一口，气瓶就空了。没有它，减压时间会变长。先换到一瓶你能在这个深度吸的气，再开备用灯！', 'One breath and the tank is dead. Without it your deco gets longer. Switch now to a gas you can breathe at this depth, then get a light on!'],
            start(c) { const i = c.d.tanks.findIndex(t => t.gas === 'ean'); if (i > 0) switchToTankIndex(i); lost('ean', c); c.event.start('lamp'); }, hold: 1.5, check: c => c.d.activeLightKind !== 'off' && !c.d.outOfGas && c.d.bar > 5 && c.d.gasDef.id !== 'ean', live: c => bi('正在呼吸 ', 'Breathing ') + c.d.gasDef.mix },
          panic(['减压时间变长了', 'Your deco just grew'], [`电脑上的数字往上跳，手里的气却在变少。水面就在头顶，但你不能去。按住 ${key.calm()}，重新算。`, `The numbers climb while your gas shrinks. The surface is right there and you cannot have it. Hold ${key.calm()} and think again.`], { level: .85 }),
          decoUp(['靠剩下的气做完减压', 'Finish on what you have'], ['用空气继续停留，到 6 米换纯氧。一分钟都不能省。', 'Stay on air and switch to oxygen at 6 m. You cannot skip a single minute.']),
          leave()] },
      { id: '3', name: ['被拽向水面', 'Dragged to the surface'], goals: [['停留时充气阀卡死', 'Handle a stuck inflator at a stop'], ['越过天花板后立刻下潜', 'Drop back below the ceiling at once'], ['认出氧中毒的前兆', 'Recognise signs of oxygen toxicity']],
        from: spot([8, 9], 0),
        steps: () => [swap(HELITROX, ['换上底部气体', 'Switch to bottom gas'], [`换到 TX 21/35。${picks()}`, `Switch to TX 21/35. ${picks()}`]),
          sink([8, 9], ['下到 42 米', 'Descend to 42 m'], ['跟紧教练。', 'Stay close.']),
          wait(17, ['停留 17 分钟', 'Stay 17 minutes'], ['这一潜的减压会很长。', 'This will be a long deco.']),
          go(18.5, 21.8, ['上升到 21 米', 'Ascend to 21 m'], ['慢慢来。', 'Take it slow.'], { live: stops, coach: near(2.6) }),
          swap('ean', ['换高氧减压气', 'Switch to EAN50'], [`确认深度后换气。${picks()}`, `Check your depth, then switch. ${picks()}`]),
          { act: 'inflator', alarm: true, t: ['充气阀卡死！', 'Stuck inflator!'], s: [`你正被拽过天花板！按 ${kbd('interact', '拔管', 'Unplug')} 拔掉充气管，按住 ${key.def()} 放气，再潜回停留深度。`, `You are being dragged through the ceiling! Press ${kbd('interact', '拔管', 'Unplug')}, hold ${key.def()} and get back down to your stop.`],
            start: c => { c.event.start('inflator', { rate: 4 }); c.event.start('silt', { sec: 8 }); }, hold: 1.5, live: stops, check: c => !c.event.get('inflator') && c.d.violation <= 0 && c.d.lift < .8 && c.d.depth > 10 },
          ask(['吸着高氧时，嘴唇开始抽动，视野变窄。这是什么？', 'On rich gas, your lips twitch and vision narrows. What is it?'], [['氧中毒前兆，马上换成含氧低的气', 'Oxygen toxicity. Switch to a leaner gas now'], ['太冷了', 'You are cold'], ['减压快做完了', 'Deco is nearly done'], ['氮醉', 'Narcosis']], 0, ['抽搐会让你吐掉二级头。一有前兆就换气，并上升到更浅处。', 'A convulsion makes you lose your regulator. Switch at the first sign and move shallower.']),
          decoUp(['做完减压', 'Finish your deco'], ['稳住深度，把剩下的停留做完。', 'Hold your depth and finish the stops.']),
          leave()] },
    ],
    items: { check: ['气体与深度', 'Gas and depth'], down: ['限深与底部气体', 'Depth limit and bottom gas'], swap: ['换减压气', 'Deco gas switch'], lost: ['减压气失效', 'Lost deco gas'], up: ['减压与余气', 'Decompression and reserve'] },
    exam: list => need([
      ask(['纯氧最深在多少米用？', 'Maximum depth for pure oxygen?'], [['6 米', '6 m'], ['12 米', '12 m'], ['21 米', '21 m'], ['30 米', '30 m']], 0, ['6 米时纯氧的氧分压就到 1.6。', 'Pure oxygen reaches 1.6 bar at 6 m.'], { on: 'shore', grade: 'check', t: ['气体与深度', 'Gas and depth'] }),
      examJump(48), toShaft({ always: true, s: ['跟考官到竖井口。', 'Follow the examiner to the shaft.'], t: ['到竖井口', 'To the shaft'] }),
      { ...sink([8, 9], ['下到四十米厅', 'Descend to the 40 m room'], ['使用正确的底部气体，全程不超过 48 米。', 'Use the right bottom gas. Never pass 48 m.']), act: 'sinkSwap', gas: HELITROX, grade: 'down', always: true, limit: 260,
        check(c) { while (c.leg < c.path.length && SchoolCoach.pos.distanceTo(c.path[c.leg]) < 1.5 && SchoolCoach.gap < 7) c.leg++; return c.d.gasDef.id === HELITROX ? c.leg / c.path.length : Math.min(.9, c.leg / c.path.length); },
        fail: ['没有用底部气体按时到达', 'Did not arrive on bottom gas in time'], note: c => bi('最大深度 ', 'Max depth ') + m1(c.d.maxDepth) },
      wait(14, ['停留 14 分钟', 'Stay 14 minutes'], ['保持深度。', 'Hold your depth.'], { always: true }),
      { ...swap('ean', ['上升并换减压气', 'Ascend and switch'], ['在正确的深度换上 EAN50。', 'Switch to EAN50 at the right depth.']), act: 'ascendSwap', grade: 'swap', limit: 200, start(c) { c.bad = false; },
        check(c) { if (c.d.gasDef.id !== 'ean') return false; if (c.d.depth > 23) { c.fail('swap', bi(`在 ${m1(c.d.depth)} 就换了 EAN50`, `Switched at ${m1(c.d.depth)}`)); } return true; }, fail: ['没有按时换上 EAN50', 'No switch in time'], note: c => bi(`在 ${m1(c.d.depth)} 换气`, `Switched at ${m1(c.d.depth)}`) },
      { act: 'lostGas', alarm: true, grade: 'lost', limit: 18, t: ['处理它', 'Deal with it'], s: ['', ''], start(c) { const i = c.d.tanks.findIndex(t => t.gas === 'ean'); if (i > 0) switchToTankIndex(i); lost('ean', c); }, hold: 1.5,
        check: c => !c.d.outOfGas && c.d.bar > 5 && c.d.gasDef.id !== 'ean', fail: ['没有及时换到可用的气', 'No usable gas in time'], note: c => bi(`换到 ${c.d.gasDef.mix}`, `Switched to ${c.d.gasDef.mix}`) },
      examUp(40, true),
    ], list),
    quiz: [
      { q: ['电脑显示天花板 9 米，是什么意思？', 'Your computer shows a 9 m ceiling. Meaning?'], ok: 0, a: [['现在不能浅于 9 米', 'You must not go shallower than 9 m'], ['洞顶在 9 米', 'The cave roof is at 9 m'], ['还能再下潜 9 米', 'You can go 9 m deeper'], ['9 分钟后出水', 'Surface in 9 minutes']], why: ['越过它，溶在组织里的气体会形成气泡。', 'Pass it and dissolved gas turns into bubbles.'] },
      { q: ['减压气要带多少才算够？', 'How much deco gas is enough?'], ok: 2, a: [['刚好够用', 'Exactly the planned amount'], ['一半，剩下靠潜伴', 'Half, the buddy has the rest'], ['计划用量的 1.5 倍', '1.5 times the plan'], ['越少越轻', 'As little as possible']], why: ['多出的一半用来应付延误，或分给丢了气的潜伴。', 'The extra half covers delays or a buddy who lost theirs.'] },
      { q: ['在 40 米误吸了纯氧会怎样？', 'What happens if you breathe pure oxygen at 40 m?'], ok: 1, a: [['减压更快', 'Faster deco'], ['几分钟内就可能抽搐、溺水', 'You may convulse and drown within minutes'], ['更清醒', 'You feel sharper'], ['没有区别', 'Nothing']], why: ['氧分压接近 5，远超 1.6 的上限。换气前一定要核对深度和瓶身。', 'Oxygen partial pressure is near 5 bar, far above 1.6. Always verify before switching.'] },
      { q: ['第一站还没到，EAN50 就坏了。', 'Your EAN50 fails before the first stop.'], ok: 0, a: [['换可用的气，重新计算，做更长的减压', 'Use what you have, recalculate, do longer stops'], ['直接出水', 'Surface directly'], ['跳过一半停留', 'Skip half the stops'], ['在原地等救援', 'Wait where you are']], why: ['减压只会变长，不会消失。计划里要提前写好丢气的方案。', 'Deco gets longer, never shorter. Plan for lost gas in advance.'] },
      { q: ['为什么要在水下慢慢减压，而不是上岸休息？', 'Why decompress underwater rather than rest on shore?'], ok: 1, a: [['水里凉快', 'It is cooler'], ['水压让气体留在溶解状态，慢慢呼出去', 'Pressure keeps the gas dissolved while you breathe it out'], ['为了看鱼', 'To watch fish'], ['岸上没有椅子', 'No chairs ashore']], why: ['压力一下子消失，气体来不及排出就会变成气泡。', 'If pressure vanishes at once, gas bubbles before it can leave.'] },
      { q: ['停留时不小心浮到天花板以上。', 'You drift above the ceiling during a stop.'], ok: 3, a: [['算了，继续上升', 'Never mind, keep going up'], ['憋住气', 'Hold your breath'], ['丢掉气瓶', 'Drop a tank'], ['立刻潜回停留深度，并延长停留', 'Drop back at once and extend the stop']], why: ['越过的时间越短，风险越小。马上回去。', 'The shorter the violation, the smaller the risk. Get back immediately.'] },
      { q: ['上升时换上 EAN50 的好处是？', 'Why switch to EAN50 on ascent?'], ok: 2, a: [['气味好', 'It smells nice'], ['更暖和', 'It is warmer'], ['吸进的惰性气体少，排氮更快', 'Less inert gas in, so faster off-gassing'], ['气瓶更轻', 'The tank is lighter']], why: ['吸入的氮越少，组织里的氮就排得越快。', 'The less nitrogen you inhale, the faster your tissues clear.'] },
      { q: ['CNS 百分比表示什么？', 'What does the CNS percentage track?'], ok: 1, a: [['剩余电量', 'Battery level'], ['累积的氧暴露', 'Accumulated oxygen exposure'], ['还剩多少气', 'Gas remaining'], ['氮醉程度', 'Narcosis level']], why: ['吸高氧越久数值越高，超过 100% 后抽搐风险明显上升。换吸含氧低的气可以回落。', 'It climbs with rich gas. Past 100% the seizure risk rises sharply. A leaner gas lets it fall.'] },
    ] };

  // =============== 深洞三混潜水员 ===============
  const DEEP = { stageTx: 3, stageEAN: 1, stageO2: 1, glow: 1 };
  const hundred = more => sink([9, 10], ['下到百米厅', 'Descend to 100 m'], ['每下降二三十米停一下，让身体适应。', 'Pause every twenty or thirty metres and let your body adapt.'], more);
  const toTx = more => swap('tx', ['换上三混气', 'Switch to trimix'], [`在 30 米前后换到 TX 12/60。${picks()}`, `Switch to TX 12/60 around 30 m. ${picks()}`], more);
  SCHOOL_COURSES.deep = { overhead: true, quiet: true, limit: 104, questions: 5, need: 4, kit: DEEP, allow: KEYS,
    about: ['百米以下，连呼吸的气体都会让你昏迷。到了这里，每一步都要提前想好。', 'At a hundred metres even the gas you breathe can knock you out. From here on, every step is planned in advance.'],
    lessons: [
      { id: '1', name: ['会让人睡着的气', 'The gas that puts you to sleep'], goals: [['体验浅水低氧，学会及时换气', 'Feel shallow hypoxia and switch in time'], ['在正确的深度换三混气', 'Switch to trimix at the right depth'], ['四十米往返与减压', 'Dive to 45 m and decompress']], limit: 60,
        steps: () => [dive(),
          { act: 'hypoxia', to: 1.3, alarm: true, teach: true, t: ['故意吸错一次', 'Breathe the wrong gas on purpose'], s: [`留在 2 米以浅，换到 TX 12/60。它只有 12% 的氧，在这里不够用。你不会觉得憋气，只会慢慢变暗。${picks()}`, `Stay above 2 m and switch to TX 12/60. With only 12% oxygen it cannot keep you awake here. You will not feel short of breath. Things just fade. ${picks()}`],
            coach: near(1.8), check: c => c.d.lean > .22 && c.d.gasDef.id === 'tx', live: depth },
          swap('air', ['快换回空气！', 'Back to air, now!'], [`这就是低氧：没有警告，没有痛苦，然后就睡着了。马上换回空气！${picks()}`, `This is hypoxia: no warning, no pain, then sleep. Switch back to air now! ${picks()}`], { alarm: true, hold: 1.5 }),
          read(['记住这种感觉', 'Remember that feeling'], ['百米用的底部气体，在水面附近会要命。所以先吸空气下潜，到 30 米再换。这段路上吸的气叫旅行气。', 'Bottom gas for 100 m is deadly near the surface. You descend on air and switch at 30 m. That first gas is called travel gas.']),
          toShaft(), toTx(),
          sink([8, 9], ['下到 44 米', 'Descend to 44 m'], ['先在四十米厅适应。', 'Get used to it in the 40 m room first.']),
          wait(12, ['停留 12 分钟', 'Stay 12 minutes'], ['检查每一瓶气的余压。', 'Check the pressure in every tank.']),
          go(18.5, 21.8, ['上升到 21 米', 'Ascend to 21 m'], ['留意天花板。', 'Mind the ceiling.'], { live: stops, coach: near(2.6) }),
          swap('ean', ['换高氧减压气', 'Switch to EAN50'], [`核对深度，换到 EAN50。${picks()}`, `Verify depth and switch to EAN50. ${picks()}`]),
          decoUp(['做完减压', 'Finish your deco'], [`到 6 米换纯氧。到站可按 ${key.deco()} 快进。`, `Oxygen at 6 m. ${key.deco()} fast-forwards a stop.`]),
          leave()] },
      { id: '2', name: ['氮醉', 'Narcosis'], goals: [['感受空气在深处的麻醉', 'Feel how air dulls you at depth'], ['在迷糊中做对判断', 'Decide correctly while impaired'], ['碳醉：停下来才能喘过气', 'Beat CO₂ by stopping']], limit: 80,
        from: spot([8, 9], 0),
        steps: () => [
          sink([8, 9], ['吸着空气下到 45 米', 'Go to 45 m on air'], ['这次先不换气。留意你的视线和反应。', 'Do not switch this time. Notice your vision and reactions.']),
          { ...ask(['你有点想笑，字都在晃。17 + 26 等于多少？', 'You feel like giggling and the text sways. What is 17 + 26?'], [['43', '43'], ['33', '33'], ['44', '44'], ['53', '53']], 0, ['在水面三秒的题，在这里要想很久。氮醉的人往往觉得自己很清醒。', 'Three seconds at the surface, forever down here. Narcosed divers usually feel perfectly fine.']), t: ['算一道题', 'Solve this'] },
          toTx({ t: ['换气，让脑子醒过来', 'Switch and wake up'], alarm: true }),
          follow(() => way([9, 10], 0, .42)(), { t: ['继续下到 65 米', 'Continue to 65 m'], s: ['头脑清楚了。继续沿竖井下降。', 'Your head clears. Carry on down the shaft.'] }),
          panic(['喘不上气', 'You cannot catch your breath'], [`气体太稠，二氧化碳排不出去，越喘越憋。这叫碳醉。停止一切动作，按住 ${key.calm()}，长长地呼气。`, `The gas is thick and CO₂ builds up. The harder you breathe, the worse it gets. Stop everything, hold ${key.calm()} and exhale slowly.`], { level: 1, start: c => { c.d.co2 = .6; } }),
          go(18.5, 21.8, ['上升到 21 米', 'Ascend to 21 m'], ['沿井壁慢慢上升，深处的停留也要做。', 'Rise along the wall and respect the deep stops.'], { live: stops, act: 'decoTo', coach: near(2.6) }),
          swap('ean', ['换高氧减压气', 'Switch to EAN50'], [`核对深度后换气。${picks()}`, `Verify depth, then switch. ${picks()}`]),
          decoUp(['做完减压', 'Finish your deco'], ['到 6 米换纯氧。', 'Oxygen at 6 m.']), leave()] },
      { id: '3', name: ['一百米', 'One hundred metres'], goals: [['完整执行一次百米洞潜', 'Run a complete 100 m cave dive'], ['井底灭灯、气瓶漏气，连着来', 'Handle a light and a gas failure back to back'], ['把自己一站一站带回水面', 'Bring yourself home stop by stop']],
        from: spot([8, 9], 0),
        steps: () => [
          read(['出发前最后看一眼', 'One last look'], ['三瓶三混、一瓶高氧、一瓶纯氧，再加背上的空气。任何人、任何时候，都可以取消这一潜。', 'Three trimix, one EAN50, one oxygen, and air on your back. Anyone can call off this dive at any time.']),
          toTx(),
          sink([8, 9], ['穿过四十米厅', 'Pass the 40 m room'], ['继续向下。', 'Keep going down.']), hundred(),
          read(['一百米', '100 metres'], ['这里的压力是水面的 11 倍。每一口气，都是水面的 11 倍。你只有几分钟。', 'Eleven times surface pressure. Every breath costs eleven. You have only minutes.'], { focus: 'computer' }),
          { act: 'lostGas', alarm: true, t: ['灯灭了，气也断了！', 'No light and no gas!'], s: [`两样一起来，先救命的那样：换到下一瓶三混，再按 ${key.backup()} 开备用灯。${picks()}`, `Both at once, so take the one that kills first: switch to the next trimix, then press ${key.backup()} for light. ${picks()}`],
            start(c) { const t = c.d.tanks[c.d.active]; if (t.gas === 'tx') { t.bar = 0; c.d.outOfGas = true; audio.clank(1); } c.event.start('lamp'); }, hold: 1.5, check: c => !c.d.outOfGas && c.d.gasDef.id === 'tx' && c.d.bar > 5 && c.d.activeLightKind !== 'off', live: c => bi('正在呼吸 ', 'Breathing ') + c.d.gasDef.mix },
          panic(['在黑暗的最深处', 'At the bottom of the dark'], [`只有昏黄的一点光，和头顶一百米的水。你还活着。按住 ${key.calm()}，然后开始回家。`, `One weak beam and a hundred metres of water above you. You are still alive. Hold ${key.calm()}, then start for home.`], { level: .95 }),
          go(18.5, 21.8, ['上升到 21 米', 'Ascend to 21 m'], [`沿竖井上升。深处就有减压站，到站可按 ${key.deco()} 快进。`, `Climb the shaft. Stops begin deep. ${key.deco()} fast-forwards them.`], { live: stops, act: 'decoTo', coach: near(2.6) }),
          swap('ean', ['换高氧减压气', 'Switch to EAN50'], [`核对深度后换气。${picks()}`, `Verify depth, then switch. ${picks()}`]),
          decoUp(['最后的停留', 'The last stops'], ['阳光就在头顶。到 6 米换纯氧，做完再走。', 'Sunlight is right above. Oxygen at 6 m, and finish every minute.']),
          leave()] },
    ],
    items: { check: ['旅行气', 'Travel gas'], down: ['百米下潜与限深', 'Descent to 100 m'], air: ['深处断气', 'Gas failure at depth'], light: ['深处灭灯', 'Light failure at depth'], up: ['减压与余气', 'Decompression and reserve'] },
    exam: list => need([
      ask(['TX 12/60 为什么不能从水面开始吸？', 'Why not breathe TX 12/60 from the surface?'], [['含氧太低，浅水会昏迷', 'Too little oxygen: you would black out'], ['太贵', 'Too expensive'], ['会冻伤', 'It causes frostbite'], ['气瓶会爆', 'The tank would burst']], 0, ['12% 的氧在水面附近不足以维持意识。先吸空气，到 30 米再换。', 'Twelve percent oxygen cannot keep you conscious near the surface. Use air to 30 m.'], { on: 'shore', grade: 'check', t: ['旅行气', 'Travel gas'] }),
      examJump(104), toShaft({ always: true, t: ['到竖井口', 'To the shaft'], s: ['跟考官到竖井口。', 'Follow the examiner to the shaft.'] }),
      { ...follow(() => [...way([8, 9])(), ...way([9, 10])()], { t: ['下到一百米', 'Descend to 100 m'], s: ['在正确的深度换气，全程不超过 104 米。', 'Switch at the right depth. Never pass 104 m.'] }), act: 'sinkSwap', gas: 'tx', grade: 'down', always: true, limit: 420,
        check(c) { while (c.leg < c.path.length && SchoolCoach.pos.distanceTo(c.path[c.leg]) < 1.5 && SchoolCoach.gap < 7) c.leg++; return c.d.gasDef.id === 'tx' ? c.leg / c.path.length : Math.min(.9, c.leg / c.path.length); },
        fail: ['没有用三混气按时到达', 'Did not arrive on trimix in time'], note: c => bi('最大深度 ', 'Max depth ') + m1(c.d.maxDepth) },
      { act: 'lostGas', alarm: true, grade: 'air', limit: 18, t: ['处理它', 'Deal with it'], s: ['', ''], start(c) { const t = c.d.tanks[c.d.active]; if (t.gas === 'tx') { t.bar = 0; c.d.outOfGas = true; audio.clank(1); } }, hold: 1.5,
        check: c => !c.d.outOfGas && c.d.gasDef.id === 'tx' && c.d.bar > 5, fail: ['没有及时换到另一瓶三混', 'No second trimix in time'], note: c => bi(`${Math.round(c.t)} 秒换到另一瓶三混`, `On the next trimix in ${Math.round(c.t)} s`) },
      lamp(['处理它', 'Deal with it'], ['', ''], { grade: 'light', limit: 12, fail: ['12 秒内没有恢复照明', 'No light within 12 s'], note: c => bi(`${c.t.toFixed(0)} 秒恢复照明`, `Light restored in ${c.t.toFixed(0)} s`) }),
      examUp(30, true),
    ], list),
    quiz: [
      { q: ['深潜时往气里加氦，主要是为了？', 'Why add helium for deep dives?'], ok: 1, a: [['让声音好笑', 'For the funny voice'], ['减轻氮醉和呼吸阻力', 'To reduce narcosis and breathing resistance'], ['省钱', 'To save money'], ['保暖', 'To stay warm']], why: ['氦几乎不麻醉，密度也低。代价是减压更讲究，散热更快。', 'Helium barely intoxicates and is thin. In return, deco is stricter and you lose heat faster.'] },
      { q: ['在 100 米，一口气相当于水面的多少倍？', 'At 100 m, one breath uses how much gas compared with the surface?'], ok: 2, a: [['2 倍', '2 times'], ['5 倍', '5 times'], ['11 倍', '11 times'], ['100 倍', '100 times']], why: ['每 10 米加一个大气压，再加水面的一个，共 11 个。', 'One atmosphere per 10 m plus one at the surface makes 11.'] },
      { q: ['高压神经综合征最常见的诱因是？', 'What most often triggers HPNS?'], ok: 0, a: [['吸着高氦气，在百米以下下降太快', 'Descending too fast below 100 m on high helium'], ['上升太慢', 'Ascending too slowly'], ['水太冷', 'Cold water'], ['吃得太饱', 'Eating too much']], why: ['手抖就停下，让身体适应，或往上升一段。', 'If your hands shake, stop and adapt, or move up.'] },
      { q: ['深处越喘越憋，正确的做法是？', 'At depth you breathe harder but feel more starved.'], ok: 3, a: [['大口快速呼吸', 'Breathe fast and shallow'], ['加速往前游', 'Swim faster'], ['憋气', 'Hold your breath'], ['停止用力，慢慢长呼气', 'Stop working and exhale long and slow']], why: ['二氧化碳滞留只能靠停止用力和充分呼气来缓解。', 'Only stopping work and exhaling fully clears CO₂.'] },
      { q: ['换气前的核对顺序是？', 'Before switching gas you verify…'], ok: 1, a: [['换了再看', 'Switch first, look later'], ['深度、瓶身标签、打开阀门、确认在吸对的那一瓶', 'Depth, label, valve, then confirm you breathe the right one'], ['只看颜色', 'Just the colour'], ['问鱼', 'Ask a fish']], why: ['深潜里最常见的致命错误之一，就是在错误的深度吸了错误的气。', 'Breathing the wrong gas at the wrong depth is one of the most common fatal errors.'] },
      { q: ['百米潜水，减压通常占多少时间？', 'On a 100 m dive, how much time is decompression?'], ok: 2, a: [['几乎没有', 'Almost none'], ['和底部时间一样', 'Same as bottom time'], ['绝大部分', 'Most of the dive'], ['一分钟', 'One minute']], why: ['在底部几分钟，回来要用几十分钟甚至几小时。', 'Minutes at the bottom cost tens of minutes or hours on the way up.'] },
      { q: ['谁有权取消这次百米潜水？', 'Who may call off a 100 m dive?'], ok: 0, a: [['任何一个人，不需要理由', 'Anyone, with no reason given'], ['只有领队', 'Only the leader'], ['出钱的人', 'Whoever paid'], ['谁都不行', 'Nobody']], why: ['感觉不对就不下水。洞一直都在那里。', 'If it feels wrong, do not dive. The cave will still be there.'] },
      { q: ['在 60 米吸空气会怎样？', 'What happens breathing air at 60 m?'], ok: 1, a: [['没影响', 'Nothing'], ['氮醉严重，气体也太稠', 'Severe narcosis and very dense gas'], ['更省气', 'You use less gas'], ['减压更快', 'Deco is faster']], why: ['判断力大幅下降，呼吸费力，二氧化碳容易堆积。', 'Judgement collapses, breathing gets hard and CO₂ builds up.'] },
    ] };
})();
