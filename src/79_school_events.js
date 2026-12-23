// 训练中的突发情况。课程和考试按需触发，处理办法都是真实的游戏操作：
//  panic 惊慌（稳呼吸才能压下去）、leak 高压管漏气、inflator 充气阀卡死、silt 泥沙、lamp 灯灭、
//  alone 教练不见了、snag 被绳缠住、drift 被水流冲离主绳、mask 面镜进水。
const SchoolEvents = (() => {
  let on = {}, timer = 0;
  const v = new THREE.Vector3(), clear = () => { on = {}; SchoolCoach.hidden = false; water(0); };
  const water = k => { const m = $('schoolMask'); if (!m) return; m.hidden = k <= 0; m.style.setProperty('--water', k.toFixed(3)); };
  const jolt = (k = .8) => { game.dmg = Math.max(game.dmg || 0, k); audio.clank(.7); };
  function start(name, o = {}) {
    const d = game.diver, e = on[name] = { t: 0, ...o };
    if (name === 'panic') {
      e.level = o.level || .95; jolt(); d.co2 = Math.max(d.co2, .3);
      silt.spawn(d.pos.x, d.pos.y - .3, d.pos.z, 4);
    } else if (name === 'leak') { e.tank = o.tank || d.tanks[d.active]; jolt(.5); audio.gear('gas', 1.4); }
    else if (name === 'inflator') { audio.gear('gas'); }
    else if (name === 'lamp') {
      const L = d.light;
      L.bat[L.mode === 'backup' ? L.backupIdx : 0] = 0; L.mode = 'off'; audio.gear('switch');
    } else if (name === 'mask') { e.level = o.level || .8; audio.gear('gas', .5); }
    else if (name === 'alone') SchoolCoach.hidden = true;
    else if (name === 'snag') { e.at = d.pos.clone(); e.cut = 0; jolt(.4); d.onLine = false; }
    else if (name === 'drift') { d.onLine = false; d.lineInfo = null; jolt(.6); e.dir = o.dir || new THREE.Vector3(1, 0, 0); }
    return e;
  }
  const stop = name => { delete on[name]; if (name === 'alone') SchoolCoach.hidden = false; if (name === 'mask') water(0); };
  function tick(dt) {
    const d = game.diver;
    timer -= dt;
    for (const name of Object.keys(on)) {
      const e = on[name]; e.t += dt;
      if (name === 'panic') {
        // 乱动时一直慌下去；停下来按住稳呼吸，几秒就能压住。
        e.level += (d.calm ? -.15 : d.kicking ? .02 : -.012) * dt;
        d.stress = Math.max(d.stress, Math.min(1, e.level));
        if (e.level < .36) { stop(name); d.stress = .3; }
      } else if (name === 'leak') {
        e.tank.bar = Math.max(e.floor || 0, e.tank.bar - e.rate * dt);
        if (timer <= 0) { bubbles.spawn(v.copy(d.pos).addScaledVector(d.forward(new THREE.Vector3()), -.1).setY(d.pos.y + .1), 12, .2); audio.exhale(.5, .7); }
      } else if (name === 'inflator') {
        d.bcd += e.rate * dt;
        if (timer <= 0) audio.exhale(.4, .35);
      } else if (name === 'mask') {
        // 抬头按住稳呼吸，用鼻子呼气把水从面镜下沿顶出去
        const blow = d.calm && d.pitch > .2;
        if (blow && timer <= 0) { bubbles.spawn(v.copy(d.pos).addScaledVector(d.forward(new THREE.Vector3()), .2), 7, .08); audio.exhale(.3, .4); }
        e.level = Math.min(.85, e.level + (blow ? -.34 : .02) * dt);
        water(e.level);
        if (e.level < .05) stop(name);
      } else if (name === 'silt') {
        if (timer <= 0) for (let i = 0; i < 3; i++) {
          const f = d.forward(v), a = Math.random() * 6.283, r = .8 + Math.random() * 2.4;
          silt.spawn(d.pos.x + f.x * 1.4 + Math.cos(a) * r, d.pos.y - .5 + Math.random(), d.pos.z + f.z * 1.4 + Math.sin(a) * r, 1, 0, .05, 0, .8, 1.5, { ttl: 16, amax: .85 });
        }
        if (e.sec && e.t > e.sec) stop(name);
      } else if (name === 'snag') {
        const gap = d.pos.distanceTo(e.at);
        if (gap > .45) { d.pos.lerp(e.at, 1 - .45 / gap); d.vel.multiplyScalar(.2); }
        d.stress = Math.max(d.stress, .5);
        e.cut = game.keys.retrieve ? e.cut + dt : Math.max(0, e.cut - dt);
        if (e.cut >= 2) { stop(name); audio.gear('discard'); }
      } else if (name === 'drift') {
        if (e.t < 1.5) d.vel.addScaledVector(e.dir, dt * 7); else stop(name);
      }
    }
    if (timer <= 0) timer = .32;
  }
  return { start, stop, tick, clear, get: name => on[name], get any() { return Object.keys(on).length > 0; } };
})();
