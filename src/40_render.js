// =====================================================================
//  渲染：渲染器、程序纹理、水体着色（吸收/雾/手电体积散射/日光/焦散）、后期
// =====================================================================
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: MOBILE_RENDER ? 'low-power' : 'high-performance', stencil: false });
applyRecommendedQuality(renderer.getContext());
// 每根棒占一个浮点像素，数量变化无需重新编译场景材质。
function glowTexture(rows=1) {
  const t=new THREE.DataTexture(new Float32Array(256*rows*4),256,rows,THREE.RGBAFormat,THREE.FloatType);
  t.needsUpdate=true;
  return t;
}
const GLOW_GLSL = `
uniform highp sampler2D uGlow;
uniform int uGlowCount;
vec3 cdGlowCol(int i) { return texelFetch(uGlow, ivec2(i, 1), 0).rgb; }
vec4 cdGlow(int i) { return texelFetch(uGlow, ivec2(i % 256, i / 256), 0); }
`;
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.shadowMap.enabled = Q().shadow > 0;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.info.autoReset = true;

const scene = new THREE.Scene();
// 场景根和世界组从不移动。关掉它们的自动矩阵，免得每帧连带重算上千个静态物体的世界矩阵；
// 会动的物体仍各自更新（matrixAutoUpdate 默认开）。
scene.matrixAutoUpdate = false;
scene.background = new THREE.Color(0, 0, 0);
const camera = new THREE.PerspectiveCamera(SETTINGS.fov, 16 / 9, 0.05, 160);
camera.rotation.order = 'YXZ';
scene.add(camera);

// ---------- 程序纹理 ----------
function makeTileNoise(seed) {
  const rnd = mulberry32(seed);
  const G = new Float32Array(256 * 256);
  for (let i = 0; i < G.length; i++) G[i] = rnd();
  return (x, y, P) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const x0 = ((xi % P) + P) % P, y0 = ((yi % P) + P) % P, x1 = (x0 + 1) % P, y1 = (y0 + 1) % P;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = G[x0 + y0 * 256], b = G[x1 + y0 * 256], c = G[x0 + y1 * 256], d = G[x1 + y1 * 256];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
function genTextures() {
  const S = MOBILE_RENDER ? 256 : 512;
  const n1 = makeTileNoise(11), n2 = makeTileNoise(23), n3 = makeTileNoise(37);
  const fbm = (n, u, v, P0, oct) => { let s = 0, a = 0.5, P = P0, t = 0; for (let o = 0; o < oct; o++) { s += a * n(u * P, v * P, P); t += a; a *= 0.5; P *= 2; } return s / t; };
  const rockH = new Float32Array(S * S), rockC = new Uint8Array(S * S * 4);
  const siltH = new Float32Array(S * S), siltC = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = x + y * S;
    const h = fbm(n1, u, v, 4, 6);
    const pitN = n2(u * 64, v * 64, 64) * 0.7 + n2(u * 128, v * 128, 128) * 0.3;
    const pit = smooth(0.66, 0.8, pitN);
    const rid = 1 - Math.abs(2 * fbm(n3, u, v, 5, 4) - 1);
    const vein = smooth(0.92, 0.985, rid);
    const grain = n2(u * 256, v * 256, 256) - 0.5;
    const lum = clamp(0.78 + 0.5 * (h - 0.5) - 0.28 * pit + 0.22 * vein + grain * 0.07, 0, 1);
    rockH[i] = h * 0.9 - pit * 0.35 + vein * 0.06 + grain * 0.05;
    rockC[i * 4] = clamp(lum * 1.02, 0, 1) * 255; rockC[i * 4 + 1] = lum * 255; rockC[i * 4 + 2] = clamp(lum * 0.95, 0, 1) * 255; rockC[i * 4 + 3] = 255;
    const s = fbm(n2, u, v, 8, 5);
    const rip = Math.sin((v * 10 + fbm(n1, u, v, 4, 3) * 3) * Math.PI * 2) * 0.5 + 0.5;
    const fine = n3(u * 256, v * 256, 256) - 0.5;
    const sl = clamp(0.86 + 0.16 * (s - 0.5) + 0.04 * rip + fine * 0.05, 0, 1);
    siltH[i] = s * 0.5 + rip * 0.12 + fine * 0.04;
    siltC[i * 4] = sl * 255; siltC[i * 4 + 1] = sl * 0.97 * 255; siltC[i * 4 + 2] = sl * 0.92 * 255; siltC[i * 4 + 3] = 255;
  }
  const toNormal = (H, strength) => {
    const out = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const l = H[((x - 1 + S) % S) + y * S], r = H[((x + 1) % S) + y * S], d = H[x + ((y - 1 + S) % S) * S], u = H[x + ((y + 1) % S) * S];
      let nx = (l - r) * strength, ny = (d - u) * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
      const i = (x + y * S) * 4;
      out[i] = (nx * 0.5 + 0.5) * 255; out[i + 1] = (ny * 0.5 + 0.5) * 255; out[i + 2] = (nz * 0.5 + 0.5) * 255; out[i + 3] = 255;
    }
    return out;
  };
  const mk = (data) => {
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = Math.min(MOBILE_RENDER ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    return t;
  };
  return { rock: mk(rockC), rockN: mk(toNormal(rockH, 9)), silt: mk(siltC), siltN: mk(toNormal(siltH, 5)) };
}

// ---------- 共享 uniform ----------
// 每座天坑只保留一小组灯位；入口间距大于视距，不必为每盏灯增加场景光源。
const solarDocks = [], DOCK_LIGHT_COUNT = 9;
const emptyDockLights = Array.from({length: DOCK_LIGHT_COUNT}, () => new THREE.Vector3(0, -90, 0));
const U = {
  uTime: { value: 0 },
  uPxScale: { value: 0.0014 },
  uCen: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uLPos: { value: new THREE.Vector3() },
  uLDir: { value: new THREE.Vector3(0, 0, -1) },
  uLCone: { value: new THREE.Vector2(0.97, 0.995) },
  uLCol: { value: new THREE.Vector3() },
  uScat: { value: 0.03 },
  uFogDen: { value: 0.028 },
  uAbyssDark: { value: 0 },
  uFall: { value: new THREE.Vector4(0,0,0,-1) }, // 鲸落中心与唤醒时间
  uFluorite: { value: Array.from({length: 3}, () => new THREE.Vector4(0,0,0,0)) },
  uSiltScat: { value: 0 },   // 淤泥带来的额外散射（带泥色）
  uTurb: { value: 0 },       // 淤泥的消光系数：灯光和视线都穿不透
  uAbsorb: { value: new THREE.Vector3(0.13, 0.036, 0.026) },
  uDayCol: { value: new THREE.Vector3(0.55, 1.25, 1.35) },
  uSolar: { value: new THREE.Vector4(1, 0, 0, 0) }, // 白昼、霞光、夜色、栈桥灯开度
  uSunDir: { value: new THREE.Vector3(0, .92, .392) },
  uKeyLight: { value: new THREE.Vector3(1.55, 1.45, 1.25) },
  uSkyLight: { value: new THREE.Vector3(.32, .4, .52) },
  uSkyTop: { value: new THREE.Vector3(.17, .39, .84) },
  uHorizon: { value: new THREE.Vector3(.72, .8, .88) },
  uDockLights: { value: emptyDockLights },
  uCamDay: { value: 0 },
  uBeamLoss: { value: 0 },  // 无天光水域中，手电到物体的额外光程损耗
  // 灯头近光、光斑反弹光（位置 + 强度）与手电外圈散光（内外锥余弦），只在材质里按漫反射计算
  uSpill: { value: new THREE.Vector4() }, uSpillCol: { value: new THREE.Vector3() },
  uBounce: { value: new THREE.Vector4() }, uBounceCol: { value: new THREE.Vector3() },
  uCorona: { value: new THREE.Vector4(0.73, 0.97, 0, 0) }, uCoronaCol: { value: new THREE.Vector3() },
  // 同局最多三名队友。单人时计数恒为零，不采样远端光柱。
  uPeerCount: {value:0},
  uPeerLamp: {value:Array.from({length:3},()=>new THREE.Vector4())}, // 灯头、轴向截止距离
  uPeerAxis: {value:Array.from({length:3},()=>new THREE.Vector4())}, // 方向、外锥斜率
  uPeerRGB: {value:Array.from({length:3},()=>new THREE.Vector3())},
  uGlow: { value: glowTexture(3) },   // 第 0 行位置和亮度，第 1 行光晕颜色，第 2 行照在岩壁上的颜色
  uGlowCount: { value: 0 },
  uHalo: { value: HALO_Y },
  uHall: { value: 0 },
  uFlood: { value: 0 },      // 自由观察模式的全局照明（0 关 … 1 开，切换时渐变）
  uRock: { value: null }, uRockN: { value: null }, uSilt: { value: null }, uSiltN: { value: null },
};
Object.assign(U, SEA ? SEA.uniforms() : airUniforms());

// 游戏绝对分钟；以太阳高度调色，跨午夜、休息跳时或读档都不依赖上一帧。
// dayAt / cdDay 仍表示井口可见度；只在 uDayCol 中计入一次天光强度，避免夜间自动曝光反向提亮。
function updateDaylight(minutes) {
  const a = (minutes % 1440 - 360) * (Math.PI / 720);
  const east = Math.cos(a), arc = Math.sin(a), h = .92 * arc;
  U.uSunDir.value.set(east, h, Math.sqrt(1 - .92 * .92) * arc);
  const day = smooth(.005, .51, h), night = 1 - smooth(-.24, .035, h);
  const glow = (1 - day) * (1 - night), dusk = .5 - .5 * east;
  const lamps = 1 - smooth(-.055, .16, h);
  U.uSolar.value.set(day, glow, night, lamps);
  // 线性空间：晨雾偏粉，傍晚为橙红与紫蓝；日落后保留冷色月光。
  U.uSkyTop.value.set(.17 * day + (.106 - .038 * dusk) * glow + .006 * night,
    .39 * day + (.143 - .064 * dusk) * glow + .014 * night, .84 * day + .30 * glow + .046 * night);
  U.uHorizon.value.set(.72 * day + 1.05 * glow + .042 * night,
    .8 * day + (.43 - .18 * dusk) * glow + .072 * night, .88 * day + (.31 - .18 * dusk) * glow + .133 * night);
  U.uSkyLight.value.set(.32 * day + .26 * glow + .038 * night,
    .40 * day + (.176 - .045 * dusk) * glow + .066 * night, .52 * day + .187 * glow + .119 * night);
  const sun = smooth(0, .32, h), moon = smooth(0, .34, -h);
  U.uKeyLight.value.set(1.55 * sun + .043 * moon, (.62 + .83 * day) * sun + .075 * moon,
    (.24 + 1.01 * day) * sun + .135 * moon);
  U.uDayCol.value.set(.55 * day + .21 * glow + .014 * night,
    1.25 * day + .29 * glow + .055 * night, 1.35 * day + .38 * glow + .106 * night);

  let best = Infinity, lights = emptyDockLights;
  if (lamps > 0) for (const set of solarDocks) {
    const d2 = set[0].distanceToSquared(camera.position);
    if (d2 < best) { best = d2; lights = set; }
  }
  U.uDockLights.value = lights;
}
// 泥沙的远景团雾、近景颗粒与体积散射共用同一反射色。吸收改变亮度，不再把远处的沙染绿。
const SILT_LIGHT_GLSL = /* glsl */`
vec3 cdSand(vec3 light){
  float energy = dot(light, vec3(.2126, .7152, .0722));
  // 线性空间里让红绿更接近，避免色调映射把远景和光束边缘压成橙褐色。
  return vec3(1.02, .89, .46) * energy;
}
vec3 cdLitSand(vec3 flash, vec3 ambient, float spot){
  // 即使远处的直射光变弱，光锥内的泥沙也用同一反射色，避免天光又把它染绿。
  vec3 sand = cdSand(flash);
  float lit = max(smoothstep(0., .04, sand.g), spot * smoothstep(0., .001, sand.g));
  return sand + mix(ambient, cdSand(ambient), lit);
}`;


// 天坑最深约 22 米。下层洞厅与井口在平面上重合时，岩层仍应遮住天光。
// 地形、水雾和悬浮物共用曲线，潜水员的环境判断见 dayAt。
const DAY_FADE_Y = -26, DAY_END_Y = -72;
const DAYLIGHT_GLSL = SEA ? SEA_DAYLIGHT_GLSL : /* glsl */`
float cdDayFade(float y){
  return smoothstep(${DAY_END_Y.toFixed(1)}, ${DAY_FADE_Y.toFixed(1)}, y);
}
float cdDay(vec3 p){
  if (p.y > 0.0) return 1.0;
  float fade = cdDayFade(min(p.y, cameraPosition.y));
  if (fade <= 0.0) return 0.0;
  float o = 1e6;
  for (int i = 0; i < 6; i++) {
    vec4 c = uCen[i];
    if (c.z > 0.0) o = min(o, max(length(p.xz - c.xy) - c.z, 0.0));
  }
  return fade * exp(-o * 0.13 + p.y * 0.028);
}`;

const WATER_GLSL = regionGLSL('water', /* glsl */`
uniform float uTime;
uniform float uPxScale;
uniform vec4 uCen[6];
uniform vec3 uLPos; uniform vec3 uLDir; uniform vec2 uLCone; uniform vec3 uLCol;
uniform float uScat; uniform float uFogDen; uniform vec3 uAbsorb; uniform vec3 uDayCol; uniform float uCamDay;
uniform float uBeamLoss;
uniform float uAbyssDark;
uniform vec4 uFall;
uniform vec4 uFluorite[3];
uniform float uSiltScat; uniform float uTurb;
uniform vec4 uSpill, uBounce, uCorona; uniform vec3 uSpillCol, uBounceCol, uCoronaCol;
${SILT_LIGHT_GLSL}
const float CD_ABYSS_HORIZON = 36.0;
uniform int uPeerCount;
uniform vec4 uPeerLamp[3], uPeerAxis[3];
uniform vec3 uPeerRGB[3];
${GLOW_GLSL} uniform float uHalo;
uniform float uFlood;
uniform float uHall;
uniform vec4 uSolar;
uniform vec3 uSunDir, uKeyLight, uSkyLight, uSkyTop, uHorizon;
uniform vec3 uDockLights[${DOCK_LIGHT_COUNT}];
const vec3 CD_LAMP = vec3(1., .46, .145);
// 日月交替时直射强度已经降至零，阴影不会瞬间翻面。
vec3 cdKeyDir(){ return uSunDir.y >= 0. ? uSunDir : -uSunDir; }
vec3 cdLampFill(vec3 p, vec3 n){
  if (uSolar.w <= 0. || p.y < -2. || distance(p, uDockLights[0]) > 26.) return vec3(0.);
  float light = 0.;
  for (int i = 0; i < ${DOCK_LIGHT_COUNT}; ++i) {
    vec3 l = uDockLights[i] - p;
    float d2 = dot(l,l);
    if (d2 < 15.) {
      float facing = max(0., dot(n,l) * inversesqrt(.03 + d2));
      float edge = 1. - d2 / 15.;
      light += (.18 + .82 * facing) * edge * edge / (.45 + d2);
    }
  }
  return CD_LAMP * (light * .89 * uSolar.w * smoothstep(-2., .34, p.y));
}
// 全局照明：洞里处处有一层均匀的补光（上亮下暗的半球光 + 跟着视线的正面光），远处融进浅青色水雾
const vec3 CD_FLOOD_COL = vec3(0.92, 0.98, 1.0);
const vec3 CD_FLOOD_FOG = vec3(0.05, 0.095, 0.105);
const float CD_FLOOD_FAR = 118.0;   // 略小于区块剔除距离（120 m），远处的岩壁先融进雾里，不会突然消失
vec3 cdFloodL(vec3 wn, vec3 wp){
  if (uFlood <= 0.0 || wp.y > 0.3) return vec3(0.0);
  float face = max(dot(wn, normalize(cameraPosition - wp)), 0.0);
  vec3 flatLight=CD_FLOOD_COL*(.22+.32*(wn.y*.5+.5)+.62*face);
  // 洞厅只在自由观察的全局照明下使用冷色侧光，让柱群在远雾中分层。
  float r=length(cameraPosition-wp);
  float key=max(0.,dot(wn,normalize(vec3(-.73,.84,.29))));
  vec3 hallLight=vec3(.53,.78,.95)*(.086+.59*key+.24*face)*exp(-.028*r);
  return uFlood*mix(flatLight,hallLight,uHall);
}
float cdH2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cdVN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cdH2(i), cdH2(i + vec2(1.0, 0.0)), f.x), mix(cdH2(i + vec2(0.0, 1.0)), cdH2(i + vec2(1.0, 1.0)), f.x), f.y); }
${AIR_GLSL}
// 天空、水面反射和斯涅尔窗共用同一组天色与日月轨道。白天天顶更蓝，低处带一点林间的水汽。
vec3 cdSkyBand(vec3 d){
  float e = clamp(d.y, 0., 1.);
  float toward = max(0., dot(d, uSunDir));
  vec3 horizon = uHorizon * (1. + uSolar.y * (toward * toward - .39));
  vec3 day = mix(vec3(.54, .75, .93), vec3(.062, .225, .62), pow(e, .56)) + vec3(.62, .52, .36) * .45 * pow(toward, 9.);
  return mix(mix(horizon, uSkyTop, smoothstep(-.08, .84, e)), day, uSolar.x);
}
vec3 cdDiscs(vec3 d){
  float sd = dot(d, uSunDir), s = max(sd, 0.), m = max(-sd, 0.);
  vec3 sun = mix(vec3(1., .49, .17), vec3(1., .95, .83), uSolar.x);
  sun *= smoothstep(-.05, .05, uSunDir.y) * (18. * smoothstep(.99959, .9998, s) + 3. * pow(s, 530.) + .48 * pow(s, 10.));
  vec3 moon = vec3(.62, .8, 1.) * uSolar.z * (2.6 * smoothstep(.99928, .99948, m) + .21 * pow(m, 310.) + .056 * pow(m, 19.));
  return sun + moon;
}
vec3 cdSky(vec3 d, bool stars){
  float e = clamp(d.y, 0., 1.);
  vec3 c = cdSkyBand(d);
  // 球极投影让天顶没有接缝。星点随云层隐现，水面不采样高频星点以免闪烁。
  if (stars && uSolar.z > 0.) {
    vec2 p = d.xz * (69. / (1. + e));
    float seed = cdH2(floor(p));
    vec2 offset = vec2(cdH2(floor(p) + 7.), cdH2(floor(p) - 13.)) - .5;
    float r = length(fract(p) - .5 - offset * .7);
    float sparkle = smoothstep(.925, 1., seed) * (1. - smoothstep(.018, .108, r));
    c += vec3(.56, .73, 1.) * (sparkle * smoothstep(.06, .31, e) * uSolar.z);
  }
  // 高空几缕卷云，低处是有厚度的积云（见 OpenSky）
  vec2 cp = d.xz / (e + .3) * vec2(.9, 3.1) + 11. + uTime * .0008; float wisp = 0., amp = .5;
  for (int i = 0; i < 5; i++) { wisp += amp * cdVN(cp); cp = mat2(.8, -.6, .6, .8) * cp * 2.07 + vec2(3.1, 7.7); amp *= .5; }
  wisp = smoothstep(.50, .88, wisp) * .30 * smoothstep(.08, .5, e);
  c = mix(c, uSkyLight * 1.5 + uKeyLight * .34, wisp);
  ${SEA ? '' : 'vec4 q = cdClouds(d); c = cdCloudOver(c, q); return c + cdDiscs(d) * pow(1. - q.a, 3.) * (1. - wisp * .6);'}
}
// 最近的天坑井口：返回 (中心 xz, 井口半径)
vec3 cdNearCen(vec3 p){
  float best = 1e9; vec3 r = vec3(0.0, 0.0, 1.0);
  for (int i = 0; i < 6; i++) { vec4 c = uCen[i]; if (c.z <= 0.0) continue; float h = length(p.xz - c.xy) - c.w; if (h < best) { best = h; r = vec3(c.xy, c.w); } }
  return r;
}
// 从 p 沿方向 dir 看出去能否穿过井口看到天空（井内一侧向阳、一侧背阴）
float cdOpen(vec3 p, vec3 dir){
  if (p.y > 7.0) return 1.0;
  vec3 c = cdNearCen(p);
  float t = (7.5 - p.y) / max(dir.y, 0.05);
  return 1.0 - smoothstep(c.z - 1.6, c.z + 0.8, length(p.xz + dir.xz * t - c.xy));
}
float cdSkyOpen(vec3 p){
  if (p.y > 7.0) return 1.0;
  vec3 c = cdNearCen(p);
  return clamp(c.z / (c.z + (7.5 - p.y) * 1.4), 0.15, 1.0);
}
${AIR_SUN_GLSL}
${DAYLIGHT_GLSL}
vec3 cdDayDir(vec3 p){
  float best = 1e9; vec2 cc = vec2(0.0);
  for (int i = 0; i < 6; i++) { vec4 c = uCen[i]; if (c.z <= 0.0) continue; float h = length(p.xz - c.xy) - c.z; if (h < best) { best = h; cc = c.xy; } }
  return normalize(vec3(cc.x - p.x, max(6.0, -p.y) * 1.5 + 4.0, cc.y - p.z));
}
float cdIGN(){ return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }
// 手电外圈散光、灯头近光、光斑反弹光：只补漫反射，按 three.js 同样的距离与光锥衰减。
float cdAuxAtt(float d, float cutoff, float decay){
  float k = clamp(1. - pow(d / cutoff, 4.), 0., 1.);
  return k * k / max(pow(d, decay), .01);
}
vec3 cdAuxLight(vec3 p, vec3 n){
  vec3 sum = vec3(0.);
  if (uCoronaCol.r + uCoronaCol.g + uCoronaCol.b > 0.) {
    vec3 l = uLPos - p; float d = length(l); l /= max(d, 1e-4);
    float cone = smoothstep(uCorona.x, uCorona.y, -dot(l, uLDir));
    sum += uCoronaCol * (cone * cdAuxAtt(d, 45., 1.7) * max(dot(n, l), 0.) * exp(-uBeamLoss * max(d - 2., 0.)));
  }
  if (uSpill.w > 0.) {
    vec3 l = uSpill.xyz - p; float d = length(l);
    sum += uSpillCol * (uSpill.w * cdAuxAtt(d, 8., 2.) * max(dot(n, l), 0.) / max(d, 1e-4));
  }
  if (uBounce.w > 0.) {
    vec3 l = uBounce.xyz - p; float d = length(l);
    sum += uBounceCol * (uBounce.w * cdAuxAtt(d, 18., 2.) * max(dot(n, l), 0.) / max(d, 1e-4));
  }
  return sum;
}
float cdScatterRange(){ return mix(55.0, CD_ABYSS_HORIZON, uAbyssDark); }
vec3 cdWater(vec3 col, vec3 wp, float worldDay){
  vec3 ro = cameraPosition; vec3 d = wp - ro; float dist = length(d); vec3 rd = d / max(dist, 1e-4);
  if (ro.y > 0.0${SEA ? '' : ' || uDryView > .5'}) {
    // 相机在空气中：只有水面以下那一段光路在水里（透过水面看到的东西）
    float aird = dist;
    if (wp.y < 0.0 && ro.y > 0.) {
      float s = min(dist, ro.y / max(-rd.y, 1e-4)), wd = min(dist - s, -wp.y * 1.5 + .2), T = exp(-.050 * wd); aird = s;       // 进水后光线往下折，斜着看也只穿过水深的一倍半
      col = col * exp(-uAbsorb * wd * .92) * T ${SEA ? '' : '+ cdPondBody(-wp.y) * (1. - T)'};
    }
    return mix(col, uHorizon * .87, 1.0 - exp(-aird * 0.0016));
  }
  col *= exp(-uAbsorb * dist * (1.0 - 0.88 * uFlood));
  float day = mix(uCamDay, worldDay, 0.65);
  vec3 fogC = uDayCol * day * vec3(0.07, 0.13, 0.15);
  // 天光从上面来：往下看水色发暗发蓝，往上看透亮。只在天坑里明显，洞里没有天光就没有差别
  fogC *= mix(vec3(1.), mix(vec3(.30, .40, .50), vec3(1.20, 1.16, 1.10), smoothstep(-.75, .60, rd.y)), smoothstep(.12, .6, day));
  float f = 1.0 - exp(-dist * uFogDen);
  if (uFlood > 0.0) {
    float hall=uHall*(1.-smoothstep(60.,92.,dist));
    fogC = mix(fogC, max(fogC, mix(CD_FLOOD_FOG,vec3(.006,.034,.071),hall)), uFlood);
    f = max(f, (1.-exp(-dist*.043))*hall*uFlood);
    f = max(f, smoothstep(CD_FLOOD_FAR - 26.0, CD_FLOOD_FAR, dist) * uFlood);
  }
  col = mix(col, fogC, f);
  // 从裂隙开始，远景须在区块裁剪距离之前融进同一片水体散射。
  if (uAbyssDark > 0.0) {
    col *= 1.0 - smoothstep(mix(75.0, 11.0, uAbyssDark), mix(100.0, CD_ABYSS_HORIZON, uAbyssDark), dist);
  }
  // 视线上的光束、荧光棒与日光散射在后期按深度图补上（见 Post 的散射步骤）。
  return col;
}
vec3 cdWater(vec3 col, vec3 wp){ return cdWater(col, wp, cdDay(wp)); }
float cdCaustic(vec2 p, float t){
  vec2 q = mod(p * 0.42, 6.2831853) - 250.0;
  vec2 i = q; float c = 1.0; float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = t * 0.5 * (1.0 - (3.5 / float(n + 1)));
    i = q + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(q.x / (sin(i.x + tt) / inten), q.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(max(c, 1e-4), 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 20.0);
}
`);

// 视线上的体积散射：只在后期的半分辨率散射步骤里用到，材质着色器因此短得多。
const SCATTER_GLSL = regionGLSL('scatter', /* glsl */`
// 光线与圆锥（手电光束）的解析交区间
vec2 cdCone(vec3 O, vec3 rd, vec3 v, float c2, float tMax){
  float dv = dot(rd, v), Ov = dot(O, v), Od = dot(O, rd), OO = dot(O, O);
  float A = dv * dv - c2, B = Ov * dv - c2 * Od, C = Ov * Ov - c2 * OO;
  float lo = -1e4, hi = 1e4;
  float disc = B * B - A * C;
  if (abs(A) < 1e-5) {
    if (abs(B) < 1e-6) return vec2(0.0, -1.0);
    float t = -C / (2.0 * B);
    if (B > 0.0) lo = t; else hi = t;
  } else if (disc < 0.0) {
    if (A < 0.0) return vec2(0.0, -1.0);
  } else {
    float sq = sqrt(disc);
    float r1 = (-B - sq) / A, r2 = (-B + sq) / A;
    float ra = min(r1, r2), rb = max(r1, r2);
    if (A < 0.0) { lo = ra; hi = rb; }
    else if (dv > 0.0) lo = rb; else hi = ra;
  }
  if (abs(dv) > 1e-5) { float tz = -Ov / dv; if (dv > 0.0) lo = max(lo, tz); else hi = min(hi, tz); }
  else if (Ov < 0.0) return vec2(0.0, -1.0);
  return vec2(max(lo, 0.0), min(hi, tMax));
}
// 圆锥区间内 1/r² 的解析积分（分段吸收取中点）
vec3 cdConeI(vec3 O, vec3 rd, float c, float tMax, float b0, float H){
  vec2 iv = cdCone(O, rd, uLDir, c * c, tMax);
  if (iv.y <= iv.x) return vec3(0.0);
  const int NP = CD_SCAT_N / 2 + 1;
  vec3 s = vec3(0.0); float F0 = atan((iv.x - b0) / H);
  for (int j = 1; j <= NP; j++) {
    float u = float(j) / float(NP);
    float t1 = mix(iv.x, iv.y, u * u);
    float F1 = atan((t1 - b0) / H);
    float tm = mix(iv.x, iv.y, (float(j) - 0.5) * (float(j) - 0.5) / float(NP * NP));
    float ld = length(O + rd * tm);
    s += exp(-(uAbsorb + uTurb) * (tm + ld) - uBeamLoss * max(ld - 2.0, 0.0)) * (F1 - F0);
    F0 = F1;
  }
  return s;
}
// 沿可见水段积分，终点由实际可见表面决定。井口到水面走空气光路，水面以下按折射方向回投。
vec3 cdSunShafts(vec3 ro, vec3 rd, float tMax){
  if (ro.y > 0. || ro.y < -40. || uSunDir.y <= .12 || tMax < .05) return vec3(0.);
  vec3 cen = cdNearCen(ro);
  vec2 origin = ro.xz - cen.xy;
  if (length(origin) > cen.z + 38.) return vec3(0.);
  vec2 tangent = uSunDir.xz * .75;
  vec3 sun = vec3(tangent.x, sqrt(1. - dot(tangent,tangent)), tangent.y);
  vec2 slope = tangent / sun.y;
  vec2 rim = 7.5 * uSunDir.xz / uSunDir.y;
  float endT = min(tMax, 38.);
  if (rd.y > .001) endT = min(endT, -ro.y / rd.y);
  // 裁剪到水面投影穿过井口的区段，在逆光方向保留细小的亮缝。
  vec2 entry = origin - ro.y * slope, delta = rd.xz - rd.y * slope;
  float a = max(dot(delta,delta), 1e-6), b = dot(entry,delta);
  float disc = b*b - a*(dot(entry,entry) - (cen.z+1.)*(cen.z+1.));
  if (disc <= 0.) return vec3(0.);
  float halfRange = sqrt(disc);
  float startT = max(0., (-b-halfRange)/a);
  endT = min(endT, (-b+halfRange)/a);
  if (endT <= startT) return vec3(0.);
  const int steps = CD_SHAFT_N;
  float ds = (endT-startT)/float(steps);
  float jitter = cdIGN();
  vec3 sum = vec3(0.);
  vec2 drift = vec2(.053,-.032)*uTime;
  for (int i=0; i<steps; i++) {
    float t = startT + (float(i)+jitter)*ds;
    float depth = max(0., -ro.y - rd.y*t);
    vec2 q = entry + delta*t;
    float aperture = 1. - smoothstep(cen.z-2.3,cen.z+.6,max(length(q),length(q+rim)));
    float wall = 1. - smoothstep(cen.z-.5,cen.z+3.,length(origin+rd.xz*t));
    // 树冠留出宽窄不同的空隙；波面扰动只改变细节，不让整个光柱脉动。
    vec2 uv = q + cen.xy;
    uv += .17*sin(uv.yx*1.2 + drift*7.);
    float ripple = cdVN(uv*1.23+drift);
    ${SEA ? 'float light = .5;' : `float leaf = cdSunTap(vec3(q.x+cen.x, .02, q.y+cen.y), depth*.012), canopy = cdVN((uv+rim)*.27);
    // 有阴影图时，光柱就从真实的叶缝里漏下来
    float light = leaf < 0. ? .055 + smoothstep(.39,.80,canopy+.32*(ripple-.5))*(.25+.95*ripple) : .03 + leaf*(.30+1.25*smoothstep(.25,.85,ripple));`}
    float path = depth/sun.y + t;
    sum += aperture*wall*light*(1.-smoothstep(13.,24.,depth))*exp(-(uAbsorb + .016 + uTurb)*path);
  }
  float mu = dot(rd,sun);
  float phase = .42 + .38*inversesqrt(pow(max(.22,1.36-1.2*mu),3.));
  return sum*ds*.013*phase*vec3(.74,.96,1.)*uKeyLight*smoothstep(.12,.46,uSunDir.y);
}
// 视线与有限光锥相交，终止于观察者看到的表面或灯前第一面岩壁。
// 沿锥内光程积分，让顺光、侧视、迎光都能看见亮芯和柔和外缘。
vec3 cdPeerBeam(vec3 ro,vec3 rd,float tMax,vec4 lamp,vec4 axis,vec3 rgb){
  vec3 o=ro-lamp.xyz;
  float slope=axis.w, dv=dot(rd,axis.xyz), z0=dot(o,axis.xyz);
  vec2 iv=cdCone(o,rd,axis.xyz,1./(1.+slope*slope),tMax);
  if(dv>.00001) iv.y=min(iv.y,(lamp.w-z0)/dv);
  else if(dv<-.00001) iv.x=max(iv.x,(lamp.w-z0)/dv);
  else if(z0>lamp.w) return vec3(0.);
  if(iv.y<=iv.x) return vec3(0.);
  // 向灯头一端加密，避免从正面看时近处亮芯落在采样点之间。
  float span=iv.y-iv.x;
  const int N=5-2*CD_LOW;
  vec3 sum=vec3(0.);
  for(int j=0;j<N;j++){
    float u=(float(j)+.5)/float(N);
    float t=dv>0.?iv.x+span*u*u:iv.y-span*u*u;
    vec3 q=o+t*rd;
    float z=max(.0,z0+t*dv);
    float r=length(q-z*axis.xyz)/(.035+slope*z);
    float shape=(.36+.64*exp(-5.*r*r))*(1.-smoothstep(.55,1.,r));
    float fall=(1.-smoothstep(.86,1.,z/lamp.w))*smoothstep(.08,.48,t);
    vec3 tr=exp(-(uAbsorb+uTurb)*(z+t)-.48*uBeamLoss*max(0.,z-2.));
    sum+=tr*shape*fall*(2.*u)/(.38+z*z);
  }
  // 横向光程较短，给清水中的侧向散射补偿；迎面保留低增益，以免眩光遮住整屏。
  float side=1.-smoothstep(.82,1.,-dv);
  return rgb*sum*(span/float(N))*(uScat*(1.+2.6*side)+.26*uSiltScat);
}
${AIR_RAYS_GLSL}
vec3 cdScatter(vec3 ro, vec3 rd, float tMax){
  ${SEA ? '' : 'if (ro.y > 0.) return cdAirRays(ro, rd, tMax);'}
  vec3 acc = vec3(0.0);
  if (uLCol.r + uLCol.g + uLCol.b > 0.0) {
    // 解析积分：三层同心圆锥近似半影 —— 无噪点、无分层
    vec3 lp = uLPos - ro; float b0 = dot(lp, rd);
    float H = sqrt(max(dot(lp, lp) - b0 * b0, 0.0) + 0.12);
    vec3 O = ro - uLPos;
    const int layers = 3 - CD_LOW;
    for (int k = 0; k < layers; k++) acc += cdConeI(O, rd, mix(uLCone.x, uLCone.y, (float(k) + 0.5) / float(layers)), tMax, b0, H);
    vec3 beam = acc * uLCol / (float(layers) * H);
    acc = beam * uScat;
    if (uSiltScat > 0.0) {
      // 浓泥里的多次散射：光柱周围晕开一圈（越往外越暗），光锥以外仍然是黑的
      float a0 = acos(clamp(uLCone.x, -1.0, 1.0));
      vec3 h1 = cdConeI(O, rd, cos(min(a0 + 0.2, 1.4)), tMax, b0, H);
      #if CD_LOW == 1
        vec3 halo = 0.38 * h1;
      #else
        vec3 h2 = cdConeI(O, rd, cos(min(a0 + 0.48, 1.4)), tMax, b0, H);
        vec3 halo = 0.3 * h1 + 0.08 * h2;
      #endif
      acc += cdSand(beam + .88 * uLCol * halo / H) * uSiltScat;
    }
  }
  for(int i=0;i<uPeerCount;i++){
    acc+=cdPeerBeam(ro,rd,tMax,uPeerLamp[i],uPeerAxis[i],uPeerRGB[i]);
  }
  for (int i = 0; i < uGlowCount; i++) {
    vec4 g = cdGlow(i); if (g.w <= 0.0) continue;
    vec3 lp = g.xyz - ro; float b = dot(lp, rd); float h = sqrt(max(dot(lp, lp) - b * b, 0.04));
    float I = (atan((tMax - b) / h) + atan(b / h)) / h;
    acc += cdGlowCol(i) * g.w * I * ((uScat + uSiltScat * 0.6) * 6.0 + 0.003) * exp(-(uAbsorb + uTurb) * length(lp));
  }
  return acc + cdSunShafts(ro, rd, tMax);
}
`);

const DEFINES = () => ({ CD_LOW: SETTINGS.quality === 'low' ? 1 : 0 });
const SCAT_DEFINES = () => ({ CD_AIR_N: Math.max(4, airTier().rays), CD_SCAT_N: Q().scatterN, CD_SHAFT_N: Q().shafts, CD_LOW: SETTINGS.quality === 'low' ? 1 : 0 });

// 给 MeshStandardMaterial 打补丁：水体雾/散射、日光、可选三平面岩石纹理
function patchMaterial(mat, opts = {}) {
  mat.defines = Object.assign(mat.defines || {}, DEFINES());
  if (opts.tri) mat.defines.CD_TRI = '';
  if (opts.caustic !== false) mat.defines.CD_CAUSTIC = '';
  if (opts.hand) mat.defines.CD_HAND = '';
  if (opts.near) mat.defines.CD_NEAR = '';
  if (opts.shore) mat.defines.CD_SHORE = '';      // 井口看得见的材质才带岸上的阴影、水面反光和水下光斑；洞里的不带，着色器短，加载快
  if (opts.silt != null) mat.defines.CD_SILT_AMT = opts.silt.toFixed(2);
  else mat.defines.CD_SILT_AMT = '1.0';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCdW; varying vec3 vCdN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 cdWp = vec4(transformed, 1.0);
        vec3 cdNo = objectNormal;
        #ifdef USE_INSTANCING
          cdWp = instanceMatrix * cdWp;
          // 细长石柱的轴向缩放远大于径向缩放。法线要用逆转置，否则岩纹会被拉成竖条。
          mat3 basis=mat3(instanceMatrix);
          cdNo /= vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
          cdNo = mat3(instanceMatrix) * cdNo;
        #endif
        cdWp = modelMatrix * cdWp;
        vCdW = cdWp.xyz; vCdN = normalize(mat3(modelMatrix) * cdNo);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCdW; varying vec3 vCdN;\nuniform sampler2D uRock; uniform sampler2D uRockN; uniform sampler2D uSilt; uniform sampler2D uSiltN;\n' + WATER_GLSL +
        '\nvec3 cdTriW(vec3 n){ vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }\n' + BANK_GLSL)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 cdP1 = vCdW * 0.23, cdDx = dFdx(vCdW), cdDy = dFdy(vCdW); float cdSiltF = 0.0, cdWet = 0.;
        #ifdef CD_TRI
        {
          vec3 n = normalize(vCdN); vec3 w = cdTriW(n);
          vec3 rk = texture2D(uRock, cdP1.zy).rgb * w.x + texture2D(uRock, cdP1.xz).rgb * w.y + texture2D(uRock, cdP1.xy).rgb * w.z;
          #if CD_LOW == 1
            vec3 rock = rk * 1.15;
          #else
            vec3 P2 = vCdW * 0.061;
            vec3 rk2 = texture2D(uRock, P2.zy).rgb * w.x + texture2D(uRock, P2.xz).rgb * w.y + texture2D(uRock, P2.xy).rgb * w.z;
            vec3 rock = rk * rk2 * 1.55;
          #endif
          cdSiltF = smoothstep(0.5, 0.86, n.y) * CD_SILT_AMT * step(vCdW.y, 0.3);
          vec3 sl = texture2D(uSilt, vCdW.xz * 0.17).rgb;
          vec3 siltCol = vec3(0.86, 0.78, 0.63) * sl * 0.78;
          diffuseColor.rgb *= mix(rock, siltCol, cdSiltF);
          ${SEA ? '' : '\n#ifdef CD_SHORE\n if (vCdW.y > -2.5) cdWet = cdBank(diffuseColor.rgb, vCdW, n, cdDx, cdDy);\n#endif\n'}
        }
        #endif`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .34, cdWet);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef CD_TRI
        {
          vec3 n = normalize(vCdN); vec3 w = cdTriW(n);
          #if CD_LOW == 1
          bool xDominant = w.x >= max(w.y, w.z);
          bool yDominant = !xDominant && w.y >= w.z;
          vec2 rockUv = xDominant ? cdP1.zy : yDominant ? cdP1.xz : cdP1.xy;
          vec3 flatNormal = vec3(0.0, 0.0, 1.0);
          vec3 detail = texture2D(uRockN, rockUv).xyz * 2.0 - 1.0;
          vec3 tx = xDominant ? detail : flatNormal;
          vec3 ty = yDominant ? mix(detail, flatNormal, cdSiltF) : flatNormal;
          vec3 tz = !xDominant && !yDominant ? detail : flatNormal;
          #else
          vec3 tx = texture2D(uRockN, cdP1.zy).xyz * 2.0 - 1.0;
          vec3 ty = texture2D(uRockN, cdP1.xz).xyz * 2.0 - 1.0;
          vec3 tz = texture2D(uRockN, cdP1.xy).xyz * 2.0 - 1.0;
          ty = mix(ty, texture2D(uSiltN, vCdW.xz * 0.17).xyz * 2.0 - 1.0, cdSiltF);
          #endif
          tx = vec3(tx.xy + n.zy, n.x); ty = vec3(ty.xy + n.xz, n.y); tz = vec3(tz.xy + n.xy, n.z);
          vec3 wn = normalize(tx.zyx * w.x + ty.xzy * w.y + tz.xyz * w.z);
          ${SEA ? '' : `
          #ifdef CD_SHORE
          if (vCdW.y > -2.5) {      // 井口的岩壁离人近、光又斜，补两层细凹凸
            vec3 fine = vec3(0.);
            for (int i = 0; i < 2; i++) { float s = i == 0 ? .97 : .37; vec2 a = textureGrad(uRockN, vCdW.zy * s, cdDx.zy * s, cdDy.zy * s).xy - .5, b = textureGrad(uRockN, vCdW.xz * s, cdDx.xz * s, cdDy.xz * s).xy - .5, e = textureGrad(uRockN, vCdW.xy * s, cdDx.xy * s, cdDy.xy * s).xy - .5; fine += vec3(0., a.yx) * w.x + vec3(b.x, 0., b.y) * w.y + vec3(e, 0.) * w.z; }
            wn = normalize(wn + fine * 1.9 * smoothstep(-2.5, -.5, vCdW.y));
          }
          #endif`}
          normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
        }
        #endif`)
      // 按每一盏聚光灯自己的光程衰减，不动荧光棒、日光、自发光和仪表。
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
        'getSpotLightInfo( spotLight, geometryPosition, directLight );',
        `$&
        directLight.color *= exp(-uBeamLoss * max(length(spotLight.position - geometryPosition) - 2.0, 0.0));`))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #ifndef CD_HAND
        reflectedLight.directDiffuse += BRDF_Lambert(material.diffuseColor) * cdAuxLight(vCdW, normalize((vec4(normal, 0.0) * viewMatrix).xyz));
        #endif
        #ifdef CD_HAND
        {
          // 手和推进器离光源极近，真实灯光会过曝成一团白：改为水中回散射微光 + 金属质感高光 + 附近荧光棒补光
          reflectedLight.directDiffuse = vec3(0.0); reflectedLight.directSpecular = vec3(0.0);
          vec3 wnH = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          vec3 NH = normalize(normal);
          vec3 VH = normalize(vViewPosition);
          float lamFwd = 0.23 + 0.39 * max(dot(wnH, uLDir), 0.0)
            + 0.34 * max(dot(NH, normalize(vec3(-0.42, 0.69, 0.58))), 0.0);
          float lamTop = 0.58 + 0.42 * clamp(NH.y * 0.5 + 0.5, 0.0, 1.0);
          float siltBoost = 1.0 + uSiltScat * 60.0;
          reflectedLight.indirectDiffuse += diffuseColor.rgb * uLCol * 0.052 * lamFwd * lamTop * siltBoost;
          vec3 LH = normalize(vec3(0.18, 0.72, 0.67));
          vec3 HH = normalize(LH + VH);
          float smoothF = clamp(1.0 - roughnessFactor, 0.0, 1.0);
          float specPow = mix(12.0, 72.0, smoothF);
          float ndh = max(dot(NH, HH), 0.0);
          float fres = pow(1.0 - max(dot(NH, VH), 0.0), 3.0);
          vec3 specTint = mix(vec3(0.75, 0.88, 0.94), diffuseColor.rgb, metalnessFactor);
          float specAmt = smoothF * smoothF * (0.004 + 0.028 * metalnessFactor) + metalnessFactor * 0.008;
          float fresAmt = smoothF * smoothF * (0.004 + 0.010 * metalnessFactor);
          reflectedLight.indirectSpecular += specTint * uLCol * (pow(ndh, specPow) * specAmt + fres * fresAmt) * siltBoost;
          for (int i = 0; i < uGlowCount; i++) {
            vec4 gg = cdGlow(i);
            if (gg.w > 0.0) {
              vec3 gv = gg.xyz - vCdW;
              float gd2 = dot(gv, gv) + 0.35;
              float gAtt = gg.w / gd2 * (0.35 + 0.65 * max(dot(wnH, normalize(gv)), 0.0));
              reflectedLight.indirectDiffuse += diffuseColor.rgb * cdGlowCol(i) * gAtt * 0.32;
            }
          }
          reflectedLight.indirectDiffuse += diffuseColor.rgb * cdFloodL(wnH, vCdW) * 0.6;
        }
        #else
        // 和手部、水体共用同一组光源，按 13 m 半径衰减并照亮洞壁。
        for (int i=0; i<uGlowCount; i++) {
          vec4 g = cdGlow(i);
          vec3 v = g.xyz - vCdW;
          float dd = dot(v,v);
          if (dd >= 169.) continue;
          float falloff = 1. - pow(dd / 169., 2.);
          float ndl = max(dot(normal, mat3(viewMatrix) * v) * inversesqrt(max(dd, .0001)), 0.);
          reflectedLight.directDiffuse += diffuseColor.rgb * texelFetch(uGlow, ivec2(i, 2), 0).rgb * g.w
            * (.66845 * ndl * falloff * falloff / max(dd,.01));
        }
        #endif
        #ifdef CD_NEAR
        {
          // 绳上的小牌、箭头这类小物件：自动曝光按远处岩壁测光，手电贴近照时会过曝成一团白光。
          // 离灯 1.6 m 以内按距离平方压低直射光（最多压到 1/4），近看也保持原本的颜色和质感
          vec3 nl = vCdW - uLPos;
          float nk = clamp(dot(nl, nl) / 2.56, 0.25, 1.0);
          reflectedLight.directDiffuse *= nk; reflectedLight.directSpecular *= nk;
        }
        #endif
        #ifdef CD_TRI
        // 鲸落的反光只落在局部岩床；随附着生物的光波从脊柱向两侧扩散。
        if (uFall.w > 0. && vCdW.y < -280.) {
          vec3 delta = vCdW - uFall.xyz;
          float radius = length(delta * vec3(.82,1.65,.82));
          float front = smoothstep(0.,2.,uFall.w - radius*.21);
          float pool = 1.-smoothstep(1.,21.,radius);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.025,.24,.32) * pool * front;
        }
        // 仅在晶根附近的岩面上留极淡的反射，半径不到 2 米。w 的符号区分青、紫两种萤石。
        if (uFluorite[0].w != 0.) {
          for (int i=0; i<3; i++) {
            vec4 gem=uFluorite[i];
            vec3 delta=gem.xyz-vCdW;
            float falloff=max(0.,1.-dot(delta,delta)*.32);
            vec3 tint=gem.w>0. ? vec3(.07,.94,.8) : vec3(.48,.26,1.);
            reflectedLight.indirectDiffuse+=diffuseColor.rgb*tint*abs(gem.w)*falloff*falloff*.056;
          }
        }
        #endif` + regionGLSL('light', `
        float day = cdDay(vCdW);
        {
          #ifndef CD_SHORE
          if (vCdW.y > 0.) {
            vec3 wn2 = normalize((vec4(normal, 0.0) * viewMatrix).xyz), key = cdKeyDir();
            reflectedLight.indirectDiffuse += diffuseColor.rgb * (uKeyLight * max(dot(wn2, key), 0.) * cdOpen(vCdW, key) + uSkyLight * mix(vec3(.43, .32, .21), vec3(1.), wn2.y * .5 + .5) * cdSkyOpen(vCdW) + cdLampFill(vCdW, wn2));
          } else
          #else
          if (vCdW.y > 0.0) {
            // 水面以上：阳光（树冠、井壁、栈桥的影子都在阴影图里）+ 天光 + 林冠和水面反上来的光
            vec3 wn2 = normalize((vec4(normal, 0.0) * viewMatrix).xyz), key = cdKeyDir();
            float cloud = cdCloudShade(vCdW), sh = cdSunShade(vCdW + wn2 * .035, 0.) * cloud, lamS = max(dot(wn2, key), 0.) * sh, up = wn2.y;
            vec3 amb = uSkyLight * mix(vec3(.62, .64, .46), vec3(.95, 1., 1.08), up * .5 + .5) * mix(.55, 1., smoothstep(-.7, .5, up)) * cdSkyOpen(vCdW) * 1.08;
            amb += uKeyLight * mix(vec3(.085, .10, .042), vec3(.045, .125, .115), smoothstep(6., 0., vCdW.y)) * max(0., .4 - up) * .55 * mix(.5, 1., cloud);
            #ifndef CD_HAND
            // 阳光从水面弹上来，在井壁、板底和叶背上晃
            if (vCdW.y < 8. && uSunDir.y > .05) {
              vec2 q = vCdW.xz + key.xz / max(key.y, .25) * vCdW.y; float facing = smoothstep(.6, -.35, up) * smoothstep(8., .3, vCdW.y);
              if (facing > .01) amb += uKeyLight * vec3(.86, 1., .92) * pow(cdCaustic(q * .8, uTime * 1.1), 1.2) * .70 * facing * cloud * cdSunShade(vec3(q.x, .02, q.y), .1);
            }
            #endif
            reflectedLight.indirectDiffuse += diffuseColor.rgb * (uKeyLight * lamS + amb + cdLampFill(vCdW, wn2));
            #ifndef CD_HAND
            {   // 湿石头、漆面和木板上的高光，掠射时映一点天
              vec3 V = normalize(cameraPosition - vCdW), H = normalize(key + V); float a = max(roughnessFactor * roughnessFactor, .02), nh = max(dot(wn2, H), 0.), k = nh * nh * (a * a - 1.) + 1., nv = max(dot(wn2, V), .04), F = .04 + .96 * pow(1. - max(dot(V, H), 0.), 5.);
              reflectedLight.indirectSpecular += uKeyLight * lamS * min(a * a / (k * k) * F * .25 / max(nv, .3), 6.);
              vec3 R = reflect(-V, wn2); float g = (.04 + .5 * pow(1. - nv, 5.)) * (1. - roughnessFactor) * (1. - roughnessFactor); reflectedLight.indirectSpecular += cdSkyBand(R) * g * smoothstep(-.2, .5, R.y) * cdSkyOpen(vCdW);
            }
            #endif
          } else
          #endif
          if (day > 0.002) {
            vec3 wn2 = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
            float lam = 0.3 + 0.7 * max(dot(wn2, cdDayDir(vCdW)), 0.0);
            float caus = 0.0;
            #ifdef CD_CAUSTIC
              if (uSolar.x > 0.) caus = uSolar.x * cdCaustic(vCdW.xz, uTime) * smoothstep(0.1, 0.9, wn2.y) * exp(min(vCdW.y, 0.0) * 0.05) * smoothstep(0.15, 0.6, day);
            #endif
            vec3 dock = vCdW.y > -2. ? cdLampFill(vCdW, wn2) : vec3(0.);
            // 漏过树叶的阳光照进水里，在石头和沙上落成一片片光斑
            vec3 pool = vec3(0.);
            #ifdef CD_SHORE
            if (vCdW.y > -30. && uSunMapK.x > 0.) {
              vec3 w = cdSunWet(); float lit = max(dot(wn2, w), 0.);
              if (lit > 0.) pool = uKeyLight * lit * cdSunPool(vCdW) * cdCloudShade(vCdW) * exp(-(uAbsorb * .9 + .012) * -vCdW.y / w.y) * vec3(.62, .95, .92) * (.85 + 1.9 * caus) * smoothstep(-30., -20., vCdW.y);
              caus *= .35;
            }
            #endif
            reflectedLight.indirectDiffuse += diffuseColor.rgb * (uDayCol * day * (lam + caus * 2.4) * 0.85 + pool + dock);
          }
          #ifndef CD_HAND
          if (uFlood > 0.0) reflectedLight.indirectDiffuse += diffuseColor.rgb * cdFloodL(normalize((vec4(normal, 0.0) * viewMatrix).xyz), vCdW);
          #endif
        }`))
      .replace('#include <fog_fragment>', '#ifdef CD_HAND\n gl_FragColor.rgb *= exp(-uAbsorb * length(vCdW - cameraPosition));\n#else\n gl_FragColor.rgb = cdWater(gl_FragColor.rgb, vCdW, day);\n#endif');
  };
  return mat;
}

// 自定义 ShaderMaterial 也能复用水体函数
function waterShader(params) {
  return new THREE.ShaderMaterial(Object.assign({
    defines: DEFINES(),
  }, params, {
    uniforms: Object.assign({}, U, params.uniforms || {}),
    fragmentShader: WATER_GLSL + params.fragmentShader,
  }));
}

const ALL_PATCHED = [];
function refreshQualityDefines() {
  const apply = (m) => {
    if (m?.defines?.CD_LOW == null) return;
    const defines = m.defines.CD_SCAT_N != null ? SCAT_DEFINES() : DEFINES();
    if (Object.keys(defines).some(k => m.defines[k] !== defines[k])) {
      Object.assign(m.defines, defines);
      m.needsUpdate = true;
    }
  };
  ALL_PATCHED.forEach(apply);
  scene.traverse(o => apply(o.material));
}

// ---------- 灯光 ----------
const flashlight = new THREE.SpotLight(0xfff4e6, 0, 60, 0.16, 0.55, 1.7);
flashlight.castShadow = Q().shadow > 0;
flashlight.shadow.mapSize.set(Q().shadow || 512, Q().shadow || 512);
flashlight.shadow.camera.near = 0.25; flashlight.shadow.camera.far = 42;
flashlight.shadow.bias = -0.0004; flashlight.shadow.normalBias = 0.05;
scene.add(flashlight); scene.add(flashlight.target);
// 下面三盏辅助灯不放进场景：参数照旧由主循环设置，每帧写进 uniform，由材质只补一份漫反射，
// 省掉三次完整的逐像素灯光计算。灯头近光：
const spill = new THREE.PointLight(0xfff0dd, 0, 8, 2);
// 反弹光：主光斑照亮周围岩壁
const bounce = new THREE.PointLight(0xffeedd, 0, 18, 2);
// 外围散光（真实潜水灯在主光斑外有一圈较暗的宽光晕），与手电同位置同方向
const corona = new THREE.SpotLight(0xfff0e0, 0, 45, 0.75, 0.9, 1.7);
function syncAuxLights() {
  const sp = spill.position, bp = bounce.position;
  U.uSpill.value.set(sp.x, sp.y, sp.z, spill.intensity); U.uSpillCol.value.set(spill.color.r, spill.color.g, spill.color.b);
  U.uBounce.value.set(bp.x, bp.y, bp.z, bounce.intensity); U.uBounceCol.value.set(bounce.color.r, bounce.color.g, bounce.color.b);
  U.uCorona.value.set(Math.cos(corona.angle), Math.cos(corona.angle * (1 - corona.penumbra)), 0, 0);
  U.uCoronaCol.value.set(corona.color.r, corona.color.g, corona.color.b).multiplyScalar(corona.intensity);
}
// 投影的都是静止岩石：灯的位置、朝向、光锥没变，投影物也没换时，沿用上一帧的阴影图。
const shadowLast = { pos: new THREE.Vector3(1e9, 0, 0), aim: new THREE.Vector3(), angle: -1, dirty: true, bare: false, back: new THREE.Color() };
function flashShadowDue() {
  if (!flashlight.castShadow || flashlight.intensity <= 0) { shadowLast.dirty = true; return false; }
  // 掉帧时停掉手电投影：把阴影图清成「没有遮挡」，不再重画。不能去改 castShadow，
  // 那会让所有受光材质换一套着色器，头一次要当场编译好几秒，比掉帧本身严重得多。
  if (adaptive.level >= 4 && flashlight.shadow.map) {
    if (!shadowLast.bare) {
      const target = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(); renderer.getClearColor(shadowLast.back);
      renderer.setRenderTarget(flashlight.shadow.map); renderer.setClearColor(0xffffff, 1); renderer.clear(true, true, false);
      renderer.setClearColor(shadowLast.back, alpha); renderer.setRenderTarget(target);
      shadowLast.bare = true;
    }
    shadowLast.dirty = true;
    return false;
  }
  shadowLast.bare = false;
  const aim = flashlight.target.position;
  const due = shadowLast.dirty || !flashlight.shadow.map || flashlight.angle !== shadowLast.angle ||
    shadowLast.pos.distanceToSquared(flashlight.position) > 1e-8 || shadowLast.aim.distanceToSquared(aim) > 1e-8;
  if (due) { shadowLast.pos.copy(flashlight.position); shadowLast.aim.copy(aim); shadowLast.angle = flashlight.angle; shadowLast.dirty = false; }
  return due;
}

// 主角左手与古德曼主灯模型 handLight 由 41_diver_hands.js 创建并挂载至 camera

// ---------- 后期 ----------
class Post {
  constructor() {
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(g);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    // 半分辨率的水体散射与泥沙层，在测光、泛光和合成时叠到场景上。
    // 装备那一遍清过深度，深度图里只剩第一人称装备：那些像素不叠（原本也没有水体散射和泥沙）。
    this.ov = { tScat: { value: null }, tSilt: { value: null }, tDepth: { value: null },
      uScatOn: { value: 0 }, uSiltOn: { value: 0 }, uGear: { value: 0 } };
    const OVERLAY = `uniform sampler2D tScat, tSilt, tDepth; uniform float uScatOn, uSiltOn, uGear;
      vec3 cdOverlay(vec3 c, vec2 uv){
        if (uGear > .5 && texture2D(tDepth, uv).r < 1.) return c;
        if (uScatOn > .5) c += texture2D(tScat, uv).rgb;
        if (uSiltOn > .5) { vec4 s = texture2D(tSilt, uv); c = c * (1. - s.a) + s.rgb; }
        return c;
      }
`;
    this.mBright = new THREE.ShaderMaterial({ vertexShader: vs, uniforms: Object.assign({ tIn: { value: null }, uThr: { value: 1.1 } }, this.ov),
      fragmentShader: OVERLAY + 'uniform sampler2D tIn; uniform float uThr; varying vec2 vUv; void main(){ vec3 c = cdOverlay(texture2D(tIn, vUv).rgb, vUv); c = vec3(c.r > 0.0 && c.r < 1e4 ? c.r : 0.0, c.g > 0.0 && c.g < 1e4 ? c.g : 0.0, c.b > 0.0 && c.b < 1e4 ? c.b : 0.0); float l = max(c.r, max(c.g, c.b)); float k = max(l - uThr, 0.0) / max(l, 1e-4); gl_FragColor = vec4(min(c * k, vec3(40.0)), 1.0); }' });
    this.mBlur = new THREE.ShaderMaterial({ vertexShader: vs, uniforms: { tIn: { value: null }, uDir: { value: new THREE.Vector2() } },
      fragmentShader: `uniform sampler2D tIn; uniform vec2 uDir; varying vec2 vUv;
        void main(){ vec3 s = texture2D(tIn, vUv).rgb * 0.227027;
          s += (texture2D(tIn, vUv + uDir * 1.3846).rgb + texture2D(tIn, vUv - uDir * 1.3846).rgb) * 0.3162162;
          s += (texture2D(tIn, vUv + uDir * 3.2308).rgb + texture2D(tIn, vUv - uDir * 3.2308).rgb) * 0.0702703;
          gl_FragColor = vec4(s, 1.0); }` });
    this.mBloomLow = new THREE.ShaderMaterial({ vertexShader: vs,
      uniforms: { tIn: { value: null }, uStep: { value: new THREE.Vector2() } },
      fragmentShader: `uniform sampler2D tIn; uniform vec2 uStep; varying vec2 vUv;
        void main(){
          vec3 s = texture2D(tIn, vUv).rgb * 0.28;
          for (int x = -1; x <= 1; x += 2) for (int y = -1; y <= 1; y += 2)
            s += texture2D(tIn, vUv + vec2(float(x), float(y)) * uStep).rgb * 0.18;
          gl_FragColor = vec4(s, 1.0);
        }` });
    this.mComp = new THREE.ShaderMaterial({
      vertexShader: vs,
      uniforms: Object.assign({
        tScene: { value: null }, tB1: { value: null }, tB2: { value: null }, tEye: { value: null }, uEyeOn: { value: 0 }, uWideBloom: { value: 1 },
        uTime: { value: 0 }, uExposure: { value: 1 }, uNarc: { value: 0 }, uCo2: { value: 0 }, uHalluc: { value: 0 },
        uTunnel: { value: 0 }, uHaloD: { value: 0 },
        uFade: { value: 0 }, uDesat: { value: 0 }, uDamage: { value: 0 }, uBlur: { value: 0 }, uGrain: { value: 0.03 }, uMask: { value: 1 }, uLens: { value: 1 },
        uWatch: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2(1, 1) }, uAspect: { value: 1.7 }, uBloom: { value: 0.7 }, uRedOut: { value: 0 }, uVert: { value: 0 }, uSpin: { value: 1 },
      }, this.ov),
      fragmentShader: OVERLAY + /* glsl */`
        uniform sampler2D tScene, tB1, tB2, tEye;
        uniform float uEyeOn, uWideBloom;
        uniform float uTime, uExposure, uNarc, uCo2, uHalluc, uTunnel, uHaloD, uFade, uDesat, uDamage, uBlur, uGrain, uAspect, uBloom, uRedOut, uVert, uSpin, uMask, uLens;
        uniform vec2 uRes;
        uniform vec3 uWatch;
        varying vec2 vUv;
        vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n2(vec2 p){
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main(){
          vec2 uv = vUv;
          vec2 c = uv - 0.5;
          float t = uTime;
          float r2 = dot(c, c);
          float rLen = sqrt(r2);
          // 氮醉/碳醉渐进视野扭曲：呼吸感缩放 + 液体旋涡波纹（越深越强烈）
          float breathZoom = sin(t * 1.15) * (uNarc * 0.018 + uCo2 * 0.014) + sin(t * 2.7) * uCo2 * 0.008;
          uv = 0.5 + c * (1.0 - breathZoom * smoothstep(0.05, 0.55, rLen));
          if (uNarc > 0.25 || uHalluc > 0.1) {
            float swAng = (uNarc * 0.055 + uHalluc * 0.075) * sin(t * 0.72 + rLen * 5.0) * smoothstep(0.08, 0.65, rLen);
            float cs = cos(swAng), sn = sin(swAng);
            vec2 cr = uv - 0.5;
            uv = 0.5 + vec2(cr.x * cs - cr.y * sn, cr.x * sn + cr.y * cs);
          }
          // 压力性眩晕：眼球震颤 —— 画面慢慢滑向一侧再猛地弹回（锯齿形），外加整体轻微打转
          if (uVert > 0.01) {
            float saw = fract(t * (1.7 + uVert * 1.3));
            float jerk = (smoothstep(0.0, 0.86, saw) - smoothstep(0.86, 1.0, saw)) - 0.5;
            uv.x += uSpin * jerk * uVert * 0.022;
            float va = uSpin * uVert * 0.035 * sin(t * 0.8);
            vec2 vr = uv - 0.5;
            uv = 0.5 + vec2(vr.x * cos(va) - vr.y * sin(va), vr.x * sin(va) + vr.y * cos(va));
          }
          vec2 wob = vec2(sin(uv.y * 16.0 + t * 1.3), cos(uv.x * 13.0 + t * 1.1)) * 0.0009;
          float nPow = uNarc * (1.0 + 0.45 * uNarc);
          wob += vec2(sin(uv.y * 5.2 + t * 0.75 + cos(uv.x * 3.1 - t * 0.4)), cos(uv.x * 4.4 - t * 0.62 + sin(uv.y * 3.5 + t * 0.5))) * (nPow * 0.0095 + uCo2 * 0.0055);
          wob += vec2(sin(uv.y * 70.0 + t * 3.0 + sin(uv.x * 23.0 + t * 1.7) * 2.0), cos(uv.x * 60.0 - t * 2.4 + sin(uv.y * 19.0) * 2.0)) * uHaloD * 0.011;
          uv = clamp(uv + wob, 0.002, 0.998);
          float lens = uWatch.z > 0.0 ? smoothstep(uWatch.z, uWatch.z * 1.32, length((uv - uWatch.xy) * vec2(uAspect, 1.0))) : 1.0; lens *= uLens;
          float ca = 0.0018 * lens + r2 * (0.011 * lens + uNarc * 0.018 + uCo2 * 0.012) + uNarc * 0.0065 + uHaloD * 0.004;
          vec3 col;
          col.r = texture2D(tScene, clamp(uv + c * ca, 0.001, 0.999)).r;
          col.g = texture2D(tScene, uv).g;
          col.b = texture2D(tScene, clamp(uv - c * ca, 0.001, 0.999)).b;
          // 氮醉 / 碳醉复视重影（越深重影分离越远）
          float dbl = clamp((uNarc - 0.38) * 0.65 + uCo2 * 0.45 + uHalluc * 0.35 + uVert * 0.55, 0.0, 1.0);
          if (dbl > 0.02) {
            vec2 gOff = vec2(cos(t * 0.85), sin(t * 0.67)) * (0.006 + dbl * 0.024);
            gOff = mix(gOff, vec2(uSpin * (0.008 + uVert * 0.02), 0.0), clamp(uVert * 1.5, 0.0, 1.0));   // 眩晕时重影横向分开
            vec2 gOff2 = vec2(-gOff.y, gOff.x) * 0.65;
            vec3 g1 = texture2D(tScene, clamp(uv + gOff, 0.001, 0.999)).rgb;
            vec3 g2 = texture2D(tScene, clamp(uv - gOff2, 0.001, 0.999)).rgb;
            col = mix(col, (col * 0.55 + g1 * 0.28 + g2 * 0.17), dbl * 0.58);
          }
          // 8 向柔和散焦模糊（氮醉/碳醉边缘模糊 + 极深全屏失焦）
          float effBlur = uBlur + smoothstep(0.12, 0.65, rLen) * (uNarc * 0.42 + uCo2 * 0.55);
          if (effBlur > 0.015) {
            float br = min(effBlur, 1.8) * 0.0095;
            vec3 acc = col * 0.24;
            acc += texture2D(tScene, clamp(uv + vec2(br, 0.0), 0.001, 0.999)).rgb * 0.10;
            acc += texture2D(tScene, clamp(uv - vec2(br, 0.0), 0.001, 0.999)).rgb * 0.10;
            acc += texture2D(tScene, clamp(uv + vec2(0.0, br * uAspect), 0.001, 0.999)).rgb * 0.10;
            acc += texture2D(tScene, clamp(uv - vec2(0.0, br * uAspect), 0.001, 0.999)).rgb * 0.10;
            vec2 diag = vec2(br * 0.72, br * 0.72 * uAspect);
            acc += texture2D(tScene, clamp(uv + diag, 0.001, 0.999)).rgb * 0.09;
            acc += texture2D(tScene, clamp(uv - diag, 0.001, 0.999)).rgb * 0.09;
            acc += texture2D(tScene, clamp(uv + vec2(diag.x, -diag.y), 0.001, 0.999)).rgb * 0.09;
            acc += texture2D(tScene, clamp(uv + vec2(-diag.x, diag.y), 0.001, 0.999)).rgb * 0.09;
            col = acc;
          }
          col = cdOverlay(col, uv);
          col = vec3(
            col.r >= 0.0 && col.r < 1e4 ? col.r : 0.0,
            col.g >= 0.0 && col.g < 1e4 ? col.g : 0.0,
            col.b >= 0.0 && col.b < 1e4 ? col.b : 0.0
          );
          vec3 bloom = texture2D(tB1, uv).rgb;
          if (uWideBloom > 0.5) bloom = bloom * 0.55 + texture2D(tB2, uv).rgb * 0.75;
          col += bloom * (uBloom + uHalluc * 0.45);
          // uExposure：按光束落点距离估计的曝光；tEye：按实际画面亮度适应的曝光（淤泥被照亮时它会压住，不再一片惨白）
          // 眼睛适应只负责"压暗"防止过曝；画面大半是黑的（泥里只有光柱亮）时不能反过来把整屏提亮
          float exposure = uExposure;
          if (uEyeOn > 0.5) {
            vec4 ec = texture2D(tEye, vec2(0.5));
            exposure = min(exposure, exp2((ec.r + ec.g / 255.0) * 10.0 - 6.0));
          }
          col *= exposure;
          col = aces(col);
          col = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
          float lum = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(col, vec3(lum), uDesat);
          col += vec3(-0.006, 0.004, 0.009) * (1.0 - lum);
          // 深度幻觉：边缘幽影与虚幻微光（在余光里缓慢蠕动，直视时消失）
          if (uHalluc > 0.04) {
            float periph = smoothstep(0.18, 0.62, rLen);
            float w1 = n2(vUv * 4.5 + vec2(t * 0.22, -t * 0.18));
            float w2 = n2(vUv * 9.0 - vec2(t * 0.35, t * 0.27) + w1 * 1.4);
            float wisp = smoothstep(0.58, 0.86, w2) * periph * uHalluc;
            vec3 hTint = mix(vec3(0.14, 0.38, 0.55), vec3(0.45, 0.18, 0.58), 0.5 + 0.5 * sin(t * 0.6 + w1 * 4.0));
            col += hTint * wisp * 0.26;
            // 余光阴影闪烁（仿佛有黑影掠过面镜边缘）
            float shadowWave = smoothstep(0.66, 0.92, n2(vec2(vUv.x * 3.0 + sin(t * 0.55), vUv.y * 2.2 + t * 0.18)));
            col *= 1.0 - shadowWave * periph * uHalluc * 0.55;
            // 轻微迷幻色相漂移
            float hShift = 0.5 + 0.5 * sin(t * 0.42);
            col = mix(col, col * mix(vec3(0.92, 1.04, 1.14), vec3(1.12, 0.92, 1.12), hShift), uHalluc * 0.32);
          }
          // 面镜边框与鼻囊
          vec2 cc = c * vec2(uAspect, 1.0);
          vec2 hb = vec2(0.5 * uAspect, 0.5);
          vec2 dd = abs(cc) - (hb - vec2(0.26));
          float rr = length(max(dd, 0.0)) / 0.26;
          float frame = smoothstep(0.62, 1.12, rr);
          float nose = smoothstep(0.2, 0.02, length((vUv - vec2(0.5, -0.05)) * vec2(uAspect * 1.15, 1.5)));
          col *= 1.0 - frame * 0.92 * uMask;
          col *= 1.0 - nose * 0.85 * uMask;
          col *= 1.0 - 0.25 * uMask * smoothstep(0.35, 0.95, length(cc) / (0.5 * uAspect));
          // 隧道视野 / 视野收窄（缺氧/氮醉/碳醉/恐慌，随程度加深向中心收缩并伴随微弱搏动）
          float tr = length(cc);
          float tPulse = sin(t * (4.6 + uCo2 * 4.5)) * (0.018 * uCo2 + 0.012 * clamp(uTunnel - 0.3, 0.0, 1.0));
          float r0 = max(0.08, 0.88 - uTunnel * 0.68 + tPulse);
          float tunMask = smoothstep(r0, r0 + max(0.16, 0.34 - uTunnel * 0.14), tr) * clamp(uTunnel * 1.45, 0.0, 1.0);
          col *= 1.0 - tunMask * 0.96;
          // 碳醉（高碳酸血症）搏动性胀痛暗红晕影（随心率节律跳动）
          if (uCo2 > 0.12) {
            float beat = pow(0.5 + 0.5 * sin(t * (5.2 + uCo2 * 5.0)), 3.0);
            float ring = smoothstep(0.22, 0.88, tr) * uCo2;
            col = mix(col, col * vec3(1.15, 0.42, 0.38) + vec3(0.24, 0.02, 0.03), ring * (0.28 + 0.42 * beat));
          }
          col += vec3(0.5, 0.0, 0.0) * uDamage * smoothstep(0.2, 0.8, tr);
          col = mix(col, col * vec3(1.2, 0.25, 0.2), uRedOut);
          col += (hash(vUv * uRes + fract(t * 7.13) * 91.7) - 0.5) * uGrain;
          col *= 1.0 - uFade;
          gl_FragColor = vec4(max(col, 0.0), 1.0);
        }`,
    });
    // 眼睛适应（纯 GPU，无读回）：测画面中央 60% 区域的对数平均亮度（曝光前的场景线性值），
    // 得到“按亮度应有的曝光”，再按瞳孔收缩/放大的速度平滑，存进 1×1 小图（ping-pong），合成时直接取用
    this.mAdapt = new THREE.ShaderMaterial({ vertexShader: vs,
      uniforms: Object.assign({ tIn: { value: null }, tPrev: { value: null }, uDt: { value: 0.016 }, uReset: { value: 1 }, uKey: { value: 0.095 } }, this.ov),
      fragmentShader: OVERLAY + `uniform sampler2D tIn, tPrev; uniform float uDt, uOn, uReset, uKey; varying vec2 vUv;
        float decE(vec4 c){ return exp2((c.r + c.g / 255.0) * 10.0 - 6.0); }
        void main(){
          float s = 0.0;
          for (int i = 0; i < 8; i++) for (int j = 0; j < 8; j++) {
            vec2 uv = 0.2 + 0.6 * (vec2(float(i), float(j)) + 0.5) / 8.0;
            float lum = dot(cdOverlay(texture2D(tIn, uv).rgb, uv), vec3(0.2126, 0.7152, 0.0722));
            s += log2(max(lum > 0.0 && lum < 1e4 ? lum : 0.0, 1.0 / 16384.0));
          }
          float m = clamp(uKey / exp2(s / 64.0), 0.05, 3.6);
          float prev = decE(texture2D(tPrev, vec2(0.5)));
          // 变暗（瞳孔收缩）快、变亮慢；严重过曝时更快
          float rate = m < prev ? 2.2 + 5.0 * smoothstep(1.2, 2.5, prev / m) : 0.9;
          float e = uReset > 0.5 ? m : mix(m, prev, exp(-rate * uDt));
          float v = clamp((log2(e) + 6.0) / 10.0, 0.0, 1.0) * 255.0;
          gl_FragColor = vec4(floor(v) / 255.0, fract(v), 0.0, 1.0);
        }` });
    // 视线上的手电光束、队友光柱、荧光棒与日光光柱：半分辨率，每个像素沿视线积分到深度图里的可见表面。
    this.mScat = waterShader({ vertexShader: vs,
      uniforms: { tDepth: this.ov.tDepth, uInvVP: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() } },
      fragmentShader: SCATTER_GLSL + `
        uniform sampler2D tDepth; uniform mat4 uInvVP; uniform vec3 uCamPos; varying vec2 vUv;
        void main(){
          float z = texture2D(tDepth, vUv).r;
          vec4 h = uInvVP * vec4(vUv * 2. - 1., z * 2. - 1., 1.);
          vec3 d = h.xyz / h.w - uCamPos;
          float dist = length(d), range = cdScatterRange();
          gl_FragColor = vec4(cdScatter(uCamPos, d / max(dist, 1e-4), z < 1. ? min(dist, range) : range), 1.);
        }` });
    Object.assign(this.mScat.defines, SCAT_DEFINES());
    ALL_PATCHED.push(this.mScat);
    // 边缘平滑（FXAA 式）：只沿亮度对比明显的几何边缘做一次方向混合，颗粒噪点在其后加上。
    this.mFxaa = new THREE.ShaderMaterial({ vertexShader: vs,
      uniforms: { tIn: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uGrain: { value: 0 }, uFade: { value: 0 } },
      fragmentShader: /* glsl */`
        uniform sampler2D tIn; uniform vec2 uRes; uniform float uTime, uGrain, uFade; varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
        void main(){
          vec2 px = 1.0 / uRes;
          vec3 col = texture2D(tIn, vUv).rgb;
          float lNW = luma(texture2D(tIn, vUv + vec2(-1.0, -1.0) * px).rgb), lNE = luma(texture2D(tIn, vUv + vec2(1.0, -1.0) * px).rgb);
          float lSW = luma(texture2D(tIn, vUv + vec2(-1.0, 1.0) * px).rgb), lSE = luma(texture2D(tIn, vUv + vec2(1.0, 1.0) * px).rgb);
          float lM = luma(col);
          float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
          if (lMax - lMin > max(0.0312, lMax * 0.125)) {
            vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
            float reduce = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
            dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + reduce), -8.0, 8.0) * px;
            vec3 a = 0.5 * (texture2D(tIn, vUv - dir / 6.0).rgb + texture2D(tIn, vUv + dir / 6.0).rgb);
            vec3 b = a * 0.5 + 0.25 * (texture2D(tIn, vUv - dir * 0.5).rgb + texture2D(tIn, vUv + dir * 0.5).rgb);
            float lb = luma(b);
            col = lb < lMin || lb > lMax ? a : b;
          }
          col += (hash(vUv * uRes + fract(uTime * 7.13) * 91.7) - 0.5) * uGrain * (1.0 - uFade);
          gl_FragColor = vec4(max(col, 0.0), 1.0);
        }` });
    this.siltScene = new THREE.Scene();
    this.siltScene.matrixAutoUpdate = false; this.siltScene.matrixWorldAutoUpdate = false;
    this.silt = null;     // 泥沙团块（45_decor Silt.points），由主程序登记；在单独一层（layer 2）半分辨率绘制
    this.warm = false;    // 预热：强制走一遍散射和泥沙步骤，让着色器在载入时编译
    this.clearCol = new THREE.Color();
    const eOpt = { type: THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.eyeRT = [new THREE.WebGLRenderTarget(1, 1, eOpt), new THREE.WebGLRenderTarget(1, 1, eOpt)];
    this.eyeI = 0;
    this.eyeDt = 0;
    this.rt = {};
    // 第一人称装备单独用一个场景对象渲染（只借用相机子树）。three.js 按场景记灯光状态：
    // 若与世界共用同一场景，装备这一遍没有灯，灯光状态每帧在「有灯 / 无灯」之间来回跳，
    // 所有材质每帧都要重新匹配一次着色器程序。
    this.gearScene = new THREE.Scene();
    this.gearScene.matrixAutoUpdate = false;
    // 相机及其子树在同帧的世界通道已更新，装备通道只需按另一层提交绘制。
    this.gearScene.matrixWorldAutoUpdate = false;
    for (const m of [this.mBright, this.mBlur, this.mBloomLow, this.mAdapt, this.mComp, this.mScat, this.mFxaa]) {
      m.depthTest = false;
      m.depthWrite = false;
    }
  }
  setSize(w, h) {
    const aa = aaMode();
    // 到最后一档才临时省去自动的多重采样。手选的抗锯齿不动，恢复时沿用原来那套着色器。
    const skipSamples = adaptive.level === 6 && SETTINGS.aa === 'auto';
    const samples = aa === 'msaa' && !skipSamples ? Math.min(4, renderer.capabilities.maxSamples || 0) : 0;
    const low = SETTINGS.quality === 'low';
    if (w === this.w && h === this.h && samples === this.samples && low === this.low && aa === this.aa) return;
    for (const target of Object.values(this.rt)) { target.depthTexture?.dispose(); target.dispose(); }
    // 部分手机 GPU 不能渲染到半浮点纹理：退回 8 位（高光会被截断，但能正常运行）
    if (this.hdr == null) this.hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    const type = this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const opt = { type, depthBuffer: false, stencilBuffer: false };
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    this.rt = {};
    // 深度图供散射、泥沙遮挡和装备遮罩读取。多重采样时 three.js 会把深度一并解析到这张图里。
    this.rt.scene = new THREE.WebGLRenderTarget(w, h, { type, samples, depthBuffer: true, stencilBuffer: false,
      depthTexture: new THREE.DepthTexture(w, h) });
    this.rt.scat = new THREE.WebGLRenderTarget(hw, hh, opt);
    if (adaptive.level>=5) this.rt.scat.setSize(Math.max(1,w>>2),Math.max(1,h>>2));
    this.rt.silt = new THREE.WebGLRenderTarget(hw, hh, opt);
    this.rt.q1 = new THREE.WebGLRenderTarget(Math.max(1, w >> 2), Math.max(1, h >> 2), opt);
    this.rt.q2 = this.rt.q1.clone();
    if (!low) {
      this.rt.half = new THREE.WebGLRenderTarget(hw, hh, opt);
      this.rt.e1 = new THREE.WebGLRenderTarget(Math.max(1, w >> 3), Math.max(1, h >> 3), opt);
      this.rt.e2 = this.rt.e1.clone();
    }
    if (aa === 'fxaa') this.rt.ldr = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false });
    this.ov.tScat.value = this.rt.scat.texture; this.ov.tSilt.value = this.rt.silt.texture;
    this.w = w; this.h = h;
    this.samples = samples; this.low = low; this.aa = aa;
    this.mComp.uniforms.uRes.value.set(w, h);
    this.mComp.uniforms.uAspect.value = camera.aspect;
    this.mFxaa.uniforms.uRes.value.set(w, h);
  }
  pass(mat, target) {
    this.quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.cam);
  }
  render(sc, cam, dt = 0) {
    U.uPxScale.value = (2 * Math.tan(cam.fov * Math.PI / 360)) / Math.max(1, this.h);
    if (typeof syncRopeOrder === 'function') syncRopeOrder(cam.position.y);
    syncAuxLights();
    renderer.setRenderTarget(this.rt.scene);
    // 世界与第一人称装备分开写深度，装备只在可见时绘制。
    renderer.shadowMap.needsUpdate = flashShadowDue();
    cam.layers.set(0);
    const optics = SEA ? SEA.optics : Pond, sea = optics.before(sc, cam);      // 露出水面时水面单独画在最后，才能折射、倒映别的东西
    if (sea) renderer.setRenderTarget(this.rt.scene);
    renderer.render(sc, cam);
    renderer.autoClear = false;
    if (sea) optics.after(this, cam);
    const ov = this.ov;
    ov.tDepth.value = this.rt.scene.depthTexture;
    // 装备那一遍会清掉深度：散射和泥沙要在它之前读世界的深度。
    ov.uScatOn.value = (SEA ? !SEA.air : cam.position.y <= 0 || airTier().rays && Pond.site) || this.warm ? 1 : 0;
    if (ov.uScatOn.value) {
      const su = this.mScat.uniforms;
      su.uInvVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
      su.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
      this.pass(this.mScat, this.rt.scat);
    }
    const silt = this.silt;
    ov.uSiltOn.value = silt && (silt.visible || this.warm) ? 1 : 0;
    if (ov.uSiltOn.value) {
      const su = silt.material.uniforms, holder = this.siltScene, shown = silt.visible;
      su.tDepth.value = this.rt.scene.depthTexture;
      su.uInvSize.value.set(1 / this.rt.silt.width, 1 / this.rt.silt.height);
      su.uNF.value.set(cam.near, cam.far);
      renderer.setRenderTarget(this.rt.silt);
      renderer.getClearColor(this.clearCol); const clearA = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false); renderer.setClearColor(this.clearCol, clearA);
      holder.children.length = 0; holder.children.push(silt);
      silt.visible = true; cam.layers.set(2);
      renderer.render(holder, cam);
      cam.layers.set(0); silt.visible = shown;
      holder.children.length = 0;
      renderer.setRenderTarget(this.rt.scene);
    }
    ov.uGear.value = 0;
    if (handLight.visible || dpvRig.visible || SwimStroke.visible || Wrist.visible) {
      const gear = this.gearScene;
      gear.children.length = 0; gear.children.push(cam);   // 只遍历相机子树，不改相机的父节点
      cam.layers.set(1);
      renderer.setRenderTarget(this.rt.scene);
      renderer.clearDepth();
      renderer.render(gear, cam);
      cam.layers.set(0);
      gear.children.length = 0;
      ov.uGear.value = 1;
    }
    const c = this.mComp.uniforms;
    const a = this.mAdapt.uniforms;
    if (c.uEyeOn.value) {
      this.eyeDt += dt;
      if (a.uReset.value || this.eyeDt >= (MOBILE_RENDER ? 0.1 : 0)) {
        a.tIn.value = this.rt.scene.texture; a.tPrev.value = this.eyeRT[this.eyeI].texture;
        a.uDt.value = this.eyeDt;
        this.eyeI ^= 1; this.pass(this.mAdapt, this.eyeRT[this.eyeI]);
        this.eyeDt = 0; a.uReset.value = 0;
      }
    } else {
      this.eyeDt = 0; a.uReset.value = 1;
    }
    this.mBright.uniforms.tIn.value = this.rt.scene.texture;
    if (this.low) {
      this.pass(this.mBright, this.rt.q1);
      const b = this.mBloomLow.uniforms;
      b.tIn.value = this.rt.q1.texture; b.uStep.value.set(1.8 / this.rt.q1.width, 1.8 / this.rt.q1.height);
      this.pass(this.mBloomLow, this.rt.q2);
    } else {
      this.pass(this.mBright, this.rt.half);
      const b = this.mBlur.uniforms;
      b.tIn.value = this.rt.half.texture; b.uDir.value.set(1 / this.rt.q1.width, 0); this.pass(this.mBlur, this.rt.q1);
      b.tIn.value = this.rt.q1.texture; b.uDir.value.set(0, 1 / this.rt.q1.height); this.pass(this.mBlur, this.rt.q2);
      b.tIn.value = this.rt.q2.texture; b.uDir.value.set(1 / this.rt.e1.width, 0); this.pass(this.mBlur, this.rt.e1);
      b.tIn.value = this.rt.e1.texture; b.uDir.value.set(0, 1 / this.rt.e1.height); this.pass(this.mBlur, this.rt.e2);
    }
    c.tScene.value = this.rt.scene.texture; c.tB1.value = this.rt.q2.texture;
    c.tB2.value = this.low ? null : this.rt.e2.texture; c.uWideBloom.value = this.low ? 0 : 1;
    c.tEye.value = c.uEyeOn.value ? this.eyeRT[this.eyeI].texture : null;
    if (this.rt.ldr) {
      // 先合成到 8 位缓冲，再做边缘平滑；颗粒噪点留到平滑之后，不被当成边缘。
      const f = this.mFxaa.uniforms, grain = c.uGrain.value;
      c.uGrain.value = 0;
      this.pass(this.mComp, this.rt.ldr);
      c.uGrain.value = grain;
      f.tIn.value = this.rt.ldr.texture; f.uGrain.value = grain; f.uFade.value = c.uFade.value; f.uTime.value = c.uTime.value;
      this.pass(this.mFxaa, null);
    } else this.pass(this.mComp, null);
    renderer.autoClear = true;
  }
}
const post = new Post();
// 按实际提交游戏帧的时间判断，排除切后台、暂停和单次长卡顿。恢复比降级慢，避免临界帧率抖动。
const adaptive = {
  level:0, seconds:0, frames:0, good:0, cooldown:0, slow:0,
  get detail(){ return this.level>=6 ? .62 : 1; },
  sample(dt,fps) {
    if(!SETTINGS.adaptive || !dt) { this.slow=0; return; }
    if(this.cooldown>0) { this.cooldown-=Math.min(dt,.25); return; }
    // 单次卡住仍然忽略。连续四帧都慢于 10 帧/秒时直接降分辨率，
    // 否则每一帧都超过半秒的机器会一直被当成偶发卡顿，连统计窗口都攒不满。
    this.slow=dt>.1 ? this.slow+1 : 0;
    if(this.slow>=4 && this.level<6) return this.apply(this.level<3 ? 3 : 6);
    if(dt>.5) return;
    this.seconds+=dt;
    this.frames++;
    if(this.seconds<2) return;
    const ratio=this.frames/(this.seconds*fps);
    this.seconds=this.frames=0;
    if(ratio<.82) {
      this.good=0;
      if(this.level<6) this.apply(this.level===3 && !Q().shadow ? 5 : this.level+1);
    } else if(ratio>.96 && this.level>0) {
      if(++this.good>=4) this.apply(this.level===5 && !Q().shadow ? 3 : this.level-1);
    } else this.good=0;
  },
  apply(level) {
    this.level=level;
    this.seconds=this.frames=this.good=this.slow=0;
    this.cooldown=1;
    const size=Q().shadow;
    flashlight.castShadow=renderer.shadowMap.enabled=!!size;      // 第 4 档起停画阴影，见 flashShadowDue
    if(flashlight.shadow.map && flashlight.shadow.map.width!==size) {
      flashlight.shadow.map.dispose();
      flashlight.shadow.map=null;
    }
    if(size) flashlight.shadow.mapSize.set(size,size);
    shadowLast.dirty=true;
    cullTimer=0;
    resize();
    const shift=level>=5 ? 2 : 1;
    post.rt.scat.setSize(Math.max(1,post.w>>shift),Math.max(1,post.h>>shift));
    requestGameFrame();
  }
};
function resize() {
  const vw = Math.max(1, innerWidth), vh = Math.max(1, innerHeight);
  const q = Q(), dpr = window.devicePixelRatio || 1;
  let s = q.scale;
  const maxPx = MOBILE_RENDER ? q.mobilePx : q.dpr ? 8.3e6 : 4.2e6;
  if (q.dpr) s *= Math.min(2, dpr);
  else if (MOBILE_RENDER) s *= Math.min(1.25, dpr);
  s = Math.min(s, Math.sqrt(maxPx / (vw * vh)), renderer.capabilities.maxTextureSize / Math.max(vw, vh));
  s *= [1,.86,.73,.62][Math.min(3,adaptive.level)];
  const w = Math.max(1, Math.floor(vw * s)), h = Math.max(1, Math.floor(vh * s));
  if (w !== post.w || h !== post.h) renderer.setSize(w, h, false);
  canvas.style.width = vw + 'px'; canvas.style.height = vh + 'px';
  camera.aspect = vw / vh; camera.updateProjectionMatrix();
  post.setSize(w, h);
}
