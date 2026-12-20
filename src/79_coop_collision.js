// 联机队友是运动学障碍物。只裁掉本次位移中朝向对方的部分，不把网络位置差当推力。
const CoopCollision = (() => {
  // 面镜到脚踝的轴线；圆头覆盖面镜和继续向后伸出的脚蹼。岸上在平台平面内算圆。
  const length = 1.65, swimR = .38, walkR = .32;
  const point = new THREE.Vector3(), move = new THREE.Vector3(), axis = new THREE.Vector3();
  const n = new THREE.Vector3(), hit = new THREE.Vector3();

  // 两条等长轴线的最近点之差。axis、peer.axis 是从面镜指向脚的单位向量。
  function separation(peer, swimming) {
    n.subVectors(point, peer.pos);
    if (!swimming) return n.length();
    const b = axis.dot(peer.axis), c = axis.dot(n), e = peer.axis.dot(n);
    const det = 1 - b * b;
    let s = det > 1e-9 ? clamp((b * e - c) / det, 0, length) : 0;
    const t = clamp(b * s + e, 0, length);
    s = clamp(b * t - c, 0, length);
    n.addScaledVector(axis, s).addScaledVector(peer.axis, -t);
    return n.length();
  }

  // 从 from 扫到 to，命中时原地修改 to 和速度。岸上省略后两个参数。
  function sweep(from, to, forward, velocity) {
    const coop = game.coop, room = coop?.room, swimming = !!forward;
    if (!coop?.started || coop.trip?.shared || coop.detached || !room || game.state !== (swimming ? 'diving' : 'shore')) return false;
    move.subVectors(to, from);
    if (move.lengthSq() < 1e-18) return false;
    // 休闲仅缩小队员之间的水下接触范围，不影响岩壁碰撞或窄洞卡住判定。
    const gap = 2 * (swimming ? (casualDive() ? .32 : swimR) : walkR);
    const range = move.length() + gap + (swimming ? 2 * length : 0);
    const now = performance.now(), near = [];
    for (const [id, p] of coop.peers) {
      if (id === room.me || (room.members && !room.members.some(m => m.id === id)) || p.state !== game.state ||
          !Number.isFinite(p.at) || now - p.at >= 2000 || p.at > now) continue;
      const pos = new THREE.Vector3().fromArray(p.p);
      if (from.distanceToSquared(pos) > range * range) continue;
      if (!swimming) pos.y = from.y;
      const dir = swimming ? new THREE.Vector3().fromArray(p.f).normalize().negate() : null;
      near.push({pos, axis:dir});
    }
    if (!near.length) return false;
    point.copy(from);
    if (swimming) axis.copy(forward).normalize().negate();
    let blocked = false;
    // 凸胶囊沿最近点法线的间隙给出首次接触时间的下界；每次只走到最早的分离平面，
    // 再重算最近点。即使一帧跨过整个人也不会漏检；多面夹角迭代耗尽时丢弃余量。
    for (let i = 0; i < 16; i++) {
      let fraction = 1, contact = false;
      for (const peer of near) {
        const space = separation(peer, swimming) - gap;
        n.normalize();
        // 转身或延迟导致重叠时，沿平行轴穿过对方也算“切向”。此时还要守住身体中心的先后顺序。
        if (swimming && space < -.01 && (space + gap < 1e-8 || move.dot(n) >= -1e-9)) {
          n.subVectors(point, peer.pos).addScaledVector(axis, length / 2).addScaledVector(peer.axis, -length / 2).normalize();
        }
        const closing = -move.dot(n);
        if (closing <= 1e-9 || space >= closing * fraction) continue;
        fraction = Math.max(0, space / closing);
        contact = space <= 1e-6;
        hit.copy(n);
      }
      point.addScaledVector(move, fraction);
      if (fraction === 1) {
        if (blocked) to.copy(point);
        return blocked;
      }
      move.multiplyScalar(1 - fraction);
      if (!contact) continue;
      blocked = true;
      move.addScaledVector(hit, -move.dot(hit));
      if (velocity) velocity.addScaledVector(hit, -Math.min(0, velocity.dot(hit)));
    }
    to.copy(point);
    return true;
  }
  return { sweep };
})();
