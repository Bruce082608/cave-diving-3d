// =====================================================================
//  帕劳 · 海面、天穹、远岸
//  一张随镜头移动的同心网格铺到海平线。顶点按几组长浪起伏，细浪只扰动法线。
//  同一个着色器两面用：上面看是反光、浪花、透出来的浅滩颜色；下面看是斯涅尔窗和全反射。
// =====================================================================
const SEA_WAVES = [ // 方向 x、z，波长（米），振幅（米），速度系数
  [.62, -.78, 31, .115, 1], [.96, -.28, 17.5, .062, 1.05], [-.2, -.98, 11.3, .04, .95], [.45, -.89, 6.7, .021, 1.1], [.99, .1, 4.3, .012, 1],
];
const SEA_WAVE_GLSL = `
  uniform sampler2D uSeaBed;
  float seaDepth(vec2 p){ return texture2D(uSeaBed, p / 2560. + .5).r; }      // 海床高度（米）
  vec3 seaWave(vec2 p, float t, float calm){
    vec3 r = vec3(0.);
    ${SEA_WAVES.map(([x, z, L, A, s]) => { const l = Math.hypot(x, z), k = 2 * Math.PI / L, w = Math.sqrt(9.81 * k) * s; return `{ float f = dot(p, vec2(${(x / l * k).toFixed(5)}, ${(z / l * k).toFixed(5)})) - ${w.toFixed(4)} * t; float a = ${A.toFixed(4)} * calm; r.y += a * sin(f); r.xz += a * ${k.toFixed(5)} * cos(f) * vec2(${(x / l).toFixed(4)}, ${(z / l).toFixed(4)}); }`; }).join('\n    ')}
    return r;
  }`;
function seaWaveAt(x, z, t) {
  let y = 0;
  for (const [dx, dz, L, A, s] of SEA_WAVES) { const l = Math.hypot(dx, dz), k = 2 * Math.PI / L; y += A * Math.sin((x * dx + z * dz) / l * k - Math.sqrt(9.81 * k) * s * t); }
  const d = -WF.heightFast(x, z);
  return y * smooth(.1, 4, d);
}
const SeaSurface = (() => {
  let mesh, dome, land;
  const bed = { value: null };
  function depthMap(terrain) {
    // 每 4 m 一格的海床高度，给海面着色、判断浅滩和浪花
    const n = 640, a = new Float32Array(n * n), h = terrain.heights;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * 2 * 1280 + i * 2; a[j * n + i] = (h[o] + h[o + 1] + h[o + 1280] + h[o + 1281]) * .0025; }
    // 礁盘顶上的洞口不在高度图里，从水面看下去应是一个个深色的圆
    for (const c of game.world.holes) if (c.y < -.5) for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const u = Math.round((c.x + 1278) / 4) + i, v = Math.round((c.z + 1278) / 4) + j; if (Math.hypot(u * 4 - 1278 - c.x, v * 4 - 1278 - c.z) < c.r * .95) a[v * n + u] = Math.min(a[v * n + u], c.y - 24); }
    const t = new THREE.DataTexture(new Uint16Array(a.length).map((_, i) => THREE.DataUtils.toHalfFloat(a[i])), n, n, THREE.RedFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    bed.value = t;
  }
  function build(terrain) {
    depthMap(terrain);
    const rings = MOBILE_RENDER ? 84 : 150, sides = MOBILE_RENDER ? 96 : 180, pos = [], idx = [];
    for (let i = 0; i <= rings; i++) { const u = i / rings, r = i ? .35 * i + 4600 * Math.pow(u, 6.5) : 0; for (let j = 0; j < sides; j++) { const a = (j + (i % 2) * .5) / sides * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); } }
    for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
      const a = i * sides + j, b = i * sides + (j + 1) % sides, c = a + sides, d = b + sides;
      if (i % 2) idx.push(a, c, d, a, d, b); else idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const mat = waterShader({
      side: THREE.DoubleSide, transparent: true, uniforms: { uSeaBed: bed },
      vertexShader: `uniform float uTime; ${SEA_WAVE_GLSL}
      varying vec3 vW; varying float vCalm;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.);
        float d = length(position.xz), depth = max(0., -seaDepth(w.xz));
        vCalm = smoothstep(.1, 4., depth);
        w.y += seaWave(w.xz, uTime, vCalm).y * (1. - smoothstep(120., 420., d));
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
      fragmentShader: `${SEA_WAVE_GLSL}
      varying vec3 vW; varying float vCalm;
      vec2 ripple(vec2 p, float t, float far){
        vec2 g = vec2(0.);
        // 几层互相错开的细浪，远处逐层淡掉，免得闪
        for (int i = 0; i < 4; i++) {
          float s = pow(1.93, float(i)), a = float(i) * 2.1 + .6, k = exp(-far * .012 * s);
          vec2 d = vec2(cos(a), sin(a)), q = p * .42 * s + d * t * (.52 + .2 * float(i));
          float e = .06, c = cdVN(q);
          g += vec2(cdVN(q + vec2(e, 0.)) - c, cdVN(q + vec2(0., e)) - c) / e * (.085 / pow(s, .42)) * k;
        }
        return g;
      }
      void main(){
        vec3 V = vW - cameraPosition; float dist = length(V); vec3 rd = V / dist;
        float bedY = seaDepth(vW.xz), depth = max(.02, vW.y - bedY);
        vec3 w = seaWave(vW.xz, uTime, vCalm);
        float inMap = step(max(abs(vW.x), abs(vW.z)), 1278.);
        // 头顶是山的地方，水面在洞里：映不出天，只有一层薄薄的暗水，看得见水面上方的洞顶
        if (bedY > 2.5 && inMap > .5) {
          vec2 q = ripple(vW.xz, uTime, dist); float up = step(.5, uSeaFog.x), F = pow(1. - clamp(abs(rd.y), 0., 1.), 4.);
          gl_FragColor = vec4(mix(vec3(.010, .034, .040), vec3(.030, .060, .064), clamp(.5 + (q.x + q.y) * 3., 0., 1.)) * (.35 + uSkyLight.g * .5), mix((.10 + .45 * F) * (1. - smoothstep(18., 42., dist)), .34 + .5 * F, up));      // 从外海远远望过去，岛底下的这层不该看见
          return;
        }
        // 离水线的水平距离由高差除以坡度估出来。崖脚的高度图插值后会高出水面，那里不是浅滩
        float slope = length(vec2(seaDepth(vW.xz + vec2(3., 0.)), seaDepth(vW.xz + vec2(0., 3.))) - bedY) / 3.;
        float steep = smoothstep(.7, 2.4, slope), edgeD = abs(vW.y - bedY) / max(slope, .05);
        depth = mix(140., mix(depth, max(depth, 3.4), steep), inMap);
        vec2 g = w.xz * exp(-dist * .0016) + ripple(vW.xz, uTime, dist) * mix(.35, 1., vCalm);
        if (uSeaFog.x > .5) {
          // ---- 从水上看 ----
          // 三层细浪：六十一米一格、九米一格，再加两米多的碎纹。礁湖里平静，外海起劲；离岸越浅越平
          float off = max(max(-seaDepth(vW.xz + vec2(-42., 0.)), -seaDepth(vW.xz + vec2(0., 42.))), -seaDepth(vW.xz + vec2(-30., 30.))), brink = smoothstep(26., 70., off);      // 西、南两面近旁有没有深水
          float open = mix(.62, 1.12, max(inMap < .5 ? 1. : smoothstep(9., 60., -bedY), brink * .7)), calm = open * mix(.30, 1., vCalm);
          vec2 pw = vW.xz; mat2 tw = mat2(.8, .6, -.6, .8);
          vec4 A = texture2D(uWaveA, pw / 61.), B = texture2D(uWaveB, pw / 8.9 + .13), C = texture2D(uWaveB, tw * pw / 2.35 + uTime * vec2(.021, -.013));
          float gust = .72 + .62 * cdVN(pw * .016 + uTime * vec2(-.03, .04));       // 一阵阵的风，水面上看得出一片粗一片滑
          vec2 s = (A.xy + B.xy * gust + (C.xy * tw) * .62 * gust) * calm;
          float vary = (max(A.a - dot(A.xy, A.xy), 0.) + max(B.a - dot(B.xy, B.xy), 0.) * gust * gust + max(C.a - dot(C.xy, C.xy), 0.) * .38 * gust * gust) * calm * calm;
          s += w.xz * exp(-dist * .0016); vary += .0035 * (1. - exp(-dist * .0032));
          vec3 n = normalize(vec3(-s.x, 1., -s.y)), Vv = -rd, L = cdKeyDir();
          float cosI = max(dot(Vv, n), .015), sig = sqrt(vary + 2e-5);
          float F = .02 + .98 * pow(1. - cosI, 5. * exp(-2.69 * sig)) / (1. + 22.7 * pow(sig, 1.5));
          vec3 right = normalize(vec3(-rd.z, 0., rd.x)); vec2 fwd = normalize(rd.xz + 1e-5), tilt = vec2(dot(s, right.xz), dot(s, fwd));
          // 倒影：天是算出来的，岸、树、船从翻转镜头画的那张图里取，随波纹扭动，浪越碎抹得越长
          vec3 R = reflect(rd, n); R.y = abs(R.y) + .015 + sig * .22; R = normalize(R);
          vec3 refl = cdCloudOver(cdSkyBand(R), cdCloudsLod(R, 1.5 + sig * 16.), R) * mix(1., .93, min(sig * 4., 1.));
          if (uMirrorK.w > 0.) {
            vec4 h = uMirrorM * vec4(vW.x, 0., vW.z, 1.); vec2 uv = h.xy / h.w * .5 + .5;
            vec2 off = vec2(tilt.x * .42, tilt.y * .85) * uMirrorK.z * .5 / (1. + 1.2 / (dist * .25 + .2));
            off = clamp(off, -.16, .16); float sm = (sig * .55 + .004) * uMirrorK.z * .5, lod = log2(1. + sig * 60.); vec4 m = vec4(0.);
            for (int i = 0; i < 5; i++) { float k = float(i) - 2.; m += textureLod(uMirror, clamp(uv + off + vec2(0., k * sm * .5), .002, .998), lod) * (i == 2 ? .32 : i == 1 || i == 3 ? .22 : .12); }
            m.a *= smoothstep(-.12, .0, min(uv.x + off.x, 1. - uv.x - off.x) + .10);
            refl = refl * (1. - m.a) + m.rgb;
          }
          // 太阳铺在海面上的一路碎金：按每一点附近波面朝向的分布算，近处是一粒粒闪光，远处连成一条光带
          vec3 H = normalize(L + Vv); vec2 zh = -H.xz / max(H.y, .05) - s; float v2 = vary + 5e-4;
          float D = exp(-dot(zh, zh) / (2. * v2)) / (6.2832 * v2), hy = H.y * H.y;
          float shade = cdSunShade(vW + vec3(0., .05, 0.)), veil = cdCloudShade(vW); 
          float glint = D * (.02 + .98 * pow(1. - max(dot(Vv, H), 0.), 5.)) / (4. * hy * hy * max(Vv.y + .06, .10)) * max(L.y + .02, 0.);
          vec3 spark = uKeyLight * shade * veil * min(glint, 34.) * smoothstep(-.02, .06, L.y);
          // 水色：看得见底的近处交给真实海床；看不见的远处按水深配色
          vec3 deep = vec3(.0030, .036, .088), mid = vec3(.004, .105, .165), shoal = vec3(.050, .335, .330), edge = vec3(.34, .50, .41);
          float dd = depth / max(Vv.y + .32, .32);
          vec3 body = mix(shoal, mid, smoothstep(3.5, 17., dd)); body = mix(body, deep, smoothstep(14., 46., dd)); body = mix(edge, body, smoothstep(.0, 3.6, dd));
          // 礁石和海草在水色里显出暗斑
          float spots = cdVN(vW.xz * .045) * .6 + cdVN(vW.xz * .13) * .4;
          body *= 1. - .42 * smoothstep(.5, .72, spots) * smoothstep(26., 4., depth) * smoothstep(1.2, 3.4, depth);
          float sun = max(L.y, 0.);
          body *= uSeaSky * (.66 + .56 * mix(.45, 1., shade) * mix(.42, 1., veil) * sun) * 1.08;
          // 逆光时阳光从浪背里透出来，一道道翠绿
          float back = pow(max(dot(rd, normalize(vec3(L.x, .0, L.z) + 1e-4)), 0.), 3.), crestH = clamp((w.y + A.z * .8 + B.z) * 5., 0., 1.);
          body += uKeyLight * veil * vec3(.010, .125, .105) * (back * crestH * .9 + .10 * max(tilt.y, 0.) * 3.) * mix(.5, 1., smoothstep(40., 4., depth));
          // 折射：抄下来的水下画面随波纹晃。落在水面以外的取样退回原处
          vec2 suv = gl_FragCoord.xy * uMirrorK.xy; vec4 U0 = texture2D(uUnder, suv); float thick = max(U0.a - dist, 0.);
          vec2 sb = w.xz * .8 + (A.xy + textureLod(uWaveB, pw / 8.9 + .13, 2.6).xy * .7) * calm;       // 水底只跟着大一点的波晃，碎纹不管
          vec2 bend = vec2(dot(sb, right.xz), -dot(sb, fwd)) * min(thick, 4.) * uMirrorK.z * .075 / (1. + dist * .30);
          vec4 U1 = texture2D(uUnder, clamp(suv + bend, .001, .999)); if (U1.a < dist - .02) U1 = U0;
          float clear = exp(-dist * .0055) * (1. - smoothstep(${SeaStream.reach.toFixed(1)} * .5, ${SeaStream.reach.toFixed(1)} * .86, dist)) * (1. - smoothstep(24., 60., depth / max(-rd.y, .05))) * step(U1.a, 4000.);
          vec3 col = mix(body, U1.rgb, clear) * mix(.34, 1., smoothstep(.0, .75, uSolar.x));       // 太阳低了，水底先暗下来
          // ---- 泡沫 ----
          float touchD = U0.a < 4000. ? thick * max(-rd.y, .02) : 9., near = smoothstep(2.4, .5, thick);         // 正下方到实物的距离：贴着沙滩、崖脚、木桩、船舷的地方都小
          float sd = min(steep > .5 ? 99. : depth / max(slope, .045), 60.);         // 到水边的水平距离
          sd = mix(min(sd, touchD / max(slope, .06)), sd, smoothstep(50., 90., dist));
          vec3 T1 = texture2D(uFoam, vW.xz / 5.1 + s * .10 + uTime * vec2(.006, .004)).rgb, T2 = texture2D(uFoam, tw * vW.xz / 2.2 - s * .12 - uTime * vec2(.008, .003)).rgb;
          float web = T1.r * .62 + T2.r * .38, bub = T1.g * .6 + T2.g * .4, hug = 0., sheet = 0.;
          // 一道接一道涌上岸的浪：前沿是一条亮边，身后拖着慢慢散开的泡沫网
          float wob = cdVN(vW.xz * .13) * 5. + cdVN(vW.xz * .41 + 9.) * 1.6;
          for (int i = 0; i < 3; i++) {
            float ph = fract(uTime * .062 + float(i) * .3333 + cdVN(vW.xz * .021 + float(i) * 7.) * .22), at = mix(13., -.5, 1. - pow(1. - ph, 1.5)) + (wob - 3.3) * .42, d = sd - at, str = smoothstep(0., .28, ph) * smoothstep(1., .84, ph);
            hug = max(hug, str * exp(-d * d / (d < 0. ? .05 + .10 * ph : .5 + 2.6 * ph)));
            sheet = max(sheet, str * smoothstep(0., .4, d) * exp(-max(d, 0.) / (1.4 + 3.2 * ph)) * .72);
          }
          float beach = (1. - steep) * smoothstep(16., 9., sd) * smoothstep(1.5, .7, depth); hug *= beach; sheet *= beach;
          float rim = smoothstep(.34, .03, touchD + .10 * sin(uTime * 1.1 + cdVN(vW.xz * .5) * 7.) * (.4 + bub)) * near;
          // 外礁：涌浪撞上礁脊碎成白浪，再一条条滚进礁湖
          float reefZ = smoothstep(4.6, 2.2, depth) * smoothstep(.7, 1.5, depth) * brink * (1. - steep);
          float run = fract((vW.z + (cdVN(vW.xz * vec2(.022, .05)) - .5) * 26.) / 21. + uTime * .115), roll = exp(-run * 5.) * smoothstep(0., .05, run) * smoothstep(.30, .62, cdVN(vW.xz * vec2(.017, .03) + vec2(3., uTime * .05)));
          float surf = reefZ * (roll * 1.5 + .34 * smoothstep(.5, .8, cdVN(vW.xz * .09 + vec2(uTime * .13, -uTime * .3))));
          float caps = smoothstep(.20, .42, (w.y + A.z * 1.6) * open * gust) * smoothstep(.75, 1.05, open) * .34;
          float amount = max(max(hug * 1.25, sheet), max(rim * .95, max(surf, caps))) * inMap; amount = max(amount, rim * .95);
          float lace = smoothstep(1. - amount, 1.34 - amount * .72, web * .80 + T1.b * .22 + .10), froth = clamp(max(lace * smoothstep(0., .12, amount), smoothstep(.72, 1.15, amount)) * (.74 + .34 * bub), 0., 1.);
          vec3 white = (uKeyLight * (.30 + .52 * max(dot(normalize(vec3(-s.x * 2.4 - (T1.r - .4) * .5, 1., -s.y * 2.4 + (T2.r - .4) * .5)), L), 0.)) * shade * veil + uSkyLight * 1.05) * vec3(.93, .97, .98) * (.80 + .24 * web);
          col = mix(col, col * 1.18 + white * .10, smoothstep(.02, .5, amount) * .5);       // 泡沫底下的水被气泡搅得发亮
          col = col * (1. - F) + refl * F + spark * (1. - froth);
          col = mix(col, white, froth * .94);
          col = mix(col, cdHaze(rd), 1. - exp(-dist * .00030));
          gl_FragColor = vec4(col, 1.);
          return;
        }
        // ---- 从水下往上看 ----
        // 隔着几十米水，水面的波纹、云影和天窗的边都散成一片柔光，不能还留着一道清楚的线
        float veil = smoothstep(12., 58., dist), hold = 1. - smoothstep(30., 84., dist);
        if (hold <= .002) discard;
        g *= 1. - .85 * veil;
        vec3 n = normalize(vec3(g.x * 1.25, -1., g.y * 1.25));
        vec3 T = refract(rd, n, 1.333);
        float cosI = clamp(dot(rd, -n), 0., 1.);
        vec3 inner = cdSeaBody(vW, reflect(rd, n), 1.) * 1.25;       // 全反射：映出水体自己的颜色
        vec3 col = inner;
        if (dot(T, T) > 0.) {
          float F = .02 + .98 * pow(1. - cosI, 5.);
          float e = clamp(T.y, 0., 1.);
          vec3 sky = cdCloudOver(cdSkyBand(T), mix(cdClouds(T), cdCloudsLod(T, 6.), veil), T) * (1.1 + 1.5 * uSolar.x) + cdDiscs(T) * 1.4 + uKeyLight * .5 * pow(max(dot(T, uSunDir), 0.), 26.);
          col = mix(inner, sky, (1. - F) * smoothstep(0., mix(.1, 1., veil), e));
        }
        // 浪底的亮纹
        col += uSeaSun * .028 * pow(max(0., 1. - abs(dot(n.xz, uSeaSunW.xz) * 5.)), 8.) * smoothstep(60., 0., dist);
        gl_FragColor = vec4(cdWater(col, vW, 1.), hold);
      }`,
    });
    mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.name = 'sea';
    scene.add(mesh);
    // 水下的背景：没有东西的方向是一片有深浅的蓝
    dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 24), waterShader({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); gl_Position = p.xyww; gl_Position.z = p.w * .999999; }',
      fragmentShader: 'varying vec3 vD; void main(){ vec3 rd = normalize(vD); vec3 c = cdSeaFog(cameraPosition, rd, 500., 0.); if (uFlood > 0.) c = mix(c, max(c, CD_FLOOD_FOG), uFlood); gl_FragColor = vec4(c, 1.); }',
    }));
    dome.frustumCulled = false; dome.renderOrder = 5; dome.name = 'blue';
    scene.add(dome);
  }
  // 远处的陆地与岛：由高度图直接铺一层粗网格，近处让给精细网格
  function buildFar(terrain) {
    const step = 4, pos = [], nor = [], ground = [], tint = [], idx = [], ids = new Map(), W = Math.floor(2556 / step);
    const vert = (i, j) => {
      const id = j * 4096 + i; if (ids.has(id)) return ids.get(id);
      const x = -1278 + i * step, z = -1278 + j * step, [h, gx, gz] = WF.ground(x, z), m = WF.masks(x, z), l = Math.hypot(1, gx, gz), ny = 1 / l;
      pos.push(x, h - .5, z); nor.push(-gx / l * 127, ny * 127, -gz / l * 127, 0);
      const up = h > .15;
      ground.push(up ? 255 * m[2] * smooth(.5, .8, ny) : 255 * clamp(m[3], 0, 1), up ? 0 : 255 * m[1], up ? 255 * clamp(m[1] * smooth(.45, .8, ny) * 1.2, 0, 1) : 255 * m[2], 0);
      tint.push(238, 238, 238, 255 * clamp(.62 + .38 * ny, 0, 1));
      const k = ids.size; ids.set(id, k); return k;
    };
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = -1278 + i * step, z = -1278 + j * step;
      const h = Math.max(WF.heightFast(x, z), WF.heightFast(x + step, z), WF.heightFast(x, z + step), WF.heightFast(x + step, z + step));
      if (h < -2.5) continue;
      const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nor), 4, true));
    g.setAttribute('ground', new THREE.BufferAttribute(new Uint8Array(ground), 4, true)); g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(tint), 4, true));
    g.setIndex(idx);
    const mat = seaGroundMaterial(true), patch = mat.onBeforeCompile;
    mat.onBeforeCompile = s => { patch(s); s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n if (length(vCdW.xz - cameraPosition.xz) < ${(SeaStream.reach - 14).toFixed(1)}) discard;`); };
    land = new THREE.Mesh(g, mat); land.frustumCulled = false; land.name = 'farland';
    land.matrixAutoUpdate = false;
    scene.add(land);
    // 海平线上的远岛，三层淡影
    const rnd = mulberry32(77), P = [], C = [], I = [];
    for (let k = 0; k < 26; k++) {
      const a = (k / 26 + rnd() * .03) * Math.PI * 2, D = 2300 + rnd() * 1900, w = 90 + rnd() * 340, h = 40 + rnd() * 150;
      if (Math.sin(a) < -.86 || rnd() < .28) continue;
      const cx = Math.cos(a) * D, cz = Math.sin(a) * D - 500, px = -Math.sin(a), pz = Math.cos(a), n = 22, o = P.length / 3;
      for (let i = 0; i <= n; i++) {
        const t = i / n * 2 - 1, y = h * Math.pow(Math.max(0, 1 - t * t), .6) * (.62 + .38 * Math.sin(i * 1.7 + k) * Math.sin(i * .61 + k * 2));
        P.push(cx + px * w * t, -3, cz + pz * w * t, cx + px * w * t, Math.max(-3, y), cz + pz * w * t);
        for (let q = 0; q < 2; q++) C.push(.05, .085, .045);
        if (i) I.push(o + i * 2 - 2, o + i * 2 - 1, o + i * 2, o + i * 2, o + i * 2 - 1, o + i * 2 + 1);
      }
    }
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); f.setAttribute('aCol', new THREE.Float32BufferAttribute(C, 3)); f.setIndex(I);
    const isles = new THREE.Mesh(f, waterShader({ side: THREE.DoubleSide,
      vertexShader: 'attribute vec3 aCol; varying vec3 vC, vW; void main(){ vC = aCol; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec3 vC, vW; void main(){ vec3 d = vW - cameraPosition; float l = length(d); vec3 c = vC * (uSkyLight * 1.6 + uKeyLight * .55) * (.8 + .4 * cdVN(vW.xz * .03 + vW.y * .05)); gl_FragColor = vec4(mix(c, cdHaze(d / l), 1. - exp(-l * .00052)), 1.); }' }));
    isles.frustumCulled = false; isles.name = 'isles'; land.add(isles);
  }
  function buildSkyDome() {
    const m = buildSky();
    m.geometry.dispose(); m.geometry = new THREE.SphereGeometry(100, 48, 24);
    m.material.vertexShader = 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); gl_Position = p.xyww; gl_Position.z = p.w * .9999995; }';
    m.material.fragmentShader = m.material.fragmentShader.replace('cdSky(normalize(vD), true)', 'mix(cdSky(normalize(vD), true), cdHaze(normalize(vD)), smoothstep(.09, -.01, normalize(vD).y))');
    return m;
  }
  const FAR_AIR = 5200, FAR_WATER = 190;
  function update(p) {
    const above = SEA.air;
    mesh.position.set(Math.round(p.x / 4) * 4, 0, Math.round(p.z / 4) * 4);
    dome.position.copy(p); dome.visible = !above;
    land.visible = above;
    const far = above ? FAR_AIR : FAR_WATER;
    if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); }
  }
  return { build, buildFar, buildSkyDome, update, bed, get mesh() { return mesh; }, get dome() { return dome; }, get land() { return land; } };
})();
