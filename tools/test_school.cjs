// node build.js && node tools/test_school.cjs —— 潜水学校：九门课的全部课程、实操考试、补考、笔试、发证、联机头衔，以及不碰探索存档。
// 用脚本操作真实的按键输入，跑完整条流程。CAVE_SHOTS 指定目录时保存截图，PART 只跑一部分，名称见文末 jobs，可以同时开几个。
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const shots = process.env.CAVE_SHOTS, part = process.env.PART || '';

// 在页面里代替玩家：看步骤标的动作和正在发生的险情，按相应的键。每次推进若干帧。
function bot() {
  const { School, SchoolCoach, SchoolEvents, Attitude, LineIndex, WF, step, doAction, switchToTankIndex, decoFF, THREE, shore, Dock, togglePack } = __dbg, G = __G, V = THREE.Vector3;
  const face = p => { const d = G.diver, v = p.clone().sub(d.pos); d.yaw = Math.atan2(-v.x, -v.z); d.pitch = Math.atan2(v.y, Math.hypot(v.x, v.z)); Attitude.reset(d); };
  const trim = () => { const d = G.diver; if (d.lift < -.15) G.keys.inflate = true; else if (d.lift > .15) G.keys.deflate = true; };
  const toDepth = y => { const d = G.diver; if (d.depth < y - .3) G.keys.down = true; else if (d.depth > y + .3 && d.ascRate < 8) G.keys.up = true; if (d.lift > .3) G.keys.deflate = true; };
  const swim = p => { face(p); if (G.diver.ascRate < 9) G.keys.fwd = true; if (G.diver.lift > .5) G.keys.deflate = true; };
  const use = g => { const d = G.diver, gas = typeof g === 'function' ? g() : g, i = d.tanks.findIndex(t => !t.loop && t.gas === gas && t.bar > 5); if (i >= 0 && i !== d.active) switchToTankIndex(i); };
  // 水道中心线连成的路网，用最短路找下一个落脚点
  const pts = [], link = [];
  const add = p => { let i = pts.findIndex(q => q.distanceTo(p) < .4); if (i < 0) { i = pts.push(new V(p.x, p.y, p.z)) - 1; link.push([]); } return i; };
  for (const t of G.world.tunnels) { let a = -1; for (const p of t.pts) { const b = add(new V(p.x, p.y, p.z)); if (a >= 0) { link[a].push(b); link[b].push(a); } a = b; } }
  const open = (a, b) => { const n = Math.ceil(a.distanceTo(b) / .4); for (let i = 1; i < n; i++) { const t = i / n; if (WF.field(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t) < .55) return false; } return true; };
  let route = [], routeTo = null;
  const nav = target => {
    const d = G.diver;
    if (d.pos.distanceTo(target) < 5 && open(d.pos, target)) { swim(target); return; }
    if (!routeTo || routeTo.distanceTo(target) > 1 || !route.length || d.pos.distanceTo(route[0]) > 9) {
      const near = p => pts.reduce((b, q, i) => q.distanceTo(p) < pts[b].distanceTo(p) ? i : b, 0), from = near(d.pos), to = near(target);
      const cost = pts.map(() => 1e9), prev = [], left = new Set(pts.keys()); cost[to] = 0;
      while (left.size) { let u = -1; for (const i of left) if (u < 0 || cost[i] < cost[u]) u = i; left.delete(u); if (u === from || cost[u] > 1e8) break; for (const v of link[u]) { const c = cost[u] + pts[u].distanceTo(pts[v]); if (c < cost[v]) { cost[v] = c; prev[v] = u; } } }
      route = []; for (let i = from; i !== undefined; i = prev[i]) route.push(pts[i]);
      route.push(target); routeTo = target.clone();
    }
    while (route.length > 1 && (d.pos.distanceTo(route[0]) < (d.onLine ? 4 : 1.6) || d.onLine && d.pos.distanceTo(route[1]) < route[0].distanceTo(route[1]))) route.shift();
    swim(route[0]);
  };
  // 握着绳时照线箭头的方向走，松着手时按路网走。沿绳走过一段以后旧路线作废，免得到了绳头又折回去
  const home = () => {
    const d = G.diver, seg = d.onLine && d.lineInfo?.seg;
    if (seg) { routeTo = null; const v = seg.a.clone().sub(seg.b); if (!seg.line.exitAtStart) v.negate(); swim(d.pos.clone().addScaledVector(v.normalize(), 3)); return; }
    nav(pts[add(new V(0, G.world.nodes[0].y, 0))]);
  };
  const lineAt = max => { const o = new V(), n = LineIndex.nearest(G.diver.pos, max, o); return n && o; };
  const grip = () => { const d = G.diver; if (d.onLine) return true; const p = lineAt(7); if (!p) return false; if (d.pos.distanceTo(p) < 1.45) doAction('interact'); else swim(p); return d.onLine; };
  const click = sel => { const e = document.querySelector(sel); if (!e) return false; e.click(); return true; };
  const set = (sel, v) => { const e = document.querySelector(sel); if (e && e.value !== String(v)) { e.value = v; e.dispatchEvent(new Event('change')); } };
  // 岸上装备台：打开面板，再点这一步要改的控件
  const gear = s => {
    if (!document.querySelector('.supplyTray')) { if (n % 30 === 0) click('#dockUse'); return; }
    const add = k => click(`button[data-k="${k}"][data-d="1"]`), lo = G.loadout;
    if (s.act === 'setpoint') set('[data-loop="setpoint"]', .7);
    else if (s.act === 'diluent') set('[data-loop="diluent"]', 'tx');
    else if (s.act === 'blend') { set('[data-mix-o2]', 21); set('[data-mix-he]', 35); }
    else if (s.act === 'blendTwo') { set('[data-mix="0"] [data-mix-o2]', 21); set('[data-mix="0"] [data-mix-he]', 35); set('[data-mix="1"] [data-mix-o2]', 36); }
    else if (s.act === 'setup') { if (!lo.ccr) add('ccr'); else if (lo.setpoint !== .7) set('[data-loop="setpoint"]', .7); else if (!lo.stage) add('stage'); else if (!lo.stageO2) add('stageO2'); }
    else if (/mix-o2/.test(s.mark)) set('[data-mix-o2]', 36);
    else click(s.mark);
  };
  // 水下背包：打开后点这一步的按钮
  const pack = s => { if (!G.packOpen) { togglePack(true); return; } click(s.act === 'setSP' ? `[data-sp="${s.sp}"]` : s.act === 'plug' ? `[data-feed="${s.port}"]:not([value="0"])` : s.mark); };
  const best = () => { const d = G.diver; if (d.ccrOn) return; if (d.depth < 6 && d.tanks.some(t => !t.loop && t.gas === 'o2' && t.bar > 5)) use('o2'); else if (d.depth < 21 && d.tanks.some(t => !t.loop && t.gas === 'ean' && t.bar > 5)) use('ean'); else if (d.outOfGas || d.gasOver > 2 || d.gasUnder > 1) use(d.depth > 30 ? d.tanks.some(t => !t.loop && t.gas === 'tx') ? 'tx' : 'm21-35' : 'air'); };
  // 带减压义务的上升：停在站上快进，做完再走
  const deco = (upTo, away) => {
    const d = G.diver, stop = d.plan.firstStop;
    best();
    if (stop > 0 && d.depth < stop + .9) { toDepth(stop + .25); if (Math.abs(d.depth - stop) < 1.2 && !decoFF.on) { G.keys = { ...G.keys }; if (n % 30 === 0) doAction('deco'); } return; }
    if (d.plan.pending) return;
    if (Math.hypot(d.pos.x, d.pos.z) > 17 && away !== false) home(); else toDepth(Math.max(upTo, stop + .25));
  };
  // 全程不许瞬移：教练再急，也要自己游过去
  let n = 0, last = null; window.leap = 0;
  const watch = () => { const p = G.state === 'diving' ? G.diver.pos : null; if (p && last) window.leap = Math.max(window.leap, p.distanceTo(last)); last = p && p.clone(); };
  window.play = (until, max = 9000, opt = {}) => {
    // 推进时不画面，物理和判定照常，快很多。一次最多跑 25 秒。
    const dt = opt.dt || 1 / 20, { post } = __dbg, draw = post.render, begun = performance.now();
    post.render = () => {};
    window.slack = undefined; const trace = [];
    for (n = 0; n < max; n += 3) {
      const r = School.run;
      if (!r || until?.(r) || performance.now() - begun > 25000) break;
      const s = r.steps[r.i], c = r.c, d = G.diver;
      if (!decoFF.on) G.keys = {};
      if (decoFF.on) { step(3, dt); last = null; continue; }
      if (!s || r.wait) {}
      else if (opt.idle?.(s)) {}
      else if (s.read) School.key({ code: 'Enter', preventDefault() {} });
      else if (r.answer) School.pick(opt.wrong ? (r.answer.ok + 1) % r.answer.opts.length : r.answer.ok);
      else if (s.gear) gear(s);
      else if (s.pack) { if (n % 6 === 0) pack(s); }
      else if (s.on === 'shore' && !s.jump) {}
      else if (s.jump) {
        if (G.state === 'shore') {
          d.pos.copy(shore.origin).addScaledVector(shore.u, shore.front + .45).addScaledVector(shore.v, shore.jumpV); d.pos.y = shore.stand.y;
          document.querySelector('#dockUse').click();
        } else if (G.state === 'entering') __dbg.cineSkip();
      }
      else if (SchoolEvents.get('inflator')) doAction('interact');
      else if (SchoolEvents.get('snag')) G.keys.retrieve = true;
      else if (r.shut && !r.share) { if (SchoolCoach.gap < 2.4) doAction('interact'); else swim(SchoolCoach.pos); }
      else if (s.act === 'bail' && !s.check(c)) { if (d.ccrOn) doAction('swap'); else if (d.activeLightKind === 'off') doAction('backup'); }
      else if (d.activeLightKind === 'off') doAction('backup');
      else if (SchoolEvents.get('panic')) G.keys.calm = true;
      else {
        const at = s.coach?.(c)?.at, text = String(s.check);
        if (n % 300 === 0 && trace.length < 14) trace.push([n, r.i, d.pos.toArray().map(v => +v.toFixed(1)).join(), Math.round(d.bar), d.onLine ? 'L' : '', +SchoolCoach.gap.toFixed(1), Object.keys(G.keys).join()]);
        if (n % 60 === 0) { if (d.onLine && window.held && d.pos.distanceTo(window.held) < .5 && !(n - window.slack < 600 && d.pos.distanceTo(window.slackAt) < 1.5)) { doAction('interact'); window.slack = n; window.slackAt = d.pos.clone(); } window.held = d.pos.clone(); }
        if (d.onLine && ['surface', 'exit', 'examUp', 'deco'].includes(s.act) && d.pos.y < -1) doAction('interact');
        switch (s.act) {
          case 'exit': if (d.pos.y > -.9) doAction('interact'); else if (Math.hypot(d.pos.x, d.pos.z) > 20) home(); else if (d.ascRate < 8) G.keys.up = true; if (d.lift > .3) G.keys.deflate = true; break;
          case 'examUp': if (Math.hypot(d.pos.x, d.pos.z) > 19) home(); else if (c.stop < 3.05 && !opt.skipStop) toDepth(5); else if (d.pos.y > -.9) doAction('interact'); else { if (d.ascRate < 8) G.keys.up = true; if (d.lift > .3) G.keys.deflate = true; } break;
          case 'surface': if (Math.hypot(d.pos.x, d.pos.z) > 20) home(); else toDepth(.2); break;
          case 'hover': if (d.depth < 4 || WF.field(d.pos.x, d.pos.y, d.pos.z) < 1.4) toDepth(r.exam ? 9 : 5); else trim(); break;
          case 'stop': case 'shareUp': toDepth(5); break;
          case 'inflator': if (d.lift > .3) G.keys.deflate = true; if (d.violation > -1 && d.depth < d.ceil + 1.5) G.keys.down = true; break;
          case 'sinkSwap': if (d.depth > 27) use(s.gas); if (SchoolCoach.gap > 2) swim(SchoolCoach.pos); break;
          case 'follow': if (d.gasOver > 3 && !/算|air|空气/.test(String(s.s))) best(); if (SchoolCoach.gap > 2) swim(SchoolCoach.pos); break;
          case 'turn': if (d.tanks[0].bar <= s.turn) home(); else if (SchoolCoach.gap > 2) swim(SchoolCoach.pos); break;
          // 贴壁的绳偶尔会让人卡在岩角上，和玩家一样松手绕过去；刚在这里松过一次，就顺着绳用力游，免得来回打转
          case 'home': if (n - (window.slack ?? -999) < 90) home(); else if (/grip/.test(text) && Math.hypot(d.pos.x, d.pos.z) > 26 && !r.share) { if (d.onLine || !grip()) { if (d.onLine || !lineAt(7)) home(); } } else home(); break;
          case 'find': if (c.t < 2.2) {} else grip(); break;
          case 'grab': grip(); break;
          case 'buddy': nav(c.spot); break;
          case 'reel': if (s.near && !(lineAt(2.2))) { const p = lineAt(12); if (p) swim(p); } else doAction('reel'); break;
          case 'lay': nav(s.to()); break;
          case 'tie': doAction('reel'); break;
          case 'glow': doAction('glow'); break;
          case 'clip': if (lineAt(2)) doAction('stage'); else { const p = lineAt(12); if (p) swim(p); } break;
          case 'pick': if (G.staged[0] && d.pos.distanceTo(G.staged[0].np) < 1.5) doAction('interact'); else if (G.staged[0]) nav(G.staged[0].np); break;
          case 'rescueStage': if (G.staged[0]) { if (d.pos.distanceTo(G.staged[0].np) < 1.5) doAction('interact'); else nav(G.staged[0].np); } else switchToTankIndex(1); break;
          case 'swapTo': switchToTankIndex(1); break;
          case 'swapBack': switchToTankIndex(0); break;
          case 'mask': d.pitch = .5; Attitude.reset(d); G.keys.calm = true; break;
          case 'battery': if (n % 30 === 0) doAction('battery'); break;
          case 'ride': if (SchoolCoach.gap > 2) { swim(SchoolCoach.pos); G.keys.boost = SchoolCoach.gap > 4; } break;
          case 'gearDown': if (n % 30 === 0) doAction('dpvGear'); break;
          case 'stow': if (n % 30 === 0) doAction('dpv'); break;
          case 'sinking': G.keys.inflate = d.lift < 0; if (d.depth > 27) G.keys.up = d.ascRate < 9; break;
          case 'wrongGas': use(d.tanks.find(t => /^m21/.test(t.gas)).gas); break;
          case 'ascendRich': if (d.depth > 30) deco(29); else use('m36-0'); break;
          case 'climb': deco(s.to); break;
          case 'swap': use(s.gas); break;
          case 'hypoxia': toDepth(1.3); if (d.depth < 2) use('tx'); break;
          case 'lostGas': { const i = d.tanks.findIndex(t => !t.loop && t.bar > 5 && (d.depth > 40 ? t.gas === 'tx' : t.gas === 'air')); if (c.t > .3 && i >= 0 && d.outOfGas) switchToTankIndex(i); break; }
          case 'depth': if (d.depth > 24) home(); else toDepth((s.lo + s.hi) / 2); break;
          case 'decoTo': if (d.depth > s.hi - .2) deco(Math.min(21, s.hi - .5)); else if (d.depth < 18.8) G.keys.down = true; break;
          case 'ascendSwap': if (d.depth > 21) deco(20.6); else use('ean'); break;
          case 'deco': if (s.exit && !d.plan.firstStop && !d.plan.pending && d.ceil <= 0 && d.depth < 6.5) { if (d.pos.y > -.9) doAction('interact'); else if (d.ascRate < 7) G.keys.up = true; } else deco(5); break;
          case 'wait': if (/turned/.test(text)) { d.yaw += .06; Attitude.reset(d); } break;
          default:
            if (/calm/.test(text)) G.keys.calm = true;
            else if (/offNorth/.test(text)) { d.yaw = 0; d.pitch = 0; Attitude.reset(d); }
            else if (/raised/.test(text)) G.keys.Wrist = true;
            else if (/lift/.test(text)) { if (at) toDepth(-at.y); if (!G.keys.up && !G.keys.down) trim(); }
            else if (/angleTo/.test(text)) face(SchoolCoach.pos);
            else if (/deep\(c\.d, 14, 18\)/.test(text) && !at) toDepth(15);
            else if (at) { const far = d.pos.distanceTo(at); if (/kicking/.test(text) && far < 1.5) {} else if (Math.abs(d.depth + at.y) > .6) toDepth(-at.y); else if (far > 1.4 && SchoolCoach.gap > 2) swim(at); }
            else if (/gap|sharing/.test(text) && SchoolCoach.gap > 2.2) swim(SchoolCoach.pos);
        }
      }
      step(3, dt); watch();
    }
    last = null; G.keys = {}; post.render = draw; if (School.run) step(1, .01);
    const r = School.run, d = G.diver;
    return { trace, frames: n, ms: Math.round(performance.now() - begun), step: r ? r.i : null, title: r && r.steps[r.i]?.t, state: G.state, pos: d.pos.toArray().map(v => +v.toFixed(1)), bar: d.tanks.map(t => t.gas + ':' + Math.round(t.bar)), stop: d.plan.firstStop, dead: d.dead, ev: ['panic', 'leak', 'inflator', 'silt', 'snag', 'drift'].filter(k => SchoolEvents.get(k)), live: document.querySelector('#schoolLive').textContent };
  };
}

async function main() {
  const browser = await puppeteer.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    args: process.platform === 'win32' ? ['--use-angle=d3d11', '--force_high_performance_gpu'] : [] });
  const errors = [];
  const url = pathToFileURL(process.env.PAGE || path.join(__dirname, '../洞穴潜水.html')); url.search = '?debug&seed=2617';
  const open = async (touch, seed) => {
    const p = await (await browser.createBrowserContext()).newPage();
    p.setDefaultTimeout(60000);
    p.on('pageerror', e => { errors.push(e.message); console.error(e.stack || e.message); });
    await p.setViewport(touch ? { width: 844, height: 390, hasTouch: true, isMobile: true } : { width: 1366, height: 768 });
    await p.evaluateOnNewDocument((s, profile) => {
      if (!localStorage.getItem('wuguang_cave_settings_v1')) localStorage.setItem('wuguang_cave_settings_v1', s);
      if (profile && !localStorage.getItem('wuguang_cave_profile_v1')) localStorage.setItem('wuguang_cave_profile_v1', profile);
    }, JSON.stringify({ quality: 'low', qualityV2: true, qualityAuto: false, controls: touch ? 'touch' : 'kbm' }), seed && JSON.stringify({ career: 1, school: seed }));
    await p.goto(url.href, { waitUntil: 'domcontentloaded' });
    await loaded(p);
    return p;
  };
  const loaded = async p => {
    await p.waitForFunction(() => window.__dbg?.renderer);
    const gpu = await p.evaluate(() => { const gl = __dbg.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL); });
    console.log('WebGL:',gpu);
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu), '没有确认硬件渲染：' + gpu);
    await p.waitForSelector('#loading.hidden');
    return gpu;
  };
  const shot = async (p, name) => { if (shots) { await new Promise(r => setTimeout(r, 350)); await p.screenshot({ path: path.join(shots, name + '.png') }); } };
  const click = (p, sel) => p.evaluate(s => document.querySelector(s).click(), sel);
  const enter = async (p, cert, go) => {
    await click(p, '#btnSchool');
    await click(p, `[data-cert="${cert}"]`);
    if (shots) await new Promise(r => setTimeout(r, 700));
    await shot(p, 'board-' + cert);
    await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded' }), click(p, `.schoolSteps [data-go="${go}"]`)]);
    const gpu = await loaded(p);
    await p.evaluate(bot);
    return gpu;
  };
  const begin = p => click(p, '#schoolGo');
  const play = (p, until, max, opt) => p.evaluate(`play(${until || 'null'},${max || 9000},${opt || '{}'})`);
  const save = p => p.evaluate(() => localStorage.getItem('wuguang_cave_slots_v3'));
  const school = p => p.evaluate(() => JSON.parse(localStorage.getItem('wuguang_cave_profile_v1')).school);

  const ORDER = ['ow', 'cavern', 'intro', 'mix', 'ccr', 'cave', 'deco', 'deep', 'ccrdeep'];
  // 造一份学籍：前面的证书都有，本门课上到 from 之前
  const enrolled = (cert, from, exam) => {
    const past = ORDER.slice(0, ORDER.indexOf(cert)), count = exam ? 9 : from - 1;
    return { done: Array.from({ length: count }, (_, i) => `${cert}.${i + 1}`), certs: Object.fromEntries(past.map((id, i) => [id, { at: 1797800000000 + i, no: 'WG-TEST-' + (1000 + i) }])) };
  };
  // 一门课的若干节，用一个独立的浏览器环境跑
  async function lessons(cert, from, to) {
    const p = await open(false, enrolled(cert, from));
    const plain = async () => JSON.stringify(JSON.parse(await save(p)), (k, v) => k === 'updatedAt' ? undefined : v), before = await plain();
    await enter(p, cert, String(from));
    for (let i = from; i <= to; i++) {
      await shot(p, `${cert}${i}-brief`);
      await begin(p);
      assert.equal(await p.evaluate(() => { window.leap = 0; return __G.state; }), 'shore', `${cert} 第 ${i} 课没有从岸上开始`);
      let at = -1, tense = 0, shared = 0, clock = 0;
      for (let guard = 0; guard < 30; guard++) {
        const r = await play(p, `r=>r.i>${at}&&!r.wait&&(r.c.t>.5||r.steps[r.i].alarm||r.steps[r.i].read||r.answer)`, 9000);
        clock += r.frames / 20;
        if (r.step === null) break;
        assert(r.step > at, `${cert} 第 ${i} 课卡住 ${JSON.stringify(r)}`);
        at = r.step;
        // 共用教练的气源时，软管一头在教练背上，一头在自己嘴边
        const hose = await p.evaluate(() => { const { School, SchoolHose: h, SchoolCoach, camera } = __dbg; return School.run?.share ? [h.visible, h.ends[0].distanceTo(SchoolCoach.pos), h.ends[1].distanceTo(camera.position)] : null; });
        if (hose) { shared++; assert(hose[0] && hose[1] < .6 && hose[2] < .3, '看不到与教练相连的软管 ' + JSON.stringify(hose)); }
        if (await p.evaluate(() => { const r = __dbg.School.run; return !!r.steps[r.i].alarm; })) { tense++; if (shots) await play(p, null, 18, '{idle:()=>true}'); await shot(p, `${cert}${i}-${at}`); }
      }
      assert(await p.evaluate(k => __dbg.SchoolRecord.has(k), `${cert}.${i}`), `${cert} 第 ${i} 课没有完成 ` + await p.$eval('#panelCard', e => e.innerText));
      const leap = await p.evaluate(() => window.leap); assert(leap < 1.5, `${cert} 第 ${i} 课里人被瞬移了 ${leap.toFixed(1)} 米`);
      assert(tense > 0, `${cert} 第 ${i} 课没有突发状况`);
      if (cert + i === 'ow4' || cert + i === 'intro3') assert(shared > 0, '没有测到共用气源');
      console.log(cert, '第', i, '课通过，突发', tense, '次，游戏内用时', Math.round(clock), '秒');
      if (i < to) await click(p, '#schoolGo');
    }
    assert.equal(await plain(), before, '训练水域改动了探索存档');
    assert.equal(await p.evaluate(() => __dbg.DiveProfile.depth), 0, '训练深度计入了个人生涯');
    assert.equal(await p.evaluate(() => __G.achievements.size + __G.atlas.found.size), 0, '训练里点亮了成就或图鉴');
    await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded' }), p.evaluate(() => __dbg.School.leave())]);
    await loaded(p);
    assert.equal(await p.evaluate(() => __G.world.cenotes.length), 5);
    assert.equal((await school(p)).done.length, to);
  }
  // 笔试：right 为假时全部答错
  const sit = async (p, cert, right) => {
    for (let i = 0; i < 5; i++) {
      await p.evaluate((cert, right) => {
        const q = document.querySelector('.schoolPaper h3').textContent, c = [...document.querySelectorAll('[data-pick]')];
        c.find(b => (+b.dataset.pick === __dbg.SCHOOL_COURSES[cert].quiz.find(x => x.q[0] === q).ok) === right).click();
      }, cert, right);
      if (i === 1) await shot(p, `quiz-${cert}-${right}`);
      await click(p, '#schoolGo');
    }
  };
  async function exam(cert) {
    const p = await open(false, enrolled(cert, 1, true));
    await enter(p, cert, 'exam');
    await shot(p, cert + '-exam-brief');
    await begin(p);
    if (cert === 'ow') {
      // 第一次：悬停一直不动手，冲出水面不做停留，这两项应当不通过。补考只考剩下两项。
      let r = await play(p, 'r=>!r', 30000, `{idle:s=>s.grade==='trim',skipStop:true}`);
      assert.equal(r.step, null, JSON.stringify(r));
      if (shots) await new Promise(r => setTimeout(r, 700));
      await shot(p, 'exam-report');
      const s = await p.evaluate(() => __dbg.SchoolRecord.dump().done.filter(k => k.startsWith('ow.x.')).sort());
      assert.deepEqual(s, ['ow.x.air', 'ow.x.check', 'ow.x.down', 'ow.x.gas'], JSON.stringify(s));
      await click(p, '#schoolGo'); await begin(p);
      assert.deepEqual(await p.evaluate(() => __dbg.School.run.need), ['trim', 'up']);
    }
    let r;
    for (let k = 0; k < 6; k++) { r = await play(p, 'r=>!r', 9000); if (r.step === null) break; }
    assert.equal(r.step, null, `${cert} 考试卡住 ` + JSON.stringify(r));
    assert(await p.evaluate(k => __dbg.SchoolRecord.has(k), cert + '.exam'), `${cert} 考试没通过\n` + await p.$eval('#panelCard', e => e.innerText));
    await shot(p, cert + '-exam-pass');
    await click(p, '#schoolGo');
    if (cert === 'ow') { await sit(p, cert, false); assert(!(await p.evaluate(() => __dbg.SchoolRecord.cert('ow'))), '笔试不及格也发了证书'); await click(p, '#schoolGo'); }
    await sit(p, cert, true);
    if (shots) await new Promise(r => setTimeout(r, 1500));
    await shot(p, 'cert-' + cert);
    const got = await p.evaluate(k => __dbg.SchoolRecord.cert(k), cert);
    assert.match(got.no, new RegExp('^WG-' + cert.toUpperCase() + '-\\d{6}-\\d{4}$'));
    assert.equal(await p.evaluate(() => __dbg.SchoolRecord.title()), cert);
    await click(p, '#schoolWear');
    assert.equal(await p.evaluate(() => __dbg.SchoolRecord.title()), '');
    await click(p, '#schoolWear');
    console.log(cert, '考试、笔试、发证通过', got.no);
  }
  // 教练领路比玩家冲刺快，学员落后时停下来等，学员抢在前面时追上来。进场后不再有新的着色器要编译。
  async function pace() {
    const p = await open(false, enrolled('ow', 1));
    await enter(p, 'ow', '1');
    const programs = await p.evaluate(() => __dbg.renderer.info.programs.length);
    await begin(p);
    await new Promise(r => setTimeout(r, 600));
    assert.equal(await p.evaluate(() => __dbg.renderer.info.programs.length), programs, '开始上课后又编译了着色器');
    await play(p, 'r=>r.i>=3&&r.c.t>.2');
    const r = await p.evaluate(() => {
      const { SchoolCoach, THREE, step, Attitude } = __dbg, d = __G.diver, to = new THREE.Vector3(-4, -9, 16), top = f => { let m = 0; for (let i = 0; i < 90; i++) m = Math.max(m, f()); return m; };
      SchoolCoach.place(new THREE.Vector3(-14, -9, -8)); d.pos.set(-14, -9, -10);
      const last = SchoolCoach.pos.clone();
      const lead = top(() => { SchoolCoach.update(1 / 30, { at: to, lead: true }); const s = SchoolCoach.pos.distanceTo(last) * 30; last.copy(SchoolCoach.pos); d.pos.copy(last).z -= 2; return s; });
      SchoolCoach.place(new THREE.Vector3(-14, -9, -8)); d.pos.set(-14, -9, -10);
      for (let i = 0; i < 300; i++) SchoolCoach.update(1 / 30, { at: to, lead: true });
      const wait = SchoolCoach.gap;
      d.pos.set(-4, -9, 12); d.vel.set(0, 0, 0); d.yaw = d.vy = 0; d.pitch = d.vp = 0; Attitude.reset(d);
      SchoolCoach.place(new THREE.Vector3(-14, -9, -8)); d.pos.set(-4, -9, 14);
      last.copy(SchoolCoach.pos);
      const chase = top(() => { SchoolCoach.update(1 / 30, { at: to, lead: true }); const s = SchoolCoach.pos.distanceTo(last) * 30; last.copy(SchoolCoach.pos); return s; });
      d.pos.set(-4, -9, 12); d.vel.set(0, 0, 0); d.yaw = d.vy = 0; d.pitch = d.vp = 0; Attitude.reset(d);
      const sprint = top(() => { __G.keys = { fwd: true, boost: true }; step(1, 1 / 30); return d.speed; });
      return { lead, wait, chase, sprint };
    });
    assert(r.lead > r.sprint * 1.1 && r.chase > r.lead * 1.15, '教练游得不够快 ' + JSON.stringify(r));
    assert(r.wait > 4 && r.wait < 7, '学员落后时教练没有等 ' + JSON.stringify(r));
    console.log('教练速度通过', JSON.stringify(r));
  }
  // 没有上一张证书时，课可以上，考试不能考
  async function checkBoard(p) {
    const problems = await p.evaluate(() => {
      const rect = el => el.getBoundingClientRect(), route = document.querySelector('.schoolRoute');
      const limits = rect(route), cards = [...route.querySelectorAll('[data-cert]')], bad = [];
      if (cards.length !== 9) bad.push('缺证书');
      for (const [i,b] of cards.entries()) {
        const r = rect(b);
        if (r.left < limits.left-1 || r.right > limits.right+1 || r.top < limits.top-1 || r.bottom > limits.bottom+1 ||
            !b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) bad.push('点不到 '+b.dataset.cert);
        if (cards.slice(i+1).some(q => {
          const t=rect(q);
          return r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top;
        })) bad.push('卡片互相遮挡 '+b.dataset.cert);
      }
      for (const el of document.querySelectorAll('.schoolRoute button,.schoolRoute span,.schoolSteps,.schoolTile,.schoolIntro,.schoolTray')) {
        if (el.scrollWidth>el.clientWidth+2) bad.push('横向截断 '+el.innerText.slice(0,30));
      }
      for (const el of document.querySelectorAll('.schoolTile,.schoolRoute button')) {
        const b=rect(el), text=rect(el.querySelector('span'));
        if (text.top<b.top-1 || text.bottom>b.bottom+1) bad.push('文字越过按钮 '+el.innerText.slice(0,30));
      }
      const go=document.querySelector('#schoolGo'), r=rect(go);
      if (!go.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) bad.push('上课入口被挡住');
      return bad;
    });
    assert.deepEqual(problems, [], p.viewport().width+' 课表 '+problems.join('、'));
  }
  async function gate() {
    const p = await open(false, { done: ['deep.1', 'deep.2', 'deep.3'], certs: {} });
    await click(p, '#btnSchool'); await click(p, '[data-cert="deep"]');
    assert(await p.$eval('.schoolSteps [data-go="exam"]', b => b.disabled && b.textContent.includes('减压')));
    assert(await p.$eval('.schoolSteps [data-go="1"]', b => !b.disabled));
    await click(p, '[data-cert="ow"]');
    assert.equal(await p.$$eval('.schoolSteps .schoolTile:not([disabled])', a => a.length), 1);
    for (const [w, h] of [[2560, 1440], [1366, 768], [1024, 700]]) {
      await p.setViewport({ width: w, height: h }); await new Promise(r => setTimeout(r, 400));
      await shot(p, 'board-' + w);
      await checkBoard(p);
      const box = await p.evaluate(() => ['.schoolSteps', '.schoolIntro'].map(s => { const e = document.querySelector(s); return [s, e.scrollHeight - e.clientHeight, parseFloat(getComputedStyle(e).fontSize)]; }));
      assert(box.every(b => b[1] <= 2), `${w} 宽度下内容放不下 ` + JSON.stringify(box));
      assert(box[0][2] >= Math.min(24, w / 80), `${w} 宽度下字太小 ` + JSON.stringify(box));
    }
    console.log('报考条件与排版通过');
  }
  // 课上按数字键换瓶。课程发的瓶多半不在玩家自己的快捷格里，每节带侧挂瓶的课都要按得到，玩家自己的设置不能变
  async function keys() {
    const p = await open(false, { done: ORDER.flatMap(c => [1, 2, 3, 4].map(i => c + '.' + i)), certs: enrolled('ccrdeep', 1).certs }), mine = () => p.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('wuguang_cave_settings_v1')).quickSlots ?? null)), before = await mine();
    let first = true;
    for (const [cert, go] of [['ow', '2'], ['mix', '1'], ['mix', '2'], ['ccr', '2'], ['ccr', '3'], ['ccr', '4'], ['cave', '1'], ['deco', '1'], ['deco', '2'], ['deep', '1'], ['ccrdeep', '1']]) {
      if (first) await enter(p, cert, go); else await p.evaluate((cert, go) => { __dbg.School.abort(); __dbg.School.choose(cert); __dbg.SchoolBoard.open(cert, go); }, cert, go);
      first = false; await begin(p);
      await play(p, "()=>__G.state==='diving'", 6000);
      await p.waitForFunction(() => !document.querySelector('#quickHud').classList.contains('hidden') || !__G.diver.tanks[1], { timeout: 5000 }).catch(() => {});
      const look = () => p.evaluate(() => { const d = __G.diver; return { state: __G.state, active: d.active, ccr: !!d.hasCCR, on: !!d.ccrOn, tanks: d.tanks.map(t => t.name), slots: [...document.querySelectorAll('#quickHud [data-slot]')].map(b => b.dataset.quickKey) }; });
      const at = await look(); assert.equal(at.state, 'diving', `${cert} ${go} 没有下水`);
      if (at.tanks.length < 2) { console.log(cert, go, '没有侧挂瓶'); continue; }
      const pressed = [];
      for (const i of [...at.tanks.keys()].slice(1).concat(0)) {
        const key = i ? at.tanks[i] : at.ccr ? 'ccr' : 'back', n = at.slots.indexOf(key) + 1;
        assert(n, `${cert} ${go} 的快捷格里没有${key}：${at.slots}`);
        await p.keyboard.press('Digit' + n); const now = await look(); pressed.push(`${n} ${key}`);
        assert(i || !at.ccr ? now.active === i && !now.on : now.on, `${cert} ${go} 按 ${n} 没有换到${key} ` + JSON.stringify(now));
      }
      if (cert === 'ow') await shot(p, 'keys-ow');
      console.log(cert, go, '按', pressed.join('、'), '都换到了');
    }
    assert.equal(await mine(), before, '上课改动了玩家自己的快捷格');
    console.log('课上数字键通过');
  }
  async function touch() {
    const p = await open(true, { done: ['ow.1', 'deep.1', 'deep.2'], certs: {} });
    await click(p, '#btnSchool'); if (shots) await new Promise(r => setTimeout(r, 700)); await shot(p, 'touch-board');
    const checkTouch = async lang => {
      for (const [width,height] of [[568,320],[667,375],[740,360],[844,390]]) {
        await p.setViewport({width,height,hasTouch:true,isMobile:true});
        await new Promise(r=>setTimeout(r,300));
        await checkBoard(p);
        if (width===568) await shot(p,'school-small-'+lang);
      }
      for (const id of ['cavern','intro','mix','ccr','cave','deco','deep','ccrdeep','ow']) {
        await p.tap('[data-cert="'+id+'"]');
        await p.waitForSelector('[data-cert="'+id+'"][aria-pressed=true]',{timeout:5000});
        await checkBoard(p);
      }
    };
    await checkTouch('zh');
    assert(await p.$eval('#schoolGo', b => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), '手机上点不到开始按钮');
    await click(p, '#setClose');
    // 深洞第 3 课的第一步是岸上朗读
    await enter(p, 'deep', '3');
    await begin(p);
    await play(p, 'r=>r.c.t>.3', 30, '{idle:()=>true}'); await shot(p, 'touch-read');
    assert(await p.$eval('#schoolNext', b => { const r = b.getBoundingClientRect(); return b === document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); }), '「知道了」点不到');
    await p.tap('#schoolNext');
    await p.evaluate(() => { __dbg.School.abort(); __dbg.School.choose('ow'); __dbg.SchoolBoard.open('ow', '2'); });
    await shot(p, 'touch-brief');
    await begin(p);
    await play(p, 'r=>r.answer'); await shot(p, 'touch-ask');
    assert(await p.$$eval('#schoolAsk button', bs => bs.every(b => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) && r.height >= 32; })), '选项点不到');
    await p.evaluate(() => __dbg.School.abort());
    await shot(p, 'touch-back');
    // 英文界面不应漏出中文
    await p.evaluate(() => { __dbg.I18N.setPreference('en'); __dbg.SchoolBoard.open(); });
    await new Promise(r => setTimeout(r, 900));
    await shot(p, 'touch-en');
    await checkTouch('en');
    const zh = await p.evaluate(() => { let a = ''; for (const k of Object.keys(__dbg.SCHOOL_COURSES)) { __dbg.SchoolBoard.open(k); a += document.querySelector('#panelCard').innerText; __dbg.SchoolBoard.brief('1'); a += document.querySelector('#panelCard').innerText; __dbg.SchoolBoard.quizStart(); a += document.querySelector('#panelCard').innerText; const c = __dbg.SCHOOL_COURSES[k]; for (const s of [...c.lessons.flatMap(l => l.steps()), ...c.exam(Object.keys(c.items))]) { a += [s.t, s.s].map(v => Array.isArray(v) ? v[1] : v).join(' ').replace(/<kbd>.*?<\/kbd>/g, ''); } } return a + document.querySelector('#panelCard').innerText; });
    assert(!/[\u4e00-\u9fff]/.test(zh), '英文界面里有中文：' + zh);
    console.log('触屏通过');
  }
  // 两人远征：头衔出现在房间名单、队伍面板和头顶名牌上。
  async function coop() {
    const server = require('../server/rooms.cjs').start({ port: 0 });
    await require('node:events').once(server, 'listening');
    const web = 'http://127.0.0.1:' + server.address().port + '/?debug&seed=2617';
    const join = async seed => {
      const p = await (await browser.createBrowserContext()).newPage();
      p.setDefaultTimeout(60000);
      p.on('pageerror', e => { errors.push(e.message); console.error(e.stack || e.message); });
      await p.setViewport({ width: 1366, height: 768 });
      await p.evaluateOnNewDocument((s, profile) => {
        localStorage.setItem('wuguang_cave_settings_v1', s);
        if (profile && !localStorage.getItem('wuguang_cave_profile_v1')) localStorage.setItem('wuguang_cave_profile_v1', profile);
      }, JSON.stringify({ quality: 'low', qualityV2: true, qualityAuto: false }), seed && JSON.stringify({ career: 1, school: seed }));
      await p.goto(web, { waitUntil: 'domcontentloaded' });
      await loaded(p);
      return p;
    };
    try {
      const [host, guest] = await Promise.all([join({ done: ['ow.exam', 'ow.quiz'], certs: { ow: { at: 1797900000000, no: 'WG-OW-261222-0001' } } }), join(null)]);
      await click(host, '#btnCoop'); await click(guest, '#btnCoop');
      await host.type('#coopNick', '阿澄'); await click(host, '#coopLan');
      await host.waitForSelector('#coopId', { visible: true });
      await guest.type('#coopNick', '小鱼'); await guest.type('#coopCode', await host.$eval('#coopId', e => e.value)); await click(guest, '#coopJoin');
      await guest.waitForFunction(() => document.querySelector('#coopSeats')?.textContent.includes('阿澄 · 开放水域潜水员'));
      await shot(guest, 'coop-room');
      for (const p of [host, guest]) { await p.waitForSelector('#coopReady', { visible: true }); await click(p, '#coopReady'); }
      await host.waitForSelector('#coopGo:enabled');
      await Promise.all([...[host, guest].map(p => p.waitForNavigation({ waitUntil: 'domcontentloaded' })), click(host, '#coopGo')]);
      await Promise.all([host, guest].map(p => p.waitForFunction(() => window.__G?.state === 'shore')));
      // 面向队友
      await guest.waitForFunction(() => {
        const id = __G.coop.room.members.find(m => m.id !== __G.coop.room.me).id, p = __G.coop.peers.get(id), d = __G.diver;
        if (!p) return false;
        d.yaw = Math.atan2(d.pos.x - p.p[0], d.pos.z - p.p[2]); d.pitch = 0;
        const plate = document.querySelector('#namePlates div:not([hidden])');
        return plate && +plate.style.opacity > .8 && plate.textContent === '阿澄开放水域潜水员';
      });
      assert.equal(await guest.$eval('#coopTeam em.cert', e => e.textContent), '开放水域');
      await shot(guest, 'coop-plate');
      assert.equal(await host.$$eval('#namePlates small:not([hidden])', a => a.length), 0, '没有证书的队友不应显示头衔');
      console.log('联机头衔通过');
    } finally { server.close(); }
  }
  try {
    const jobs = { gate, pace, keys, touch, coop, ow1: () => lessons('ow', 1, 2), ow2: () => lessons('ow', 3, 4), owx: () => exam('ow'),
      cavern1: () => lessons('cavern', 1, 3), cavernx: () => exam('cavern'), intro1: () => lessons('intro', 1, 2), intro2: () => lessons('intro', 3, 4), introx: () => exam('intro'),
      cave1: () => lessons('cave', 1, 2), cave2: () => lessons('cave', 3, 4), cavex: () => exam('cave'), deco1: () => lessons('deco', 1, 1), deco2: () => lessons('deco', 2, 3), decox: () => exam('deco'),
      mix: () => lessons('mix', 1, 2), mixx: () => exam('mix'), ccr1: () => lessons('ccr', 1, 2), ccr2: () => lessons('ccr', 3, 4), ccrx: () => exam('ccr'),
      ccrdeep1: () => lessons('ccrdeep', 1, 2), ccrdeep2: () => lessons('ccrdeep', 3, 3), ccrdeepx: () => exam('ccrdeep'),
      deep1: () => lessons('deep', 1, 2), deep2: () => lessons('deep', 3, 3), deepx: () => exam('deep') };
    for (const [k, f] of Object.entries(jobs)) if (!part || part === k) await f();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
  console.log('潜水学校测试通过');
}
main().catch(e => { console.error(e); process.exit(1); });
