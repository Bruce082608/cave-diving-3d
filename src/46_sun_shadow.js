// =====================================================================
//  井口的太阳阴影
//  从太阳（夜里是月亮）方向给整座天坑拍一张深度图：树冠、垂藤、井壁、栈桥、扶手都在里面。
//  岸上直接用它遮阳；水下沿折射方向回到水面再查，光斑和光柱就是真从树叶缝里漏下来的。
// =====================================================================
const SunShadow = (() => {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 260), holder = new THREE.Scene(), focus = new THREE.Vector3(), q = new THREE.Vector3(), sun = new THREE.Vector3(), mats = new Map(), seen = [];
  const solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
  let rt = null, wait = 0, last = null;
  holder.matrixAutoUpdate = holder.matrixWorldAutoUpdate = false;
  // 树叶照样随风动，影子才会跟着晃
  function leafy(m) {
    if (!m.alphaTest || !m.map) return solid;
    if (!mats.has(m)) mats.set(m, new THREE.ShaderMaterial({ side: THREE.DoubleSide, colorWrite: false, uniforms: { map: { value: m.map }, uTime: U.uTime, uCut: { value: m.alphaTest } },
      vertexShader: `uniform float uTime; attribute float flutter; varying vec2 vU; ${SHORE_BREEZE_GLSL} void main(){ vU = uv; vec3 p = position; p.xz += shoreBreeze(p, uTime) * flutter; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
      fragmentShader: 'uniform sampler2D map; uniform float uCut; varying vec2 vU; void main(){ if (texture2D(map, vU).a < uCut) discard; gl_FragColor = vec4(1.); }' }));
    return mats.get(m);
  }
  function setup(n) {
    if (rt?.width === n) return; rt?.depthTexture.dispose(); rt?.dispose();
    const depth = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter;
    rt = new THREE.WebGLRenderTarget(n, n, { depthTexture: depth, depthBuffer: true, stencilBuffer: false, type: THREE.UnsignedByteType, generateMipmaps: false }); U.uSunMap.value = depth; last = null;
  }
  function update(dt, site) {
    const k = U.uSunMapK.value, n = airTier().sun, dir = U.uSunDir.value, up = Math.abs(dir.y), on = site && n && up > .035;
    k.x = on ? smooth(.035, .12, up) : 0; if (!on) return;
    setup(n); wait -= dt; const live = !['low', 'medium'].includes(SETTINGS.quality) && !MOBILE_RENDER && adaptive.level < 3;      // 掉帧时影子不再每帧重拍
    if (last === site && sun.dot(dir) > .999995 && wait > 0) return;
    wait = live ? site.under ? .05 : 0 : 3; last = site; sun.copy(dir);
    const c = site.cen, R = c.R + 14, s = dir.y < 0 ? -1 : 1; focus.set(c.x, 4, c.z);
    cam.left = cam.bottom = -R; cam.right = cam.top = R; cam.up.set(0, 1, 0); if (up > .98) cam.up.set(0, 0, 1);
    cam.position.copy(focus).addScaledVector(dir, 110 * s); cam.lookAt(focus); cam.updateMatrixWorld();
    // 对齐到贴图像素，太阳慢慢挪时影子边缘不会抖
    const t = 2 * R / n; q.set(0, 0, 0).applyMatrix4(cam.matrixWorldInverse); const x = q.x - Math.round(q.x / t) * t, y = q.y - Math.round(q.y / t) * t; cam.left += x; cam.right += x; cam.bottom += y; cam.top += y; cam.updateProjectionMatrix();
    seen.length = 0; for (const o of site.dry) if (o.isGroup) for (const m of o.children) { if (m.isMesh) seen.push(m); } else seen.push(o);
    const old = seen.map(o => [o.material, o.visible]); for (const o of seen) { o.material = leafy(o.material); o.visible = true; } holder.children = seen;
    const target = renderer.getRenderTarget(), need = renderer.shadowMap.needsUpdate, auto = renderer.autoClear;
    renderer.shadowMap.needsUpdate = false; renderer.autoClear = true; renderer.setRenderTarget(rt); renderer.render(holder, cam); renderer.setRenderTarget(target); renderer.shadowMap.needsUpdate = need; renderer.autoClear = auto;
    seen.forEach((o, i) => { [o.material, o.visible] = old[i]; }); holder.children = [];
    U.uSunMapM.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); k.y = .0011; k.z = 1.25 / n; k.w = 1 / (2 * R);
  }
  return { update, touch() { last = null; wait = 0; }, get rt() { return rt; } };
})();
