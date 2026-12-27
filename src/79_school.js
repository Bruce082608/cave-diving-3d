// =====================================================================
//  潜水学校：选课、训练水域里的带练、实操考试、笔试和发证。
//  训练在单独载入的小地图里进行，不读写玩家的探索存档；学籍记在个人生涯里。
// =====================================================================
const School = (() => {
  const KEY = 'cave.school';
  const HINT = 10;   // 高级课程里，险情发生多少秒后才给操作提示
  let trip = null, run = null, drawn = '', lit = '', shown = false;
  const el = {}, esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const course = () => SCHOOL_COURSES[trip.cert];
  const id = part => trip.cert + '.' + part;
  const pair = p => Array.isArray(p) ? bi(p[0], p[1]) : p;

  // ---------- 进出训练水域 ----------
  function prepare() {
    if (game.coop) return;
    try { trip = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { trip = null; }
    if (!trip || !Object.hasOwn(SCHOOL_COURSES, trip.cert)) { trip = null; return; }
    game.school = api;
    document.body.classList.add('in-school');
    game.difficulty = 'normal'; game.diffChosen = true;
    game.diveSetup = { buoyancy: 'real', autoLevel: true };
    game.loadout = Object.fromEntries(Object.keys(DEFAULT_LOADOUT).map(k => [k, 0]));
  }
  // 载入前先把提示画上屏，浏览器换页时画面会停住
  async function depart(text) {
    const box = $('loading');
    $('panel').classList.add('hidden');
    box.classList.remove('hidden'); box.style.transition = 'none'; box.style.opacity = 1;
    setLoad(text, 0);
    await Promise.race([new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))), new Promise(r => setTimeout(r, 300))]);
    CareerVault.reload();
  }
  // 载入时把整片训练水域先画一遍，显存和着色器都备好，上课途中就不会顿住
  async function survey() {
    const s = shores[0], parts = [], spots = [s.stand.clone().setY(s.stand.y + .1), ...game.world.nodes.map(n => new THREE.Vector3(n.x, n.y, n.z))];
    SchoolCoach.place(s.drop); RemoteDivers.update(0, [SchoolCoach.pose()]); SchoolHose.update(RemoteDivers.rig('coach'), false);
    worldGroup.traverse(o => { if (o.frustumCulled) { parts.push(o); o.frustumCulled = false; } });
    try {
      for (let i = 0; i < spots.length; i++) {
        setLoad(bi('准备训练水域…', 'Preparing the training site…'), .98 + .02 * i / spots.length);
        await nextFrame();
        camera.position.copy(spots[i]); camera.lookAt(i ? spots[1] : s.drop); camera.updateMatrixWorld();
        caveVisibility.update(camera.position, false, 1);
        warmDiveFrame();
      }
    } finally { for (const o of parts) o.frustumCulled = true; SchoolHose.update(null); }
  }
  async function enter(cert, go) {
    if (writeSave() === false && !await confirmUnsavedReload()) return;
    try { sessionStorage.setItem(KEY, JSON.stringify({ cert, go })); }
    catch { UI.showToast(bi('浏览器禁止保存数据，无法进入训练水域', 'The browser blocks storage, so training cannot start'), 'bad', 6000); return; }
    depart(bi('正在前往训练水域…', 'Heading to the training site…'));
  }
  function leave() {
    try { sessionStorage.removeItem(KEY); } catch {}
    DiveProfile.save(); depart(bi('正在离开训练水域…', 'Leaving the training site…'));
  }
  function ready() {
    for (const k of ['card', 'tag', 'title', 'count', 'text', 'bar', 'live', 'ask', 'next', 'marks']) el[k] = $('school' + k[0].toUpperCase() + k.slice(1));
    el.next.onclick = () => key({ code: 'Enter', preventDefault() {} });
    game.state = 'menu';
    placeMenuCamera(0);
    SchoolBoard.open(trip.cert, trip.go);
  }
  // 同一张训练地图里换课，不用重新载入
  function choose(cert) {
    trip = { cert };
    try { sessionStorage.setItem(KEY, JSON.stringify(trip)); } catch {}
  }

  // ---------- 一次训练 ----------
  function start(cert, go, need) {
    choose(cert); clearSite();
    const c = course(), l = c.lessons.find(l => l.id === go), kit = l ? l.kit || c.kit || {} : c.examKit?.(need) || c.kit || {};
    game.loadout = { ...Object.fromEntries(Object.keys(DEFAULT_LOADOUT).map(k => [k, 0])), ...kit }; game.loadoutGrid = null;
    game.diver.T = Deco.tissues(); game.diver.cns = 0;
    run = { go, exam: !l, tag: l ? bi(`第 ${l.id} 课`, `Lesson ${l.id}`) : bi('考试', 'Exam'), marks: {}, i: -1, need, gap: 0, shut: false, limit: (l && l.limit) || c.limit, allow: new Set([...ALLOWED, ...((l || c).allow || c.allow || [])]) };
    document.body.classList.toggle('school-quick', run.allow.has('quick'));
    document.body.classList.toggle('school-swap', run.allow.has('swap'));
    document.body.classList.toggle('school-pack', run.allow.has('pack'));
    run.steps = l ? l.steps() : c.exam(need);
    if (audio.musicSys) audio.musicSys.revive();
    $('menu').classList.add('hidden');
    Dock.enter(0, false);
    // 第一课从平台后方走过去，之后直接站到跳台上
    if (cert !== 'ow' || go !== '1') {
      const s = shores[0], d = game.diver;
      d.pos.copy(s.origin).addScaledVector(s.u, s.front + .5).addScaledVector(s.v, s.jumpV); d.pos.y = s.stand.y;
      d.yaw = d.vy = s.yaw;
    }
    const s = shores[0];
    SchoolCoach.place(s.drop.clone().addScaledVector(s.u, -3.6).addScaledVector(s.v, .9).setY(.02));
    next();
  }
  // 步骤里能用到的状态和动作
  function context() {
    return { d: game.diver, t: 0, held: 0, kept: 0,
      get sharing() { return !!run.share; }, shut, reopen, event: SchoolEvents, memo: run.memo ||= {}, skip,
      pass: (k, note) => grade(k, true, note), fail: (k, note) => grade(k, false, note) };
  }
  const step = () => run?.steps[run.i];
  function next() {
    const old = step();
    old?.end?.(run.c);
    if (run.rescued) { run.rescued = false; reopen(); }   // 教练救过一次，下一步还给学员剩下的气
    run.i++; run.wait = 0; run.answer = null;
    const s = step();
    // 装备台和背包开着做完几步，用不到时自动合上
    if (old?.gear && !s?.gear && Dock.busy) $('setClose')?.click();
    if (old?.pack && !s?.pack && game.packOpen) togglePack(false);
    if (!s) return finish();
    run.c = context();
    if (s.alarm) { audio.beep(2700, 3, .06); game.diver.stress = Math.max(game.diver.stress, .45); }
    s.start?.(run.c);
    if (s.ask) {
      const a = s.ask(run.c), order = a.opts.map((_, i) => i);
      if (a.real === undefined) order.sort(() => Math.random() - .5);
      run.answer = { ...a, opts: order.map(i => a.opts[i]), ok: order.indexOf(a.ok), picked: -1, missed: new Set() };
    }
    document.body.classList.toggle('school-blind', !!s.blind);
    document.body.classList.toggle('school-bench', !!(s.gear || s.pack));
    drawn = '';
  }
  function grade(k, ok, note) {
    if (run.marks[k]) return;
    run.marks[k] = { ok, note };
  }
  function done(ok = true) {
    if (run.wait) return;
    run.wait = ok ? .55 : 1.8; run.ok = ok;
    if (!run.exam || run.answer) audio.beep(ok ? 1500 : 700, ok ? 1 : 2, .04);
    drawn = '';
  }

  // 把一段停留压缩掉：时钟、减压负荷和耗气都照实推进。
  function skip(min) {
    const d = game.diver, gas = d.gasDef;
    d.diveTime += min * 60; game.clockMinutes += min;
    if (d.ccrOn) {
      CCR.consume(d.loop, d.depth, min, .9, (g, at, dt) => { Deco.step(d.T, at, dt, g); d.cns = cnsStep(d.cns, g.po2, dt); });
      d.updatePrediction(0, true);
      return;
    }
    Deco.step(d.T, d.depth, min, gas);
    d.cns = cnsStep(d.cns, gas.fO2 * ambP(d.depth), min);
    d.supply.bar = Math.max(30, d.supply.bar - 13 * ambP(d.depth) * min / d.supply.L);
    d.planTimer = 0;
  }
  // 收走上一次训练留下的绳、瓶、荧光棒和泥沙
  function clearSite() {
    SchoolEvents.clear();
    for (const l of game.lines.filter(l => !l.permanent)) { game.lines.splice(game.lines.indexOf(l), 1); LineIndex.removeLine(l); }
    rebuildLaidLines();
    for (const st of game.staged.splice(0)) worldGroup.remove(st.mesh, st.tether);
    for (const g of [...game.glowsticks]) removeGlow(g);
    silt.p.length = 0;
  }

  // ---------- 供气演练 ----------
  // 关阀后表针归零，和真实的关阀演练一样。接气相当于临时多一瓶由教练供气的瓶子。
  function shut() {
    const d = game.diver;
    run.saved = d.tanks.map(t => t.bar); run.shut = true; run.share = null;
    game.warnState.turn = game.warnState.low = true;
    for (const t of d.tanks) t.bar = 0;
  }
  function take() {
    const d = game.diver;
    if (!run.shut || run.share || SchoolCoach.gap > 2.5) return false;
    run.share = { name: bi('教练备用', 'Spare reg'), short: bi('备', 'S'), L: TANK_L, bar: 190, gas: game.diver.tanks[run.active = d.active].gas };
    d.tanks.push(run.share); d.switchToTank(d.tanks.length - 1);
    $('toasts').replaceChildren();
    audio.gear('gas');
    drawn = '';
    return true;
  }
  function drop() {
    const d = game.diver, i = d.tanks.indexOf(run.share);
    if (i > 0) d.tanks.splice(i, 1);
    d.active = 0; run.share = null; drawn = '';
  }
  function reopen() {
    if (!run.shut) return;
    if (run.share) drop();
    game.diver.tanks.forEach((t, i) => { t.bar = run.saved[i]; }); run.shut = false;
    const d = game.diver, best = d.bestTankFor(d.depth);
    if (!d.switchToTank(run.active || 0) && best >= 0) d.switchToTank(best);
  }

  // ---------- 每帧 ----------
  function tick(dt) {
    if (!run) return;
    const d = game.diver, s = step(), c = run.c, wet = game.state === 'diving' && !cine;
    if (!s) return;
    const plan = s.coach?.(c) || {};
    if (wet) SchoolCoach.update(dt, run.share ? { near: 1.5 } : plan);
    else if (game.state === 'shore' || cine?.kind === 'in') SchoolCoach.update(dt, { at: SchoolCoach.pos.clone().setY(.02 + .03 * Math.sin(game.t * 1.4)), look: camera.position });
    if (wet) SchoolEvents.tick(dt);
    if (document.body.classList.contains('school-blind')) releaseWrist();
    if (run.wait) {
      run.wait -= dt;
      if (run.wait <= 0) { run.wait = 0; next(); }
    } else if (wet || (s.on === 'shore' && (game.state === 'shore' || s.jump))) {
      c.t += dt;
      if (wet) guard(dt, d);
      if (!run) return;
      if (!s.read && !run.answer && !s.exit) judge(s, c, dt);
      else if (s.exit && s.check) s.check(c, dt);
    }
    // 这一帧可能刚换到下一步
    if (step()) draw(step(), run.c);
  }
  function judge(s, c, dt) {
    const r = s.check(c, dt), value = r === true ? 1 : r || 0;
    if (s.hold) c.held = value >= 1 ? c.held + dt : Math.max(0, c.held - dt * 2);
    c.progress = s.hold ? c.held / s.hold : value;
    if (c.progress >= 1) {
      if (s.grade) grade(s.grade, true, s.note?.(c));
      return s.jump ? next() : done();
    }
    if (s.limit && c.t > s.limit && (!s.late || s.late(c))) {
      grade(s.grade, false, s.fail);
      if (run.shut && !run.share) { SchoolCoach.place(game.diver.pos.clone().addScaledVector(game.diver.forward(new THREE.Vector3()), 1.4)); take(); }
      done(false);
    }
  }
  // 安全网：课上离不开教练的照看，考试中越界直接记不通过。
  function guard(dt, d) {
    const cen = game.world.cenotes[0], out = Math.hypot(d.pos.x - cen.x, d.pos.z - cen.z) > cen.R + cen.bell - .5;
    run.gap -= dt;
    if (run.share && SchoolCoach.gap > (run.c.hose || 3.6)) {
      drop(); d.outOfGas = false; d.hold = 0;
      UI.toast(bi('离得太远，备用二级头从嘴里脱开了。回到教练身边再接一次', 'Too far apart, the regulator slipped out. Go back and take it again'), 'bad', 4500);
    }
    if (d.outOfGas && d.hold > 24 && !run.share) {
      if (!run.shut) { shut(); run.rescued = true; }
      SchoolCoach.place(d.pos.clone().addScaledVector(d.forward(new THREE.Vector3()), 1.3)); take();
      if (run.exam) grade(step()?.grade || 'air', false, bi('没有及时接到备用二级头，由考官递给你', 'Did not reach the spare regulator in time'));
      else UI.toast(bi('教练把备用二级头塞到了你嘴里。下次早点游过来', 'Your instructor handed you the regulator. Move sooner next time'), 'warn', 4500);
    }
    const max = run.limit;
    if (run.exam && d.maxDepth > max + .4) {
      if (run.need.includes('down') && !run.over) { run.over = true; run.marks.down = { ok: false, note: bi(`到过 ${d.maxDepth.toFixed(1)} 米，超过 ${max} 米上限`, `Reached ${d.maxDepth.toFixed(1)} m, past the ${max} m limit`) }; UI.toast(bi(`超过 ${max} 米上限`, `Past the ${max} m limit`), 'bad', 4000); }
    } else if (!run.exam && d.depth > max + .3 && run.gap <= 0) { run.gap = 8; UI.toast(bi(`这一课的上限是 ${max} 米，往上升一点`, `The limit for this lesson is ${max} m. Move up a little`), 'warn', 4000); }
    if (out && !course().overhead && run.gap <= 0) {
      run.gap = 8;
      UI.toast(bi('前面是洞穴。开放水域潜水员不能进洞，回到天坑里来', 'That is a cave. Open Water divers stay out. Come back to the cenote'), 'bad', 5000);
      if (run.exam && run.need.includes('down')) run.marks.down = { ok: false, note: bi('进入了洞口', 'Entered the cave') };
    }
  }

  // ---------- 水下写字板 ----------
  function draw(s, c) {
    const bench = !!(s.gear || s.pack);
    const show = !game.paused && !cine && !game.stagePickerOpen && ['shore', 'diving'].includes(game.state) && (!game.packOpen || bench) && !game.mapOpen;
    if (el.card.classList.contains('hidden') === show) {
      el.card.classList.toggle('hidden', !show); document.body.classList.toggle('school-open', show);
    }
    light(show && !run.wait ? s.mark : '');
    if (!show) { delete document.body.dataset.guideInstrument; return mark(null); }
    if (s.focus) document.body.dataset.guideInstrument = s.focus; else delete document.body.dataset.guideInstrument;
    const a = run.answer, good = run.wait > 0;
    const quiet = !!course().quiet && !run.exam && !!s.alarm && !s.teach && !a && !good && c.t < HINT;
    const away = !!s.gear && !Dock.busy;   // 装备台还没打开
    const look = [run.i, good, a?.picked, a?.missed.size, run.share ? 1 : 0, quiet, away].join();
    if (look !== drawn) {
      drawn = look;
      el.tag.textContent = run.tag;
      el.title.textContent = pair(s.t);
      el.card.classList.toggle('alarm', !!s.alarm && !good);
      el.count.textContent = (run.i + 1) + ' / ' + run.steps.length;
      el.text.innerHTML = a ? esc(pair(a.q)) : away && !good ? SchoolKit.openBench() : quiet ? bi('先自己处理。撑不住再等提示。', 'Handle it yourself first. A hint comes if you are stuck.') : pair(s.s);
      el.ask.replaceChildren(...(a ? a.opts.map((o, i) => {
        const text = pair(o);
        const b = document.createElement('button'), k = document.createElement('kbd');
        k.textContent = i + 1; b.append(...(IS_TOUCH ? [text] : [k, text])); b.type = 'button';
        b.className = a.once && a.picked >= 0 || i === a.picked ? (i === a.ok ? 'right' : i === a.picked ? 'wrong' : '') : a.missed.has(i) ? 'wrong' : '';
        b.onclick = () => pick(i);
        return b;
      }) : []));
      if (a && (a.missed.size || a.picked >= 0)) { const p = document.createElement('p'); p.textContent = pair(a.why); el.ask.append(p); }
      el.card.classList.toggle('good', good && run.ok);
      el.next.hidden = !s.read;
      el.next.innerHTML = bi('知道了', 'Got it') + (IS_TOUCH ? '' : ' <kbd>' + bi('回车', 'Enter') + '</kbd>');
      const marks = run.exam ? run.need.map(k => `<i class="${run.marks[k] ? run.marks[k].ok ? 'ok' : 'no' : k === s.grade ? 'now' : ''}">${pair(course().items[k])}</i>`).join('') : '';
      if (el.marks.innerHTML !== marks) el.marks.innerHTML = marks;
    }
    const p = good ? 1 : s.read || a ? 0 : clamp(c.progress || 0, 0, 1);
    el.bar.hidden = !!(s.read || a || s.exit || s.jump);
    el.bar.firstElementChild.style.transform = `scaleX(${p.toFixed(3)})`;
    let live = good ? '' : s.live?.(c) || '';
    if (run.exam && s.limit && !good && !run.share) live += (live ? '　' : '') + bi('剩余 ', 'Left ') + Math.max(0, Math.ceil(s.limit - c.t)) + bi(' 秒', ' s');
    if (el.live.textContent !== live) el.live.textContent = live;
    mark(game.state === 'diving' && !SchoolCoach.hidden && (!run.exam || s.lead) && (s.coach || run.shut) ? SchoolCoach.pos : null);
  }
  // 装备台和背包里，把这一步要点的东西圈出来。面板会整块重画，所以每帧核对。
  function light(sel = '') {
    if (lit !== sel) { shown = false; for (const e of document.querySelectorAll('.schoolHere')) e.classList.remove('schoolHere'); }
    lit = sel;
    if (!sel) return;
    for (const e of document.querySelectorAll(sel)) {
      if (!e.classList.contains('schoolHere')) e.classList.add('schoolHere');
      // 小屏幕上控件可能在列表下方，第一次圈出时滚到眼前
      if (!shown) { shown = true; e.scrollIntoView({ block: 'center' }); }
    }
  }
  const mark = target => {
    const m = $('schoolMark'), far = target && SchoolCoach.gap;
    m.classList.toggle('hidden', !target || far < 2.4);
    if (!target || far < 2.4) return;
    placeMark(m, target, el.card.getBoundingClientRect(), bi('教练 ', 'Instructor ') + Math.round(far) + ' m');
    // 近处有头顶名牌，画面里就不再叠一个标记
    if (far < 8 && !m.classList.contains('offscreen')) m.classList.add('hidden');
  };

  // ---------- 输入 ----------
  function pick(i) {
    const a = run?.answer, s = step();
    if (!a || a.picked >= 0 || i >= a.opts.length || a.missed.has(i)) return;
    if (i === a.ok) { a.picked = i; if (s.grade) grade(s.grade, true, a.real ? bi(`答 ${a.opts[i]}`, `Answered ${a.opts[i]}`) : ''); done(); run.wait = 1.6; return; }
    if (a.once) {
      a.picked = i;
      grade(s.grade, false, a.real ? bi(`答 ${a.opts[i]}，实际约 ${a.real} bar`, `Answered ${a.opts[i]}, actual about ${a.real} bar`) : bi('正确答案：', 'Correct: ') + pair(a.opts[a.ok]));
      done(false); run.wait = 4.5;
    } else { a.missed.add(i); audio.beep(700, 2, .04); }
    drawn = '';
  }
  // 返回真表示按键已经处理
  function key(e) {
    if (!run || cine || !['shore', 'diving'].includes(game.state)) return false;
    const n = Number(e.code.match(/^(?:Digit|Numpad)([1-6])$/)?.[1]);
    if (n && (run.answer || !run.allow.has('quick') && !run.allow.has('swap'))) { e.preventDefault(); if (!e.repeat) pick(n - 1); return true; }
    if (e.code === 'Enter' && step()?.read) { e.preventDefault(); if (!e.repeat && !run.wait) next(); return true; }
    return e.code === 'Enter';
  }
  // 返回真表示按键已经处理；放行后由游戏照常抓绳、取瓶。
  function interact() {
    if (!run || run.wait && !run.allow.has('line')) return true;
    if (run.shut && !run.share) { if (take()) return true; }
    if (SchoolEvents.get('inflator')) { SchoolEvents.stop('inflator'); audio.gear('tank-off'); UI.toast(bi('充气管拔掉了。现在按住放气', 'Hose disconnected. Now vent the BCD'), '', 2500); return true; }
    const at = atSurfaceCenote();
    if (at && step()?.exit) { surfaceOut(at); return true; }
    if (at) { UI.toast(run.exam ? bi('考试还没结束', 'The exam is not over') : bi('这节课还没做完', 'The lesson is not finished'), '', 2500); return true; }
    return !run.allow.has('line');
  }
  const ALLOWED = ['interact', 'light', 'backup', 'hud', 'Escape', 'Pause'];
  const allows = code => !!run && (run.allow.has(code) || /^(Digit|Numpad)[1-6]$/.test(code) && (run.allow.has('quick') || run.allow.has('swap')));
  function prompt(sign, base) {
    const f = '<kbd>' + K('interact') + '</kbd> ';
    if (run?.shut && !run.share && SchoolCoach.gap < 2.5) return f + bi('接过备用二级头', 'Take the spare regulator');
    if (SchoolEvents.get('inflator')) return f + bi('拔掉充气管', 'Disconnect the hose');
    const cut = SchoolEvents.get('snag');
    if (cut) return '<kbd>' + K('retrieve') + '</kbd> ' + bi('按住剪断缠绳', 'Hold to cut the line') + (cut.cut ? ' ' + Math.round(cut.cut / 2 * 100) + '%' : '');
    if (atSurfaceCenote()) return step()?.exit ? f + bi('出水上岸', 'Climb out') : '';
    return sign || (run?.allow.has('line') ? base : '') || '';
  }
  // 触屏交互键上的字
  const act = () => run?.shut && !run.share ? (SchoolCoach.gap < 2.5 ? bi('接气', 'Take') : '') : SchoolEvents.get('inflator') ? bi('拔管', 'Unplug') : step()?.exit && atSurfaceCenote() ? bi('出水', 'Exit') : '';
  const grips = () => !!run?.allow.has('line');
  // 岸上只有轮到跳水时才能跳
  const canJump = () => !!step()?.jump;
  const canGear = () => !!step()?.gear;

  // ---------- 收尾 ----------
  function stop() {
    if (run?.shut) reopen();
    clearSite();
    cine = null; showSkip(false);
    game.paused = false; audio.setPaused(false);
    game.state = 'menu'; game.keys = {}; Keys.clear();
    DiveGuide.clear(); stopDiveAudio();
    for (const id of ['pause', 'surface', 'death']) $(id).classList.add('hidden');
    $('wet').style.transition = 'none'; $('wet').style.opacity = 0;
    el.card.classList.add('hidden'); $('schoolMark').classList.add('hidden');
    light();
    document.body.classList.remove('school-open', 'school-blind', 'school-quick', 'school-swap', 'school-pack', 'school-bench');
    delete document.body.dataset.guideInstrument;
    if (document.pointerLockElement) document.exitPointerLock();
    updateClickHint(); resetFrameTiming(); syncIdleMusic(); requestGameFrame();
    if (audio.musicSys) audio.musicSys.revive();
    run = null;
  }
  function finish() {
    const r = run;
    stop();
    if (!r.exam) SchoolRecord.mark(id(r.go));
    SchoolBoard.after(r);
  }
  // 从水里出来：课程的最后一步，或考试的最后一项
  function surfaced() {
    if (!run) return SchoolBoard.open();
    const s = step();
    s?.out?.(run.c);
    run.i = run.steps.length;
    finish();
  }
  function abort() { if (run) stop(); SchoolBoard.open(); }
  function died() {
    const r = run; stop();
    SchoolBoard.after(r, true);
  }

  const api = { prepare, survey, ready, enter, choose, start, tick, key, interact, allows, prompt, act, grips, canJump, canGear, surfaced, abort, died, leave, pick, pair,
    render(dt) {
      const wet = run && (['shore', 'diving'].includes(game.state) || cine?.kind === 'in');
      const seen = wet && !SchoolCoach.hidden;
      RemoteDivers.update(dt, seen ? [SchoolCoach.pose()] : []);
      SchoolHose.update(seen && RemoteDivers.rig('coach'), !!run?.share);
      NamePlates.update(dt, seen ? [{ pos: SchoolCoach.pos, name: run.exam ? bi('考官', 'Examiner') : bi('教练', 'Instructor'), color: '#ffb83e', lamp: dayAt(SchoolCoach.pos) > .06 || SchoolCoach.pose().light > 0 }] : []);
    },
    get run() { return run; }, get trip() { return trip; } };
  return api;
})();
