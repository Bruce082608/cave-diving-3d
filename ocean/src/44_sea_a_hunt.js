// =====================================================================
//  帕劳 · 鲨鱼的脾气
//  多数鲨鱼见人就躲。灰礁鲨护地盘：靠太近会弓背压鳍示威，再不走才咬。长鳍真鲨、鼬鲨、白边鳍真鲨会绕着人打量，
//  落单、背对着它、慌忙逃开都会让它更起劲；盯住它、靠近同伴、慢慢退开，它就没了兴趣。
//  联机时谁被盯上，就由谁的电脑算这条鲨鱼，位置随本人的姿态发给附近的人，大家看到的是同一回事。
// =====================================================================
// near 多近算冒犯（示威型）；see 多远会留意；keen 兴趣涨得多快；ring 绕圈的半径从远到近；dash 冲刺米/秒；bite 伤势；nerve 盯不住的程度
const SEA_MOOD = {
  greyreef: { guard: 1, near: 5.4, see: 16, dash: 6, bite: .42, name: ['灰礁鲨', 'The grey reef shark'] },
  silvertip: { see: 24, keen: .012, ring: [9, 4.4], dash: 5, bite: .45, patience: 45, nerve: .25, name: ['白边鳍真鲨', 'The silvertip'] },
  longfin: { see: 30, keen: .021, ring: [11, 3.7], dash: 5.4, bite: .55, patience: 110, nerve: .5, name: ['长鳍真鲨', 'The oceanic whitetip'] },
  tiger: { see: 26, keen: .017, ring: [12, 5], dash: 5.6, bite: .75, patience: 80, nerve: .35, name: ['鼬鲨', 'The tiger shark'] },
};
const SeaHunt = (() => {
  const V = THREE.Vector3, dir = new V(), to = new V(), ST = ['calm', 'eye', 'warn', 'charge', 'leave'];
  let wound = 0, cool = 0, mine = [], told = 0, hits = 0;
  const say = (zh, en, ms = 5200) => { const t = performance.now(); if (t - told < 6000) return; told = t; UI.toast(bi(zh, en), 'warn', ms); };
  const open = () => { const d = game.diver; return game.state === 'diving' && !game.observer && !d.dead && !SEA.inside && !SEA.air && !d.headOut && !d.afloat && d.pos.y < -2.5 && d.realTime > 25 && !cine && !decoFF.on && !game.mapOpen && !game.packOpen && !game.corpseOpen; };
  const calm = c => { c.h.st = 'calm'; c.h.t = 0; };
  // want 是从鲨鱼指向目标点的向量，可以改写。返回 null 表示照常巡游
  function step(c, near, want, dt) {
    const m = c.b.mood, h = c.h || (c.h = { st: 'calm', x: 0, t: 0, cd: 0, side: c.i % 2 ? 1 : -1, all: 0 }), d = game.diver, D = near[1];
    h.cd = Math.max(0, h.cd - dt);
    if (!near[0] || near[0].id || h.st !== 'leave' && !open()) { h.x = Math.max(0, h.x - dt * .2); if (h.st !== 'calm') calm(c); return null; }
    if (h.st === 'calm' && (D > m.see || h.cd > 0)) { h.x = Math.max(0, h.x - dt * .06); h.all = 0; return null; }
    h.t += dt; to.subVectors(d.pos, c.p); const L = to.length() || 1; dir.copy(to).divideScalar(L);
    const watch = -SeaFauna.aim.dot(dir) > .6, flee = d.vel.dot(dir) > 1.05, pals = SeaWild.crew.filter(q => q.id && q.p.distanceTo(d.pos) < 8).length;
    const temper = casualDive() ? .5 : DIFF().id === 'real' ? 1.3 : 1;
    if (m.guard) {     // 往前凑、贴到脸上、背对它才会惹恼；停住看着它，它慢慢消气
      const push = d.vel.dot(dir) < -.25; h.x += dt * (L < m.near && (push || L < 2.6 || !watch) ? (.06 + .2 * (1 - L / m.near)) * (push ? 1.7 : 1) * temper : L < m.near ? h.st === 'calm' ? .05 : -.03 : L < m.near * 1.7 ? -.05 : -.16);
    }
    else h.x += dt * ((m.keen + (flee ? .024 : 0) + wound * .05 + (d.dpvHeld && d.speed > 1.6 ? .02 : 0)) * temper * (L < m.see ? 1 : -2) - (watch && L < 11 ? .05 * (1 - m.nerve * h.x) : 0) - pals * .035);
    h.x = clamp(h.x, 0, cool > 0 ? .7 : 1);
    const go = st => { h.st = st; h.t = 0; };
    if (h.st === 'calm') {
      if (m.guard) { if (h.x > .16) { go('warn'); say('灰礁鲨弓起背、压低了胸鳍。这是警告：面向它，慢慢退开', 'The grey reef shark arches its back and drops its fins. That is a warning. Face it and back away slowly'); } }
      else if (h.x > .10) { go('eye'); h.all = 0; }
    }
    if (h.st === 'calm') return null;
    if (h.st === 'eye') {
      h.all += dt; if (h.x > .42 && !h.said) { h.said = true; say(m.name[0] + '在绕着你转。盯住它，别背对着它逃', m.name[1] + ' is circling you. Keep your eyes on it and do not turn and flee'); }
      if (h.x >= 1) go('charge'); else if (h.x <= .01 || h.all > m.patience || L > m.see * 1.6) { h.cd = 100; go('leave'); }
      const R = lerp(m.ring[0], m.ring[1], h.x), a = Math.atan2(c.p.z - d.pos.z, c.p.x - d.pos.x) + h.side * (L > R * 1.6 ? .35 : .75);
      want.set(d.pos.x + Math.cos(a) * R - c.p.x, d.pos.y + (c.b.low || 0) - c.p.y + Math.sin(h.all * .23) * 1.4, d.pos.z + Math.sin(a) * R - c.p.z);
      return { v: c.b.speed * 1.15 + h.x * 1.1 + (L > R * 2 ? .8 : 0), turn: 2.2, amp: 1 };
    }
    if (h.st === 'warn') {
      if (h.x >= 1) go('charge'); else if (h.x < .05) calm(c);
      const a = Math.atan2(c.p.z - d.pos.z, c.p.x - d.pos.x) + h.side * .9, R = Math.max(4.4, Math.min(L, 8));
      want.set(d.pos.x + Math.cos(a) * R - c.p.x, d.pos.y - c.p.y + .4, d.pos.z + Math.sin(a) * R - c.p.z);
      return { v: c.b.speed * .8, turn: 2.4, amp: 1.9, pitch: .3, sway: Math.sin(h.t * 2.6) * .8 };
    }
    if (h.st === 'charge') {
      want.copy(to).addScaledVector(d.vel, Math.min(.5, L / m.dash)); const nose = c.nose * c.size;
      if (L < nose + .75) {
        const turned = watch && Math.random() < 1 - m.nerve * .5, bite = !turned && !casualDive(); hit(c, m, bite, dir); go('leave'); h.x = 0; h.cd = 200; h.said = false; cool = DIFF().id === 'real' ? 45 : 80;
      } else if (h.t > 6 || L > 26) { go('leave'); h.x = .2; h.cd = 40; }
      return { v: m.dash * Math.min(1, .35 + h.t * .9), turn: 5, amp: 1.7 };
    }
    // 离开：头也不回地游出视线
    if (h.t > 7) { calm(c); h.said = false; return null; }
    want.copy(to).multiplyScalar(-20 / L); want.y *= .3;
    return { v: h.t < 2.5 ? m.dash * .62 : c.b.speed * 1.5, turn: 3, amp: 1.2 };
  }
  function hit(c, m, bite, dir) {
    const d = game.diver, a = Math.random() * 6.28; hits++;
    d.jerk = 1; d.jerkX = Math.cos(a); d.jerkY = Math.sin(a); d.vel.addScaledVector(dir, bite ? 2.2 : 1.3); game.dmg = 1; d.stress = Math.min(1, d.stress + (bite ? .6 : .3));
    bubbles.spawn(d.pos.clone(), bite ? 34 : 14, .3); audio.cave('rumble', 1.4); audio.clank(bite ? 1.2 : .6); told = 0;
    if (!bite) return say(m.name[0] + '用身体撞了你一下，转身游开了', m.name[1] + ' bumped you and turned away', 4500);
    if (wound > .3) { d.dead = 'shark'; return; }
    wound = Math.min(1, wound + m.bite); say(m.name[0] + '咬伤了你，正在流血。血味会引来更多鲨鱼，尽快结束下潜', m.name[1] + ' has bitten you. You are bleeding, and the scent draws more sharks. End the dive', 8000);
  }
  function update(dt) {
    const d = game.diver; cool = Math.max(0, cool - dt); wound = Math.max(0, wound - dt / 480);
    if (game.state !== 'diving' || d.realTime < 1) { wound = 0; cool = 0; }
    if (wound > .02 && !d.dead) d.stress = Math.max(d.stress, .22 + .3 * wound);
    mine = SeaFauna.cruisers.filter(c => c.h && c.h.st !== 'calm');
  }
  // 联机：把自己招惹的鲨鱼发出去，收下别人的
  const r2 = v => Math.round(v * 100) / 100;
  function tell() { if (!mine.length) return null; return mine.slice(0, 3).map(c => [c.id, ST.indexOf(c.h.st), r2(c.p.x), r2(c.p.y), r2(c.p.z), r2(c.yaw), r2(c.pitch), r2(c.v)]); }
  function hear(from, list) {
    if (!Array.isArray(list)) return;
    for (const a of list.slice(0, 3)) {
      if (!Array.isArray(a) || a.length !== 8 || !a.every(Number.isFinite)) continue;
      const c = SeaFauna.cruisers[a[0]]; if (!c || !c.b.mood) continue;
      // 两个人同时招惹了同一条，编号小的说了算
      if (c.h && c.h.st !== 'calm') { if (String(from) > String(game.coop.room?.me)) continue; calm(c); c.h.cd = 20; }
      c.net = { at: performance.now(), st: ST[a[1]] || 'calm', p: new V(a[2], a[3], a[4]), yaw: a[5], pitch: a[6], v: clamp(a[7], 0, 9) };
    }
  }
  return { step, update, tell, hear, calm, get wound() { return wound; }, set wound(v) { wound = v; }, get hits() { return hits; } };
})();
if (SEA) Object.assign(SEA, {
  tell: () => SeaHunt.tell(), hear: (from, list) => SeaHunt.hear(from, list),
  causes: { get shark() { return bi('鲨鱼咬伤', 'Shark bite'); } },
  explain: cause => cause === 'shark' ? [bi('鲨鱼袭击', 'Shark attack'), bi('你已经被咬伤流血，又一次被咬中，失血过多。', 'Already bleeding from an earlier bite, you were bitten again and lost too much blood.'),
    bi('鲨鱼绕圈时始终面向它，背靠礁石或靠近同伴，慢慢退开。别转身猛逃。受伤后立刻结束下潜。', 'When a shark circles, keep facing it, put the reef or a buddy at your back and ease away. Never bolt. Once wounded, end the dive at once.')] : null,
});
