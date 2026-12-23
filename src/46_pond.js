// =====================================================================
//  天坑水面
//  波纹：两张首尾相接的斜率图，几十道方向快慢不同的细浪叠成；人入水、浮出、滴水时另加一圈圈涟漪。
//  从上往下看：倒影是把镜头翻到水下再画一遍岸上；水下的样子先抄一份，再按波纹折射。
//  从下往上看：斯涅尔窗里是一张真实的环境图，井壁、树冠、云和天都在原来的方位。
// =====================================================================
const Pond = (() => {
  const N = 36, V = THREE.Vector3, sheets = [], waves = [], sites = [], hidden = [];
  let copyMat, waveMat, mirror = null, under = null, env = null, envSide = 9, envSun = new V(9, 0, 0), envFor = null, on = false, site = null, ring = 0;
  const mirrorCam = new THREE.PerspectiveCamera(), faceCams = [], front = new THREE.Scene(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q4 = new THREE.Vector4(), rotM = new THREE.Matrix4(), look = new V(), eye = new V(), aim = new V(), col = new THREE.Color();
  front.matrixWorldAutoUpdate = false;
  // 井里没有风浪，只有从四面八方来的细纹：波长按对数撒开，每道在一格里正好走整数个波
  function spectrum(L, lo, hi, steep, seed) {
    const r = mulberry32(seed), K = [], A = []; let sum = 0;
    for (let i = 0; i < N; i++) {
      const n = lo * Math.pow(hi / lo, (i + r()) / N), a = r() * 6.283, x = Math.round(n * Math.cos(a)), z = Math.round(n * Math.sin(a)) || (x ? 0 : 1), k = Math.hypot(x, z) * 2 * Math.PI / L, s = (.4 + r()) * Math.pow(n / lo, -.25);
      sum += s * s / 2; K.push(new THREE.Vector4(x * 2 * Math.PI / L, z * 2 * Math.PI / L, Math.sqrt(9.81 * k + .000074 * k * k * k) * .72, r() * 6.283)); A.push([s, k]);
    }
    const f = Math.sqrt(steep / sum); return { L, K, A: A.map(([s, k]) => s * f / k) };
  }
  function prepare() {
    const full = 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0., 1.); }';
    waveMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uK: { value: [] }, uA: { value: [] }, uL: { value: 1 }, uTime: U.uTime }, vertexShader: full,
      fragmentShader: `varying vec2 vU; uniform vec4 uK[${N}]; uniform float uA[${N}]; uniform float uL, uTime;
        void main(){ vec2 p = vU * uL, s = vec2(0.); float h = 0.;
          for (int i = 0; i < ${N}; i++) { float f = dot(p, uK[i].xy) - uK[i].z * uTime + uK[i].w; h += uA[i] * sin(f); s += uK[i].xy * (uA[i] * cos(f)); }
          gl_FragColor = vec4(s, h, dot(s, s)); }` });
    copyMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tIn: { value: null }, tDepth: { value: null }, uInv: { value: new THREE.Matrix4() } }, vertexShader: full,
      fragmentShader: `varying vec2 vU; uniform sampler2D tIn, tDepth; uniform mat4 uInv;
        void main(){ float z = texture2D(tDepth, vU).r; vec4 v = uInv * vec4(vU * 2. - 1., z * 2. - 1., 1.); gl_FragColor = vec4(texture2D(tIn, vU).rgb, z >= 1. ? 900. : length(v.xyz / v.w)); }` });
    return [waveMat, copyMat];
  }
  function load(shores, chunks) {
    if (SEA) return;
    const n = airTier().wave;
    for (const [L, lo, hi, steep, seed] of [[13.7, 3, 22, .00042, 5], [3.3, 3, 30, .00085, 9]]) {
      const rt = new THREE.WebGLRenderTarget(n, n, { type: post.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); waves.push({ ...spectrum(L, lo, hi, steep, seed), rt });
    }
    U.uWaveA.value = waves[0].rt.texture; U.uWaveB.value = waves[1].rt.texture;
    for (const s of shores) sites[s.cen.id] = { cen: s.cen, shore: s, dry: new Set([s.group, ...chunks.filter(m => m.worldSphere && m.worldSphere.center.y + m.worldSphere.radius > .2 && Math.hypot(m.worldSphere.center.x - s.cen.x, m.worldSphere.center.z - s.cen.z) - m.worldSphere.radius < s.cen.R + 40)]) };
    // 环境图：井心水面上方，朝六面各画一张（朝下那面用不上）
    const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], ups = [[0, 1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [0, 1, 0], [0, 1, 0]];
    dirs.forEach((d, i) => { const c = new THREE.PerspectiveCamera(-90, 1, .1, 200); c.up.set(...ups[i]); c.userData.d = new V(...d); faceCams.push(c); });
    on = true;
  }
  const nearest = p => { let best = null, d = 1e9; for (const s of sites) if (s) { const t = Math.hypot(p.x - s.cen.x, p.z - s.cen.z) - s.cen.R; if (t < d) { d = t; best = s; } } return d < 60 ? best : null; };
  const target = (rt, w, h, depth) => {
    w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h)); if (rt && rt.width === w && rt.height === h) return rt; rt?.dispose();
    return new THREE.WebGLRenderTarget(w, h, { type: post.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: depth, stencilBuffer: false, generateMipmaps: depth, minFilter: depth ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter });
  };
  // 只留下水面以上的东西再画一遍。灯光状态不变，材质不会另编译一套
  function dryRun(sc, c, rt, side, dome) {
    const off = [], hide = o => { if (o?.visible) { o.visible = false; off.push(o); } }, show = [];
    for (const o of worldGroup.children) if (!site.dry.has(o)) hide(o); else if (!o.visible) { o.visible = true; show.push(o); }
    for (const o of sc.children) if (o !== worldGroup && o !== camera && !o.isLight && o !== (dome ? sky : null) && !(rt === mirror && o.userData.mirror)) hide(o);
    let old = null; if (dome) { old = [sky.visible, sky.position.clone()]; sky.visible = true; sky.position.copy(c.position); sky.updateMatrixWorld(); }
    const back = sc.background, was = renderer.getRenderTarget(), a = renderer.getClearAlpha(), need = renderer.shadowMap.needsUpdate, auto = renderer.autoClear; renderer.getClearColor(col); sc.background = null; renderer.setClearColor(0, 0); renderer.shadowMap.needsUpdate = false; renderer.autoClear = false;
    U.uDryView.value = 1; renderer.setRenderTarget(rt, side); renderer.clear(); renderer.render(sc, c); U.uDryView.value = 0; renderer.setRenderTarget(was); renderer.setClearColor(col, a); sc.background = back; renderer.shadowMap.needsUpdate = need; renderer.autoClear = auto;
    if (dome) { sky.visible = old[0]; sky.position.copy(old[1]); sky.updateMatrixWorld(); }
    for (const o of off) o.visible = true; for (const o of show) o.visible = false;
  }
  function face(sc, i) {
    const c = faceCams[i], s = site.cen; c.position.set(s.x, 1.1, s.z); c.lookAt(aim.copy(c.position).add(c.userData.d)); c.updateMatrixWorld();
    env.texture.generateMipmaps = i === 5; dryRun(sc, c, env, i, true);
  }
  function surround(sc) {
    const n = airTier().env, sun = U.uSunDir.value;
    if (!env || env.width !== n) { env?.dispose(); env = new THREE.WebGLCubeRenderTarget(n, { type: post.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); U.uPondEnv.value = env.texture; envFor = null; }
    if (envFor !== site) { envFor = site; envSun.copy(sun); envSide = 9; U.uPond.value.set(site.cen.x, site.cen.z, site.cen.R + 1.5, 1); for (let i = 0; i < 6; i++) face(sc, i); return; }
    // 太阳挪了一点，就一帧补画一面
    if (envSide > 5 && envSun.distanceToSquared(sun) > .0004) { envSun.copy(sun); envSide = 0; }
    if (envSide < 6) face(sc, envSide++);
  }
  function reflect(sc, c) {
    const k = U.uMirrorK.value, t = airTier().mirror; k.w = 0; if (!t || c.position.y > 40 || adaptive.level > 4) return;
    mirror = target(mirror, post.w * t, post.h * t, true); U.uMirror.value = mirror.texture;
    const m = mirrorCam; rotM.extractRotation(c.matrixWorld); eye.setFromMatrixPosition(c.matrixWorld); look.set(0, 0, -1).applyMatrix4(rotM); aim.copy(eye).add(look);
    m.position.set(eye.x, -eye.y, eye.z); aim.y = -aim.y; m.up.set(0, 1, 0).applyMatrix4(rotM); m.up.y = -m.up.y; m.lookAt(aim); m.near = c.near; m.far = c.far; m.projectionMatrix.copy(c.projectionMatrix); m.updateMatrixWorld(); m.matrixWorldInverse.copy(m.matrixWorld).invert();
    U.uMirrorM.value.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse);
    // 近裁剪面斜过来，只留水面以上和水线下的一小截：波纹把取样点推到水线以下时，仍取得到石头，不会露出一道天色
    plane.set(aim.set(0, 1, 0), .9).applyMatrix4(m.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const P = m.projectionMatrix.elements;
    q4.set((Math.sign(clip.x) + P[8]) / P[0], (Math.sign(clip.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); clip.multiplyScalar(2 / clip.dot(q4)); P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1; P[14] = clip.w; m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    dryRun(sc, m, mirror, 0, false); k.w = 1;
  }
  // 每帧更新一次：选出身边的天坑，云、阴影、波纹都只为它算
  function update(dt, p) {
    // 钻进洞里、井口的光已经照不到眼前时，这些都停下
    if (!on) return; site = p.y > -1 || p.y > -42 && U.uCamDay.value > .004 ? nearest(p) : null; OpenSky.update(!!site && p.y > -24); if (site) site.under = p.y < -1; SunShadow.update(dt, site);
    if (site) for (const w of waves) { const u = waveMat.uniforms; u.uK.value = w.K; u.uA.value = w.A; u.uL.value = w.L; OpenSky.draw(waveMat, w.rt); }
  }
  // 主画面之前。镜头在水面以上时把水面收起来，等别的都画完再盖上去
  function before(sc, c) {
    if (!on || !site) { U.uSunMapK.value.x = 0; return false; }
    surround(sc); if (c.position.y <= 0) { U.uMirrorK.value.w = 0; return false; }
    reflect(sc, c); const k = U.uMirrorK.value; k.x = 1 / Math.max(1, post.w); k.y = 1 / Math.max(1, post.h); k.z = 1 / Math.tan(c.fov * Math.PI / 360);
    hidden.length = 0; for (const o of [...sheets, bubbles?.mesh, particles]) if (o?.visible) { o.visible = false; hidden.push(o); }
    return true;
  }
  function after(p, c) {
    const t = airTier().under; under = target(under, p.w * t, p.h * t, false); U.uUnder.value = under.texture;
    const u = copyMat.uniforms; u.tIn.value = p.rt.scene.texture; u.tDepth.value = p.rt.scene.depthTexture; u.uInv.value.copy(c.projectionMatrixInverse); OpenSky.draw(copyMat, under);
    for (const o of hidden) o.visible = true; front.children = hidden; const auto = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(p.rt.scene); renderer.render(front, c); front.children = []; renderer.autoClear = auto;
  }
  // 涟漪：入水、破水、爬梯时在那一点荡开
  function drop(x, z, power = 1) { if (SEA) return; U.uRings.value[ring++ % 6].set(x, z, U.uTime.value, power); }
  return { air: true, open: 0, prepare, load, update, before, after, drop, sheets, sites, touch() { envFor = null; SunShadow.touch(); }, get on() { return on; }, get site() { return site; }, get mirror() { return mirror; }, get env() { return env; } };
})();

const POND_GLSL = /* glsl */`
uniform sampler2D uWaveA, uWaveB, uMirror, uUnder; uniform vec4 uMirrorK, uPond; uniform mat4 uMirrorM; uniform samplerCube uPondEnv; uniform vec4 uRings[6];
// 井口四周的实景：从水面上一点朝 d 看，井壁和树在有限远处，要按位置校正方位
vec4 pondView(vec3 p, vec3 d, float lod){
  vec2 q = p.xz - uPond.xy; float a = max(dot(d.xz, d.xz), 1e-5), b = dot(q, d.xz), t = (-b + sqrt(max(b * b - a * (dot(q, q) - uPond.z * uPond.z), 0.))) / a;
  t = min(t, 60.); vec3 h = vec3(q.x, -1.1, q.y) + d * t; return textureLod(uPondEnv, mix(normalize(h), d, smoothstep(30., 60., t)), lod);
}
// 一圈圈荡开的涟漪，返回斜率
vec2 pondRing(vec2 d, float age, float power, float reach){
  float r = length(d) + 1e-3, w = (r - age * .78) / (.10 + age * .055); return d / r * power * sin(w * 4.2) * exp(-w * w * .55) * exp(-age * .62) * smoothstep(reach, reach * .5, r);
}
vec2 pondStir(vec2 p){
  vec2 s = vec2(0.);
  for (int i = 0; i < 6; i++) { float age = uTime - uRings[i].z; if (age > 0. && age < 9.) for (int k = 0; k < 2; k++) s += pondRing(p - uRings[i].xy, age - float(k) * .42, uRings[i].w * (k == 0 ? .34 : .20) * step(float(k) * .42, age), 9.); }
  // 藤根上偶尔滴下一滴水
  vec2 g = p / 2.7, id = floor(g); float h = cdH2(id + 3.1), T = 6. + 11. * h, n = floor(uTime / T + h * 7.), age = (fract(uTime / T + h * 7.)) * T;
  if (age < 2.6) { vec2 c = (id + .28 + .44 * vec2(cdH2(id + n), cdH2(id - n))) * 2.7; s += pondRing(p - c, age, .16, .74); }
  return s;
}
// 漂在水上的落叶。rgb 颜色，a 覆盖
vec4 pondLeaf(vec2 p, float cell, float seed, float dens){
  vec2 g = p / cell, id = floor(g); float h = cdH2(id + seed); if (h < 1. - dens) return vec4(0.);
  float a = cdH2(id - seed) * 6.283 + sin(uTime * .11 + h * 40.) * .35, l = (.085 + .065 * cdH2(id + seed * 2.)); vec2 q = (fract(g) - .5 - (vec2(cdH2(id + 9.), cdH2(id - 4.)) - .5) * .42 - .02 * vec2(sin(uTime * .21 + h * 9.), cos(uTime * .17 + h * 5.)));
  q = vec2(q.x * cos(a) + q.y * sin(a), q.y * cos(a) - q.x * sin(a)) / l; q.y += .22 * q.x * q.x;
  float w = .46 * (1. - q.x * q.x) * (1. + .3 * q.x), e = w - abs(q.y), k = smoothstep(0., .07, e) * step(abs(q.x), 1.); if (k <= 0.) return vec4(0.);
  float t = cdH2(id + seed * 3.); vec3 c = t < .45 ? mix(vec3(.17, .085, .030), vec3(.30, .19, .055), t * 2.2) : t < .8 ? vec3(.36, .27, .055) : vec3(.10, .165, .035);
  float vein = smoothstep(.05, .0, abs(q.y)) + .5 * smoothstep(.10, .0, abs(fract(q.x * 3.2 + abs(q.y) * 1.6) - .5) - .40); return vec4(c * (.70 + .5 * smoothstep(0., .4, e)) * (1. + .35 * vein), k);
}
`;
function buildSurfaces(world, group, shores) {
  const mat = waterShader({
    side: THREE.DoubleSide, transparent: true,
    vertexShader: `
      varying vec3 vW;
      varying vec2 vDeck, vAxis;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vDeck = position.xz;
        vAxis = modelMatrix[0].xz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: POND_GLSL + /* glsl */`
      varying vec3 vW;
      varying vec2 vDeck, vAxis;
      void main(){
        vec3 rd = vW - cameraPosition; float dist = length(rd); rd /= max(dist, 1e-4);
        vec2 p = vW.xz; mat2 tw = mat2(.8, -.6, .6, .8);
        vec4 A = texture2D(uWaveA, p / 13.7), B = texture2D(uWaveB, tw * p / 3.3);
        float gust = .45 + 1.1 * cdVN(p * .11 + uTime * vec2(-.04, .05));       // 井口漏下来的风，这边皱一片，那边平一片
        vec2 stir = dist < 45. ? pondStir(p) : vec2(0.), s = A.xy + (B.xy * tw) * gust + stir;
        float vary = max(A.a - dot(A.xy, A.xy), 0.) + max(B.a - dot(B.xy, B.xy), 0.) * gust * gust;
        vec3 key = cdKeyDir();
        if (cameraPosition.y > 0.) {
          vec3 n = normalize(vec3(-s.x, 1., -s.y)), Vv = -rd;
          float cosI = max(dot(Vv, n), .015), sig = sqrt(vary + 1e-5), F = .02 + .98 * pow(1. - cosI, 5. * exp(-2.69 * sig)) / (1. + 22.7 * pow(sig, 1.5));
          vec3 right = normalize(vec3(-rd.z, 0., rd.x) + 1e-5); vec2 fwd = normalize(rd.xz + 1e-5), tilt = vec2(dot(s, right.xz), dot(s, fwd));
          float shade = cdSunShade(vW + vec3(0., .02, 0.), 0.) * cdCloudShade(vW);
          // 倒影
          vec3 R = reflect(rd, n); R.y = abs(R.y) + .01; R = normalize(R); vec3 refl;
          if (uMirrorK.w > 0.) {
            refl = cdCloudOver(cdSkyBand(R), cdCloudsLod(R, 1. + sig * 14.));
            vec4 h = uMirrorM * vec4(vW.x, 0., vW.z, 1.); vec2 uv = h.xy / h.w * .5 + .5;
            vec2 off = vec2(tilt.x * .46, tilt.y * .92) * uMirrorK.z * .5 / (1. + .9 / (dist * .25 + .2)); off = clamp(off, -.14, .14);
            float sm = (sig * .5 + .002) * uMirrorK.z * .5, lod = log2(1. + sig * 50.); vec4 m = vec4(0.);
            for (int i = 0; i < 5; i++) { float k = float(i) - 2.; m += textureLod(uMirror, clamp(uv + off + vec2(0., k * sm * .5), .002, .998), lod) * (i == 2 ? .32 : i == 1 || i == 3 ? .22 : .12); }
            refl = refl * (1. - m.a) + m.rgb;
          } else refl = pondView(vW, R, sig * 30.).rgb;
          // 太阳的碎光：按波面朝向的分布算，近处一粒粒，远处连成一片
          vec3 H = normalize(key + Vv); vec2 zh = -H.xz / max(H.y, .05) - s; float v2 = vary * .8 + 7e-5, D = exp(-dot(zh, zh) / (2. * v2)) / (6.2832 * v2), hy = H.y * H.y;
          vec3 spark = uKeyLight * shade * min(D * (.02 + .98 * pow(1. - max(dot(Vv, H), 0.), 5.)) / (4. * hy * hy * max(Vv.y + .06, .10)) * max(key.y + .02, 0.), 13.) * smoothstep(-.02, .06, key.y);
          // 栈桥灯在水里拉出的一道道暖光
          if (uSolar.w > 0.) for (int i = 0; i < ${DOCK_LIGHT_COUNT}; i++) {
            vec3 l = uDockLights[i] - vW; float d2 = dot(l, l); if (d2 > 700.) continue;
            vec3 h = normalize(l * inversesqrt(d2) + Vv); vec2 z = -h.xz / max(h.y, .05) - s; float w2 = vary + 5e-4;
            spark += CD_LAMP * uSolar.w * min(exp(-dot(z, z) / (2. * w2)) / (6.2832 * w2), 160.) * (.02 + .5 * pow(1. - cosI, 5.)) * .30 / (.6 + d2 * .10);
          }
          // 折射：抄下来的水下画面随波纹晃。落在水面以外的取样退回原处
          vec2 suv = gl_FragCoord.xy * uMirrorK.xy; vec4 U0 = texture2D(uUnder, suv); float thick = max(U0.a - dist, 0.);
          vec2 sb = A.xy + (textureLod(uWaveB, tw * p / 3.3, 1.6 + dist * .22).xy * tw) * gust * .8 + stir, bend = vec2(dot(sb, right.xz), -dot(sb, fwd)) * min(thick, 5.) * uMirrorK.z * .078 / (1. + dist * .20);
          vec4 U1 = texture2D(uUnder, clamp(suv + bend, .001, .999)); if (U1.a < dist - .02) U1 = U0;
          vec3 col = (U1.a < 800. ? U1.rgb : cdPondBody(14.) * .5) * .66 * mix(.42, 1., smoothstep(0., .75, uSolar.x));       // 光从水里出来要散开，暗掉近一半；太阳低了，水底先暗下来
          // 贴着石头、木桩、梯子的一圈水：表面张力把水面拱起来，镶一道细亮边，再往里是暗的
          float touchD = U0.a < 800. ? thick * max(-rd.y, .04) : 9., rim = smoothstep(.055, .012, touchD) * smoothstep(.0, .006, touchD) * smoothstep(13., 4., dist);
          col *= 1. - .22 * smoothstep(.16, .02, touchD);
          // 落叶：靠岸和树荫下多，水中央少
          float side = smoothstep(uPond.z * .35, uPond.z * .95, length(p - uPond.xy)), dens = (.03 + .20 * side) * smoothstep(.30, .72, cdVN(p * .37 + 4.)) * smoothstep(26., 9., dist);
          vec4 leaf = vec4(0.); vec2 drift = p + s * .10;
          if (dens > .004) { leaf = pondLeaf(drift, .46, 3., dens); vec4 l2 = pondLeaf(drift * tw + 5.3, .31, 8., dens * .8); leaf = leaf.a > l2.a ? leaf : l2;
            vec4 sh = pondLeaf(drift + key.xz / max(key.y, .3) * .05, .46, 3., dens); col *= 1. - .35 * sh.a * shade; }
          col = col * (1. - F) + refl * F + spark;
          col += (refl * .35 + uKeyLight * shade * .10) * rim;
          vec3 dry = leaf.rgb * (uKeyLight * shade * max(key.y, 0.) + uSkyLight * cdSkyOpen(vW) * 1.1 + cdLampFill(vW, vec3(0., 1., 0.)));
          col = mix(col, dry + refl * F * .25, leaf.a);
          gl_FragColor = vec4(mix(col, uHorizon * .87, 1. - exp(-dist * .0016)), 1.); return;
        }
        // ---- 从水下往上看 ----
        float cosN = clamp(rd.y, 0., 1.); vec3 n = normalize(vec3(s.x * 1.15, -1., s.y * 1.15)), T = refract(rd, n, 1.333);
        // 窗外是全反射：映出水体和井壁的颜色，波纹的坡面一明一暗
        vec3 inner = uDayCol * mix(vec3(.018, .040, .046), vec3(.030, .072, .078), smoothstep(.0, .6, cosN)) * (.85 + 3.2 * dot(s, normalize(rd.xz + 1e-4)));
        inner += uDayCol * vec3(.05, .13, .13) * cdSunPool(vW) * uSolar.x * (.25 + 1.3 * cdCaustic(p * .9, uTime)) * .5;
        vec3 col = inner;
        if (dot(T, T) > 0.) {
          float cosI = clamp(dot(rd, -n), 0., 1.), F = mix(.02, 1., pow(1. - cosI, 5.)), elev = clamp(T.y, 0., 1.);
          vec3 view = min(pondView(vW, T, .6).rgb, vec3(5.)) * (1.15 + 1.5 * uSolar.x);
          view += cdDiscs(T) * cdSunShade(vW + vec3(0., .02, 0.), 0.) * 1.6;
          col = mix(inner, view, (1. - F) * smoothstep(.0, .10, elev));
        }
        // 水下向上看，保留入水梯旁的暖光方向；深层按相机所在岩层遮光。
        col += cdLampFill(vW, vec3(0., 1., 0.)) * .52;
        // 斯涅尔窗内让真实的板底和梯架透过水面。只在甲板投影内混合，保留窗外全反射。
        vec2 ray = vec2(dot(rd.xz,vAxis),dot(rd.xz,vec2(-vAxis.y,vAxis.x)));
        vec2 hit = abs(vDeck + ray * (.50 / max(rd.y,.01)) + s * .5);
        vec2 edgeDist = vec2(${DOCK_BOARDS*DOCK_PITCH/2},1.7) - hit;
        float deck = smoothstep(-.035,.045,min(edgeDist.x,edgeDist.y)) * smoothstep(.0,.22,T.y);
        col *= 1. - .92 * deck;
        gl_FragColor = vec4(cdWater(col * cdDayFade(cameraPosition.y), vW), 1. - .83 * deck);
      }`,
  });
  for (const c of world.cenotes) {
    const geo = new THREE.CircleGeometry(c.R + c.bell + 8, 72);
    geo.rotateX(Math.PI / 2);
    // 圆盘仍以井口为中心，局部坐标原点放在甲板正下方。
    const sh=shores[c.id], center=sh.origin.clone().addScaledVector(sh.u,sh.front+DOCK_BOARDS*DOCK_PITCH/2);
    const offset=sh.center.clone().sub(center);
    geo.translate(offset.dot(sh.u),0,offset.dot(sh.v));
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(center);
    m.rotation.y=Math.atan2(-sh.u.z,sh.u.x);
    group.add(m); Pond.sheets.push(m);
  }
}
