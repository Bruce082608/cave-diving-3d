// 潜水学校的岸上面板：九张证书的深度剖面、课表、简报、成绩、笔试和证书。
const SchoolBoard = (() => {
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const pair = p => Array.isArray(p) ? bi(p[0], p[1]) : p;
  let cur = 'ow';
  const info = id => SCHOOL_CERTS.find(c => c.id === id), course = () => SCHOOL_COURSES[cur];
  const has = part => SchoolRecord.has(cur + '.' + part);
  const itemsLeft = () => Object.keys(course().items).filter(k => !has('x.' + k));
  // 上课随时可以，考试要先拿到前置证书，和真实的资质体系一样。
  const barred = () => info((info(cur).needs || []).find(id => !SchoolRecord.cert(id)));
  const lessonsDone = () => course().lessons.filter(l => has(l.id)).length;
  const examOpen = () => lessonsDone() === course().lessons.length && !barred();
  const nextLesson = () => course().lessons.find(l => !has(l.id));
  // 下一步该做什么
  const goal = () => nextLesson()?.id || (!has('exam') ? 'exam' : !has('quiz') ? 'quiz' : 'cert');

  const panel = (html, close) => { openPanel(`<div class="kitTray schoolTray">${html}</div>`, close, 'trunk'); audio.gear('open'); };
  const on = (sel, fn) => { for (const b of $('panelCard').querySelectorAll(sel)) b.onclick = () => fn(b); };
  const head = (title, back, note = '') => `<header class="schoolHead"><h2>${title}</h2><span>${note}</span><button class="sm" id="setClose">${back}</button></header>`;
  const toList = () => bi('返回课表', 'Course list');

  // ---------- 课表 ----------
  // 九张证书排成一条潜水剖面，越往右越难。引导绳从水面一直连到百米。
  const LEVEL = [20, 36, 52, 68, 34, 50, 64, 78, 81];
  function route() {
    const x = i => (i + .5) * 100 / SCHOOL_CERTS.length, last = SCHOOL_CERTS.findLastIndex(c => SchoolRecord.cert(c.id));
    const line = n => `M0 2 ${SCHOOL_CERTS.slice(0, n).map((_, i) => `L${x(i).toFixed(1)} ${LEVEL[i]}`).join(' ')}`;
    return `<div class="schoolRoute"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="rope" d="${line(SCHOOL_CERTS.length)}"/>${last >= 0 ? `<path class="done" d="${line(last + 1)}"/>` : ''}</svg>
      ${SCHOOL_CERTS.map((c, i) => { const got = SchoolRecord.cert(c.id);
        return `<button type="button" data-cert="${c.id}" class="${got ? 'got' : ''}" aria-pressed="${c.id === cur}" style="left:${x(i)}%;top:${LEVEL[i]}%"><i>${got ? '✓' : i + 1}</i><span>${bi(c.name.replace('潜水员', ''), c.enShort)}<small>${c.depth} m</small></span></button>`; }).join('')}</div>`;
  }
  function list() {
    const c = course(), s = info(cur), got = SchoolRecord.cert(cur), left = itemsLeft(), stop = barred(), g = goal();
    const total = Object.keys(c.items).length, lock = bi('先完成前面的课', 'Finish earlier lessons first');
    const tile = (go, n, name, note, done, open) => `<button type="button" class="schoolTile${done ? ' done' : ''}${go === c.lessons.at(-1).id && c.lessons.length % 2 ? ' wide' : ''}${go === g ? ' next' : ''}" data-go="${go}" ${open ? '' : 'disabled'}><i>${done ? '✓' : n}</i><span>${name}<small>${note}</small></span></button>`;
    const steps = c.lessons.map((l, i) => tile(l.id, i + 1, pair(l.name), has(l.id) ? bi('已完成，可以重上', 'Done. Take it again any time') : i && !has(c.lessons[i - 1].id) ? lock : pair(l.goals.at(-1)), has(l.id), !i || has(l.id) || has(c.lessons[i - 1].id)));
    const exams = [
      tile('exam', bi('考', 'EX'), bi('实操考试', 'Practical exam'), has('exam') ? bi(`${total} 项全部通过`, `All ${total} items passed`) : stop && !nextLesson() ? bi(`需要先取得「${stop.short}」证书`, `Requires the ${stop.enShort} card`) : left.length < total ? bi(`还差 ${left.length} 项`, `${left.length} items left`) : bi(`${total} 项，考官随行不提示`, `${total} items, no hints`), has('exam'), examOpen()),
      tile('quiz', bi('笔', 'QZ'), bi('笔试', 'Written exam'), has('quiz') ? bi('已通过', 'Passed') : bi(`${c.questions} 题答对 ${c.need} 题`, `${c.need} of ${c.questions} to pass`), has('quiz'), has('exam')),
    ];
    const cta = { cert: bi('查看证书', 'View certificate'), exam: has('x.' + Object.keys(c.items)[0]) || left.length < total ? bi('继续考试', 'Continue the exam') : bi('参加实操考试', 'Take the practical'), quiz: bi('参加笔试', 'Take the written exam') }[g] || (lessonsDone() ? bi('继续上课', 'Continue') : bi('开始第一课', 'Start lesson 1'));
    return `<section class="schoolIntro"><h3>${bi(s.name, s.en)}</h3><p>${pair(c.about)}</p>
        <dl><div><dt>${bi('训练深度', 'Depth')}</dt><dd>${s.depth}<small>m</small></dd></div><div><dt>${bi('课程', 'Lessons')}</dt><dd>${lessonsDone()}<small>/ ${c.lessons.length}</small></dd></div><div><dt>${bi('考核', 'Exam')}</dt><dd>${total - left.length}<small>/ ${total}</small></dd></div></dl>
        <button type="button" class="primary" id="schoolGo" data-go="${g}" ${g === 'exam' && !examOpen() ? 'disabled' : ''}>${g === 'exam' && stop ? bi(`先取得「${stop.short}」`, `${stop.enShort} card first`) : cta}</button>${got && g !== 'cert' ? `<button type="button" class="sm" data-go="cert">${bi('查看证书', 'View certificate')}</button>` : ''}</section>
      <section class="schoolSteps">${steps.join('')}${exams.join('')}</section>`;
  }
  function paint() {
    const box = $('panelCard').querySelector('.schoolBoard');
    box.innerHTML = route() + `<div class="schoolDetail">${list()}</div>`;
    on('[data-cert]', b => { if (b.dataset.cert === cur) return; cur = b.dataset.cert; if (game.school) School.choose(cur); audio.gear('page'); paint(); box.querySelector(`[data-cert="${cur}"]`).focus({ preventScroll: true }); });
    on('[data-go]', b => { const go = b.dataset.go; if (go === 'cert') showCert(cur); else if (go === 'quiz') quizStart(); else if (game.school) brief(go); else School.enter(cur, go); });
  }
  function board() {
    panel(`${head(bi('潜水学校', 'Dive School'), game.school ? bi('离开学校', 'Leave school') : bi('返回', 'Back'), bi('教学内容只用于游戏，不能代替真实潜水培训', 'For the game only. Not real dive training'))}<div class="schoolBoard"></div>`,
      () => { audio.gear('close', .8); if (game.school) School.leave(); });
    paint();
  }
  // 进训练水域后直接翻到选好的那一课
  function open(cert, go) {
    if (cert) cur = cert;
    const l = go && course().lessons.findIndex(l => l.id === go);
    if (go === 'exam' ? examOpen() : go && l >= 0 && (!l || has(go) || has(course().lessons[l - 1].id))) brief(go);
    else board();
  }

  // 下水前的简报。这里的点击同时解锁声音和鼠标。
  function brief(go) {
    const c = course(), l = c.lessons.find(l => l.id === go), left = itemsLeft();
    if (go === 'exam' && has('exam')) left.push(...Object.keys(c.items));
    const points = l ? l.goals : left.map(k => c.items[k]);
    panel(`${head(l ? pair(l.name) : bi('实操考试', 'Practical exam'), toList(), bi(info(cur).name, info(cur).en) + (l ? bi(` · 第 ${l.id} 课`, ` · Lesson ${l.id}`) : ''))}
      <div class="schoolBrief"><h3>${l ? bi('这节课会遇到', 'In this lesson') : bi('本次考核项目', 'Items in this exam')}</h3><ul>${points.map(g => `<li>${pair(g)}</li>`).join('')}</ul>
      <p>${l ? bi('教练会在水里带着你，但突发状况不会提前通知。随时可以按 Esc 暂停。', 'Your instructor is with you, but trouble comes unannounced. Press Esc to pause at any time.')
        : bi('考官随行观察，不提示操作。没通过的项目可以单独补考，已通过的保留。', 'The examiner watches without helping. Passed items are kept, and you retake only the rest.')}</p>
      <button class="primary" id="schoolGo">${l ? bi('开始上课', 'Start lesson') : bi('开始考试', 'Start exam')}</button></div>`, board);
    $('schoolGo').onclick = () => { $('panel').classList.add('hidden'); goFullscreen(); audio.init(); School.start(cur, go, left); };
  }

  // ---------- 训练结束 ----------
  // r 是刚结束的一次训练，failed 表示中途出事
  function after(r, failed) {
    if (r?.exam) return report(r);
    const c = course();
    if (failed || !r) {
      panel(`${head(bi('训练中止', 'Training stopped'), toList())}<div class="schoolBrief"><h3>${bi('教练把你带回了水面', 'Your instructor brought you up')}</h3><p>${bi('回想一下刚才哪一步慌了。在这里犯错没有代价，在真正的洞里没有第二次。', 'Think back to the moment you lost control. Mistakes are free here. In a real cave they are not.')}</p>
        <button class="primary" id="schoolGo">${bi('再来一次', 'Try again')}</button></div>`, board);
      $('schoolGo').onclick = () => r ? brief(r.go) : board();
      return;
    }
    const i = c.lessons.findIndex(l => l.id === r.go), next = c.lessons[i + 1];
    panel(`${head(bi(`第 ${r.go} 课完成`, `Lesson ${r.go} complete`), toList(), pair(c.lessons[i].name))}
      <div class="schoolBrief"><h3>${bi('你撑过来了', 'You made it')}</h3><ul class="ticked">${c.lessons[i].goals.map(g => `<li>${pair(g)}</li>`).join('')}</ul>
      <p>${next ? bi('下一课：', 'Next: ') + pair(next.name) : barred() ? bi(`课程全部完成。取得「${barred().short}」证书后就能参加考试。`, `All lessons done. Earn the ${barred().enShort} card to sit this exam.`) : bi('课程全部完成，可以参加实操考试了。', 'All lessons done. You can take the practical exam.')}</p>
      <button class="primary" id="schoolGo">${next ? bi('下一课', 'Next lesson') : examOpen() ? bi('准备考试', 'Prepare for the exam') : toList()}</button></div>`, board);
    audio.collection('fieldnote');
    $('schoolGo').onclick = () => next ? brief(next.id) : examOpen() ? brief('exam') : board();
  }
  function report(r) {
    const c = course();
    const rows = r.need.map(k => {
      const m = r.marks[k] || { ok: false, note: bi('没有完成', 'Not completed') };
      if (m.ok) SchoolRecord.mark(cur + '.x.' + k);
      return `<li class="${m.ok ? 'ok' : 'no'}"><b>${m.ok ? '✓' : '✕'}</b><span>${pair(c.items[k])}</span><small>${esc(pair(m.note || ''))}</small></li>`;
    }).join('');
    const left = itemsLeft().length;
    if (!left) SchoolRecord.mark(cur + '.exam');
    panel(`${head(bi('实操考试成绩', 'Practical exam results'), toList(), bi(info(cur).name, info(cur).en))}
      <div class="schoolBrief"><ol class="schoolMarks">${rows}</ol>
      <p>${left ? bi(`还差 ${left} 项。已通过的项目保留，只需补考没过的。`, `${left} left. Passed items are kept, so you only retake the rest.`) : bi('实操全部通过。最后一关是笔试。', 'Practical passed. The written exam is the last step.')}</p>
      <button class="primary" id="schoolGo">${left ? bi('补考', 'Retake') : bi('进入笔试', 'Start written exam')}</button></div>`, board);
    if (!left) audio.collection('fieldnote');
    $('schoolGo').onclick = () => left ? brief('exam') : quizStart();
  }

  // ---------- 笔试 ----------
  function quizStart() {
    const c = course(), mix = list => list.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(v => v[1]);
    question({ list: mix(c.quiz).slice(0, c.questions).map(q => ({ ...q, order: mix(q.a.map((_, i) => i)) })), i: 0, right: 0 });
  }
  function question(paper) {
    const q = paper.list[paper.i], last = paper.i === paper.list.length - 1;
    panel(`${head(bi('笔试', 'Written exam'), bi('放弃考试', 'Quit exam'), `${paper.i + 1} / ${paper.list.length}`)}
      <div class="schoolBrief schoolPaper"><h3>${pair(q.q)}</h3><div class="schoolOpts">${q.order.map((k, i) => `<button data-pick="${k}"><b>${'ABCD'[i]}</b><span>${pair(q.a[k])}</span></button>`).join('')}</div>
      <p id="schoolWhy" role="status"></p><button class="primary" id="schoolGo" hidden>${last ? bi('查看成绩', 'See result') : bi('下一题', 'Next')}</button></div>`, board);
    on('[data-pick]', b => {
      const ok = +b.dataset.pick === q.ok;
      if (ok) paper.right++;
      for (const o of $('panelCard').querySelectorAll('[data-pick]')) {
        o.disabled = true;
        if (+o.dataset.pick === q.ok) o.classList.add('right'); else if (o === b) o.classList.add('wrong');
      }
      audio.gear(ok ? 'place' : 'reject');
      $('schoolWhy').textContent = (ok ? bi('答对了。', 'Correct. ') : bi('答错了。', 'Not quite. ')) + pair(q.why);
      $('schoolGo').hidden = false; $('schoolGo').focus({ preventScroll: true });
    });
    $('schoolGo').onclick = () => { if (last) graded(paper); else { paper.i++; question(paper); } };
  }
  function graded(paper) {
    const c = course();
    if (paper.right >= c.need) {
      SchoolRecord.mark(cur + '.quiz');
      const first = !SchoolRecord.cert(cur);
      SchoolRecord.issue(cur);
      return showCert(cur, first);
    }
    panel(`${head(bi('笔试成绩', 'Written exam result'), toList())}
      <div class="schoolBrief"><h3>${bi(`答对 ${paper.right} / ${paper.list.length}`, `${paper.right} / ${paper.list.length} correct`)}</h3>
      <p>${bi(`需要答对 ${c.need} 题。重考会换一批题目，实操成绩保留。`, `You need ${c.need}. The retake draws new questions, and your practical result is kept.`)}</p>
      <button class="primary" id="schoolGo">${bi('重考', 'Retake')}</button></div>`, board);
    $('schoolGo').onclick = quizStart;
  }

  // ---------- 证书 ----------
  function holder() { try { return localStorage.getItem('wuguang_coop_name_v1')?.trim() || ''; } catch { return ''; } }
  function showCert(k, fresh = false) {
    const c = info(k), r = SchoolRecord.cert(k), worn = SchoolRecord.title() === k, next = SCHOOL_CERTS[SCHOOL_CERTS.indexOf(c) + 1];
    const d = new Date(r.at), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const cell = (a, b) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`;
    panel(`${head(fresh ? bi('恭喜毕业', 'Congratulations') : bi('潜水证书', 'Certificate'), toList())}
      <div class="schoolBrief"><div class="diveCard lv-${k}${fresh ? ' fresh' : ''}">
        <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56"/><circle cx="60" cy="60" r="47"/><path d="M18 47q10-7 21 0t21 0 21 0 21 0"/><path d="M60 47v44M60 58l-9 9m9 5 9 9"/><path class="flag" d="M54 30h27v15H54zM54 30l27 15"/></svg>
        <div><small>${bi('无光带潜水学校', 'Aphotic Zone Dive School')}</small><h3>${bi(c.name, c.en)}</h3>
        <dl>${cell(bi('持证人', 'Diver'), holder() || bi('潜水员', 'Diver'))}${cell(bi('训练深度', 'Trained to'), c.depth + ' m')}${cell(bi('签发日期', 'Issued'), day)}${cell(bi('证书编号', 'Card no.'), r.no)}</dl></div></div>
      <label class="schoolWear"><input type="checkbox" id="schoolWear" ${worn ? 'checked' : ''}>${bi('联机时把这张证书显示在我的名字后面', 'Show this certificate after my name in co-op')}</label>
      <button class="primary" id="schoolGo">${fresh && next ? bi(`看看下一张：${next.short}`, `Next up: ${next.enShort}`) : bi('完成', 'Done')}</button></div>`, board);
    if (fresh) audio.collection('medal');
    $('schoolWear').onchange = e => SchoolRecord.wear(e.target.checked ? k : '');
    $('schoolGo').onclick = () => { if (fresh && next) { cur = next.id; if (game.school) School.choose(cur); } board(); };
  }
  function label() {
    const owned = SCHOOL_CERTS.filter(c => SchoolRecord.cert(c.id)), begun = SCHOOL_COURSES.ow.lessons.some(l => SchoolRecord.has('ow.' + l.id));
    $('schoolLabel').textContent = owned.length ? bi(`已取得 ${owned.length} / ${SCHOOL_CERTS.length} 张证书`, `${owned.length} / ${SCHOOL_CERTS.length} certified`) : begun ? bi('继续上课', 'Continue') : bi('新手从这里开始', 'New divers start here');
  }
  // 打开时停在最后一张证书的下一张；后面都拿到了，再回头补前面缺的
  $('btnSchool').onclick = () => { const no = c => !SchoolRecord.cert(c.id), last = SCHOOL_CERTS.findLastIndex(c => !no(c)); cur = (SCHOOL_CERTS.slice(last + 1).find(no) || SCHOOL_CERTS.find(no) || SCHOOL_CERTS.at(-1)).id; board(); };
  return { open, brief, after, label, showCert, quizStart, get cert() { return cur; } };
})();
