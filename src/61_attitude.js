// 水下身体姿态。局部 +X 右、+Y 上、-Z 前；绕 +Z 正转是左肩下沉。
// 只在入水/传送时从角度构造姿态。旧罗盘和地图读出的角度绝不反写进四元数。
const Attitude = (() => {
  const states = new WeakMap(), throats = new WeakMap();
  const vec = () => new THREE.Vector3();
  const f = vec(), r = vec(), u = vec(), delta = new THREE.Quaternion(), euler = new THREE.Euler();
  const active = d => game.state === 'diving' && game.diver === d && !game.observer && DIFF().id !== 'casual';

  function reset(d) {
    const body = new THREE.Quaternion().setFromEuler(euler.set(d.pitch, d.yaw, 0, 'YXZ'));
    d.vy = d.yaw; d.vp = d.pitch; d.roll = 0;
    const a = { body, view: body.clone(), apparent: 0, yaw: 0, pitch: 0, spin: 0,
      trim: 0, delay: 0, hit: d.impact || 0, passage: null };
    states.set(d, a);
    return a;
  }
  const state = d => states.get(d) || reset(d);
  function forward(d, out) {
    if (active(d)) return out.set(0, 0, -1).applyQuaternion(state(d).body);
    return out.set(-Math.sin(d.yaw) * Math.cos(d.pitch), Math.sin(d.pitch), -Math.cos(d.yaw) * Math.cos(d.pitch));
  }
  function right(d, out) {
    return active(d) ? out.set(1, 0, 0).applyQuaternion(state(d).body) : out.set(Math.cos(d.yaw), 0, -Math.sin(d.yaw));
  }
  function up(d, out) {
    out.set(0, 1, 0);
    return active(d) ? out.applyQuaternion(state(d).body) : out;
  }
  function camera(d, out) {
    return active(d) ? out.copy(state(d).view) : out.setFromEuler(euler.set(d.vp, d.vy, d.roll, 'YXZ'));
  }
  const apparentRoll = d => active(d) ? state(d).apparent : d.roll;

  // 正上/下方没有唯一航向，沿用上次的经线，横滚仍可读出。跨北取最短差。
  function mirror(d, q, view) {
    f.set(0, 0, -1).applyQuaternion(q);
    r.set(1, 0, 0).applyQuaternion(q);
    u.set(0, 1, 0).applyQuaternion(q);
    const h = Math.hypot(f.x, f.z), last = view ? d.vy : d.yaw;
    const diff = h > 1e-6 ? Math.atan2(-f.x, -f.z) - last : 0;
    const yaw = last + Math.atan2(Math.sin(diff), Math.cos(diff));
    const pitch = Math.atan2(f.y, h);
    const roll = h > 1e-6 ? Math.atan2(r.y, u.y) :
      Math.atan2(Math.sign(f.y) * (r.x * Math.sin(yaw) + r.z * Math.cos(yaw)), r.x * Math.cos(yaw) - r.z * Math.sin(yaw));
    if (view) { d.vy = yaw; d.vp = pitch; }
    else { d.yaw = yaw; d.pitch = pitch; d.roll = roll; }
    return roll;
  }

  function look(d, dx, dy) {
    if (!active(d)) return false;
    const a = state(d);
    a.yaw += dx; a.pitch += dy;
    return true;
  }

  // 读当前格子的力臂和对应气瓶的余压；未放入格子的外挂只计外形，不臆测左右。
  function balance(d) {
    let sum = 0;
    for (const it of d.inv) {
      const tank = it.tankRef;
      if (!tank || tank.back) continue;
      const arm = (PACK_W - it.w - 2 * it.x) / (PACK_W - 1);
      sum += arm * (0.24 + 0.76 * clamp(tank.bar / STAGE_BAR, 0, 1));
    }
    return Math.tanh(sum * 0.7);
  }

  function update(d, inp, env, dt) {
    if (!active(d)) return false;
    const a = state(d);
    if (!(dt > 0)) return true;
    const t = d.realTime, v = d.vertigo, narc = d.narc;
    const drift = smooth(0.78, 1.65, narc);
    const impaired = clamp(narc * 0.38 + v * 0.42, 0, 1);
    // 鼠标/触屏给的是角增量。指数消耗余量，松手后仍有短促惯性，总转角不因帧率而变。
    const take = 1 - Math.exp(-dt * (40 - 19 * impaired));
    const yaw = a.yaw * take, pitch = a.pitch * take;
    a.yaw -= yaw; a.pitch -= pitch;
    const dy = yaw + dt * (Math.sin(t * 0.47 + Math.cos(t * 0.19) * 2.1) * drift * 0.095
      + d.spinDir * v * (0.26 + 0.12 * Math.sin(t * 0.9)));
    const dp = pitch + dt * (Math.cos(t * 0.39 + Math.sin(t * 0.23) * 1.7) * drift * 0.065
      + Math.sin(t * 0.61 + 1.3) * v * 0.07);
    const manual = d.sleepT > 0 ? 0 : clamp(inp.roll || 0, -1, 1);
    const twist = d.sleepT > 0 ? 0 : inp.twist || 0;
    const turning = manual || twist || inp.twisting;
    const tight = env.squeeze || 0;
    a.delay = turning ? 1.3 : Math.max(0, a.delay - dt);
    // 真实模式不自动回正。正常模式在窄洞和刚松键时暂停辅助，避免与侧身动作对抗。
    const level = !turning && DIFF().id === 'normal' && (inp.level || ((game.diveSetup||SETTINGS).autoLevel && !a.delay && tight < 0.15));
    let target = manual * (1.65 - 0.24 * impaired);
    if (level) {
      const rate = inp.level ? 4.2 : 1.6;
      target = clamp(-d.roll * rate, -1.9, 1.9) * smooth(0.04, 0.35, Math.cos(d.pitch));
    }
    // 仅碰撞上升沿有冲量，贴墙或正面撞上不会持续打转。
    const impact = d.impact || 0;
    if (impact > 0.3 && a.hit <= 0.3 && d.touchN) {
      a.spin -= clamp(impact - 0.3, 0, 2) * 0.49 * d.touchN.dot(right(d, r));
    }
    a.hit = impact;
    const drag = 9 - 3 * impaired + 2 * tight;
    const spin = damp(a.spin, target, drag, dt);
    const roll = target * dt + (a.spin - spin) / drag;
    a.spin = spin;
    // 力矩只改变有限的倾斜偏置；失衡、推进转弯、随水横漂都不会积成无限角速度。
    const side = d.vel.dot(right(d, r));
    const bank = d.dpvThrust * clamp(yaw / dt, -2, 2) * 0.065 - clamp(side, -1, 1) * 0.028;
    const load = balance(d) * 0.135 * up(d, u).y;
    const trim = damp(a.trim, (load + bank) * (1 - 0.65 * tight), 2.6, dt);
    const dr = roll + twist + trim - a.trim;
    a.trim = trim;
    // 角速度指数映射，右乘（身体坐标系）；视线单独追随，颤抖和呼吸由渲染层叠加。
    const angle = Math.hypot(dp, dy, dr), scale = angle ? Math.sin(angle / 2) / angle : 0;
    a.body.multiply(delta.set(dp * scale, dy * scale, dr * scale, Math.cos(angle / 2))).normalize();
    a.view.slerp(a.body, 1 - Math.exp(-Math.max(2.3, 22 - narc * 11.5 - v * 3) * dt)).normalize();
    mirror(d, a.body, false);
    a.apparent = mirror(d, a.view, true);
    return true;
  }

  // 扁洞短轴来自生成器竖向压缩。圆洞在最窄处成对探测岩面，固定整段缝向，
  // 避免逐帧随岩面噪声跳转。沿竖井取横向基准，不用潜水员的朝向决定洞形。
  function throat(sq) {
    if (throats.has(sq)) return throats.get(sq);
    const pts = sq.pts, p = pts.reduce((a, b) => a.r < b.r ? a : b);
    const axis = vec().subVectors(pts[pts.length - 1], pts[0]).normalize();
    const n = vec().set(0, 1, 0);
    if (sq.hs >= 1) {
      if (Math.abs(axis.y) > 0.85) n.set(1, 0, 0);
      else n.cross(axis);
      n.addScaledVector(axis, -n.dot(axis)).normalize();
      if (game.world?.squeezes?.includes(sq)) {
        const probe = vec();
        let best = Infinity, turn = 0;
        for (let i = 0; i < 8; i++) {
          const angle = i * Math.PI / 8;
          probe.copy(n).applyAxisAngle(axis, angle).multiplyScalar(p.r);
          const gap = WF.field(p.x + probe.x, p.y + probe.y, p.z + probe.z)
            + WF.field(p.x - probe.x, p.y - probe.y, p.z - probe.z);
          if (gap < best) { best = gap; turn = angle; }
        }
        n.applyAxisAngle(axis, turn);
      }
    }
    throats.set(sq, n);
    return n;
  }

  function squeeze(d, sq, k) {
    if (!active(d)) return null;
    const a = state(d);
    if (!sq || !k) { a.passage = null; return null; }
    const pts = sq.pts, axis = vec(), ab = vec(), offset = vec();
    let best = Infinity, index = 0, radius = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      ab.subVectors(q, p);
      if (ab.lengthSq() < 1e-10) continue;
      offset.subVectors(d.pos, p);
      const t = clamp(offset.dot(ab) / ab.lengthSq(), 0, 1);
      const dist = offset.addScaledVector(ab, -t).lengthSq();
      if (dist >= best) continue;
      best = dist; index = i + t; axis.copy(ab).normalize();
      const hs = lerp(p.hs, q.hs, t);
      radius = lerp(p.r, q.r, t) * 2 * hs / (1 + hs);
    }
    if (!Number.isFinite(best)) return null;
    const narrow = throat(sq).clone();
    narrow.addScaledVector(axis, -axis.dot(narrow));
    if (narrow.lengthSq() < 1e-6) narrow.set(0, 0, 1).cross(axis);
    if (narrow.lengthSq() < 1e-6) narrow.set(1, 0, 0).cross(axis);
    narrow.normalize();
    // 椭球在短轴上的投影半径：肩宽、背瓶厚度、身长。横过来堵在长轴也要先顺正身体。
    forward(d, f); right(d, r); up(d, u);
    const x = r.dot(narrow), y = u.dot(narrow), z = f.dot(narrow);
    const alignment = Math.abs(f.dot(axis));
    const gear = Math.min(d.stages, STAGE_MAX);
    const shoulder = 0.475 + 0.017 * gear + (d.hasDpv ? 0.02 : 0);
    const back = 0.275 + 0.007 * gear + (d.hasCCR ? 0.02 : 0);
    const extent = Math.hypot(shoulder * x, back * y, 0.81 * z);
    // 岩棱、阀门及活动余量；最紧处给最重装备留出校正角度。大口段不设姿态门槛。
    const clearance = Math.max(0.385, radius - 0.22);
    const margin = Math.min(clearance - extent, alignment - 0.73);
    const fit = 1 - smooth(0.34, 0.72, k) * (1 - smooth(0, 0.055, margin));
    // 临近卡口留一点挪动速度，否则会无限趋近零而始终触发不了受阻提示。
    const blocked = fit < 0.06;
    const progress = blocked ? 0 : fit;
    // 令滚转后的右向量与短轴正交。正反躺都能过，选不超过 90° 的最近解。
    let turn = Math.atan2(-x, y);
    if (turn > Math.PI / 2) turn -= Math.PI;
    if (turn < -Math.PI / 2) turn += Math.PI;
    let advice = '';
    if (DIFF().advice && progress < 0.95) {
      advice = alignment < 0.83 || Math.hypot(back * Math.hypot(x, y), 0.81 * z) >= clearance - 0.01 || Math.abs(turn) < 0.05
        ? '先顺着洞道对正身体' : `向${turn >= 0 ? '左' : '右'}侧身约 ${Math.round(Math.abs(turn) * 180 / Math.PI)}°`;
    }
    // 从哪一端进就可以无条件从哪一端退；不能靠转头倒游绕过卡口。
    if (a.passage !== sq) {
      a.passage = sq;
      a.inward = index <= (pts.length - 1) * 0.5 ? 1 : -1;
    }
    const i=Math.min(pts.length-2,Math.floor(index));
    const center=offset.copy(pts[i]).lerp(pts[i+1],index-i);
    return { axis, center, narrow, alignment, extent, clearance, progress, blocked, turn, advice, inward: a.inward };
  }
  function limit(d, fit) {
    if (!fit || fit.progress >= 1 || !active(d)) return;
    const speed = fit.inward * d.vel.dot(fit.axis);
    // 只限制向前的最终速度，不逐帧乘系数（否则帧率越高越走不动）。
    const cap = 0.48 * fit.progress / (1 - fit.progress);
    if (speed > cap) d.vel.addScaledVector(fit.axis, (cap - speed) * fit.inward);
  }
  return { reset, active, look, update, forward, right, up, camera, apparentRoll, balance, squeeze, limit };
})();
