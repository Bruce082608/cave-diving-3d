// =====================================================================
//  帕劳 · 云：信风带的积云，真的有厚度
//  沿视线在 900–2500 m 的云层里走一遍，朝太阳方向再走几步算自己挡自己的影子，结果压进一张半球贴图。
//  贴图每帧只画一小格，画满一整张再和上一张淡接。天空、海面倒影、水下抬头看到的天、云影都从这里取。
// =====================================================================
const SeaSky = (() => {
  const SIZE = { low: 384, medium: 640, high: 1280, ultra: 1536, extreme: 2048 }, GRID = 8, SPAN = 14000;
  let map = [], cam, quad, holder, mat, at = 0, ready = false, lit = new THREE.Vector3(9, 0, 0), hurry = 0;
  const key = new THREE.Vector3();
  async function load() {
    if (!SeaPack.has('sky/noise.bin')) return;
    const [raw, w] = await Promise.all([SeaPack.bytes('sky/noise.bin'), SeaPack.image('sky/weather.webp', false)]);
    const noise = new THREE.Data3DTexture(raw, 64, 64, 64); noise.format = THREE.RGFormat; noise.type = THREE.UnsignedByteType; noise.minFilter = noise.magFilter = THREE.LinearFilter; noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping; noise.unpackAlignment = 1; noise.needsUpdate = true;
    const weather = new THREE.Texture(w); weather.wrapS = weather.wrapT = THREE.RepeatWrapping; weather.flipY = false; weather.minFilter = THREE.LinearMipmapLinearFilter; weather.needsUpdate = true; U.uWeather.value = weather;
    const n = SIZE[SETTINGS.quality] || 1024, type = post.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    map = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(n, n, { type, depthBuffer: false, stencilBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }));
    mat = waterShader({ depthTest: false, depthWrite: false, uniforms: { tNoise: { value: noise }, uSize: { value: n }, uSeed: { value: 0 } }, defines: { ...DEFINES(), STEPS: { low: 54, medium: 76, high: 116, ultra: 136, extreme: 160 }[SETTINGS.quality] || 116 },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */`
      uniform highp sampler3D tNoise; uniform float uSize, uSeed;
      const float LOW = 900., HIGH = 2500., ER = 6371000.;
      float hash(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      float density(vec3 p, float h, bool fine){
        vec4 w = textureLod(uWeather, (p.xz - uCloudK.xy) / ${SPAN.toFixed(1)}, 0.);
        float cov = smoothstep(uCloudK.z, uCloudK.z + .34, w.r); if (cov <= .01) return 0.;
        float top = mix(.22, 1., cov * (.25 + .75 * w.g)), prof = smoothstep(0., .07, h) * smoothstep(top, top * .42, h);
        vec3 q = p - vec3(uCloudK.x, 0., uCloudK.y) * 1.15;
        float b = textureLod(tNoise, q / vec3(3100., 2500., 3100.), 0.).r;
        float d = clamp((b * prof - (1. - cov) * .82) / (1. - (1. - cov) * .82), 0., 1.);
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
          float d = density(p, h, true), st = d > .001 ? max(clamp(8. / d, dt * .36, dt * 1.5), dt * 1.5 * (1. - T)) : dt * .9;       // 云越浓步子越小，边缘才细；薄雾里照常走，免得步数用光
          t += st; done = t; if (d <= .001) { miss++; continue; } miss = 0;
          float od = 0., s = 34.;
          for (int k = 0; k < 6; k++) { vec3 u = p + L * s; od += density(u, (u.y + dot(u.xz, u.xz) / (2. * ER) - LOW) / (HIGH - LOW), k < 2) * s * .62; s *= 1.82; }
          od *= .030;
          // 光在云里来回弹：直射按两档衰减，深处还剩一点柔光；薄边迎光面反而略暗
          float lit = ph0 * exp(-od) + .52 * ph1 * exp(-od * .30) + .20 * exp(-od * .09); lit *= 1. - .55 * exp(-d * 9.) * (1. - max(mu, 0.));
          float amb = mix(.38, 1., clamp(h * 1.25, 0., 1.)) * (.55 + .45 * exp(-d * 2.2));
          float ext = d * .030, e = exp(-ext * st), g = T * (1. - e);
          sun += g * lit; sky += g * amb; far += g * t; T *= e; if (T < .012) break;
        }
        float A = 1. - T; far /= max(A, 1e-3);
        gl_FragColor = vec4(sun * .5, sky, A * (1. - exp(-pow(far / 30000., 1.35))), A);
      }` });
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; holder = new THREE.Scene(); holder.add(quad); cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    ready = true; wind(); whole();
  }
  function wind() { const t = game.t + (game.clockMinutes || 0) * 4; U.uCloudK.value.x = (t * 7.5) % SPAN; U.uCloudK.value.y = (t * 2.4) % SPAN; }
  function tile(rt, i, n = 1) {
    const s = rt.width / GRID, old = renderer.getRenderTarget(), auto = renderer.autoClear;
    rt.scissorTest = n < GRID * GRID; rt.scissor.set((i % GRID) * s, Math.floor(i / GRID) * s, n < GRID ? s * n : rt.width, n < GRID ? s : s * Math.ceil(n / GRID));
    renderer.autoClear = false; renderer.setRenderTarget(rt); renderer.render(holder, cam); renderer.setRenderTarget(old); renderer.autoClear = auto;
  }
  function whole() { if (!ready) return; for (const rt of map.slice(0, 2)) tile(rt, 0, GRID * GRID); at = 0; lit.copy(U.uSunDir.value); show(); }
  function show() { U.uCloudA.value = map[0].texture; U.uCloudB.value = map[1].texture; U.uCloudMix.value = at / (GRID * GRID); U.uCloudK.value.w = 1; }
  // 每帧画几格。看不见天的深水和洞里不画
  function update() {
    if (!ready || !SEA.air && (camera.position.y < -24 || SEA.inside)) return;
    key.copy(U.uSunDir.value); if (key.distanceToSquared(lit) > .01) { wind(); whole(); return; }      // 睡了一觉、换了时辰：整张重画
    if (at === 0) { wind(); mat.uniforms.uSeed.value = Math.random(); lit.copy(key); }
    const n = SEA.air ? 1 : at % 2 ? 0 : 1; if (n) tile(map[2], at);
    if (++at >= GRID * GRID) { map.push(map.shift()); at = 0; }
    show();
  }
  return { load, update, whole, get ready() { return ready; }, get maps() { return map; } };
})();
