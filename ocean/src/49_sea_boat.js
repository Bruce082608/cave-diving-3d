// =====================================================================
//  帕劳 · 接应艇
//  平时系在潜点旁边。在开阔海面浮出头，它会开过来接人：上船、返航、回到出发的岸站。
//  水下抬头能看见船底，是找回潜点最直接的参照。
// =====================================================================
const SeaBoat = (() => {
  const V = THREE.Vector3, p = new V(0, 0, 0), home = new V(), want = new V(), t0 = new V(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX');
  let yaw = 0, speed = 0, state = 'idle', wait = 0, batch = null, site = -1, wake = null, ride = null, hint = 0, heave = 0, pitch = 0, roll = 0;
  const berth = id => { const s = shores[id]; return new V(s.origin.x - 6.4, 0, s.origin.z + (id ? 1.5 : 5.2)); };
  function moor(id) { if (!shores[id]) return; site = id; home.copy(berth(id)); p.copy(home); yaw = id ? 1.35 : 1.75; speed = 0; state = 'idle'; }
  async function load() {
    if (!SeaModels.has('boat')) return;
    const m = await SeaModels.get('boat');
    const mat = seaMaterial(m, { rig: 'static' });
    batch = m.lods.map(g => { const b = new SeaBatch(g, mat, 2, false); b.mesh.userData.sun = true; scene.add(b.mesh); return b; });
    // 尾流：船后一条被搅白的水带
    const g = new THREE.PlaneGeometry(1, 1, 1, 24); g.rotateX(-Math.PI / 2);
    wake = new THREE.Mesh(g, waterShader({ transparent: true, depthWrite: false, uniforms: { uK: { value: 0 } },
      vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){ vU = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying vec2 vU; varying vec3 vW; uniform float uK; void main(){ float s = abs(vU.x - .5) * 2., l = 1. - vU.y; float n = cdVN(vW.xz * 1.9 + uTime * .3) * .6 + cdVN(vW.xz * 5.1 - uTime * .5) * .4; float a = smoothstep(.25 + .45 * l, .95, n + (1. - s) * .55 * (1. - l)) * (1. - smoothstep(.7, 1., s)) * smoothstep(1., .55, l) * uK; gl_FragColor = vec4(vec3(.85, .92, .93) * (uSkyLight * 1.1 + uKeyLight * .6), a * .8); }' }));
    wake.renderOrder = 7; wake.frustumCulled = false; scene.add(wake);
  }
  // 能不能从这里直着开过去：一路水深都要够
  const sail = (x, z, a, l) => { for (let d = 0; d <= l; d += 6) if (WF.heightFast(x + Math.cos(a) * d, z + Math.sin(a) * d) > -1.5) return false; return true; };
  function call(d) {
    state = 'coming'; wait = 0; SEA.say(bi('小艇看见你了，正在过来', 'The boat has seen you and is on its way'), 4200);
    if (p.distanceTo(d) > 150 || !sail(p.x, p.z, Math.atan2(d.z - p.z, d.x - p.x), p.distanceTo(d))) {
      for (let i = 0; i < 24; i++) { const a = i * 2.4, l = 120 - i * 2.5; if (sail(d.x, d.z, a, l)) { p.set(d.x + Math.cos(a) * l, 0, d.z + Math.sin(a) * l); break; } }
      yaw = -Math.atan2(d.z - p.z, d.x - p.x);
    }
  }
  function update(dt) {
    const d = game.diver, open = game.state === 'diving' && !game.observer && d.headOut && !atHome(d.pos) && !SEA.inside;
    if (site !== game.lastCenote && game.state !== 'diving' && !ride) moor(game.lastCenote);
    if (state === 'carry' && game.state === 'diving') { state = 'waiting'; wait = 0; }
    if (state === 'idle') { wait = open ? wait + dt : 0; if (wait > 1.4) call(d.pos); }
    else if (state === 'coming' || state === 'waiting') {
      if (!d.headOut && game.state === 'diving') { wait += dt; if (wait > 25) { state = 'leaving'; wait = 0; } } else wait = 0;
      const l = Math.hypot(d.pos.x - p.x, d.pos.z - p.z), side = 3.1; want.set(d.pos.x, 0, d.pos.z);
      // 停在人身旁，船身侧对着
      const a = Math.atan2(d.pos.z - p.z, d.pos.x - p.x); want.x -= Math.cos(a) * side; want.z -= Math.sin(a) * side;
      const gap = Math.max(0, l - side), v = Math.min(10, gap * .42); speed = damp(speed, v, 1.1, dt);
      const goal = -a + smooth(16, 5, l) * 1.25; yaw += Math.atan2(Math.sin(goal - yaw), Math.cos(goal - yaw)) * (1 - Math.exp(-dt * 1.3));
      if (gap > .15) { t0.set(want.x - p.x, 0, want.z - p.z); const m = t0.length(); p.addScaledVector(t0, Math.min(1, speed * dt / Math.max(m, .01))); }
      if (state === 'coming' && l < side + 1.6) { state = 'waiting'; hint = 0; }
    } else if (state === 'leaving') { t0.subVectors(home, p); const l = t0.length(); speed = damp(speed, Math.min(9, l * .3), .8, dt); if (l > 1) { const g = -Math.atan2(t0.z, t0.x); yaw += Math.atan2(Math.sin(g - yaw), Math.cos(g - yaw)) * (1 - Math.exp(-dt)); p.x += Math.cos(yaw) * speed * dt; p.z -= Math.sin(yaw) * speed * dt; } if (l < 6 || p.distanceTo(camera.position) > 140) moor(site); if (open) call(d.pos); }
    place(dt);
  }
  function atHome(v) { return game.world.cenotes.some(c => Math.hypot(v.x - c.x, v.z - c.z) < c.R); }
  function place(dt) {
    const c = Math.cos(yaw), s = -Math.sin(yaw), t = game.t, h = (a, b) => seaWaveAt(p.x + c * a - s * b, p.z + s * a + c * b, t);
    const f = h(3.2, 0), b = h(-3.2, 0), r = h(0, 1), l = h(0, -1), k = 1 - Math.exp(-(dt || 1) * 5);
    heave += ((f + b) / 2 * .8 - heave) * k; pitch += (Math.atan2(f - b, 6.4) + clamp(speed * .011, 0, .1) - pitch) * k; roll += (Math.atan2(l - r, 2) * .55 - roll) * k;
    e.set(roll, yaw, pitch); q.setFromEuler(e);
    if (!batch) return;
    const dist = p.distanceTo(camera.position);
    for (const x of batch) x.begin();
    if (dist < 700) { const x = batch[dist < 26 ? 0 : dist < 90 ? 1 : 2], o = x.slot(), a = x.data; a[o] = p.x; a[o + 1] = heave; a[o + 2] = p.z; a[o + 3] = 1; a[o + 4] = q.x; a[o + 5] = q.y; a[o + 6] = q.z; a[o + 7] = q.w; a[o + 8] = .5; a[o + 9] = 1; a[o + 10] = a[o + 11] = 0; }
    for (const x of batch) x.end();
    const run = smooth(.6, 6, speed); wake.visible = run > .02 && camera.position.y > -1; wake.material.uniforms.uK.value = run;
    wake.position.set(p.x - c * (4.2 + 9 * run), .06, p.z - s * (4.2 + 9 * run)); wake.rotation.y = yaw - Math.PI / 2; wake.scale.set(3.2 + 2.6 * run, 1, 4 + 18 * run);
  }
  // 载人去自选的入水点。停在那里不动，等人下水后再按平常的办法等一会儿、返航
  function carry(x, z, a) { p.set(x, 0, z); yaw = a; speed = 0; state = 'carry'; wait = 0; }
  function rock(dt, d) { d.pos.y += heave; d.roll = roll * .4; }
  const alongside = v => state === 'waiting' && Math.hypot(v.x - p.x, v.z - p.z) < 7.5;
  // 上船返航：攀上船舷，坐稳，开出去，淡出，人回到岸站
  function board(dt, c) {
    const d = game.diver; ride ||= { t: 0, from: d.pos.clone(), yaw: d.yaw, look: d.pitch, dir: yaw };
    ride.t += dt; const t = ride.t, up = easeIO(clamp(t / 1.7, 0, 1));
    if (t > 1.9) { speed = damp(speed, 9.5, .7, dt); p.x += Math.cos(yaw) * speed * dt; p.z -= Math.sin(yaw) * speed * dt; if (!c.gone) { c.gone = true; audio.clank(.4); } }
    place(dt);
    const seat = t0.set(-1.5, 1.95, .35).applyQuaternion(q).add(p); seat.y += heave;
    d.pos.lerpVectors(ride.from, seat, up); if (t < 1.7) d.pos.y += Math.sin(up * Math.PI) * .35;
    const face = yaw - Math.PI / 2 + .5 * Math.sin(t * .4); d.yaw = lerpAng(ride.yaw, face, easeIO((t - .3) / 1.6)); d.pitch = lerp(ride.look, -.08, up); d.roll = roll * .4 * up;
    if (!c.wet && d.pos.y > .1) { c.wet = true; audio.surfaceBreak(); wetLens(); }
    setCineLight(false);
    if (t > 6.2) { ride = null; const sh = c.sh; d.pos.copy(sh.ladderTop); d.yaw = sh.yaw; d.pitch = -.12; d.roll = 0; moor(c.cen.id); finishExit(); return 1; }
    return smooth(5, 6.1, t);
  }
  return { get wake() { return wake; }, carry, rock, load, update, moor, alongside, board, get p() { return p; }, get state() { return state; }, get speed() { return speed; }, skip() { ride = null; if (game.world) moor(game.lastCenote); } };
})();
