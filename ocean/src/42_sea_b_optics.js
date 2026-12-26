// =====================================================================
//  帕劳 · 海面光学的三张底图，都只在头露出水面时才画
//  波纹：几十道方向、快慢各不相同的浪叠成两张首尾相接的斜率图，带多级缩小，远处自然变成一片粼粼的光
//  倒影：把镜头翻到水面以下，再画一遍岸、树、栈桥和船
//  水下：先画好水面以外的一切，抄一份颜色和距离，海面据此折射、算水有多厚、在贴着物体的地方起沫
// =====================================================================
const SeaOptics = (() => {
  const N = 44, LA = 61, LB = 8.9, waves = [], V = THREE.Vector3;
  let quad, cam, holder, waveMat, copyMat, mirror = null, under = null, mirrorCam, hidden = [], front, on = false, tiers = null;
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), q4 = new THREE.Vector4(), rotM = new THREE.Matrix4(), look = new V(), eye = new V(), aim = new V();
  // 海浪谱：波长按对数撒开，方向偏向顺风的一侧。每道浪在一格里正好走整数个波，图才接得上
  function spectrum(L, lo, hi, steep, seed) {
    const r = mulberry32(seed), K = [], A = [], wind = Math.atan2(-.78, .62); let sum = 0;
    for (let i = 0; i < N; i++) {
      const n = lo * Math.pow(hi / lo, (i + r()) / N), g = (r() + r() + r() - 1.5) * 1.35 * (i % 5 ? 1 : 1.9), a = wind + g, x = Math.round(n * Math.cos(a)), z = Math.round(n * Math.sin(a)), k = Math.hypot(x, z) * 2 * Math.PI / L || 1;
      const s = (.55 + .9 * r()) * Math.pow(n / lo, -.10); sum += s * s / 2; K.push(new THREE.Vector4(x * 2 * Math.PI / L, z * 2 * Math.PI / L, Math.sqrt(9.81 * k + .000074 * k * k * k), r() * 6.283)); A.push([s, k]);
    }
    const f = Math.sqrt(steep / sum); return [K, A.map(([s, k]) => s * f / k)];
  }
  async function load() {
    if (SeaPack.has('sky/foam.webp')) { const t = new THREE.Texture(await SeaPack.image('sky/foam.webp', false)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; U.uFoam.value = t; }
    tiers = { low: [128, 0, .5], medium: [192, .34, .5], high: [256, .5, 1], ultra: [256, .66, 1], extreme: [384, .75, 1] }[SETTINGS.quality] || [256, .5, 1];
    const type = post.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; holder = new THREE.Scene(); holder.add(quad); front = new THREE.Scene(); front.matrixWorldAutoUpdate = false;
    waveMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uK: { value: [] }, uA: { value: [] }, uL: { value: 1 }, uTime: U.uTime },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `varying vec2 vU; uniform vec4 uK[${N}]; uniform float uA[${N}]; uniform float uL, uTime;
        void main(){ vec2 p = vU * uL, s = vec2(0.); float h = 0.;
          for (int i = 0; i < ${N}; i++) { float f = dot(p, uK[i].xy) - uK[i].z * uTime + uK[i].w, c = cos(f), e = sin(f), a = uA[i]; h += a * e; s += uK[i].xy * (a * (c + .35 * (c * e))); }      // 波峰略尖
          gl_FragColor = vec4(s, h, dot(s, s)); }` });
    for (const [L, lo, hi, steep, seed] of [[LA, 3, 27, .0085, 5], [LB, 4, 40, .0135, 9]]) {
      const [K, A] = spectrum(L, lo, hi, steep, seed), rt = new THREE.WebGLRenderTarget(tiers[0], tiers[0], { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); waves.push({ L, K, A, rt });
    }
    U.uWaveA.value = waves[0].rt.texture; U.uWaveB.value = waves[1].rt.texture;
    copyMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tIn: { value: null }, tDepth: { value: null }, uInv: { value: new THREE.Matrix4() }, uNF: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `varying vec2 vU; uniform sampler2D tIn, tDepth; uniform mat4 uInv; uniform vec2 uNF;
        void main(){ float z = texture2D(tDepth, vU).r; vec4 v = uInv * vec4(vU * 2. - 1., z * 2. - 1., 1.); gl_FragColor = vec4(texture2D(tIn, vU).rgb, z >= 1. ? 9000. : length(v.xyz / v.w)); }` });
    mirrorCam = new THREE.PerspectiveCamera();
    on = true;
  }
  function draw(mat, rt) {
    const old = renderer.getRenderTarget(), auto = renderer.autoClear, need = renderer.shadowMap.needsUpdate;
    quad.material = mat; renderer.autoClear = false; renderer.shadowMap.needsUpdate = false; renderer.setRenderTarget(rt); renderer.render(holder, cam); renderer.setRenderTarget(old); renderer.autoClear = auto; renderer.shadowMap.needsUpdate = need;
  }
  function ripple() { for (const w of waves) { const u = waveMat.uniforms; u.uK.value = w.K; u.uA.value = w.A; u.uL.value = w.L; draw(waveMat, w.rt); } }
  const target = (rt, w, h, depth) => {
    if (rt && rt.width === w && rt.height === h) return rt; rt?.dispose();
    return new THREE.WebGLRenderTarget(w, h, { type: post.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: depth, stencilBuffer: false, generateMipmaps: depth, minFilter: depth ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter });
  };
  // 倒影
  function reflect(sc, c) {
    U.uMirrorK.value.w = 0; if (!tiers[1] || c.position.y > 60) return;
    mirror = target(mirror, Math.max(8, Math.round(post.w * tiers[1])), Math.max(8, Math.round(post.h * tiers[1])), true); U.uMirror.value = mirror.texture;
    const m = mirrorCam, W = 0; rotM.extractRotation(c.matrixWorld); eye.setFromMatrixPosition(c.matrixWorld); look.set(0, 0, -1).applyMatrix4(rotM); aim.copy(eye).add(look);
    m.position.set(eye.x, 2 * W - eye.y, eye.z); aim.y = 2 * W - aim.y; m.up.set(0, 1, 0).applyMatrix4(rotM); m.up.y = -m.up.y;
    m.lookAt(aim); m.near = c.near; m.far = c.far; m.projectionMatrix.copy(c.projectionMatrix); m.updateMatrixWorld(); m.matrixWorldInverse.copy(m.matrixWorld).invert();
    U.uMirrorM.value.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse);
    // 近裁剪面斜过来贴住水面，水下的东西不进倒影
    plane.set(aim.set(0, 1, 0), -W + .02).applyMatrix4(m.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const P = m.projectionMatrix.elements;
    q4.set((Math.sign(clip.x) + P[8]) / P[0], (Math.sign(clip.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); clip.multiplyScalar(2 / clip.dot(q4)); P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1; P[14] = clip.w;
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    const off = [], hide = o => { if (o && o.visible) { o.visible = false; off.push(o); } };
    hide(SeaSurface.mesh); hide(SeaSurface.dome); hide(sky); hide(SeaBoat.wake); hide(particles); hide(bubbles.mesh); hide(silt.points); hide(silt.grains); hide(SeaFlora.group); hide(SeaFauna.mesh); hide(handLight); hide(dpvRig);
    for (const o of worldGroup.children) if (o !== SeaStream.group && !shores.some(s => s.group === o)) hide(o);
    for (const h of SeaStream.chunks.values()) if (h.mesh && h.sphere.center.y + h.sphere.radius < .4) hide(h.mesh);
    const back = sc.background, old = renderer.getRenderTarget(), a = renderer.getClearAlpha(), need = renderer.shadowMap.needsUpdate; renderer.getClearColor(col); sc.background = null; renderer.setClearColor(0, 0); renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(mirror); renderer.clear(); renderer.render(sc, m); renderer.setRenderTarget(old); renderer.setClearColor(col, a); sc.background = back; renderer.shadowMap.needsUpdate = need;
    for (const o of off) o.visible = true; U.uMirrorK.value.w = 1;
  }
  const col = new THREE.Color();
  // 主画面之前：更新波纹和倒影，把海面和浮在水上的半透明东西先收起来
  function before(sc, c) {
    if (!on || !SEA.air) return false;
    ripple(); reflect(sc, c); const k = U.uMirrorK.value; k.x = 1 / Math.max(1, post.w); k.y = 1 / Math.max(1, post.h); k.z = 1 / Math.tan(c.fov * Math.PI / 360);
    hidden.length = 0; for (const o of [SeaSurface.mesh, SeaBoat.wake, bubbles.mesh, particles]) if (o?.visible) { o.visible = false; hidden.push(o); }
    return true;
  }
  // 主画面之后：抄一份底，再把海面盖上去
  function after(p, c) {
    under = target(under, Math.max(8, Math.round(p.w * tiers[2])), Math.max(8, Math.round(p.h * tiers[2])), false); U.uUnder.value = under.texture;
    const u = copyMat.uniforms; u.tIn.value = p.rt.scene.texture; u.tDepth.value = p.rt.scene.depthTexture; u.uInv.value.copy(c.projectionMatrixInverse); draw(copyMat, under);
    for (const o of hidden) o.visible = true; front.children = hidden; const auto = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(p.rt.scene); renderer.render(front, c); front.children = []; renderer.autoClear = auto;
  }
  return { load, before, after, LA, LB, get tiers() { return tiers; }, get on() { return on; }, get mirror() { return mirror; }, get under() { return under; }, waves };
})();
