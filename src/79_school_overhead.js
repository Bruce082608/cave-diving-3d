// 洞口、初级洞穴、完全洞穴：头顶有岩石之后，出了事不能直接往上走。
(() => {
  const { key, at, node, deep, m1, bar, out, depth, away, dive, examJump, read, ask, follow, way, spot, home, go, panic, shareGas, lamp, grab, laid, leave, up, examUp, need } = SchoolKit;
  const line = ['line'], inside = d => out(d.pos) > 0;
  // 被水流冲离主绳：往洞壁一侧推，推向离绳更远的方向
  const shove = c => {
    const p = new THREE.Vector3(), near = LineIndex.nearest(c.d.pos, 8, p), dir = near ? c.d.pos.clone().sub(p).setY(0) : new THREE.Vector3(1, 0, 0);
    if (dir.lengthSq() < .05) dir.set(near.seg.b.z - near.seg.a.z, 0, near.seg.a.x - near.seg.b.x);
    c.event.start('drift', { dir: dir.normalize() });
  };

  // =============== 洞口潜水员 ===============
  const enterCavern = () => follow(() => [at(15, 2.6, 9), ...way([0, 6], .5, .62)()], { t: ['跟教练到洞口', 'Follow to the entrance'],
    s: ['洞口那块牌子上写着「停」。从现在起，你要学的是在它后面怎么活着回来。', 'The sign at the entrance says STOP. From now on you learn how to come back alive from behind it.'] });
  const layIn = (min, more) => ({ act: 'lay', to: () => node(6), t: ['边游边放线', 'Lay line as you swim'],
    s: [`朝洞里游，线会从线轴上自己放出来。至少放 ${min} 米，别让绳子绷在岩角上。`, `Swim in and the reel pays out behind you. Lay at least ${min} m.`],
    coach: () => ({ at: node(6), lead: true }), check: c => Math.min(1, laid(c.d) / min), live: c => bi(`已布线 ${Math.round(laid(c.d))} m　`, `Line out ${Math.round(laid(c.d))} m　`) + depth(c), ...more });
  const tieOn = more => ({ act: 'reel', t: ['系好线头', 'Tie off your line'], s: [`按 ${key.reel()} 拿出线轴，把线头系在洞口的岩石上。这根线从阔水域一直连到你手里。`, `Press ${key.reel()} to take out the reel and tie off at the entrance. This line runs from open water to your hand.`],
    check: c => c.d.reel.laying, ...more });
  const tieEnd = more => ({ act: 'tie', t: ['系住线尾', 'Tie the end'], s: [`再按一次 ${key.reel()}，把线尾固定住。`, `Press ${key.reel()} again to fix the end.`], check: c => !c.d.reel.laying, ...more });
  // 气在漏，自己判断什么时候掉头。越过转身压力还往里走，教练会拦下来。
  const turnAt = (turn, rate, more) => ({ act: 'turn', turn, start(c) { c.path = way([0, 1], .3, 1)(); c.leg = 0; c.far = 0; c.event.start('leak', { rate, floor: 30 }); },
    coach: c => ({ at: c.path[Math.min(c.leg, c.path.length - 1)], lead: true }),
    check(c) {
      while (c.leg < c.path.length && SchoolCoach.pos.distanceTo(c.path[c.leg]) < 1.4 && SchoolCoach.gap < 6) c.leg++;
      const o = out(c.d.pos), b = c.d.tanks[0].bar; c.far = Math.max(c.far, o);
      if (b < turn - 25 && !c.told && !more?.grade) { c.told = true; UI.toast(bi('你已经越过转身压力了，马上掉头！', 'You are past your turn pressure. Turn now!'), 'bad', 4000); }
      if (more?.grade && b < turn - 25) { c.fail(more.grade, bi(`剩 ${Math.round(b)} bar 还在往里游`, `Still heading in at ${Math.round(b)} bar`)); return 1; }
      return b <= turn + 6 && o < c.far - 2.5;
    }, ...more });

  SCHOOL_COURSES.cavern = { overhead: true, limit: 30, questions: 5, need: 4, kit: { reel: 2 }, allow: [...line, 'reel', 'quick'],
    about: ['站在洞口往里看。学会布线、守住三分之一的气，还有在什么都看不见时摸着绳子出来。', 'Look into the dark from the entrance. Learn to run line, guard your thirds, and feel your way out blind.'],
    lessons: [
      { id: '1', name: ['一根回家的线', 'A line back home'], goals: [['从阔水域开始布线', 'Run a line from open water'], ['握着绳游', 'Swim holding the line'], ['被绳缠住时，别挣扎', 'Do not fight an entangling line']],
        steps: () => [dive(), enterCavern(),
          read(['洞口三条规矩', 'Three cavern rules'], ['第一，永远有一根线连着阔水域。第二，永远看得见入口的光。第三，最多用掉三分之一的气就掉头。', 'One: a continuous line to open water. Two: always see the entrance light. Three: turn after using one third of your gas.']),
          tieOn(), layIn(16),
          { alarm: true, act: 'snag', t: ['你被绳缠住了！', 'You are tangled!'], s: [`线绕在你的气瓶阀上，越扯越紧。别转身，别猛拽：按住 ${key.cut()} 用线剪剪断它。`, `The line has wrapped your tank valve and tightens as you pull. Do not turn or yank. Hold ${key.cut()} to cut it.`],
            start: c => c.event.start('snag'), check: c => !c.event.get('snag') },
          tieEnd({ t: ['重新系好', 'Re-tie the line'] }),
          grab(['抓住你布的线', 'Hold your line'], [`靠近那条金色的线，按 ${key.line()} 握住。手不离绳，就不会迷路。`, `Move close to the golden line and press ${key.line()}. With a hand on the line you cannot get lost.`]),
          home(['沿线出洞', 'Follow it out'], ['握着绳往光的方向游，回到阔水域。', 'Hold the line and swim toward the light until you reach open water.'], { grip: true })] },
      { id: '2', name: ['三分之一', 'The rule of thirds'], goals: [['算出转身压力', 'Work out your turn pressure'], ['自己盯表，到点就掉头', 'Watch the gauge and turn on time'], ['气在漏，还得冷静地出来', 'Leave calmly while gas leaks away']],
        from: spot([0, 1], .45),
        steps: () => [
          turnAt(153, 2.6, { alarm: true, focus: 'pressure', t: ['自己盯住压力表', 'Watch your own gauge'], s: ['满瓶 230，去程用三分之一，回程三分之一，留三分之一给意外，所以 153 bar 必须掉头。你的二级头在漏气，教练会一直往里游，不会提醒你。', 'From 230: a third in, a third out, a third for trouble. So you turn at 153 bar. Your regulator is leaking, and your instructor will swim on without reminding you.'] }),
          home(['还在漏，快出去', 'Still leaking. Get out'], ['剩下的气足够出去，前提是你不慌。沿主绳往外游。', 'You have enough to get out, as long as you do not panic. Follow the main line.'], { alarm: true })] },
        
      { id: '3', name: ['闭着眼睛出洞', 'Out with your eyes shut'], goals: [['泥沙扬起时先抓绳', 'Grab the line before the silt closes in'], ['零能见度沿绳出洞', 'Exit by touch in zero visibility'], ['用绳上的箭头认方向', 'Read direction from line arrows']],
        from: spot([0, 1], .45),
        steps: () => [
          follow(way([0, 1], .3, .92), { t: ['沿主绳进洞', 'Follow the main line in'], s: ['跟着教练，让主绳一直在手边。光越来越暗了。', 'Follow your instructor and keep the main line within reach. The light is fading.'] }),
          grab(['泥沙扬起来了！', 'Silt-out!'], [`有人踢到了洞底，几秒钟后就什么都看不见。现在就按 ${key.line()} 抓住主绳！`, `Someone kicked the bottom. In seconds you will see nothing. Press ${key.line()} and grab the main line now!`], { alarm: true, start: c => c.event.start('silt') }),
          panic(['看不见自己的手', 'You cannot see your hand'], [`灯光照出去只有一团黄雾。绳子还在你手里，这就够了。按住 ${key.calm()} 稳住。`, `Your light hits a wall of yellow fog. The line is still in your hand, and that is enough. Hold ${key.calm()}.`], { level: .8 }),
          home(['摸着绳子出去', 'Feel your way out'], ['手别离开绳子。屏幕上的线箭头永远指向出口，沿它一点点挪出去。', 'Never let go. The line arrow always points to the exit. Move along it, a little at a time.'], { alarm: true, grip: true, coach: () => ({ near: 2 }), end: c => c.event.stop('silt') })] },
    ],
    items: { check: ['气量计算', 'Gas planning'], down: ['下潜与限深', 'Descent and depth limit'], line: ['布线进洞', 'Running line'], turn: ['按时转身', 'Turning on time'], blind: ['零能见度出洞', 'Zero-visibility exit'], up: ['安全停留与余气', 'Safety stop and reserve'] },
    exam: list => need([
      ask(['两人同行，你有 210 bar，潜伴有 180 bar，气瓶一样大。按三分之一规则，全队最多各用多少气就要掉头？', 'You have 210 bar and your buddy 180, same tanks. By thirds, how much may each use before the team turns?'], [['60 bar', '60 bar'], ['70 bar', '70 bar'], ['90 bar', '90 bar'], ['130 bar', '130 bar']], 0,
        ['全队按气最少的人来算：180 的三分之一是 60。', 'The team plans on the diver with the least gas: one third of 180 is 60.'], { on: 'shore', grade: 'check', t: ['气量计算', 'Gas planning'] }),
      examJump(30),
      { ...go(8, 16, ['下潜到洞口深度', 'Descend to entrance depth'], ['下到 8 至 16 米，全程不超过 30 米。', 'Descend to 8–16 m and never pass 30 m.']), grade: 'down', always: true, limit: 120, coach: () => ({ at: at(17, 2.7, 11) }), fail: ['没有按时到达', 'Too slow'], note: c => bi('最大深度 ', 'Max depth ') + m1(c.d.maxDepth) },
      { ...follow(() => [at(16, 2.6, 10), ...way([0, 6], .5, .62)()]), only: 'line', t: ['到洞口集合', 'Meet at the entrance'], s: ['跟考官到左侧洞口。', 'Follow the examiner to the entrance.'] },
      tieOn({ only: 'line', limit: undefined, s: ['从洞口开始布线。', 'Start your line at the entrance.'] }),
      { ...layIn(16), grade: 'line', limit: 120, s: ['往里布线 16 米以上。', 'Lay more than 16 m into the cavern.'], fail: ['没有按时布完线', 'Line not laid in time'], note: c => bi(`布线 ${Math.round(laid(c.d))} m`, `${Math.round(laid(c.d))} m laid`) },
      tieEnd({ only: 'line' }),
      home(['回到阔水域', 'Return to open water'], ['沿线退出来。', 'Follow your line out.'], { only: 'line' }),
      follow(() => [at(17, -2.9, 10), ...way([0, 1], .38, .5)()], { always: true, t: ['到主绳入口', 'Go to the main line'], s: ['跟考官到主绳入口。', 'Follow the examiner to the main line.'] }),
      turnAt(153, 1.9, { grade: 'turn', focus: 'pressure', t: ['跟考官进洞', 'Follow the examiner in'], s: ['主绳方向，进洞。', 'Head in along the main line.'], note: c => bi(`在 ${Math.round(c.d.tanks[0].bar)} bar 掉头`, `Turned at ${Math.round(c.d.tanks[0].bar)} bar`), end: c => c.event.stop('leak') }),
      follow(way([0, 1], .62, .92), { only: 'blind', t: ['继续向里', 'Continue in'], s: ['跟着考官，保持在主绳旁。', 'Stay with the examiner and near the main line.'] }),
      home(['处理它', 'Deal with it'], ['回到阔水域。', 'Get back to open water.'], { grade: 'blind', alarm: true, limit: 200, start: c => c.event.start('silt'), end: c => c.event.stop('silt'), coach: () => ({ near: 2 }), live: () => '', fail: ['没能在规定时间内出洞', 'Did not get out in time'], note: c => bi(`${Math.round(c.t)} 秒出洞`, `Out in ${Math.round(c.t)} s`) }),
      { ...home(['回到阔水域', 'Return to open water'], ['先出洞。', 'Leave the cave first.']), always: true },
      examUp(60),
    ], list),
    quiz: [
      { q: ['在洞口潜水时，什么时候必须掉头？', 'When must you turn in a cavern?'], ok: 0, a: [['入口的光快看不见了，或任何人用到转身压力', 'When entrance light fades or anyone hits turn pressure'], ['气瓶见底时', 'When the tank is empty'], ['拍够照片时', 'When you have enough photos'], ['电脑没电时', 'When the computer dies']], why: ['两个条件任何一个先到都要掉头。洞口潜水的边界是自然光能照到的地方。', 'Whichever comes first. A cavern dive ends where daylight ends.'] },
      { q: ['三分之一规则里，最后那三分之一是留给谁的？', 'Who is the last third for?'], ok: 1, a: [['多玩一会儿', 'Extra sightseeing'], ['意外，包括潜伴没气的时候', 'Emergencies, including a buddy out of gas'], ['在水面吹浮力背心', 'Inflating the BCD at the surface'], ['还给租瓶店', 'The rental shop']], why: ['最远处潜伴断气，两人要靠你这一份气一起出来。', 'If your buddy runs out at the farthest point, both of you exit on your reserve.'] },
      { q: ['布线时，第一个系点应该在哪？', 'Where does the first tie-off go?'], ok: 2, a: [['洞里最漂亮的地方', 'The prettiest spot inside'], ['随便哪里', 'Anywhere'], ['能直接上升到水面的阔水域', 'Open water with direct access to the surface'], ['潜伴的脚蹼上', 'Your buddy\'s fin']], why: ['线的意义是把你带回能上升的地方。起点在洞里，等于没有出口。', 'The line must lead to where you can ascend. A line starting inside leads nowhere.'] },
      { q: ['泥沙突然扬起，你离主绳一臂远。', 'Silt billows up and the line is an arm away.'], ok: 0, a: [['立刻抓住主绳，再想别的', 'Grab the line first, then think'], ['快速游出泥沙', 'Sprint out of the silt'], ['关灯等一会儿', 'Turn off the light and wait'], ['往上浮', 'Go up']], why: ['能见度几秒就会归零。先摸到绳，你就还有出口。', 'Visibility drops to zero in seconds. With a hand on the line you still have an exit.'] },
      { q: ['被引导绳缠住，第一反应应该是？', 'You are tangled in line. First reaction?'], ok: 3, a: [['转圈甩开', 'Spin to shake it off'], ['用力往前冲', 'Charge forward'], ['扔掉气瓶', 'Drop your tank'], ['停住，别转身，慢慢解或剪断', 'Stop, do not turn, free it slowly or cut it']], why: ['转身只会越缠越紧。停下来，弄清缠在哪，再动手。', 'Turning wraps it tighter. Stop, find the snag, then act.'] },
      { q: ['为什么洞里要贴着轻轻踢水？', 'Why kick gently in a cave?'], ok: 1, a: [['省电', 'To save battery'], ['免得把洞底的泥沙踢起来', 'To avoid stirring silt'], ['显得专业', 'To look professional'], ['让鱼靠近', 'To attract fish']], why: ['一脚重踢就能毁掉整条通道的能见度，几个小时都不会散。', 'One hard kick can ruin visibility for hours.'] },
      { q: ['洞口潜水至少要带几支灯？', 'How many lights, at minimum, for a cavern dive?'], ok: 1, a: [['不用带', 'None'], ['两支', 'Two'], ['用手机就行', 'A phone will do'], ['一支，省着用', 'One, used sparingly']], why: ['一支坏了还有一支。进入真正的洞穴时要带三支。', 'One can fail. For real caves you carry three.'] },
      { q: ['队里有人想掉头，但没有理由。', 'A teammate wants to turn but gives no reason.'], ok: 0, a: [['全队立刻掉头，不追问', 'The whole team turns, no questions asked'], ['说服他再坚持一下', 'Talk them into continuing'], ['让他自己回去', 'Send them back alone'], ['投票决定', 'Take a vote']], why: ['任何人、任何时候、任何理由都可以结束潜水。这条规矩救过很多人。', 'Any diver may end any dive for any reason. That rule has saved many lives.'] },
    ] };

  // =============== 初级洞穴潜水员 ===============
  const toHall = (from, to, t, s, more) => follow(way([0, 1, 2], from, to), { t, s, ...more });
  const findLine = more => ({ act: 'find', alarm: true, t: ['你丢了主绳！', 'You lost the line!'],
    s: [`一股水流把你推开，四周全是泥沙。先按住 ${key.calm()} 停下，再贴着洞底慢慢找那条白绳。摸到就按 ${key.line()} 抓牢。`, `A surge pushed you away and silt is everywhere. Stop and hold ${key.calm()} first. Then search along the floor for the white line and press ${key.line()} to grab it.`],
    start(c) { c.event.start('silt'); shove(c); c.event.start('alone'); },
    check: c => c.t > 2 && c.d.onLine && !!c.d.lineInfo?.seg.line.permanent,
    live(c) { const p = new THREE.Vector3(), n = c.t > 25 && LineIndex.nearest(c.d.pos, 12, p); if (!n) return bi(`失去主绳 ${Math.floor(c.t)} 秒`, `Off the line for ${Math.floor(c.t)} s`); const up = p.y - c.d.pos.y;
      return bi(`绳子离你约 ${n.dist.toFixed(1)} m，${up < -.6 ? '在下方' : up > .6 ? '在上方' : '差不多同一深度'}`, `The line is about ${n.dist.toFixed(1)} m away, ${up < -.6 ? 'below you' : up > .6 ? 'above you' : 'level with you'}`); },
    end(c) { c.event.stop('silt'); c.event.stop('alone'); }, ...more });
  // 找走失的潜伴：他关了灯停在训练厅的另一侧
  const findBuddy = more => ({ act: 'buddy', alarm: true, t: ['教练不见了！', 'Your instructor is missing!'],
    s: [`回头一看，身后没有人。从主绳上系一条搜索线（${key.reel()}），用灯扫过洞厅找他。最多找 3 分钟，气不能动用自己的储备。`, `You look back and nobody is there. Tie a search line to the main line (${key.reel()}) and sweep the room with your light. Three minutes at most.`],
    start(c) { c.spot = node(2).add(new THREE.Vector3(-3.5, -.6, 6)); c.event.start('alone'); SchoolCoach.place(c.spot); c.lost = true; },
    coach: c => ({ at: c.spot }),
    check(c) { if (c.d.pos.distanceTo(c.spot) < 6) c.event.stop('alone'); return c.d.pos.distanceTo(c.spot) < 2.6; },
    live: c => bi(`已经找了 ${Math.floor(c.t)} 秒`, `Searching for ${Math.floor(c.t)} s`), end: c => c.event.stop('alone'), ...more });

  SCHOOL_COURSES.intro = { overhead: true, limit: 30, questions: 5, need: 4, kit: { reel: 2, glow: 1, bat: 1 }, allow: [...line, 'reel', 'glow', 'battery', 'quick', 'retrieve'],
    about: ['这里没有阳光，也没有直接上浮的路。灯灭、丢绳、断气、走散，每一样都会遇到。', 'No sunlight and no direct way up. Lights fail, lines vanish, gas stops, buddies disappear. You will face all of it.'],
    lessons: [
      { id: '1', name: ['三支灯', 'Three lights'], goals: [['主灯灭了，摸黑打开备用灯', 'Switch to a backup light in the dark'], ['任何一支灯坏了就结束潜水', 'End the dive after any light failure'], ['黑暗里压住惊慌', 'Control panic in total darkness']],
        from: spot([0, 1], .5),
        steps: () => [
          toHall(.15, .8, ['沿主绳进洞', 'Follow the main line'], ['从转角开始就没有阳光了。跟着教练，主绳始终在手边。', 'Past the bend there is no sunlight. Follow your instructor and keep the main line close.']),
          lamp(['主灯灭了！', 'Your light died!'], [`眼前一片漆黑。先别动，按 ${key.backup()} 打开备用灯。`, `Total darkness. Do not move. Press ${key.backup()} for your backup light.`]),
          panic(['黑暗贴着你的脸', 'The dark presses in'], [`只剩一道昏黄的光，你听得见自己的心跳。按住 ${key.calm()}，把呼吸放慢。`, `Only a dim beam is left and you can hear your own heart. Hold ${key.calm()} and slow down.`], { level: .9 }),
          grab(['抓住主绳，回家', 'Take the line, go home'], [`灯坏一支，这一潜就结束了。按 ${key.line()} 握住主绳。`, `One failed light ends the dive. Press ${key.line()} to hold the main line.`]),
          { ...home(['沿绳往外走', 'Follow the line out'], ['往出口方向移动。', 'Move toward the exit.'], { grip: true }), check(c) { return out(c.d.pos) < Math.max(18, c.from - 12); } },
          lamp(['备用灯也灭了！', 'The backup died too!'], [`这就是要带三支灯的原因。手别松绳，再按 ${key.backup()} 换最后一支。`, `This is why you carry three. Keep hold of the line and press ${key.backup()} for the last one.`]),
          home(['最后一支灯', 'The last light'], ['它要撑到你出去。别停。', 'It has to last until you are out. Keep moving.'], { alarm: true, grip: true })] },
      { id: '2', name: ['丢了主绳', 'Lost line'], goals: [['先停下，再找绳', 'Stop first, then search'], ['在泥沙里摸回主绳', 'Find the main line through silt'], ['找到以后立刻出洞', 'Leave as soon as you have it']],
        from: spot([0, 1], .5),
        steps: () => [
          toHall(.15, 1, ['跟教练到风铃厅', 'Follow to the first room'], ['一直走到第一个洞厅。留意主绳在你的哪一侧、哪个深度。', 'Swim to the first room. Note which side of you the line is on, and how deep.']),
          findLine(),
          panic(['抓到了，先别松手', 'You have it. Hold on'], [`手在抖，气在飞快地减少。握紧绳子，按住 ${key.calm()}。`, `Your hands shake and gas is racing away. Grip the line and hold ${key.calm()}.`], { level: .75 }),
          home(['直接出洞', 'Exit now'], ['找回主绳后不再继续潜水。沿绳出去。', 'After a lost line the dive is over. Follow the line out.'], { grip: true })] },
      { id: '3', name: ['在黑暗里共用一口气', 'Sharing gas in the dark'], goals: [['洞里断气，去找潜伴', 'Reach your buddy when gas fails'], ['共用气源沿绳出洞', 'Exit on shared gas along the line'], ['泥沙里保持触碰', 'Stay in contact in zero visibility']],
        from: spot([0, 1], .5),
        steps: () => [
          toHall(.15, .85, ['沿主绳进洞', 'Follow the main line'], ['跟紧教练。', 'Stay close to your instructor.']),
          shareGas(['吸不到气了！', 'No gas!'], [`头顶是岩石，往上没有出路。游向教练，按 ${key.take()} 接过他的长管。`, `There is rock above you and no way up. Swim to your instructor and press ${key.take()} for the long hose.`]),
          { t: ['稳住，贴紧他', 'Settle and stay close'], s: ['两个人现在用同一瓶气。先喘几口，再动。', 'Two people now breathe from one tank. Take a few breaths before moving.'], act: 'wait', hold: 3, coach: () => ({ near: 1.5 }), check: c => c.sharing },
          home(['一起沿绳出洞', 'Exit together'], [`泥沙涌上来了。按 ${key.line()} 握住主绳，和教练保持在一臂之内，慢慢往外挪。`, `Silt is rolling in. Press ${key.line()} to hold the line, stay within arm's reach and work your way out.`], { alarm: true, coach: () => ({ near: 1.5 }), start: c => { c.hose = 5; c.event.start('silt', { sec: 24 }); }, live: c => away(c) + bi('　间距 ', '　Gap ') + m1(SchoolCoach.gap) }),
        ] },
      { id: '4', name: ['队友走失', 'Lost buddy'], goals: [['发现身后没人了', 'Notice when nobody follows'], ['系一条搜索线去找', 'Search on a tied-off line'], ['限时搜索，保住自己的气', 'Limit the search and keep your reserve']],
        from: spot([0, 1], .5),
        steps: () => [
          toHall(.15, 1, ['跟教练到风铃厅', 'Follow to the first room'], ['两人保持能看见对方灯光的距离。', 'Stay close enough to see each other\'s lights.']),
          findBuddy(),
          read(['找到他了', 'You found him'], ['他的灯坏了，停在原地等你。走失的人停住不动，找的人才有机会。', 'His light failed and he waited in place. A lost diver who stays put can be found.']),
          home(['带他出去', 'Lead the way out'], ['沿主绳出洞，每隔一会儿回头看看他还在不在。', 'Follow the main line out and keep checking that he is behind you.'])] },
    ],
    items: { check: ['六分之一规则', 'Rule of sixths'], down: ['限深与进洞', 'Depth limit and entry'], light: ['灯具失效', 'Light failure'], lost: ['丢绳找绳', 'Lost line'], air: ['洞内共用气源', 'Gas sharing in the cave'], up: ['安全停留与余气', 'Safety stop and reserve'] },
    exam: list => need([
      ask(['初级洞穴潜水用双瓶时，只能用掉总气量的六分之一就掉头。230 bar 的转身压力是？', 'Intro cave divers on doubles turn after one sixth. What is the turn pressure from 230 bar?'], [['约 192 bar', 'About 192 bar'], ['约 153 bar', 'About 153 bar'], ['约 115 bar', 'About 115 bar'], ['约 38 bar', 'About 38 bar']], 0,
        ['230 的六分之一约 38，剩 192 就要掉头。刚进洞的潜水员要留更多余量。', 'One sixth of 230 is about 38, so you turn at 192. New cave divers keep a bigger reserve.'], { on: 'shore', grade: 'check', t: ['六分之一规则', 'Rule of sixths'] }),
      examJump(30),
      { ...toHall(.15, .8, ['沿主绳进洞', 'Enter along the main line'], ['跟考官进洞，全程不超过 30 米。', 'Follow the examiner in. Never pass 30 m.']), grade: 'down', always: true, limit: 260, fail: ['没有按时到位', 'Too slow'], note: c => bi('最大深度 ', 'Max depth ') + m1(c.d.maxDepth) },
      lamp(['处理它', 'Deal with it'], ['', ''], { grade: 'light', limit: 12, fail: ['12 秒内没有打开备用灯', 'No backup light within 12 s'], note: c => bi(`${c.t.toFixed(0)} 秒恢复照明`, `Light restored in ${c.t.toFixed(0)} s`) }),
      follow(way([1, 2], .3, 1), { only: 'lost', t: ['继续到洞厅', 'Continue to the room'], s: ['跟着考官。', 'Follow the examiner.'] }),
      findLine({ grade: 'lost', limit: 110, s: ['找回主绳。', 'Find the main line.'], fail: ['没能在规定时间内找回主绳', 'Main line not found in time'], note: c => bi(`${Math.round(c.t)} 秒找回主绳`, `Line found in ${Math.round(c.t)} s`) }),
      shareGas(['处理它', 'Deal with it'], ['', ''], { grade: 'air', limit: 26, start: c => { c.memo.shared = c.t; }, late: c => !c.sharing, fail: ['没有及时接到气源', 'Did not reach shared gas in time'], note: c => bi(`${Math.round(c.t)} 秒接上气`, `On gas in ${Math.round(c.t)} s`) }),
      home(['带着考官出洞', 'Exit the cave'], ['回到阔水域。', 'Return to open water.'], { always: true, start: c => { c.hose = 5; }, coach: () => ({ near: 1.8 }), end: c => c.reopen() }),
      examUp(60),
    ], list),
    quiz: [
      { q: ['进入洞穴至少要带几支灯？', 'How many lights must you carry into a cave?'], ok: 2, a: [['1 支', 'One'], ['2 支', 'Two'], ['3 支', 'Three'], ['看心情', 'Depends on your mood']], why: ['一支主灯，两支备用。任何一支失效都要结束潜水。', 'One primary and two backups. Any failure ends the dive.'] },
      { q: ['发现自己丢了主绳，第一件事是？', 'You realise the line is gone. First step?'], ok: 1, a: [['快速往来路游', 'Rush back the way you came'], ['停下来，稳住呼吸', 'Stop and steady your breathing'], ['关掉灯省电', 'Switch off the light'], ['大声呼救', 'Shout for help']], why: ['越乱游离绳越远，还会踢起更多泥沙。停下来，绳子多半就在几米内。', 'Swimming blindly takes you further away and stirs silt. Stop. The line is usually only metres off.'] },
      { q: ['在洞里共用气源出洞时，谁走在前面？', 'Sharing gas out of a cave, who goes first?'], ok: 0, a: [['没气的人，供气的人跟在后面', 'The diver without gas, with the donor behind'], ['供气的人，拉着对方', 'The donor, pulling the other'], ['并排游', 'Side by side'], ['谁都行', 'Either one']], why: ['没气的人在前面，速度由他定，供气的人看得见他，长管也不会被扯脱。', 'The receiver sets the pace, the donor can watch them, and the hose does not get pulled.'] },
      { q: ['初级洞穴潜水员不该做的是？', 'What should an intro cave diver not do?'], ok: 3, a: [['沿主绳原路返回', 'Return along the main line'], ['带三支灯', 'Carry three lights'], ['提前掉头', 'Turn early'], ['离开主绳钻进支洞', 'Leave the main line for a side passage']], why: ['离开主绳需要跳线和复杂导航，那是下一级的内容。', 'Leaving the main line needs jumps and complex navigation, which come at the next level.'] },
      { q: ['找走失的潜伴时，找到什么时候为止？', 'How long do you search for a lost buddy?'], ok: 1, a: [['找到为止', 'Until you find them'], ['到出发前约定的时间，或自己的气用到出洞所需的量', 'Until the agreed time or until your exit gas limit'], ['5 秒', 'Five seconds'], ['直到灯没电', 'Until your light dies']], why: ['搜索不能动用自己出洞的气。多一个遇难者，谁也救不了。', 'Never search on your exit gas. A second victim helps no one.'] },
      { q: ['绳上的线箭头指向哪里？', 'Where do line arrows point?'], ok: 0, a: [['最近的出口', 'The nearest exit'], ['洞穴最深处', 'The deepest point'], ['北方', 'North'], ['下一支灯', 'The next light']], why: ['看不见时，用手指摸箭头的尖端就知道该往哪走。', 'In the dark you can feel the tip and know which way is out.'] },
      { q: ['主灯突然熄灭，你该先做什么？', 'Your primary light goes out. What first?'], ok: 2, a: [['拆开主灯修理', 'Open it and repair it'], ['往前游找光', 'Swim ahead to find light'], ['打开备用灯，抓住主绳', 'Turn on a backup and take the line'], ['等潜伴发现', 'Wait to be noticed']], why: ['先恢复照明，再确认出口，然后通知潜伴一起掉头。', 'Restore light, confirm the exit, then signal and turn together.'] },
      { q: ['双瓶总气量用六分之一就掉头，是因为？', 'Why turn after only one sixth on doubles?'], ok: 1, a: [['气瓶太重', 'Tanks are heavy'], ['新手耗气不稳定，需要更大的余量', 'New cave divers use gas unpredictably and need more reserve'], ['规定而已，没有原因', 'Just a rule'], ['洞里气压低', 'Cave pressure is lower']], why: ['紧张时耗气可以翻倍。余量越多，犯错后越有时间补救。', 'Stress can double your gas use. More reserve buys time to fix mistakes.'] },
    ] };

  // =============== 完全洞穴潜水员 ===============
  const clip = more => ({ act: 'clip', t: ['把侧挂瓶挂在主绳上', 'Clip the stage to the line'], s: [`靠近主绳，按 ${key.clip()} 把侧挂瓶挂上去。它就是你回程的保险。`, `Move to the main line and press ${key.clip()} to clip off the stage tank. It is your insurance for the way back.`], check: () => game.staged.length > 0, ...more });
  const pickUp = more => ({ act: 'pick', to: () => game.staged[0]?.np, t: ['取回侧挂瓶', 'Pick up the stage'], s: [`回到存瓶的地方，按 ${key.line()} 取下它。`, `Return to the stage and press ${key.line()} to take it.`], check: c => !game.staged.length && c.d.stages > 0, live: c => bi('距离存瓶 ', 'Stage ') + (game.staged[0] ? m1(c.d.pos.distanceTo(game.staged[0].np)) : '0 m'), coach: () => ({ near: 2.6 }), ...more });
  const reelTo = (id, min, t, s, more) => ({ act: 'lay', to: () => node(id), t, s, coach: c => ({ at: c.path[Math.min(c.leg, c.path.length - 1)], lead: true }),
    start(c) { c.path = way([2, id])(); c.leg = 0; }, live: c => bi(`跳线 ${Math.round(laid(c.d))} m　`, `Jump line ${Math.round(laid(c.d))} m　`) + depth(c),
    check(c) { while (c.leg < c.path.length && SchoolCoach.pos.distanceTo(c.path[c.leg]) < 1.4 && SchoolCoach.gap < 6) c.leg++; return Math.min(1, laid(c.d) / min, .3 + c.leg / c.path.length); }, ...more });
  const jumpReel = more => ({ act: 'reel', near: true, t: ['从主绳上接一条跳线', 'Tie a jump into the main line'], s: [`支洞里没有主绳。靠近主绳，按 ${key.reel()} 把线头系在主绳上，再往里走。`, `The side passage has no line. Move to the main line and press ${key.reel()} to tie in before you leave it.`],
    check: c => c.d.reel.laying, coach: () => ({ near: 2.6 }), ...more });
  const chooseWay = (more) => ask(['你站在岔路口，泥沙散去后分不清来路。该信什么？', 'You are at a T and no longer know which way you came. What do you trust?'], [['绳上的线箭头和自己放的标记', 'Line arrows and the marker you placed'], ['感觉哪边眼熟', 'Whichever side looks familiar'], ['水流方向', 'The current'], ['跟着鱼走', 'Follow the fish']], 0,
    ['洞穴反过来看完全是另一副样子。只相信绳子、箭头和标记。', 'A cave looks completely different on the way back. Trust only line, arrows and markers.'], more);

  SCHOOL_COURSES.cave = { overhead: true, quiet: true, limit: 40, questions: 5, need: 4, kit: { stage: 1, reel: 3, glow: 1, bat: 1 }, allow: [...line, 'reel', 'glow', 'battery', 'quick', 'retrieve', 'stage', 'swap', 'dpv', 'dpvGear'],
    about: ['离开主绳，走进岔路和支洞。你要自己决定走哪条，也要自己保证回得来。', 'Leave the main line for junctions and side passages. You choose the way, and you make sure you can return.'],
    lessons: [
      { id: '1', name: ['岔路口', 'The junction'], goals: [['在岔路口放标记', 'Mark a junction'], ['记住回程该走哪边', 'Know which way leads home'], ['在窄处控制住自己', 'Stay in control in tight passages']],
        from: spot([0, 1], .5),
        steps: () => [
          follow(way([0, 1, 2], .15, 1), { t: ['沿主绳到风铃厅', 'Follow to the first room'], s: ['路程比以前长。留意压力表，153 bar 是你的转身压力。', 'This is a longer swim. Watch your gauge: you turn at 153 bar.'] }),
          follow(way([2, 3]), { t: ['穿过窄道', 'Through the narrows'], s: ['中间有一段只容一人通过。一个一个来，别急着往前挤。', 'One stretch fits only one diver. Go one at a time and do not force it.'] }),
          { act: 'glow', t: ['给回家的路做标记', 'Mark the way home'], s: [`这里主绳分成两条。在来路这一侧按 ${key.glow()} 放一支荧光棒。`, `The main line splits here. Press ${key.glow()} to drop a glowstick on the way you came.`], check: () => game.glowsticks.length > 0 },
          follow(way([3, 5], 0, .8), { t: ['走右边的岔路', 'Take the right branch'], s: ['往里再走一段。', 'Continue a little further.'] }),
          panic(['岩石卡住了你的气瓶', 'Rock grabs your tank'], [`你动不了，越挣扎泥沙越浓。停下，按住 ${key.calm()}。只要还有气，就还有时间。`, `You cannot move, and struggling only raises silt. Stop and hold ${key.calm()}. While you have gas, you have time.`], { level: .92, start: c => c.event.start('silt', { sec: 9 }) }),
          follow(() => way([3, 5], 0, .8)().reverse(), { t: ['退回岔路口', 'Back to the junction'], s: ['跟着主绳原路退回。', 'Retrace the main line.'] }),
          chooseWay(),
          home(['沿正确的方向出洞', 'Take the right way out'], ['荧光棒那一侧就是回家的路。', 'The glowstick marks the way home.'])] },
      { id: '2', name: ['跳线', 'The jump'], goals: [['从主绳上接一条线进支洞', 'Tie a jump line off the main line'], ['在支洞里断光', 'Lose your light in a side passage'], ['沿自己的线退回主绳', 'Return along your own line']],
        from: spot([0, 1], .5),
        steps: () => [
          follow(way([0, 1, 2], .15, 1), { t: ['沿主绳到风铃厅', 'Follow to the first room'], s: ['支洞的入口在洞厅侧面。', 'The side passage opens off this room.'] }),
          jumpReel(),
          reelTo(7, 22, ['放线进支洞', 'Lay line into the side passage'], ['没有这条线，你就回不到主绳。线放到尽头的小室。', 'Without this line you will not find the main line again. Lay it to the small room at the end.']),
          { act: 'tie', t: ['系住线尾', 'Tie the end'], s: [`按 ${key.reel()} 固定线尾。`, `Press ${key.reel()} to fix the end.`], check: c => !c.d.reel.laying },
          lamp(['主灯灭了！', 'Your light died!'], [`你在支洞尽头，离出口一百多米。按 ${key.backup()}。`, `You are at the end of a side passage, over a hundred metres from the exit. Press ${key.backup()}.`], { start: c => c.event.start('silt', { sec: 14 }) }),
          { act: 'battery', t: ['换上备用电池', 'Fit the spare battery'], s: [`备用灯只够应急。按 ${key.battery()} 给主灯换电池，亮起来再走。`, `The backup is only a stopgap. Press ${key.battery()} to fit a fresh battery in your main light.`], check: c => c.d.light.mode === 'primary' && c.d.light.bat[0] > 50 },
          grab(['抓住你自己的线', 'Take your own line'], [`现在唯一的路就是你刚才放的那条线。按 ${key.line()} 握住它。`, `The only way out is the line you just laid. Press ${key.line()} to hold it.`], { alarm: true }),
          home(['先回主绳，再出洞', 'Main line first, then out'], ['沿跳线回到主绳，换手，再沿主绳出洞。', 'Follow the jump back to the main line, change lines, then follow it out.'], { alarm: true })] },
      { id: '3', name: ['存一瓶气', 'Stage a tank'], goals: [['把侧挂瓶存在半路', 'Leave a stage on the line'], ['主瓶出事，靠存瓶回家', 'Get home on the stage when the main tank fails'], ['在压力下切换气瓶', 'Switch tanks under pressure']],
        from: spot([0, 1], .5),
        steps: () => [
          follow(way([0, 1], .15, 1), { t: ['沿主绳到转角', 'Follow to the bend'], s: ['今天多带了一瓶气。', 'You carry an extra tank today.'] }),
          clip(),
          follow(way([1, 2]), { t: ['轻装继续往里', 'Continue without it'], s: ['记住存瓶的位置。', 'Remember where you left it.'] }),
          home(['主瓶在狂泄！', 'Your main tank is venting!'], ['O 形圈爆了，身后全是气泡。这瓶气撑不到出口，能救你的是半路那一瓶。沿主绳往回赶！', 'An O-ring blew and bubbles roar behind you. This tank will not reach the exit. The one on the line will. Get back to it!'], { alarm: true, focus: 'pressure',
            start(c) { c.event.start('leak', { rate: Math.max(2.4, (c.d.tanks[0].bar - 40) / 40), floor: 22 }); c.event.start('silt', { sec: 9 }); }, check: c => game.staged[0] && c.d.pos.distanceTo(game.staged[0].np) < 2.2, live: c => bi(`余压 ${bar(c.d)} bar　存瓶 `, `Gas ${bar(c.d)} bar　Stage `) + (game.staged[0] ? m1(c.d.pos.distanceTo(game.staged[0].np)) : '') }),
          pickUp({ alarm: true }),
          { act: 'swapTo', t: ['换到这瓶气', 'Switch to it'], s: [`按 ${key.swap()} 换到侧挂瓶。`, `Press ${key.swap()} to breathe from the stage.`], alarm: true, check: c => c.d.active > 0 && c.d.bar > 60, end: c => c.event.stop('leak') },
          home(['用存瓶出洞', 'Exit on the stage'], ['喘匀了再走。半路那一瓶气救了你。', 'Catch your breath, then go. That tank just saved you.'])] },
      { id: '4', name: ['推进器', 'The scooter'], goals: [['推进、换挡、收放', 'Drive, change gear, stow'], ['进窄处前先降速', 'Slow down before tight passages'], ['动力在洞底耗尽，靠脚蹼回家', 'Kick home when the motor dies far inside']],
        kit: { dpv: 1, bat: 1, glow: 1 }, from: spot([0, 1], .5),
        steps: () => [
          follow(way([0, 1], .15, 1), { act: 'ride', t: ['按住，让它拉你走', 'Hold on and let it pull'], s: [`按住 ${key.boost()} 推进，视线朝哪就往哪去。跟上教练，别擦到岩壁。`, `Hold ${key.boost()} to drive. It takes you where you look. Keep up and stay off the walls.`],
            live: c => bi('动力 ', 'Motor ') + c.d.driveStatus + '　' + m1(c.d.depth) }),
          { act: 'gearDown', t: ['进窄处前降到低速', 'Low gear before it narrows'], s: [`按 ${key.gear()} 换挡，换到低速。高速擦碰会撞坏它，贴着绳跑还会缠线。`, `Press ${key.gear()} until you are in low gear. Hitting rock at speed breaks it, and running close to the line can foul the propeller.`],
            check: c => c.d.dpvGear === 0, live: c => bi('现在是 ', 'Now ') + c.d.driveGear.name },
          follow(way([1, 2]), { act: 'ride', t: ['继续到风铃厅', 'On to the first room'], s: ['进去有多快，出来就有多远。别忘了，回程也要用动力和气。', 'The faster you go in, the further you have to come back. Save power and gas for the exit.'], live: c => bi('动力 ', 'Motor ') + c.d.driveStatus + bi('　余压 ', '　Gas ') + bar(c.d) + ' bar' }),
          { act: 'stow', alarm: true, teach: true, t: ['推进器没电了！', 'The motor died!'], s: [`它现在只是个累赘。按 ${key.dpv()} 收起来，腾出手。`, `It is dead weight now. Press ${key.dpv()} to stow it.`],
            start(c) { c.d.dpvBat = 0; c.d.tanks[0].bar = Math.min(c.d.tanks[0].bar, 88); audio.clank(.8); }, check: c => !c.d.dpvOn },
          home(['踢着脚蹼回家', 'Kick home'], ['只剩 88 bar，出口在七十多米外，泥沙也起来了。游得越急，气掉得越快。', 'You have 88 bar, the exit is over seventy metres away and silt is rising. The harder you kick, the faster gas goes.'], { alarm: true, teach: true, start: c => c.event.start('silt', { sec: 14 }) })] },
    ],
    items: { down: ['限深与进洞', 'Depth limit and entry'], stage: ['存瓶与取瓶', 'Staging a tank'], jump: ['跳线', 'Jump line'], nav: ['岔路判断', 'Junction navigation'], leak: ['主瓶失效', 'Main tank failure'], up: ['安全停留与余气', 'Safety stop and reserve'] },
    exam: list => need([
      examJump(40),
      { ...follow(way([0, 1], .15, 1)), t: ['沿主绳进洞', 'Enter along the main line'], s: ['跟考官到转角，全程不超过 40 米。', 'Follow the examiner to the bend. Never pass 40 m.'], grade: 'down', always: true, limit: 220, fail: ['没有按时到位', 'Too slow'], note: c => bi('最大深度 ', 'Max depth ') + m1(c.d.maxDepth) },
      clip({ grade: 'stage', always: true, limit: 60, s: ['在这里存瓶。', 'Stage your tank here.'], fail: ['没有把气瓶存到主绳上', 'Tank not staged'], note: () => bi('已存在主绳上', 'Clipped to the main line') }),
      { ...follow(way([1, 2])), t: ['到风铃厅', 'To the first room'], s: ['跟着考官。', 'Follow the examiner.'], always: true },
      jumpReel({ only: 'jump', s: ['接一条跳线进支洞。', 'Run a jump into the side passage.'] }),
      reelTo(7, 18, ['放线进支洞', 'Lay line into the side passage'], ['放到支洞尽头。', 'Lay it to the end.'], { grade: 'jump', limit: 170, fail: ['没有按时完成跳线', 'Jump not completed in time'], note: c => bi(`跳线 ${Math.round(laid(c.d))} m`, `${Math.round(laid(c.d))} m of jump line`) }),
      { act: 'tie', only: 'jump', t: ['系住线尾', 'Tie the end'], s: ['固定线尾。', 'Fix the end.'], check: c => !c.d.reel.laying },
      follow(() => way([2, 7])().reverse(), { only: 'jump', t: ['回到主绳', 'Return to the main line'], s: ['沿跳线返回。', 'Follow the jump back.'] }),
      chooseWay({ grade: 'nav', t: ['岔路判断', 'Junction navigation'] }),
      { ...home(['处理它', 'Deal with it'], ['', '']), grade: 'leak', alarm: true, limit: 130, act: 'rescueStage', to: () => game.staged[0]?.np, start(c) { c.from = 1; c.event.start('leak', { rate: Math.max(1.8, (c.d.tanks[0].bar - 40) / 60), floor: 22 }); }, live: () => '',
        check: c => c.d.active > 0 && c.d.bar > 60, end: c => c.event.stop('leak'), fail: ['没有及时换到存瓶', 'Did not reach the stage in time'], note: c => bi(`${Math.round(c.t)} 秒换到存瓶`, `On the stage in ${Math.round(c.t)} s`) },
      home(['出洞', 'Exit the cave'], ['回到阔水域。', 'Return to open water.'], { always: true }),
      examUp(50),
    ], list),
    quiz: [
      { q: ['「跳线」是什么？', 'What is a jump?'], ok: 1, a: [['跳过一段减压', 'Skipping a deco stop'], ['从主绳接一条线，去另一条没有直接相连的通道', 'Running line from the main line to a passage that is not connected'], ['从平台跳进水里', 'Jumping off the platform'], ['剪断主绳', 'Cutting the main line']], why: ['支洞的绳通常不和主绳相连，要自己用线轴接上，回来时再收走。', 'Side lines usually do not touch the main line. You bridge the gap with a spool and remove it on the way out.'] },
      { q: ['在岔路口，标记应该放在哪一侧？', 'On which side of a T do you place your marker?'], ok: 0, a: [['出口方向那一侧', 'The exit side'], ['要去的那一侧', 'The side you are going to'], ['两边都不放', 'Neither'], ['随便', 'It does not matter']], why: ['回来时可能什么都看不见，摸到自己的标记就知道该走哪边。', 'You may return blind. Your marker on the exit side tells you which way to turn.'] },
      { q: ['存在洞里的侧挂瓶，用到什么时候该停用？', 'When do you stop breathing a stage on the way in?'], ok: 2, a: [['吸空为止', 'When it is empty'], ['从不使用', 'Never use it'], ['用掉三分之一就换回主瓶，把它存下', 'After one third, then switch and drop it'], ['剩 10 bar', 'At 10 bar']], why: ['每一瓶都守三分之一规则，回程和意外才都有气。', 'Thirds apply to every tank, so there is gas for the exit and for trouble.'] },
      { q: ['想从另一个洞口穿出去（穿越），之前必须做什么？', 'Before a traverse to another exit, you must…'], ok: 3, a: [['带更亮的灯', 'Bring a brighter light'], ['游得更快', 'Swim faster'], ['什么都不用', 'Nothing special'], ['先从两头分别潜过，确认全程有绳、气也够', 'Dive it from both ends first to confirm line and gas']], why: ['没走过的路不能当出口。盲目穿越是洞潜的大忌。', 'A route you have never checked is not an exit. Blind traverses kill.'] },
      { q: ['身后突然传来巨大的气泡声，压力表快速下降。', 'Bubbles roar behind you and the gauge falls fast.'], ok: 0, a: [['立刻掉头，去最近的可用气源', 'Turn at once toward the nearest usable gas'], ['先看完前面的洞厅', 'Finish exploring the room'], ['屏住呼吸省气', 'Hold your breath'], ['关灯', 'Turn off the light']], why: ['知道最近的气在哪，比游得快更重要。', 'Knowing where the nearest gas is matters more than speed.'] },
      { q: ['狭窄处被卡住了，应该？', 'You are stuck in a restriction.'], ok: 1, a: [['使劲往前蹬', 'Kick forward hard'], ['停住，稳住呼吸，慢慢原路退', 'Stop, calm your breathing, back out slowly'], ['卸掉面镜', 'Remove your mask'], ['给背心充气', 'Inflate the BCD']], why: ['进得来就退得出去。挣扎会耗气、扬沙，还会卡得更紧。', 'If you got in, you can back out. Struggling burns gas, raises silt and wedges you tighter.'] },
      { q: ['为什么要边走边回头看洞道？', 'Why look back as you swim in?'], ok: 2, a: [['看有没有鲨鱼', 'To check for sharks'], ['活动脖子', 'To stretch your neck'], ['记住回程看到的样子', 'To learn what it looks like on the way out'], ['显得警觉', 'To look alert']], why: ['同一条通道，反方向看完全不同。这是绳子之外的备份导航。', 'The same passage looks different in reverse. It is your backup to the line.'] },
      { q: ['队伍要做跳线，谁都没带线轴。', 'The team wants to do a jump but nobody has a spool.'], ok: 3, a: [['看得见就直接游过去', 'Swim across if you can see it'], ['留一个人在主绳等', 'Leave one diver at the main line'], ['用荧光棒代替', 'Use glowsticks instead'], ['不去', 'Do not go']], why: ['「看得见就过去」叫目视跳线，泥沙一起就断了回家的路。', 'A visual jump leaves you with no way home once silt rises.'] },
    ] };
})();
