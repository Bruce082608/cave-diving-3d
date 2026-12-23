// 教练：在训练水域里示范、领路、守在学员身边。沿用联机队友的潜水员模型，动作由这里推算。
const SchoolCoach = (() => {
  const pos = new THREE.Vector3(), vel = new THREE.Vector3(), face = new THREE.Vector3(0, 0, -1);
  const goal = new THREE.Vector3(), want = new THREE.Vector3(), v = new THREE.Vector3(), g = [0, 0, 0];
  // 赶路时比玩家冲刺快三成，学员开推进器时也跟得上。往上走仍按安全升速，不带着学员往水面冲。
  const PACE = SPRINT_ACC / SWIM_DRAG * 1.3, RISE = 1.15;
  let cycle = 0, breath = 2, resting = false, hidden = false, passed = false;
  function place(p) { pos.copy(p); vel.set(0, 0, 0); goal.copy(p); resting = false; }
  // 守在学员前方一侧。学员没走远就不换位置，免得教练跟着视线打转。
  function beside(near) {
    const d = game.diver, dist = goal.distanceTo(d.pos);
    if (resting && dist < near + Math.min(2, near * .6) && dist > near * .6 && Math.abs(goal.y - d.pos.y) < 1.2) return;
    d.forward(v).setY(0);
    if (v.lengthSq() < .01) v.set(0, 0, -1);
    v.normalize();
    goal.set(d.pos.x + v.x * near - v.z * near * -.45, Math.min(-1.1, d.pos.y), d.pos.z + v.z * near + v.x * near * -.45);
    for (let i = 0; i < 6 && WF.field(goal.x, goal.y, goal.z) < 1; i++) goal.lerp(d.pos, .3);
    resting = true;
  }
  // plan：{at} 去某个点，{pass} 表示只是路过，不减速；{lead} 领路，学员落后就等，学员抢到前面就加速追上；否则守在旁边 near 米处。
  function update(dt, plan = {}) {
    const d = game.diver;
    let pace = Math.max(PACE, d.vel.length() * 1.3);
    if (plan.at) { goal.copy(plan.at); resting = false; }
    else beside(plan.near || 2.7);
    want.subVectors(goal, pos);
    const far = want.length();
    passed = !!plan.lead && d.pos.distanceTo(goal) < far - .5;
    if (plan.lead) pace *= passed ? 1.4 : 1 - smooth(3.6, 6.4, pos.distanceTo(d.pos));
    want.multiplyScalar(far > .01 ? (plan.pass ? pace : Math.min(pace, far * 1.5)) / far : 0);
    want.y = Math.min(want.y, RISE);
    // 不撞学员
    if (game.state === 'diving') {
      v.subVectors(pos, d.pos);
      const gap = v.length();
      if (gap < 1.25 && gap > .01) want.addScaledVector(v, (1.25 - gap) * 2 / gap);
    }
    vel.lerp(want, 1 - Math.exp(-dt * 2.6));
    pos.addScaledVector(vel, dt);
    const f = WF.field(pos.x, pos.y, pos.z);
    if (f < .75 && pos.y < -.4) {
      WF.grad(pos.x, pos.y, pos.z, g);
      pos.x += g[0] * (.75 - f); pos.y += g[1] * (.75 - f); pos.z += g[2] * (.75 - f);
    }
    pos.y = Math.min(pos.y, .05);
    const speed = vel.length();
    if (speed > .42 && far > 1.2) v.copy(vel).normalize();
    else { v.subVectors(plan.look || d.pos, pos); v.y *= .5; if (v.lengthSq() < .01) v.copy(face); v.normalize(); }
    face.lerp(v, 1 - Math.exp(-dt * 3)).normalize();
    cycle += dt * (1.5 + 5.6 * smooth(.1, 2, speed));
    breath -= dt;
    if (breath < 0) {
      breath = 3.6 + Math.random();
      if (pos.y < -.6 && pos.distanceTo(camera.position) < 16) bubbles.spawn(v.copy(pos).addScaledVector(face, .1), 9, .07);
    }
  }
  function pose() {
    // 暗处开灯。面对学员时调暗，免得晃眼。
    const speed = vel.length(), dark = pos.y < -1 && dayAt(pos) < .12;
    const glare = v.subVectors(game.diver.pos, pos).normalize().dot(face) > .8 && pos.distanceTo(game.diver.pos) < 6;
    return { id: 'coach', slot: 0, p: pos.toArray(), f: face.toArray(), at: performance.now(), state: 'diving', wet: 1, roll: 0,
      speed, kick: speed > .12, cycle, stroke: cycle * .07 % 1, strokeL: 0, strokeR: 0, light: dark ? glare ? .12 : .8 : 0, torch: dark, lampKind: dark ? 'primary' : 'off', stages: 0 };
  }
  return { pos, place, update, pose, get passed() { return passed; }, get hidden() { return hidden; }, set hidden(on) { hidden = on; }, get gap() { return pos.distanceTo(game.diver.pos); } };
})();
