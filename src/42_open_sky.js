// =====================================================================
//  井口上方的云：有厚度的积云
//  沿视线在 900–2500 m 的云层里走一遍，朝太阳方向再走几步算自己挡自己的影子，压进一张半球贴图。
//  每帧只画一小格，画满一整张再和上一张淡接。云的噪声加载时由显卡现算，不占下载量。
// =====================================================================
const OpenSky = (() => {
  const GRID = 8, key = new THREE.Vector3(), lit = new THREE.Vector3(9, 0, 0);
  let map = [], cam, quad, holder, mat, spare = null, noise, noiseMat, weatherMat, sheet, at = 0, ready = false, size = 0;
  const HASH = /* glsl */`
    uvec3 pcg(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
    vec3 h3(ivec3 i, int f, int s){ i = ((i % f) + f) % f; return vec3(pcg(uvec3(i + ivec3(s * 97, s * 57, s * 31)))) / 4294967295.; }
    float worley(vec3 p, int f, int s){ p *= float(f); ivec3 b = ivec3(floor(p)); vec3 q = fract(p); float d = 9.;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { ivec3 o = ivec3(x, y, z); vec3 r = vec3(o) + h3(b + o, f, s) - q; d = min(d, dot(r, r)); }
      return 1. - min(sqrt(d), 1.); }
    float perlin(vec3 p, int f, int s){ p *= float(f); ivec3 b = ivec3(floor(p)); vec3 q = fract(p), u = q * q * q * (q * (q * 6. - 15.) + 10.); float v = 0.;
      for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) for (int z = 0; z < 2; z++) { ivec3 o = ivec3(x, y, z); vec3 g = normalize(h3(b + o, f, s) * 2. - 1.), w = mix(1. - u, u, vec3(o)); v += dot(g, q - vec3(o)) * w.x * w.y * w.z; }
      return v; }`;
  const full = 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const NOISE_MAT = () => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uZ: { value: 0 } }, vertexShader: full, fragmentShader: `precision highp int; varying vec2 vU; uniform float uZ; ${HASH}
      void main(){ vec3 p = vec3(vU, uZ);
        float w = .625 * worley(p, 4, 1) + .25 * worley(p, 8, 2) + .125 * worley(p, 16, 3), g = clamp((perlin(p, 4, 4) + .5 * perlin(p, 8, 5) + .25 * perlin(p, 16, 6)) * .92 + .5, 0., 1.);
        float k = (.86 - w) * .75, base = max((g - k) / (1. - k), 0.) + .55 * w, fine = .6 * worley(p, 8, 7) + .28 * worley(p, 16, 8) + .12 * worley(p, 32, 9);
        gl_FragColor = vec4(clamp((base - .36) / .72, 0., 1.), clamp((fine - .22) / .56, 0., 1.), 0., 1.); }` });
  const WEATHER_MAT = () => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: full, fragmentShader: `precision highp int; varying vec2 vU; ${HASH}
      float f(int s){ float v = 0., a = 1.; int k = 4; for (int i = 0; i < 6; i++) { v += a * perlin(vec3(vU, .37 + float(s) * .11), k, s + i); a *= .56; k *= 2; } return v; }
      void main(){ float a = f(11) + .7 * perlin(vec3(vU, .2), 2, 21); gl_FragColor = vec4(clamp(a * .62 + .5, 0., 1.), clamp((f(31) + a * .8) * .5 + .5, 0., 1.), 0., 1.); }` });
  function draw(m, rt, layer) {
    const old = renderer.getRenderTarget(), auto = renderer.autoClear, need = renderer.shadowMap.needsUpdate;
    quad.material = m; renderer.autoClear = false; renderer.shadowMap.needsUpdate = false; renderer.setRenderTarget(rt, layer); renderer.render(holder, cam); renderer.setRenderTarget(old); renderer.autoClear = auto; renderer.shadowMap.needsUpdate = need;
  }
  // 着色器在开始加载时就交给显卡编译，等地图建好再用，不占加载时间
  function prepare() {
    if (SEA || cam) return Promise.resolve();
    cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; holder = new THREE.Scene(); holder.add(quad);
    noiseMat = NOISE_MAT(); weatherMat = WEATHER_MAT(); mat = cloudMat();
    const all = new THREE.Scene(); for (const m of [noiseMat, weatherMat, mat, ...Pond.prepare()]) all.add(new THREE.Mesh(quad.geometry, m));
    return precompile(all, cam, all);
  }
  function bake() {
    const n = 64, opt = { depthBuffer: false, stencilBuffer: false }; noise = new THREE.WebGL3DRenderTarget(n, n, n, opt);
    const t = noise.texture; t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.generateMipmaps = false;
    const m = noiseMat;
    for (let i = 0; i < n; i++) { m.uniforms.uZ.value = (i + .5) / n; draw(m, noise, i); } m.dispose();
    const w = new THREE.WebGLRenderTarget(512, 512, { ...opt, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    draw(weatherMat, w); weatherMat.dispose(); U.uWeather.value = w.texture; sheet = w;
  }
  function targets() {
    const n = airTier().cloud; if (size === n) return; size = n; map.forEach(m => m.dispose());
    const type = post.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    map = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(n, n, { type, depthBuffer: false, stencilBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }));
    if (mat.defines.STEPS !== airTier().steps) { mat.dispose(); mat = spare?.defines.STEPS === airTier().steps ? spare : cloudMat(); spare = null; }
    mat.uniforms.tNoise.value = noise.texture; mat.uniforms.uSize.value = n;
  }
  // 换画质时云的步数也变：新着色器先提交编译，targets() 换图时直接用
  function retune() {
    if (!ready || mat.defines.STEPS === airTier().steps || spare?.defines.STEPS === airTier().steps) return;
    spare?.dispose(); spare = cloudMat();
    const one = new THREE.Scene(); one.add(new THREE.Mesh(quad.geometry, spare)); renderer.compile(one, cam, one);
  }
  function cloudMat() {
    return waterShader({ depthTest: false, depthWrite: false, uniforms: { tNoise: { value: null }, uSize: { value: 1 }, uSeed: { value: 0 } }, defines: { ...DEFINES(), STEPS: airTier().steps },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */`
      uniform highp sampler3D tNoise; uniform float uSize, uSeed;
      const float LOW = 900., HIGH = 2500., ER = 6371000.;
      float hash(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      float density(vec3 p, float h, bool fine){
        vec4 w = textureLod(uWeather, (p.xz - uCloudK.xy) / ${AIR_SPAN.toFixed(1)}, 0.);
        float cov = smoothstep(uCloudK.z, uCloudK.z + .34, w.r); if (cov <= .01) return 0.;
        float top = mix(.22, 1., cov * (.25 + .75 * w.g)), prof = smoothstep(0., .07, h) * smoothstep(top, top * .42, h);
        vec3 q = p - vec3(uCloudK.x, 0., uCloudK.y) * 1.15;
        float b = textureLod(tNoise, q / vec3(3100., 2500., 3100.), 0.).r, d = clamp((b * prof - (1. - cov) * .82) / (1. - (1. - cov) * .82), 0., 1.);
        if (d <= 0. || !fine) return d;
        float e = textureLod(tNoise, q / 940. + vec3(0., uTime * .0011, 0.), 0.).g * .56 + textureLod(tNoise, q / 330., 0.).g * .29 + textureLod(tNoise, q / 121. + .37, 0.).g * .15;
        return max(0., d - (1. - e) * .50 * (1. - d));       // 边缘被风撕碎，云心不动
      }
      float hg(float m, float g){ float k = 1. + g * g - 2. * g * m; return (1. - g * g) / (k * sqrt(k)); }
      void main(){
        vec2 q = gl_FragCoord.xy / uSize * 2. - 1.; float r2 = dot(q, q);
        gl_FragColor = vec4(0.); if (r2 > 1.03) return; r2 = min(r2, 1.);
        vec3 rd = normalize(vec3(2. * q.x, 1. - r2, 2. * q.y)), L = cdKeyDir();
        float flatK = (1. - rd.y * rd.y) / ER, a = max(rd.y, 0.);
        float t0 = 2. * LOW / (a + sqrt(a * a + 2. * LOW * flatK)), t1 = 2. * HIGH / (a + sqrt(a * a + 2. * HIGH * flatK));
        t1 = min(t1, t0 + 30000.); if (t0 > 95000.) return;
        float mu = dot(rd, L), dt = max((t1 - t0) / float(STEPS) * .55, 26.) * (1. + t0 / 60000.), big = max(dt * 3.2, (t1 - t0) / float(STEPS) * 1.6), done = 0., jit = fract(hash(gl_FragCoord.xy) + uSeed), t = t0 + big * jit, T = 1., sun = 0., sky = 0., far = 0.; int miss = 9;
        float ph0 = mix(hg(mu, -.22), hg(mu, .74), .42), ph1 = mix(hg(mu, -.1), hg(mu, .37), .42);
        for (int i = 0; i < STEPS; i++) {
          if (t > t1) break;
          vec3 p = rd * t; float alt = p.y + dot(p.xz, p.xz) / (2. * ER), h = (alt - LOW) / (HIGH - LOW);
          // 空处大步走；碰到云退回半步，改成小步细看
          if (miss > 5) { if (density(p, h, false) <= 0.) { t += big; continue; } miss = 0; t = max(max(t - big * (.5 + .5 * jit), done), t0 + dt * jit); continue; }
          float d = density(p, h, true), st = d > .001 ? max(clamp(8. / d, dt * .36, dt * 1.5), dt * 1.5 * (1. - T)) : dt * .9;       // 云越浓步子越小，边缘才细
          t += st; done = t; if (d <= .001) { miss++; continue; } miss = 0;
          float od = 0., s = 34.;
          for (int k = 0; k < 6; k++) { vec3 u = p + L * s; od += density(u, (u.y + dot(u.xz, u.xz) / (2. * ER) - LOW) / (HIGH - LOW), k < 2) * s * .62; s *= 1.82; }
          od *= .030;
          // 光在云里来回弹：直射按两档衰减，深处还剩一点柔光；薄边迎光面反而略暗
          float lit = ph0 * exp(-od) + .52 * ph1 * exp(-od * .30) + .20 * exp(-od * .09); lit *= 1. - .55 * exp(-d * 9.) * (1. - max(mu, 0.));
          float amb = mix(.38, 1., clamp(h * 1.25, 0., 1.)) * (.55 + .45 * exp(-d * 2.2)), e = exp(-d * .030 * st), g = T * (1. - e);
          sun += g * lit; sky += g * amb; far += g * t; T *= e; if (T < .012) break;
        }
        float A = 1. - T; far /= max(A, 1e-3);
        gl_FragColor = vec4(sun * .5, sky, A * (1. - exp(-pow(far / 30000., 1.35))), A);
      }` });
  }
  function load() {
    if (SEA || ready) return;
    bake(); targets(); ready = true; wind(); whole();
    // 显卡重置后，画出来的底图全都空了，重画一遍
    canvas.addEventListener('webglcontextrestored', () => { noise.dispose(); sheet.dispose(); size = 0; bake(); targets(); wind(); whole(); Pond.touch(); });
  }
  // 云随游戏钟点走，读档、休息以后天色也接得上。每天云量略有不同
  function wind() {
    const m = game.clockMinutes || 0, t = game.t + m * 4, day = Math.floor(m / 1440), r = Math.abs(Math.sin(day * 12.9898 + 4.1) * 43758.5453) % 1;
    U.uCloudK.value.set((t * 6.5 + day * 3100) % AIR_SPAN, (t * 2.1 + day * 1700) % AIR_SPAN, .50 + .07 * r, 1);
  }
  function tile(rt, i, n = 1) {
    const s = rt.width / GRID; rt.scissorTest = n < GRID * GRID; rt.scissor.set((i % GRID) * s, Math.floor(i / GRID) * s, n < GRID ? s * n : rt.width, n < GRID ? s : s * Math.ceil(n / GRID)); draw(mat, rt);
  }
  function whole() { if (!ready) return; for (const rt of map.slice(0, 2)) tile(rt, 0, GRID * GRID); at = 0; lit.copy(U.uSunDir.value); show(); }
  function show() { U.uCloudA.value = map[0].texture; U.uCloudB.value = map[1].texture; U.uCloudMix.value = at / (GRID * GRID); }
  // 每帧画一格。水下看不见天的时候不画
  function update(seen) {
    if (!ready || !seen) return;
    if (size !== airTier().cloud) { targets(); wind(); whole(); return; }
    key.copy(U.uSunDir.value); if (key.distanceToSquared(lit) > .01) { wind(); whole(); return; }      // 睡了一觉、换了时辰：整张重画
    if (at === 0) { wind(); mat.uniforms.uSeed.value = Math.random(); lit.copy(key); }
    tile(map[2], at); if (++at >= GRID * GRID) { map.push(map.shift()); at = 0; }
    show();
  }
  return { prepare, retune, load, update, whole, draw, get ready() { return ready; }, get maps() { return map; }, get noise() { return noise; } };
})();
