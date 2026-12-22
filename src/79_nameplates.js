// 头顶名牌：名字加潜水证书。只在近处、中间没有岩壁也没有浓泥、并且有光能看见人的时候出现，
// 不会在黑暗里替玩家标出别人的位置。
const NamePlates = (() => {
  const pool = [], v = new THREE.Vector3(), inv = new THREE.Quaternion();
  let root;
  function plate(i) {
    if (pool[i]) return pool[i];
    root ||= document.body.appendChild(Object.assign(document.createElement('div'), { id: 'namePlates' }));
    root.setAttribute('aria-hidden', 'true');
    const el = document.createElement('div'), name = document.createElement('b'), title = document.createElement('small');
    el.append(name, title); root.append(el);
    return pool[i] = { el, name, title, o: 0, key: '' };
  }
  function clear(p) {
    const c = camera.position, dist = c.distanceTo(p), n = Math.ceil(dist / .5);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (WF.field(lerp(c.x, p.x, t), lerp(c.y, p.y, t), lerp(c.z, p.z, t)) < 0) return false;
    }
    return true;
  }
  // 白天的井里、对方开着灯，或者自己的灯正照着对方，才算看得见。
  function lit(p, lamp) {
    if (p.y > -.5 || dayAt(p) > .06 || lamp) return true;
    if (game.diver.activeLightKind === 'off') return false;
    return v.copy(p).sub(flashlight.position).normalize().dot(beamDir) > .9;
  }
  function update(dt, list) {
    const on = game.hud && !game.paused && !game.packOpen && !game.mapOpen && ['shore', 'diving'].includes(game.state)
      && !(wristMode() && game.state === 'diving');
    let used = 0;
    for (const o of on ? list : []) {
      const dist = camera.position.distanceTo(o.pos), range = game.state === 'shore' ? 14 : 9;
      if (dist > range || !(game.state === 'shore' || silt.vis < .4 && lit(o.pos, o.lamp)) || !clear(o.pos)) continue;
      v.copy(o.pos); v.y += .46;
      v.sub(camera.position).applyQuaternion(inv.copy(camera.quaternion).invert());
      if (v.z > -.4) continue;
      const m = camera.projectionMatrix.elements, x = .5 + v.x * m[0] / -v.z / 2, y = .5 - v.y * m[5] / -v.z / 2;
      if (x < .02 || x > .98 || y < .02 || y > .98) continue;
      const p = plate(used++), key = o.name + '|' + (o.title || '') + '|' + (o.color || '');
      if (p.key !== key) {
        p.key = key; p.o = 0;
        p.name.textContent = o.name; p.title.textContent = o.title || ''; p.title.hidden = !o.title;
        p.el.style.setProperty('--c', o.color || '#ece6d2');
      }
      p.o = damp(p.o, 1 - smooth(range * .72, range, dist), 6, dt);
      p.el.style.opacity = p.o.toFixed(2);
      p.el.style.transform = `translate(${(x * innerWidth).toFixed(1)}px,${(y * innerHeight).toFixed(1)}px) translate(-50%,-100%)`;
      p.el.hidden = false;
    }
    for (let i = used; i < pool.length; i++) if (!pool[i].el.hidden) { pool[i].el.hidden = true; pool[i].key = ''; }
  }
  return { update };
})();
