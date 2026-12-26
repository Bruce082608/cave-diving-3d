// =====================================================================
//  帕劳 · 太阳阴影
//  从太阳方向给人周围一片拍一张深度图：岸上是棕榈、栈桥、崖壁的影子，浅水里是珊瑚和船影。
//  人走出一段或太阳挪了位置才重拍。深水和洞里关掉。低画质不做。
// =====================================================================
const SeaShadow = (() => {
  const SIZE = { medium: 1536, high: 2048, ultra: 3072, extreme: 4096 };
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 420), holder = new THREE.Scene(), at = new THREE.Vector3(1e9, 0, 0), sun = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Matrix4();
  holder.matrixAutoUpdate = false; holder.matrixWorldAutoUpdate = false;
  const plain = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
  let rt = null, mode = 0, wait = 0;
  function setup() {
    const n = SIZE[SETTINGS.quality]; if (!n) return false;
    if (rt && rt.width === n) return true;
    rt?.depthTexture.dispose(); rt?.dispose();
    const depth = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter;
    rt = new THREE.WebGLRenderTarget(n, n, { depthTexture: depth, depthBuffer: true, stencilBuffer: false, type: THREE.UnsignedByteType, generateMipmaps: false });
    U.uSeaShadow.value = depth; U.uSeaShadowK.value.set(0, .0011, 1.5 / n, 0);
    return true;
  }
  // 远处那张：以人为中心六百多米见方，隔四十米或太阳挪了位置才重拍。崖壁、岩岛、整片林子都有影子
  const FAR = 330, cam2 = new THREE.OrthographicCamera(-FAR, FAR, FAR, -FAR, 1, 1500), at2 = new THREE.Vector3(1e9, 0, 0), sun2 = new THREE.Vector3(); let rt2 = null;
  function setup2() {
    const n = { medium: 1536, high: 2048, ultra: 3072, extreme: 4096 }[SETTINGS.quality]; if (!n) return false; if (rt2 && rt2.width === n) return true;
    rt2?.depthTexture.dispose(); rt2?.dispose();
    const depth = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter;
    rt2 = new THREE.WebGLRenderTarget(n, n, { depthTexture: depth, depthBuffer: true, stencilBuffer: false, type: THREE.UnsignedByteType, generateMipmaps: false }); U.uSeaShadow2.value = depth; U.uSeaShadowK2.value.set(0, .0016, 1.3 / n, 0); at2.x = 1e9;
    return true;
  }
  const pool = [];
  function collect(list, above) {
    for (const ch of SeaStream.group.children) if (ch.visible !== false) list.push(ch);
    for (const o of scene.children) if (o.visible && o.isMesh && o.userData.sun) list.push(o);
    if (above) for (const o of SeaTrees.group.children) if (o.visible) list.push(o);
    for (const s of shores) if (s.group.visible && s.origin.distanceTo(camera.position) < (above === 2 ? 340 : 90)) for (const o of s.group.children) if (o.isMesh) list.push(o);
    if (above === 2) list.push(SeaSurface.land);
    if (!above) SeaFlora.casters(list);
  }
  // 从太阳那边拍一张
  function shoot(to, c, R, focus, dir, above, back) {
    const n = to.width; c.left = c.bottom = -R; c.right = c.top = R; c.up.set(0, 1, 0); if (Math.abs(dir.y) > .98) c.up.set(0, 0, 1);
    c.position.copy(focus).addScaledVector(dir, back); c.lookAt(focus); c.updateMatrixWorld();
    // 中心对齐到贴图像素，走动时影子边缘不会爬动
    const t = 2 * R / n;
    at3.set(0, 0, 0).applyMatrix4(c.matrixWorldInverse); const dx = at3.x - Math.round(at3.x / t) * t, dy = at3.y - Math.round(at3.y / t) * t; c.left += dx; c.right += dx; c.bottom += dy; c.top += dy; c.updateProjectionMatrix();
    pool.length = 0; collect(pool, above);
    const old = pool.map(o => o.material); pool.forEach(o => { o.material = o.customDepthMaterial || plain; }); holder.children = pool;
    const target = renderer.getRenderTarget(), auto = renderer.shadowMap.needsUpdate, clear = renderer.autoClear;
    renderer.shadowMap.needsUpdate = false; renderer.autoClear = true; renderer.setRenderTarget(to); renderer.render(holder, c); renderer.setRenderTarget(target); renderer.shadowMap.needsUpdate = auto; renderer.autoClear = clear;
    pool.forEach((o, i) => { o.material = old[i]; }); holder.children = [];
  }
  const at3 = new THREE.Vector3();
  function wide(dir, p) {
    const k = U.uSeaShadowK2.value, want = dir.y > .03 && SEA.air && setup2(); k.x = want ? smooth(.03, .10, dir.y) : 0; if (!want) return;
    if (sun2.dot(dir) > .99997 && at2.distanceToSquared(p) < 1600) return;
    at2.copy(p); sun2.copy(dir); c.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).setLength(FAR * .35).add(p); c.y = 20;
    SeaTrees.fill(c, FAR * 1.15, 1); shoot(rt2, cam2, FAR, at4.copy(c), dir, 2, 700); SeaTrees.refresh();
    U.uSeaShadowM2.value.multiplyMatrices(cam2.projectionMatrix, cam2.matrixWorldInverse);
  }
  const at4 = new THREE.Vector3();
  function update(dt) {
    const k = U.uSeaShadowK.value, p = camera.position, dir = U.uSunDir.value;
    wide(dir, p);
    const want = dir.y > .03 && p.y > -19 && !SEA.inside && setup() ? 1 : 0;
    k.x = want ? smooth(.03, .10, dir.y) * smooth(-19, -14, p.y) : 0;
    if (!want) return;
    wait -= dt;
    const above = p.y > -.3 ? 1 : 2, step = above === 1 ? 6 : 3;
    if (mode === above && sun.dot(dir) > .99996 && at.distanceToSquared(p) < step * step && wait < 0 === false) return;
    if (mode === above && sun.dot(dir) > .99996 && at.distanceToSquared(p) < step * step) { wait = above === 1 ? 2.5 : 1.2; if (above === 1) return; }
    mode = above; at.copy(p); sun.copy(dir); wait = above === 1 ? 2.5 : 1.2;
    const R = above === 1 ? 46 : 30; c.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).multiplyScalar(R * (above === 1 ? .3 : .5)).add(p); c.y = above === 1 ? 2 : p.y;
    cam.near = 1; cam.far = 420; if (above === 1) SeaTrees.fill(c, R * 1.7, 0);
    shoot(rt, cam, R, at4.copy(c), dir, above === 1 ? 1 : 0, 210); if (above === 1) SeaTrees.refresh();
    U.uSeaShadowM.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  }
  return { update, get rt() { return rt; }, touch() { mode = 0; at2.x = 1e9; } };
})();
