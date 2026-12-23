// 混合气潜水员：自己配高氧和三混，知道每瓶气能用到多深，也认得出拿错的那一瓶。
(() => {
  const { key, deep, m1, depth, ask, bench, dropIn, spot, way, follow, go, swap, stops, examUp, need } = SchoolKit;
  const mixes = () => game.loadout.mixes || [], near = n => () => ({ near: n });
  const o2 = id => Math.round(GASES[id].fO2 * 100);
  // 能从水面一直吸到 45 米的三混；含氧比空气高、30 米还能用的高氧
  const deepMix = id => GASES[id].fHe > 0 && GASES[id].min === 0 && GASES[id].max >= 45;
  const richMix = id => GASES[id].fHe === 0 && o2(id) >= 28 && GASES[id].max >= 30;
  const worn = test => game.diver.tanks.find(t => !t.loop && test(t.gas))?.gas;
  const range = () => mixes().map(id => GASES[id].mix + (GASES[id].range === DILUENT_ONLY ? bi(' 不能直接呼吸', ' not breathable') : bi(' 可用 ', ' usable ') + GASES[id].min + '–' + GASES[id].max + ' m')).join('　');
  const shaft = spot([8, 9], 0);
  const wrongTank = c => { const i = c.d.tanks.findIndex(t => t.gas === 'ean'); if (i > 0) switchToTankIndex(i); audio.clank(.8); };
  const wait = (min, t, s, more) => ({ act: 'wait', t, s, hold: 3, coach: near(2.6), check: () => true, end: c => c.skip(min), live: c => bi(`停留中，时间快进 ${min} 分钟　`, `Skipping ${min} minutes　`) + m1(c.d.depth), ...more });
  const KIT = { stageMix: 2, mixes: ['m32-0', 'm21-35'], glow: 1 };

  SCHOOL_COURSES.mix = { overhead: true, limit: 46, questions: 5, need: 4, kit: {}, allow: ['line', 'swap', 'quick', 'pack', 'deco', 'battery', 'glow'],
    about: ['气瓶里装什么，决定你能去多深、待多久。先在岸上配气，再下水验证自己配得对不对。', 'What you put in a tank decides how deep you go and how long you stay. Blend it ashore, then test it in the water.'],
    lessons: [
      { id: '1', name: ['配一瓶高氧', 'Blend a nitrox tank'], limit: 33, goals: [['给自配瓶设定氧含量', 'Set the oxygen in a custom tank'], ['算出它最深能到多少米', 'Work out how deep it can go'], ['浮力背心漏气，在限深前刹住', 'Stop above the limit when your BCD fails']],
        steps: () => [
          bench(['加一瓶自配气', 'Add a custom tank'], ['在补给列表里找到「自配气瓶」，点 <b>＋</b>。', 'Find the custom tank in the supply list and tap <b>＋</b>.'], '[data-k="stageMix"][data-d="1"]', () => mixes().length > 0),
          bench(['把氧调到 36%', 'Set oxygen to 36%'], ['在上方「自配瓶」一栏把 O₂ 改成 <b>36</b>，He 保持 0。含氧越高，溶进身体的氮越少，可以待得更久。', 'In the custom tank row above, change O₂ to <b>36</b> and leave He at 0. More oxygen means less nitrogen in your body and more time below.'], '[data-mix-o2]', () => mixes().includes('m36-0'), { live: range }),
          { on: 'shore', act: 'ask', t: ['算出限深', 'Work out the limit'], ask: () => ({ q: ['氧分压超过 1.6 就可能抽搐。36% 的氧，最深能吸到多少米？（1.6 ÷ 0.36 ≈ 4.4 个大气压，水面占 1 个）', 'Above 1.6 bar of oxygen you may convulse. How deep can you breathe 36%? (1.6 ÷ 0.36 ≈ 4.4 atm, and the surface is 1 of them)'],
            opts: [['34 米', '34 m'], ['44 米', '44 m'], ['21 米', '21 m'], ['60 米', '60 m']], ok: 0, why: ['每 10 米加一个大气压。4.4 减去水面的 1，再乘 10，就是 34 米。配气越富氧，限深越浅。', 'Each 10 m adds one atmosphere. 4.4 minus 1, times 10, gives 34 m. The richer the mix, the shallower the limit.'] }) },
          dropIn(spot([0, 8], .72)),
          swap('m36-0', ['换上你配的气', 'Switch to your mix'], [`按 ${key.swap()} 换到 EAN36，看电脑上的免减压时间变长了多少。`, `Press ${key.swap()} for EAN36 and watch your no-deco time grow.`], { hold: 1.5, coach: near(2.6), focus: 'computer',
            start: c => { c.was = Math.round(c.d.ndl); }, live: c => bi(`免减压时间 ${Math.round(c.d.ndl ?? 0)} 分　吸空气时 ${c.was} 分`, `No-deco ${Math.round(c.d.ndl ?? 0)} min　${c.was} min on air`) }),
          follow(way([8, 9], 0, .25), { t: ['跟教练往下', 'Follow down'], s: ['脚下是通往 45 米的竖井，而你这瓶气只能到 34 米。', 'The shaft below drops to 45 m. Your tank is good only to 34 m.'] }),
          { act: 'sinking', alarm: true, t: ['背心漏光了，你在往下沉！', 'Your BCD dumped and you are sinking!'], s: [`34 米以下，这瓶气会毒死你。按 ${key.inf()} 充气刹住，再升回 28 米以浅。`, `Below 34 m this gas will poison you. Press ${key.inf()} to stop the fall, then get back above 28 m.`],
            start: c => { c.d.bcd = 0; c.d.vel.y = -1.2; audio.gear('gas'); }, hold: 1.5, coach: near(3), check: c => c.d.depth < 28 && Math.abs(c.d.lift) < 1.6, live: c => m1(c.d.depth) + ' / 34 m　' + bi('氧分压 ', 'PO₂ ') + c.d.po2.toFixed(2) },
        ] },
      { id: '2', name: ['去四十五米的气', 'Gas for 45 metres'], goals: [['加氦，配一瓶深处能用的三混', 'Add helium for a trimix that works deep'], ['深处发现吸错了气，立刻换掉', 'Catch the wrong gas at depth and switch'], ['上升时按深度换到高氧', 'Switch to rich gas on the way up']], kit: { stageMix: 1, mixes: ['m32-0'] },
        steps: () => [
          bench(['配一瓶能到 45 米的气', 'Blend for 45 metres'], ['减氧才能更深，加氦才不会醉。把 O₂ 调到 <b>21</b>，He 调到 <b>35</b>，看右边的适用深度。', 'Less oxygen goes deeper, and helium keeps your head clear. Set O₂ to <b>21</b> and He to <b>35</b>, then read the usable range.'], '[data-mix-o2],[data-mix-he]', () => mixes().some(deepMix), { act: 'blend', live: range }),
          bench(['带上回程的气', 'Bring gas for the way up'], ['再加一瓶「高氧减压」（EAN50）。它在 21 米以浅把氮和氦更快地洗出去。', 'Add an EAN50 tank. Above 21 m it washes out nitrogen and helium faster.'], '[data-k="stageEAN"][data-d="1"]', () => game.loadout.stageEAN > 0),
          dropIn(shaft),
          { ...swap(() => worn(deepMix), ['先换上三混', 'Trimix first'], [`按 ${key.swap()} 换到你配的那一瓶。`, `Press ${key.swap()} for the tank you blended.`]), coach: near(2.6) },
          follow(way([8, 9]), { t: ['下到 42 米', 'Descend to 42 m'], s: ['换成空气，这里已经开始醉了。', 'On air you would already be tipsy here.'] }),
          wait(9, ['停留 9 分钟', 'Stay 9 minutes'], ['时间快进，减压站会出现在电脑上。', 'Time skips ahead and a deco stop appears on your computer.']),
          { act: 'wrongGas', alarm: true, t: ['你吸错气瓶了！', 'You are on the wrong tank!'], s: [`嘴里是 EAN50！42 米处氧分压有 2.6，几十秒就会抽搐。按 ${key.swap()} 换回三混。`, `That is EAN50! At 42 m its oxygen is 2.6 bar, enough for convulsions within a minute. Press ${key.swap()} for trimix.`],
            start: wrongTank, hold: 1.5, coach: near(2.6), check: c => !c.d.outOfGas && deepMix(c.d.gasDef.id), live: c => bi('正在吸 ', 'Breathing ') + c.d.gasDef.mix + '　' + bi('氧分压 ', 'PO₂ ') + c.d.po2.toFixed(2) },
          go(18.5, 21.2, ['升到 21 米', 'Rise to 21 m'], ['看着天花板，慢慢来。', 'Watch the ceiling and take it slowly.'], { live: stops, act: 'decoTo', coach: near(2.6) }),
          swap('ean', ['现在才能换高氧', 'Now it is safe'], [`同一瓶气，在 42 米是毒，在 21 米是药。先看深度再按 ${key.swap()}。`, `Poison at 42 m, medicine at 21 m. Check depth, then press ${key.swap()}.`], { coach: near(2.6) }),
          { act: 'deco', t: ['做完减压', 'Finish your deco'], s: [`到站后按 ${key.deco()} 快进。`, `Press ${key.deco()} at a stop to fast-forward.`], coach: near(2.6), live: stops, check: c => c.d.plan.firstStop === 0 && !c.d.plan.pending && c.d.ceil <= 0 && c.d.depth < 6.6 },
        ] },
    ],
    items: { calc: ['计算限深', 'Maximum depth'], blend: ['岸上配气', 'Blending'], down: ['用对的气下潜', 'Descent on the right gas'], wrong: ['吸错气体', 'Wrong gas'], swap: ['按深度换气', 'Switching by depth'], up: ['减压与余气', 'Decompression and reserve'] },
    examKit: list => list.includes('blend') ? { stageMix: 2, mixes: ['m40-0', 'm40-0'], glow: 1 } : KIT,
    exam: list => need([
      { ...ask(['一瓶 EAN40，氧分压上限 1.6，最深能用到多少米？', 'EAN40 with a 1.6 bar limit. What is its maximum depth?'], [['30 米', '30 m'], ['40 米', '40 m'], ['21 米', '21 m'], ['50 米', '50 m']], 0, ['1.6 ÷ 0.40 = 4 个大气压，减去水面的 1 个，再乘 10，约 30 米。', '1.6 ÷ 0.40 = 4 atm. Minus the 1 at the surface, times 10, about 30 m.'], { on: 'shore', grade: 'calc', t: ['计算限深', 'Maximum depth'] }), act: 'ask' },
      bench(['配两瓶气', 'Blend two tanks'], ['一瓶三混：水面到 45 米都能用。一瓶高氧：含氧至少 28%，能用到 30 米。', 'One trimix usable from the surface to 45 m. One nitrox with at least 28% oxygen usable to 30 m.'], '', () => mixes().some(deepMix) && mixes().some(richMix),
        { act: 'blendTwo', grade: 'blend', limit: 150, live: range, fail: ['没有按时配好', 'Not blended in time'], note: () => mixes().map(id => GASES[id].mix).join(bi('、', ', ')) }),
      { ...dropIn(shaft), always: true, start(c) { if (!mixes().some(deepMix) || !mixes().some(richMix)) { Object.assign(game.loadout, KIT, { mixes: [...KIT.mixes] }); game.loadoutGrid = null; } c.plunge(shaft()); } },
      { ...follow(way([8, 9]), { t: ['下到四十米厅', 'Descend to the 40 m room'], s: ['在 30 米之前换上三混，全程不超过 46 米。', 'Be on trimix before 30 m. Never pass 46 m.'] }), act: 'sinkSwap', gas: () => worn(deepMix), grade: 'down', always: true, limit: 200,
        check(c) { while (c.leg < c.path.length && SchoolCoach.pos.distanceTo(c.path[c.leg]) < 1.5 && SchoolCoach.gap < 7) c.leg++; if (c.d.depth > 32 && !deepMix(c.d.gasDef.id)) c.fail('down', bi(`${m1(c.d.depth)} 还在吸 ${c.d.gasDef.mix}`, `Still on ${c.d.gasDef.mix} at ${m1(c.d.depth)}`)); return deepMix(c.d.gasDef.id) ? c.leg / c.path.length : Math.min(.9, c.leg / c.path.length); },
        fail: ['没有用三混按时到达', 'Did not arrive on trimix in time'], note: c => bi('最大深度 ', 'Max depth ') + m1(c.d.maxDepth) },
      wait(8, ['停留 8 分钟', 'Stay 8 minutes'], ['保持深度。', 'Hold your depth.'], { always: true }),
      { act: 'wrongGas', alarm: true, grade: 'wrong', limit: 12, t: ['处理它', 'Deal with it'], s: ['', ''], hold: 1, coach: near(2.6),
        start(c) { const t = c.d.tanks.find(t => !t.loop && richMix(t.gas)); if (t) switchToTankIndex(c.d.tanks.indexOf(t)); audio.clank(.8); }, check: c => deepMix(c.d.gasDef.id), fail: ['没有及时换回三混', 'Too slow to get back on trimix'], note: c => bi(`${Math.round(c.t)} 秒换回`, `Back on trimix in ${Math.round(c.t)} s`) },
      { act: 'ascendRich', grade: 'swap', limit: 200, t: ['上升并换气', 'Ascend and switch'], s: ['上升，在合适的深度换上你配的高氧。', 'Ascend and switch to your nitrox at a safe depth.'], coach: near(2.6), live: depth,
        check(c) { if (!richMix(c.d.gasDef.id)) return false; if (c.d.depth > c.d.gasDef.max + .5) c.fail('swap', bi(`在 ${m1(c.d.depth)} 就换了 ${c.d.gasDef.mix}`, `Switched to ${c.d.gasDef.mix} at ${m1(c.d.depth)}`)); return true; }, fail: ['没有按时换上高氧', 'No switch in time'], note: c => bi(`在 ${m1(c.d.depth)} 换上 ${c.d.gasDef.mix}`, `${c.d.gasDef.mix} at ${m1(c.d.depth)}`) },
      examUp(40, true),
    ], list),
    quiz: [
      { q: ['同样去 25 米，EAN32 比空气好在哪？', 'At 25 m, what does EAN32 give you over air?'], ok: 1, a: [['能下得更深', 'You can go deeper'], ['氮少，免减压时间更长', 'Less nitrogen, so more no-deco time'], ['气瓶更耐用', 'The tank lasts longer'], ['完全不会减压病', 'No risk of decompression sickness']], why: ['含氧高只换来时间，深度上限反而更浅。', 'Extra oxygen buys time. The depth limit gets shallower.'] },
      { q: ['想去更深的地方，氧含量应该？', 'To go deeper, the oxygen share should be…'], ok: 0, a: [['调低', 'Lower'], ['调高', 'Higher'], ['不用变', 'Unchanged'], ['越高越安全', 'As high as possible']], why: ['深度越大，同样比例的氧分压越高。超过 1.6 就有抽搐的危险。', 'The same share gives more oxygen pressure with depth. Past 1.6 bar convulsions become likely.'] },
      { q: ['往气里加氦，主要是为了什么？', 'Why add helium?'], ok: 2, a: [['升得更快', 'To ascend faster'], ['省钱', 'To save money'], ['减轻氮醉，深处呼吸更顺畅', 'Less narcosis and easier breathing at depth'], ['提高含氧量', 'To raise the oxygen']], why: ['氦几乎不麻醉，气体也更稀薄。', 'Helium barely intoxicates and is much thinner.'] },
      { q: ['一瓶气标着「适用 16–80 m」，在 5 米能吸吗？', 'A tank says usable 16–80 m. May you breathe it at 5 m?'], ok: 3, a: [['可以，浅水都安全', 'Yes, shallow is always safe'], ['可以，少吸几口', 'Yes, a few breaths'], ['只要慢慢吸', 'If you breathe slowly'], ['不行，氧太少会昏迷', 'No, too little oxygen: you would black out']], why: ['含氧低的气在浅水不够维持意识，要先用别的气下潜。', 'A lean mix cannot keep you conscious in the shallows. Descend on another gas first.'] },
      { q: ['在 40 米发现自己吸的是 EAN50。', 'At 40 m you notice you are breathing EAN50.'], ok: 0, a: [['立刻换到适合这个深度的气', 'Switch at once to a gas for this depth'], ['吸完这瓶再说', 'Finish the tank first'], ['憋住气', 'Hold your breath'], ['冲向水面', 'Bolt to the surface']], why: ['氧分压约 2.5，随时可能抽搐。先换气，再想怎么会拿错。', 'Oxygen is about 2.5 bar and convulsions can hit any moment. Switch first, investigate later.'] },
      { q: ['换气之前要核对什么？', 'What do you verify before switching gas?'], ok: 1, a: [['气瓶的颜色', 'The tank colour'], ['现在的深度，和这瓶气的适用深度', 'Your depth and the usable range of that tank'], ['潜伴的表情', 'Your buddy\'s face'], ['水温', 'The temperature']], why: ['同一瓶气，在一个深度是药，在另一个深度是毒。', 'The same gas heals at one depth and kills at another.'] },
      { q: ['配好的气瓶为什么要在下水前再看一遍？', 'Why check a blended tank again before the dive?'], ok: 2, a: [['为了拍照', 'For a photo'], ['让气混匀', 'To stir the gas'], ['配错的气没有颜色也没有气味', 'A wrong mix has no colour and no smell'], ['减轻重量', 'To shed weight']], why: ['只有数字能告诉你里面是什么。', 'Only the numbers tell you what is inside.'] },
    ] };
})();
