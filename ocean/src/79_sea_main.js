// =====================================================================
//  帕劳 · 主流程：载入、存档、每帧的光与水、出水、洋流、地名
//  80_main 里凡是 if (SEA) 的地方都落到这里。
// =====================================================================
// 存档与洞穴存档位一一对应，但另存一份。home 记下所属洞穴的种子，存档位被重随或删除后这份就作废。
const SeaSave = {
  load() {
    const slots = loadAllSlots(); game.slot = getActiveSlotIndex(slots);
    // 新设备可能直接打开 /palau/。先给它一个可导出的存档位，兼容旧版未绑定洞穴的进度。
    this.cave = slots[game.slot] || {seed: genUniqueSeed(slots), updatedAt: Date.now()};
    let r;
    try {
      r = loadRegionSlots()[game.slot];
      if (!slots[game.slot]) {
        slots[game.slot] = this.cave;
        r = r?.v === 2 && r.home === 0 ? {...r, home: this.cave.seed} : null;
        replaceSlot(slots, game.slot, r, game.slot);
      }
    } catch (e) { saveFailed(e); }
    this.revision = slotRevision(r);
    return r?.v === 2 && r.home === this.cave.seed ? r : null;
  },
  snapshot() { return { v: 2, home: this.cave.seed, zones: [...SEA.zones], ...slotData() }; },
  write() {
    if (game.coop || game.observer || !game.world || !game.explore) return;
    try {
      const cave = loadAllSlots()[game.slot], a = loadRegionSlots();
      if (slotReadError) throw slotReadError;
      if (cave?.seed !== this.cave.seed || slotRevision(a[game.slot]) !== this.revision) return saveFailed(null, true);
      a[game.slot] = this.snapshot();
      localStorage.setItem(REGION_SAVE_KEY, StoredSlots.encode(a));
      this.revision = slotRevision(a[game.slot]);
      return saveSucceeded();
    } catch (e) { return saveFailed(e); }
  },
};
// 每组洞穴单独布主绳：洞口当作出口，箭头永远指向最近的开阔水域
function seaGuidelines(world) {
  const lines = [], seen = new Set(), lined = new Set(), exitDist = world.nodes.map(() => 0), lineNodes = new Map();
  for (const root of ['a1', 'b1', 'g1', 'h1', 'k1', 's1', 'm1']) {
    const start = world.nodes.find(n => n.key === root), ids = [start.id], stack = [start.id]; seen.add(start.id);
    while (stack.length) for (const e of world.nodes[stack.pop()].adj) for (const id of [e.a, e.b]) if (!seen.has(id)) { seen.add(id); ids.push(id); stack.push(id); }
    const local = new Map(ids.map((id, i) => [id, i])), edges = new Map();
    const nodes = ids.map((id, i) => ({ ...world.nodes[id], id: i, type: world.nodes[id].open ? 'cenote' : world.nodes[id].type, cen: null, adj: [] }));
    for (const id of ids) for (const e of world.nodes[id].adj) if (!edges.has(e)) {
      const c = { ...e, a: local.get(e.a), b: local.get(e.b), src: e, other(u) { return u === this.a ? this.b : this.a; } };
      edges.set(e, c); nodes[c.a].adj.push(c); nodes[c.b].adj.push(c);
    }
    const sub = { ...world, nodes, edges: [...edges.values()] };
    for (const l of buildGuidelines(sub)) { l.system = sub; lines.push(l); }
    seatGuidelinesOnMesh(sub, lines.filter(l => l.system === sub), [1]);
    for (const e of sub.linedEdges) lined.add(e.src);
    sub.exitDist.forEach((d, i) => { exitDist[ids[i]] = d; });
    for (const [i, hub] of sub.lineNodes) lineNodes.set(ids[i], hub);
    for (const l of lines) if (l.system === sub) { l.edge = l.edge.src; delete l.system; }
  }
  Object.assign(world, { linedEdges: lined, exitDist, lineNodes });
  return lines;
}
// 绳结找岩面时直接问距离场，不依赖已经释放的网格
// 潮流：蓝角和佩莱利乌角最急。涨潮由南向北，落潮由北向南。现实里约六小时一换，这里压成二十分钟。
// 联机时大家用同一个钟，流向一致。流撞上崖壁会翻上台缘，所以贴着崖壁略微上抬
const SEA_RIPS = [['ridge', 210, 1, -.35], ['peaks', 170, .95, .3], ['pot', 170, .45, 0], ['gate', 90, .5, 0], ['cliff', 200, .16, 0]];
function seaTide(p, out) {
  let k = 0, lean = 0;
  for (const [id, r, s, l] of SEA_RIPS) { const z = SEA_ZONES.find(z => z.id === id), a = s * smooth(r, r * .3, Math.hypot(p.x - z.x, p.z - z.z)); if (a > k) { k = a; lean = l; } }
  if (k < .01) return out;
  const t = Math.sin(SeaWild.now / 1200 * Math.PI), deep = smooth(-70, -18, p.y) * .85 + .15;
  k *= .75 * t * deep; out.x += lean * k; out.z -= k; out.y += Math.abs(k) * .12;
  return out;
}
const aimAhead = new THREE.Vector3();
function seaRay(o, dir, maxD) {
  let t = 0, f = WF.field(o.x, o.y, o.z), last = 0;
  if (f <= .02) return null;
  while (t < maxD) {
    last = t; t += Math.max(.05, Math.min(.5, f * .6));
    f = WF.field(o.x + dir.x * t, o.y + dir.y * t, o.z + dir.z * t);
    if (f <= .02) {
      let lo = last, hi = t; for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (WF.field(o.x + dir.x * m, o.y + dir.y * m, o.z + dir.z * m) <= .02) hi = m; else lo = m; }
      if (hi > maxD) return null;
      const p = new THREE.Vector3(o.x + dir.x * hi, o.y + dir.y * hi, o.z + dir.z * hi); WF.grad(p.x, p.y, p.z, _g3, .2);
      return { pos: p, norm: new THREE.Vector3(_g3[0], _g3[1], _g3[2]), dist: hi };
    }
  }
  return null;
}
if (SEA) Object.assign(SEA, {
  optics: SeaOptics, airKey: .33, zones: new Set(), props: [], fog: .024, shoal: 0, inside: 0, flow: new THREE.Vector3(), sun: new THREE.Vector3(), sky: new THREE.Vector3(),
  save() { return SeaSave.write(); },
  exportSave() { return { slot: SeaSave.cave, sea: SeaSave.snapshot() }; },
  async boot(career, carried) {
    game.sea = SEA;
    SEA_LEAN.start();
    // 显存不够时浏览器会收回画布，画面就停住了。先存档，再请玩家重新载入，下次用更小的贴图
    renderer.domElement.addEventListener('webglcontextlost', () => {
      SEA_LEAN.lost(); if (game.state !== 'loading') writeSave();
      $('loading').classList.remove('hidden'); $('loading').style.opacity = 1;
      loadError(bi('显卡内存不够，画面停住了。进度已保存，请刷新页面重新进入。', 'The graphics memory ran out and the picture stopped. Your progress is saved. Please reload the page.'));
    }, { once: true });
    document.body.classList.add('at-sea');
    rayChunkMeshes = seaRay;
    // 共探的进度都在服务器上，本机的帕劳存档不读也不写
    const trip = game.coop && Coop.trip, save = trip ? { ...CoopMap.boot(trip), clockMinutes: 600 } : SeaSave.load();
    $('loadMeta').textContent = bi('帕劳', 'Palau') + '　 /　 ' + (trip ? bi('全服共探', 'Shared dive') : bi('存档 0', 'Save 0') + (game.slot + 1));
    $('loadSite').textContent = SEA_SITES[save?.lastCenote || 0].name;
    const meta = $('loadMeta').textContent, mb = n => (n / 1048576).toFixed(0);
    SeaPack.queue((n, all) => { $('loadMeta').textContent = n < all ? meta + '　 /　 ' + bi('下载 ', 'Downloading ') + mb(n) + ' / ' + mb(all) + ' MB' : meta; }).catch(e => console.warn('素材仓库', e));
    setLoad('铺开海图…', .04);
    const musicP = decodeMusic().catch(e => console.warn(e)), graphics = prepareDiveGraphics();
    await nextFrame();
    const land = await seaTerrain();
    WF.load(land.heights, land.masks); WF.setup(new Float32Array(0), SEA_SEED, [-1272, -300, -1272, 1272, 130, 1272]);
    const world = seaWorld(WF.height);
    WF.setup(world.prims, world.seed, world.bounds);
    world.voxel = 24 / (SEA_TIER[SETTINGS.quality] || SEA_TIER.high).n;
    game.world = world;
    for (const c of U.uCen.value) c.set(0, 0, 0, 0);
    // 第一次到海边时是上午十点，太阳已经够高，浅滩最好看
    restoreClock(save || { clockMinutes: 600 });
    updateDaylight(game.clockMinutes); SEA.daylight();
    setLoad('勘测岩层…', .08); await nextFrame();
    const tex = genTextures();
    U.uRock.value = tex.rock; U.uRockN.value = tex.rockN; U.uSilt.value = tex.silt; U.uSiltN.value = tex.siltN;
    await seaGroundTextures();
    rockMat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .93, metalness: 0 }), { tri: true });
    specMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xf2ebdf, roughness: .5, metalness: 0 }), { tri: true, silt: .15 });
    boulderMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xc9c0ae, roughness: .9, metalness: 0 }), { tri: true, silt: .7 });
    ALL_PATCHED.push(rockMat, specMat, boulderMat);
    setLoad('海水漫过礁石…', .14); await nextFrame();
    await SeaStream.start(world, land);
    SeaSurface.build(land); SeaSurface.buildFar(land);
    const flora = SeaFlora.load(), fauna = Promise.all([SeaFauna.load(), SeaBoat.load(), SeaTrees.load(), SeaBones.load()]);
    setLoad('布设引导绳…', .22); await nextFrame();
    const perm = seaGuidelines(world);
    setLoad('布置洞内环境…', .34); await nextFrame();
    chunkMeshes = [];
    const before = new Set(worldGroup.children);
    buildDecor(world, boulderMat, specMat, worldGroup, perm, save?.laid);
    game.lines = perm;
    for (const l of perm) LineIndex.addLine(l);
    permLineMesh = buildPermanentGuidelines(world, perm, [], worldGroup).group;
    laidLineMesh = registerRopeMesh(new THREE.Mesh(buildRopeGeometry([]), ropeMaterial(0xeaa630, .2)));
    laidLineMesh.frustumCulled = false; laidLineMesh.visible = false; worldGroup.add(laidLineMesh);
    laidHwGroup = new THREE.Group(); worldGroup.add(laidHwGroup);
    reelLineMesh = createReelRopeMesh(laidLineMesh.material); worldGroup.add(reelLineMesh);
    buildArrowsAndTags(world, perm);
    SEA.keepProps(before);
    for (const arr of save?.laid || []) {
      const pts = []; for (let i = 0; i < arr.length; i += 3) pts.push(new THREE.Vector3(arr[i], arr[i + 1], arr[i + 2]));
      if (pts.length > 1) { const l = { pts, exitAtStart: true, permanent: false, netKey: arr.key }; game.lines.push(l); LineIndex.addLine(l); }
    }
    rebuildLaidLines();
    setLoad('注水…', .46); await nextFrame();
    particles = buildParticles(Q().particles); scene.add(particles);
    bubbles = new Bubbles(); scene.add(bubbles.mesh);
    silt = new Silt(Q().silt, Q().grains); scene.add(silt.points); scene.add(silt.grains); post.silt = silt.points;
    wallLife = { sites: [], update() {} };
    deepLife = { group: { visible: false }, routes: [], clusters: [], catfish: { fish: [] }, update() {} };
    fish = SeaFauna;
    shores = seaCoast(world);
    const supplyLine = installSupplyLine(shores[0]);
    sky = SeaSurface.buildSkyDome(); scene.add(sky);
    if (trip) RemoteDivers.prepare(8);
    const solid = Colliders.resolve.bind(Colliders);
    Colliders.resolve = (p, r) => solid(p, r) || SeaFlora.collide(p, r) || SeaBones.collide(p, r) || SeaFauna.collide(p, r);
    await restoreProgress(world, save, career, supplyLine);
    for (const z of save?.zones || []) SEA.zones.add(z);
    SeaSurvey.start();
    const panels = warmPanels();
    if (!save) { game.diffChosen = false; writeSave(); }
    const p0 = shores[game.lastCenote]?.drop || shores[0].drop;
    await SeaStream.ready(p0, SeaStream.reach - 10, f => setLoad(null, .5 + f * .36));
    await SeaLight.request(new THREE.Vector3(p0.x, -8, p0.z));
    await Promise.all([flora, fauna]);
    setLoad('准备水下声场…', .9); await Promise.race([musicP, new Promise(r => setTimeout(r, 15000))]);
    placeMenuCamera(0); camera.updateMatrixWorld();
    await SeaOptics.load(); await SeaSky.load();
    SeaBoat.moor(game.lastCenote); SEA.water(0, 1);
    await SeaSeals.load(); await SeaAtlas.warm();
    // 岸边有林子才听得到林鸟，外海只有海鸥
    const song = audio.bird; audio.bird = function () { if (!game.lastCenote) song.call(audio); };
    const caveSurface = CareerDive.surface; CareerDive.surface = (cen, safe) => { SeaCareer.surface(safe); caveSurface(cen, safe); };
    const caveBegin = CareerDive.begin; CareerDive.begin = () => { SeaSurvey.begin(); SeaCareer.reset(); SeaAtlas.reset(); caveBegin(); };
    const drill = SeaFauna.rehearse(); drill.at(p0);
    const objects = new THREE.Group(); objects.children = [...scene.children.filter(o => o !== camera && !o.isLight), glowSample()];
    await Promise.all([graphics, precompile(objects, camera, scene), panels]);
    setLoad('准备入水…', .97); await nextFrame();
    warmDiveFrame(); SEA.warm(p0, drill); drill.done(); game.atlas.photo();
    if (trip) RemoteDivers.update(0, []);
    setLoad('完成', 1);
    game.hasSave = !!(save && (save.dives > 0 || save.cells?.length > 0));
    game.diffChosen = !!(save && DIFFICULTIES[save.difficulty]) || game.hasSave;
    if (!game.diffChosen) { const cave = loadAllSlots()[game.slot]; if (DIFFICULTIES[cave?.difficulty]) game.difficulty = cave.difficulty; }   // 每张图各选各的难度，先指着洞穴里用的那一档
    if (!trip) showMenu();
    if (trip || SEA_EDITION === 'web') await Coop.finishBoot();
    mountUpdates(); mountFeedback();
    if (!trip) { finishLoading(); RegionBoard.arrive(); }
    SEA_LEAN.done();
    if (SEA_LEAN.died) SEA.say(bi('上次载入时设备内存不够，这次改用小一号的贴图', 'The device ran short of memory last time, so smaller textures are in use'), 6000);
    console.log(`帕劳：${SeaStream.chunks.size} 块，${SeaStream.tris} 三角形`);
    if (DEBUG) Object.assign(__dbg, { SEA, SeaSurvey, SeaChart, openDiveEntry, SeaStream, SeaLight, SeaFlora, SeaFauna, SeaWild, SeaHunt, SeaSurface, SeaSky, SeaOptics, SeaModels, SeaMain: { startObservation, camera, U, post, game }, SeaBoat, SeaTrees, SeaBones, SeaShadow, SeaAudio, SeaAtlas, SeaSeals, SeaCareer, RegionRecord, SEA_ATLAS, SEA_MEDALS });
  },
  // 在落水点打着手电朝四周各画一帧：水下材质、手电阴影的几种深度着色器都在加载时备好，不留到入水那一刻
  warm(p0, drill) {
    const at = camera.position.clone(), turn = camera.quaternion.clone(), shown = [particles, bubbles.mesh].map(o => [o, o.visible]), far = [flashlight.position.clone(), flashlight.target.position.clone()];
    for (const [o] of shown) o.visible = true;
    const cave = game.world.nodes.find(n => n.key === 'a5' || n.name === '银沙厅');      // 另到一间石厅里画两帧：成串的石笋、碎石有自己的阴影着色器
    for (let i = 0; i < (cave ? 6 : 4); i++) {
      if (i < 4) camera.position.set(p0.x, -1.7, p0.z); else camera.position.set(cave.x, cave.y, cave.z);
      camera.rotation.set(i < 4 ? -.25 : 0, i * Math.PI / 2, 0, 'YXZ'); camera.updateMatrixWorld();
      SEA.float(); drill.at(aimAhead.set(0, 0, -2).applyQuaternion(camera.quaternion).add(camera.position));
      if (i < 4) SEA.water(0, 1); else for (const q of SEA.props) { q.mesh.visible = q.center.distanceTo(camera.position) - q.radius < 40; if (q.mesh.visible && q.mesh.prepareKarst) q.mesh.prepareKarst(); }
      flashlight.position.copy(camera.position); flashlight.target.position.set(0, -.25, -1).applyQuaternion(camera.quaternion).multiplyScalar(10).add(camera.position);
      flashlight.updateMatrixWorld(); flashlight.target.updateMatrixWorld();
      for (const c of shadowCasters) c.mesh.castShadow = c.center.distanceTo(camera.position) - c.radius < SHADOW_CAST_R;
      if (i > 3) { flashlight.intensity = 1; updateFlowstoneLod(camera.position, adaptive.detail); }
      renderer.shadowMap.needsUpdate = true; warmDiveFrame();
    }
    for (const [o, v] of shown) o.visible = v;
    flashlight.position.copy(far[0]); flashlight.target.position.copy(far[1]);
    camera.position.copy(at); camera.quaternion.copy(turn); camera.updateMatrixWorld(); shadowLast.dirty = true; SeaShadow.touch(); SEA.cull = 0; SEA.float(); SEA.water(0, 1);
  },
  // 洞里的石幔、绳索、标牌只在近处画
  keepProps(before) {
    worldGroup.updateMatrixWorld(true);
    for (const o of worldGroup.children) {
      if (before.has(o) || o === laidLineMesh || o === laidHwGroup || o === reelLineMesh) continue;
      const list = o.isGroup && !o.prepareKarst ? o.children : [o];
      for (const m of list) {
        const b = new THREE.Box3().setFromObject(m), s = b.isEmpty() ? null : b.getBoundingSphere(new THREE.Sphere());
        if (s) SEA.props.push({ mesh: m, center: s.center, radius: s.radius });
        if (s && m.isMesh && m.castShadow) shadowCasters.push({ mesh: m, center: s.center, radius: s.radius });
      }
      o.matrixWorldAutoUpdate = false;      // 都是不会动的，世界矩阵上面已经算好，不用每帧再算一千八百个
    }
  },
  cull: 0,
  daylight() {
    const s = U.uSunDir.value, k = U.uKeyLight.value, a = U.uSkyLight.value, up = s.y >= 0 ? 1 : -1, h = Math.abs(s.y);
    const tx = s.x * up * .75, tz = s.z * up * .75;
    U.uSeaSunW.value.set(tx, Math.sqrt(Math.max(.05, 1 - tx * tx - tz * tz)), tz);
    // 太阳越低，进到水里的光越少
    const through = 1 - .9 * Math.pow(1 - clamp(h, 0, 1), 4);
    SEA.sun.copy(k).multiplyScalar(1.55 * through * smooth(0, .3, h));
    SEA.sky.set(a.x * 2.7, a.y * 2.65, a.z * 2.5); U.uSeaSun.value.copy(SEA.sun); U.uSeaSky.value.copy(SEA.sky);
  },
  dayAt(p) { return SeaLight.sample(p)[0] * Math.exp(.021 * p.y); },
  // 镜头随浪起伏，并且只会在水面以上或以下，不停在水线上：半边水上半边水下时，雾、天光和曝光都对不上，会闪白
  air: true, wave: 0, crossed: false, torch: 1,
  float() {
    const p = camera.position, W = SEA.wave = seaWaveAt(p.x, p.z, U.uTime.value), was = SEA.air;
    if (!game.observer && (game.state === 'diving' || game.state === 'dying' || cine)) p.y += W * (p.y > 0 ? smooth(1.7, .35, p.y) : smooth(-6, -.4, p.y));
    const h = p.y - W;
    SEA.air = was ? h > -.02 : h > .02;
    if (SEA.air ? h < .07 : h > -.07) p.y = W + (SEA.air ? .07 : -.07);
    if (SEA.air !== was) SEA.crossed = true;
    U.uSeaFog.value.x = SEA.air ? 1 : 0; U.uSeaFog.value.z = W; U.uSeaFog.value.w = SeaStream.reach - 3;
  },
  // 过水线的一刻，眼睛重新测光：出水立刻收住，入水半秒内放开
  adapt(exposure, target, dt) {
    if (SEA.crossed) { SEA.crossed = false; post.mAdapt.uniforms.uReset.value = 1; SEA.open = SEA.air ? 0 : .7; if (SEA.air) return target; }
    SEA.open = Math.max(0, (SEA.open || 0) - dt);
    return damp(exposure, target, target < exposure ? 2.2 : SEA.open ? 5 : .9, dt);
  },
  water(dt, day) {
    const p = camera.position, bed = WF.heightFast(p.x, p.z), vis = silt ? silt.vis : 0;
    SEA.inside = p.y < bed - .6 ? 1 : 0;
    const want = SEA.inside ? .015 : lerp(.0215, .031, smooth(-16, -5, bed));
    SEA.fog = damp(SEA.fog, want, 1.2, dt || 1); SEA.shoal = damp(SEA.shoal, SEA.inside ? 0 : smooth(-26, -6, bed) * smooth(-22, -2, p.y), 1.4, dt || 1);
    U.uFogDen.value = lerp(SEA.fog + vis * .42, .0085, U.uFlood.value);
    U.uAbsorb.value.set(.082, .0225, .0125);
    U.uSeaFog.value.y = SEA.shoal;
    // 一百米往下，眼睛慢慢习惯黑暗，残余的天光看上去没有实际少得那么多
    const dusk = Math.exp(.0075 * Math.max(0, -p.y - 110)); U.uSeaSky.value.copy(SEA.sky).multiplyScalar(dusk); U.uSeaSun.value.copy(SEA.sun).multiplyScalar(dusk);
    // 洞里的沙是白的，动物也常在一两米外：凑近了照时把手电收弱，免得光斑烧成一团白
    const hitT = Math.min(game.lightHitT || 30, SeaFauna.beam);
    SEA.torch = damp(SEA.torch, clamp(Math.pow(hitT / 2.8, 1.3), .12, 1), 7, dt || 1);
    if (SEA.torch < .995) { for (const l of [flashlight, spill, corona, bounce]) l.intensity *= SEA.torch; U.uLCol.value.multiplyScalar(SEA.torch); }
    SeaStream.update(dt, p); SeaLight.update(p); SeaFlora.update(dt, p); SeaTrees.update(p); SeaBones.update(); SeaSurface.update(p); SeaSky.update(); if (dt) SeaModels.feed(game.state === 'menu' ? 9 : 0, game.state === 'menu' || game.state === 'shore' ? 1 : 3);
    if (shores.length) { SeaBoat.update(dt); SeaAudio.update(dt); SeaShadow.update(dt || .1); }
    SEA.cull -= dt;
    if (SEA.cull <= 0) {
      SEA.cull = .3;
      for (const q of SEA.props) {
        const on = q.center.distanceTo(p) - q.radius < 74;
        if (q.mesh.visible !== on) { q.mesh.visible = on; shadowLast.dirty = true; }
        if (on && q.mesh.prepareKarst) q.mesh.prepareKarst();
      }
      for (const s of shores) s.group.visible = s.origin.distanceTo(p) < (SEA.air ? 900 : 90);
    }
  },
  // 眼睛随深度放大进光；洞里按手电落点测光。站在岸上不戴面镜，跳水时才扣上
  exposure(lamp, dt) {
    const p = camera.position, mask = post.mComp.uniforms.uMask;
    mask.value = damp(mask.value, game.state === 'menu' || game.state === 'shore' || game.state === 'surface' ? 0 : .55, 7, dt || 1);
    // 眼睛期望的画面亮度，水上水下不同，过水线时用一秒左右滑过去
    const key = v => { post.mAdapt.uniforms.uKey.value = SEA.key = dt && SEA.key ? damp(SEA.key, v, 1.8, dt) : v; };
    post.mComp.uniforms.uLens.value = SEA.air ? .12 : 1;       // 面镜边缘的彩边是隔着水看出来的，露出水面就没有了
    if (SEA.air) { key(SEA.airKey); return .86; }
    const open = lerp(2.7, 4.6, smooth(3, 74, -p.y)), vis = SeaLight.sample(p)[0];
    // 浅水本来就该亮堂，允许画面平均亮度更高；越深、越往洞里走越收
    key(lerp(.095, lerp(.21, .14, smooth(6, 46, -p.y)), smooth(.12, .6, vis)));
    return lerp(lamp, open, smooth(.015, .26, vis));
  },
  // 画完之后：图鉴拍照、地名
  frame(dt, active) {
    const d = game.diver;
    if (!active || game.observer || d.dead || cine) return;
    SEA.places(); SeaCareer.sample(dt, d.pos);
    if (!game.mapOpen && !game.packOpen && !game.corpseOpen && !document.hidden && !SEA.air) SeaAtlas.update(dt);
  },
  // 潜点水面可以直接上岸；别处要等小艇靠过来，由它送回出发的潜点
  exit(p) {
    for (const c of game.world.cenotes) if (Math.hypot(p.x - c.x, p.z - c.z) < c.R) return c;
    return SeaBoat.alongside(p) ? { ...game.world.cenotes[game.lastCenote], ride: SeaBoat.board } : null;
  },
  // 坐小艇去自选的入水点：黑场里备好那边的海，艇停稳后跨步入水。没选就照常从平台跳
  sail(c) {
    SEA.sailed = !!SEA.pin; if (!SEA.pin) return;
    const pin = { ...SEA.pin }, bed = (x, z) => WF.heightFast(pin.x + x, pin.z + z);
    let gx = bed(-14, 0) - bed(14, 0), gz = bed(0, -14) - bed(0, 14), l = Math.hypot(gx, gz); if (l < .6) { gx = 0; gz = 1; l = 1; }
    const out = new THREE.Vector3(gx / l, 0, gz / l), spot = r => new THREE.Vector3(pin.x + out.x * r, 0, pin.z + out.z * r), yaw = Math.atan2(-out.x, -out.z), top = 1.95;
    c.sh = { ...c.sh, yaw, edge: spot(1.25).setY(top), drop: spot(3.1) };
    c.sail = (dt, c) => {
      const d = game.diver;
      if (!c.there) {
        if (c.t < .9) { d.pitch = lerp(c.pitch0, -.2, c.t / .9); return easeIO(c.t / .8); }
        if (!c.wait) {
          c.wait = true; audio.clank(.4); SeaBoat.carry(pin.x, pin.z, Math.atan2(out.x, out.z)); d.pos.copy(spot(.35)).setY(top);
          const far = d.pos.clone(), ready = SeaStream.ready(far, Math.min(80, SeaStream.reach - 10)).then(() => SeaLight.request(new THREE.Vector3(pin.x, -8, pin.z)));
          Promise.race([ready, new Promise(r => setTimeout(r, 9000))]).then(() => { c.set = true; });
        }
        d.pos.copy(spot(.35)).setY(top); d.yaw = yaw; d.pitch = -.05; SeaBoat.rock(dt, d);
        if (!c.set || c.t < 2.2) return 1;
        c.there = true; c.t = 0;
        if (c.hurry) { c.t = 1; cineSkip(); return 0; }
        return 1;
      }
      const t = c.t;
      if (!c.splashed) {
        if (t < 2.4) { const k = easeIO((t - 1.3) / 1.1); d.pos.lerpVectors(spot(.35).setY(top), c.sh.edge, k); d.yaw = yaw; d.pitch = lerp(-.05, -.45, k); SeaBoat.rock(dt, d); }
        else { const f = t - 2.4, k = Math.min(1, f / .75); d.pos.lerpVectors(c.sh.edge, c.sh.drop, 1 - (1 - k) * (1 - k)); d.pos.y = top + .6 * f - 4.9 * f * f; d.roll = 0; d.pitch = lerp(-.45, -.8, easeIO(f / .6)); if (d.pos.y < 0) splashIn(); }
        return 1 - smooth(.1, .9, t);
      }
      return cineIn(dt);
    };
  },
  ashore() { SeaBoat.skip(); },      // 跳过返航画面时，小艇也要回到泊位
  prompt(at, text) {
    if (at?.ride) return `<kbd>${K('interact')}</kbd> ${bi('登上小艇返航', 'Climb aboard and head back')}`;
    if (at) return `<kbd>${K('interact')}</kbd> ${at.id ? bi('登上浮台休整（补充气瓶 / 电池 / 线轴）', 'Climb onto the platform (refill tanks / batteries / reels)') : bi('上岸休整（补充气瓶 / 电池 / 线轴）', 'Climb the pier (refill tanks / batteries / reels)')}`;
    if (!text && game.diver.headOut && SeaBoat.state === 'coming') return bi('小艇正在靠近，留在水面上', 'The boat is coming. Stay on the surface');
    if (!text && game.diver.pos.y > -1.4 && !SEA.inside && !game.diver.headOut) return `<kbd>${K('up')}</kbd> ${bi('浮出水面，小艇会来接你', 'Surface and the boat will pick you up')}`;
    return text;
  },
  say(text, ms = 3500) { UI.toast(text, '', ms); },
  siteNote() { return bi('新的潜点，可以从这里下水', 'New dive site — you can start here'); },
  env(dt, env, p, day) {
    const inside = p.y < WF.heightFast(p.x, p.z) - .6;
    env.inCave = inside && day < .55; env.dark = inside && env.dark; env.lost = inside && env.lost;
    const d = game.diver;
    if (!d.onLine && !d.afloat && dt < .2) {
      seaFlowAt(p, game.t, SEA.flow).multiplyScalar(inside ? .06 : 1);
      // 海图边缘的强流把人推回来
      if (!inside) seaTide(p, SEA.flow);
      const e = 1190; if (Math.abs(p.x) > e) SEA.flow.x -= Math.sign(p.x) * (Math.abs(p.x) - e) * .12; if (Math.abs(p.z) > e) SEA.flow.z -= Math.sign(p.z) * (Math.abs(p.z) - e) * .12;
      d.vel.addScaledVector(SEA.flow, dt * .55);
    }
  },
  // 人在哪片海域。洞厅有自己的名字，由调用处先查
  where(p) { let b = '', r = 1e9; for (const z of SEA_ZONES) if (z.r < r && Math.hypot(p.x - z.x, p.z - z.z) < z.r && p.y < z.top && p.y > z.bottom) { b = z.name; r = z.r; } return b; },
  // 地图上要印的海域名。同名的潜点已经开放时让给潜点自己标
  names() { const has = new Set(game.world.cenotes.filter(c => game.discovered.has(c.id) || game.observer).map(c => c.name)); return SEA_ZONES.filter(z => (!z.find || SEA.zones.has(z.id) || game.observer) && !has.has(z.name)); },
  placeT: 0,
  places() {
    if ((SEA.placeT -= 1) > 0) return;
    SEA.placeT = 24;
    const p = game.diver.pos;
    for (const z of SEA_ZONES) if (!SEA.zones.has(z.id) && Math.hypot(p.x - z.x, p.z - z.z) < z.r && p.y < z.top && p.y > z.bottom) {
      SEA.zones.add(z.id); game.diveDisc++;
      UI.discovery(z.name, bi('水深 ', 'Depth ') + Math.round(-p.y) + ' m'); audio.hallDiscovery(true);
      break;
    }
  },
  menuCamera(t) {
    if (SEA.eye) { const [x, y, z, yaw, pitch] = SEA.eye; camera.position.set(x, y, z); camera.rotation.set(pitch, yaw, 0); return; }     // 取景工具用
    const a = t * .02, sh = shores[game.lastCenote] || shores[0];
    if (sh.cen.id) { const r = 13; camera.position.set(sh.origin.x + Math.sin(a + .8) * r, 2.6 + Math.sin(t * .3) * .1, sh.origin.z + 3 + Math.cos(a + .8) * r); camera.lookAt(sh.origin.x, 1.2, sh.origin.z + 2); return; }
    camera.position.set(SEA_HOME.x + 20 + Math.sin(a) * 5, 3.1 + Math.sin(t * .3) * .08, SEA_HOME.z - 874 + Math.cos(a * .8) * 3);
    camera.lookAt(SEA_HOME.x - 14 + Math.sin(t * .023) * 5, 2.4, SEA_HOME.z - 905);
  },
});
