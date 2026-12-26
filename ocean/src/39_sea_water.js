// =====================================================================
//  帕劳 · 水的光学
//  洞穴里天光只从井口来。海里处处是天光：随深度按颜色衰减，岩石和洞壁挡住的地方由天光体积
//  （uSeaVol，见 21_sea_world 的 light）决定。这里替换 40_render 里相应的 GLSL 函数，
//  其余材质、粒子、气泡、手电都沿用原来的代码。
// =====================================================================
const SEA_DAYLIGHT_GLSL = /* glsl */`
uniform highp sampler3D uSeaVol; uniform vec3 uSeaVolO, uSeaVolS;
// r 天光可见度，g 太阳可见度，ba 来光的水平方向
vec4 cdVol(vec3 p){
  vec3 q = (p - uSeaVolO) * uSeaVolS;
  float k = smoothstep(0., .05, min(min(q.x, 1. - q.x), min(q.z, 1. - q.z))) * step(0., q.y);
  return mix(vec4(1., 1., .5, .5), texture(uSeaVol, clamp(q, 0., 1.)), k);
}
float cdDayFade(float y){ return exp(.021 * min(y, 0.)); }
float cdDay(vec3 p){ return p.y > 0. ? 1. : cdVol(p).r * cdDayFade(p.y); }
`;
const SEA_WATER_FN = {
  'float cdOpen(vec3 p, vec3 dir)': `float cdOpen(vec3 p, vec3 dir){ return cdSunShade(p); }`,
  'float cdSkyOpen(vec3 p)': `float cdSkyOpen(vec3 p){ return p.y > 4. ? 1. : cdVol(p).r; }`,
  'vec3 cdNearCen(vec3 p)': `vec3 cdNearCen(vec3 p){ return vec3(0., 0., 1e4); }`,
  'vec3 cdDayDir(vec3 p)': `vec3 cdDayDir(vec3 p){ vec2 d = cdVol(p).ba * 2. - 1.; return normalize(vec3(d.x, sqrt(max(0., 1. - dot(d, d))) + .05, d.y)); }`,
  'vec3 cdWater(vec3 col, vec3 wp, float worldDay)': /* glsl */`
vec3 cdWater(vec3 col, vec3 wp, float worldDay){
  vec3 ro = cameraPosition, d = wp - ro; float dist = length(d); vec3 rd = d / max(dist, 1e-4);
  if (uSeaFog.x > .5) {
    // 从空气里看下去：只有水面以下那一段在水里。浅处透亮的青绿就是这样来的
    float air = dist;
    if (wp.y < 0.) {
      air = min(dist, max(.02, ro.y - uSeaFog.z) / max(-rd.y, 1e-4));
      float wd = dist - air;
      vec3 rw = normalize(vec3(rd.x * .75, min(rd.y, -.35), rd.z * .75));
      float T = exp(-.055 * wd);
      col = col * exp(-uAbsorb * wd * 1.15) * T * .92 + cdSeaBody(vec3(0., wp.y * .5, 0.), rw, 1.) * (1. - T);
    }
    return mix(col, cdHaze(rd), 1. - exp(-air * .00019));
  }
  // 露出水面的岛和船晒得极亮，隔着深水会透出一块颜色不对的影子。那里该只剩水的蓝色
  if (wp.y > .2) col *= exp(-max(dist - 26., 0.) * .09);
  col *= exp(-uAbsorb * dist * (1. - .88 * uFlood));
  float T = exp(-uFogDen * dist);
  col = col * T + cdSeaFog(ro, rd, dist, T);
  // 海床只铺到 uSeaFog.w 米远。到那里之前先完全融进背景的蓝，免得看见一块块方正的断口
  float rim = smoothstep(uSeaFog.w * .62, uSeaFog.w, dist);
  if (rim > 0.) col = mix(col, cdSeaFog(ro, rd, 500., 0.), rim);
  if (uFlood > 0.) {
    float f = max(1. - T, smoothstep(CD_FLOOD_FAR - 26., CD_FLOOD_FAR, dist));
    col = mix(col, max(col, mix(col, CD_FLOOD_FOG, f)), uFlood);
  }
  return col;
}`,
};
// 热带的天：天顶更蓝，海平线带一点乳白，积云有明暗两面
SEA_WATER_FN['vec3 cdSkyBand(vec3 d)'] = /* glsl */`
vec3 cdSkyBand(vec3 d){
  float e = clamp(d.y, 0., 1.), toward = max(0., dot(d, uSunDir));
  vec3 old = mix(uHorizon * (1. + uSolar.y * (toward * toward - .39)), uSkyTop, smoothstep(-.08, .84, e));
  vec3 day = mix(vec3(.50, .74, .96), vec3(.055, .215, .62), pow(e, .52)) + vec3(.62, .52, .36) * .5 * pow(toward, 9.);
  return mix(old, day, uSolar.x);
}
float cdCloud(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * cdVN(p); p = mat2(.8, -.6, .6, .8) * p * 2.07 + vec2(3.1, 7.7); a *= .5; } return s; }`;
SEA_WATER_FN['vec3 cdSky(vec3 d, bool stars)'] = /* glsl */`
vec3 cdSky(vec3 d, bool stars){
  float e = clamp(d.y, 0., 1.);
  vec3 c = cdSkyBand(d);
  if (stars && uSolar.z > 0.) {
    vec2 p = d.xz * (69. / (1. + e)); float seed = cdH2(floor(p));
    vec2 o = vec2(cdH2(floor(p) + 7.), cdH2(floor(p) - 13.)) - .5;
    c += vec3(.56, .73, 1.) * (smoothstep(.925, 1., seed) * (1. - smoothstep(.018, .108, length(fract(p) - .5 - o * .7))) * smoothstep(.06, .31, e) * uSolar.z);
  }
  // 高空几缕卷云，低处是有厚度的积云（见 SeaSky）
  float wisp = smoothstep(.50, .88, cdCloud(d.xz / (e + .3) * vec2(.9, 3.1) + 11. + uTime * .0008)) * .30 * smoothstep(.08, .5, e);
  c = mix(c, (uSkyLight * 1.5 + uKeyLight * .34) , wisp);
  vec4 q = cdClouds(d);
  c = cdCloudOver(c, q, d);
  return c + cdDiscs(d) * pow(1. - q.a, 3.) * (1. - wisp * .6);
}`;
const SEA_HEAD_GLSL = /* glsl */`
uniform vec3 uSeaSun, uSeaSky, uSeaSunW; uniform vec4 uSeaFog;
uniform highp sampler2DShadow uSeaShadow; uniform mat4 uSeaShadowM; uniform vec4 uSeaShadowK;
const vec3 CD_KD = vec3(.118, .0212, .0146), CD_KD2 = vec3(.05, .012, .0095);
uniform sampler2D uCloudA, uCloudB, uWeather, uWaveA, uWaveB, uMirror, uUnder, uFoam; uniform float uCloudMix; uniform vec4 uCloudK, uMirrorK; uniform mat4 uMirrorM;
uniform highp sampler2DShadow uSeaShadow2; uniform mat4 uSeaShadowM2; uniform vec4 uSeaShadowK2;
// 云：r 直射、g 天光、b 被远处空气洗淡的部分、a 遮住天空的程度
vec4 cdClouds(vec3 d){ vec2 uv = d.xz / (1. + max(d.y, 0.)) * .5 + .5; return mix(texture2D(uCloudA, uv), texture2D(uCloudB, uv), uCloudMix); }
vec4 cdCloudsLod(vec3 d, float l){ vec2 uv = d.xz / (1. + max(d.y, 0.)) * .5 + .5; return textureLod(uCloudB, uv, l); }
vec3 cdCloudOver(vec3 sky, vec4 q, vec3 d){
  vec3 c = uKeyLight * q.r * 1.52 + (uSkyLight * 1.02 + uHorizon * .10) * q.g;
  return sky * (1. - q.a) + c * (1. - q.b / max(q.a, 1e-3)) + mix(sky, uHorizon * .92, .55) * q.b;
}
// 云影：沿阳光往上看，头顶那片天有没有云
float cdCloudShade(vec3 p){
  if (uCloudK.w <= 0.) return 1.;
  vec3 k = uSunDir.y >= 0. ? uSunDir : -uSunDir; vec2 q = p.xz + k.xz / max(k.y, .22) * 1250.;
  return 1. - .74 * smoothstep(uCloudK.z + .02, uCloudK.z + .26, texture2D(uWeather, (q - uCloudK.xy) / 14000.).r);
}
// 阳光随深度变暗。最清的大洋水里，约九十米处剩一成，两百米处剩百分之一左右，只有蓝光走得到那里。
// 浅处按好看调得更透一些，过了二十五米逐渐收回到真实的衰减
vec3 cdDown(float y){ float d = max(-y, 0.), e = max(d - 25., 0.); return exp(-CD_KD * d - CD_KD2 * (e * e / (e + 20.))); }
vec3 cdHaze(vec3 rd){ float s = max(0., dot(rd, uSunDir)); return mix(uHorizon * (.86 + .3 * uSolar.y * s * s), vec3(.52, .74, .94), uSolar.x) + uKeyLight * .09 * pow(s, 8.); }
// 太阳阴影：岸上的棕榈、栈桥、船，以及浅水里的礁石。水越深影子越淡
float cdSunShadeFar(vec3 p){
  if (uSeaShadowK2.x <= 0.) return 1.;
  vec4 h = uSeaShadowM2 * vec4(p, 1.); vec3 q = h.xyz / h.w * .5 + .5; vec2 e = min(q.xy, 1. - q.xy);
  float k = smoothstep(0., .04, min(e.x, e.y)) * step(q.z, 1.); if (k <= 0.) return 1.;
  q.z -= uSeaShadowK2.y; float s = 0., r = uSeaShadowK2.z;
  s += texture(uSeaShadow2, q + vec3(-.7 * r, -.3 * r, 0.)); s += texture(uSeaShadow2, q + vec3(.3 * r, -.7 * r, 0.)); s += texture(uSeaShadow2, q + vec3(.7 * r, .3 * r, 0.)); s += texture(uSeaShadow2, q + vec3(-.3 * r, .7 * r, 0.));
  return mix(1., s * .25, k * uSeaShadowK2.x);
}
float cdSunShade(vec3 p){
  if (uSeaShadowK.x <= 0.) return cdSunShadeFar(p);
  vec4 h = uSeaShadowM * vec4(p, 1.);
  vec3 q = h.xyz / h.w * .5 + .5;
  vec2 e = min(q.xy, 1. - q.xy);
  float k = smoothstep(0., .06, min(e.x, e.y)) * step(q.z, 1.);
  if (k <= 0.) return cdSunShadeFar(p);
  q.z -= uSeaShadowK.y;
  float s = 0., r = uSeaShadowK.z;
  vec2 j = vec2(fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5, 0.); j.y = fract(j.x * 7.13) - .5;
  s += texture(uSeaShadow, q + vec3((vec2(-.7, -.3) + j) * r, 0.));
  s += texture(uSeaShadow, q + vec3((vec2(.3, -.7) + j) * r, 0.));
  s += texture(uSeaShadow, q + vec3((vec2(.7, .3) + j) * r, 0.));
  s += texture(uSeaShadow, q + vec3((vec2(-.3, .7) + j) * r, 0.));
  return mix(k < 1. ? cdSunShadeFar(p) : 1., s * .25, k * uSeaShadowK.x);
}
// 水体本身的颜色：往下看是墨蓝，平视是深蓝，往上看发亮；浅滩上方被沙底映得泛绿
vec3 cdSeaBody(vec3 q, vec3 rd, float open){
  float u = rd.y * .5 + .5, mu = max(dot(rd, uSeaSunW), 0.);
  vec3 b = mix(vec3(.0042, .0370, .0860), vec3(.0150, .1360, .2200), u * u * (3. - 2. * u));
  b = mix(b, vec3(.092, .760, .820) * (.50 + .66 * u), uSeaFog.y * smoothstep(-24., -2., q.y));
  return b * cdDown(q.y) * uSeaSky * open * (1. + 1.5 * pow(mu, 7.));
}
// 沿视线取三处天光，按透过率加权。站在黑洞里往外看，近处的水是暗的，洞口外的水是亮的
vec3 cdSeaFog(vec3 ro, vec3 rd, float dist, float T){
  vec3 s = vec3(0.);
  for (int i = 0; i < 3; i++) {
    float t = min(dist, -log(1. - (float(i) + .5) / 3. * (1. - T)) / uFogDen);
    vec3 q = ro + rd * t;
    s += cdSeaBody(q, rd, cdVol(q).r);
  }
  return s * (1. - T) / 3.;
}
`;
const SEA_TAIL_GLSL = /* glsl */`
// 水面波纹聚出的光网，顺着折射后的阳光投下来。越深越模糊
float cdSeaCaustic(vec3 p){
  float k = exp(p.y * .062) * smoothstep(.12, .5, uSunDir.y);
  if (k < .02) return 1.;
  vec2 q = p.xz - uSeaSunW.xz / uSeaSunW.y * p.y;
  return 1. + k * (cdCaustic(q * .74, uTime * 1.1) * 1.55 - .42);
}
vec3 cdSeaLight(vec3 p, vec3 n, float caus){
  vec4 v = cdVol(p + n * 1.1);
  vec2 d = v.ba * 2. - 1.; vec3 dir = normalize(vec3(d.x, sqrt(max(0., 1. - dot(d, d))) + .05, d.y));
  float w = dot(n, dir) * .5 + .5;
  vec3 sky = uSeaSky * v.r * (.2 + .8 * w * w);
  float sh = p.y > -16. ? mix(1., cdSunShade(p), exp(p.y * .09)) : 1.;
  vec3 sun = uSeaSun * v.g * sh * max(dot(n, uSeaSunW), 0.) * caus;
  vec3 up = uSeaSky * v.r * vec3(.10, .24, .22) * (.5 - .5 * n.y) * (.3 + uSeaFog.y);
  return cdDown(p.y) * (sky + sun + up);
}
`;
const SEA_SHAFT_GLSL = /* glsl */`
vec3 cdSunShafts(vec3 ro, vec3 rd, float tMax){
  if (uSeaFog.x > .5 || uSeaSun.g < .02) return vec3(0.);
  float endT = min(tMax, 64.);
  if (rd.y > .001) endT = min(endT, max(0., uSeaFog.z - ro.y) / rd.y);
  vec2 slope = uSeaSunW.xz / uSeaSunW.y, drift = vec2(.05, -.034) * uTime;
  float jit = cdIGN(); vec3 sum = vec3(0.);
  for (int i = 0; i < CD_SHAFT_N; i++) {
    float u = (float(i) + jit) / float(CD_SHAFT_N), t = endT * u * u;
    vec3 p = ro + rd * t; vec4 v = cdVol(p);
    if (v.g < .02) continue;
    vec2 q = p.xz - slope * p.y;
    float n = cdVN(q * .31 + drift) * .6 + cdVN(q * .87 - drift * 1.8) * .4;
    float ray = smoothstep(.46, .84, n) * exp(p.y * .03);
    // 洞里只有天窗下面有太阳，光柱因此格外分明
    float cave = 1. - smoothstep(.12, .5, v.r);
    sum += v.g * (.07 + 1.5 * ray + 3.4 * cave) * exp(-(uAbsorb * .7 + uFogDen + uTurb) * t) * cdDown(p.y) * (2. * u);
  }
  float mu = max(dot(rd, uSeaSunW), 0.);
  return sum * endT / float(CD_SHAFT_N) * uSeaSun * vec3(.42, .86, 1.) * (.0021 + .0105 * pow(mu, 5.));
}`;
// 找到函数定义并整段替换
function seaSwap(src, head, body) {
  const at = src.indexOf(head);
  if (at < 0) throw new Error('水体着色器里没有 ' + head);
  let i = src.indexOf('{', at), depth = 0;
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && !--depth) break; }
  return src.slice(0, at) + body + src.slice(i + 1);
}
if (SEA) {
  SEA.glsl = (part, src) => {
    if (part === 'water') {
      for (const [head, body] of Object.entries(SEA_WATER_FN)) src = seaSwap(src, head, body);
      return src.replace('float cdH2(vec2 p)', SEA_HEAD_GLSL.replace(/\$/g, '$$$$') + 'float cdH2(vec2 p)').replace(SEA_DAYLIGHT_GLSL, '')
        .replace('uniform float uTime;', SEA_DAYLIGHT_GLSL + 'uniform float uTime;') + SEA_TAIL_GLSL;
    }
    if (part === 'scatter') return seaSwap(src, 'vec3 cdSunShafts(vec3 ro, vec3 rd, float tMax)', SEA_SHAFT_GLSL);
    if (part === 'light') return /* glsl */`
        float day = cdDay(vCdW);
        {
          vec3 wn2 = normalize((vec4(normal, 0.) * viewMatrix).xyz);
          if (vCdW.y > 0.) {
            vec3 L = cdKeyDir(); float sh = cdSunShade(vCdW) * cdCloudShade(vCdW), lamS = max(dot(wn2, L), 0.) * sh;
            // 天光分上下：头顶的蓝，海平线的白，从亮沙和浅水反上来的青绿
            float up = wn2.y, sea = smoothstep(14., 0., vCdW.y);
            vec3 amb = uSkyLight * mix(vec3(.62, .58, .52), vec3(.92, .98, 1.12), up * .5 + .5) * mix(.62, 1., smoothstep(-.7, .5, up)) * cdSkyOpen(vCdW);
            amb += uKeyLight * mix(vec3(.16, .13, .09), vec3(.05, .17, .17), sea) * max(0., .35 - up) * .62 * mix(.45, 1., sh);
            #ifndef CD_HAND
            // 水面晃动的反光映在崖脚、船底和栈桥背面
            if (vCdW.y < 9. && uSunDir.y > .05) {
              vec2 q = vCdW.xz + L.xz / max(L.y, .25) * vCdW.y; float ca = cdCaustic(q * .62, uTime * 1.25);
              amb += uKeyLight * vec3(.80, 1., .95) * pow(ca, 1.2) * .62 * smoothstep(9., .4, vCdW.y) * smoothstep(.55, -.35, up) * cdCloudShade(vCdW);
            }
            #endif
            reflectedLight.indirectDiffuse += diffuseColor.rgb * (uKeyLight * lamS + amb + cdLampFill(vCdW, wn2));
            #ifndef CD_HAND
            {   // 阳光的高光、天空在湿亮表面上的掠射反光
              vec3 V = normalize(cameraPosition - vCdW), H = normalize(L + V); float a = max(roughnessFactor * roughnessFactor, .02), nh = max(dot(wn2, H), 0.), k = nh * nh * (a * a - 1.) + 1., nv = max(dot(wn2, V), .04), F = .04 + .96 * pow(1. - max(dot(V, H), 0.), 5.);
              reflectedLight.indirectSpecular += uKeyLight * lamS * min(a * a / (k * k) * F * .25 / max(nv, .3), 6.);
              float g = (.04 + .5 * pow(1. - nv, 5.)) * (1. - roughnessFactor) * (1. - roughnessFactor); reflectedLight.indirectSpecular += cdSkyBand(reflect(-V, wn2)) * g * smoothstep(-.3, .3, reflect(-V, wn2).y);
            }
            #endif
          } else {
            float caus = 1.;
            #ifdef CD_CAUSTIC
              caus = cdSeaCaustic(vCdW);
            #endif
            reflectedLight.indirectDiffuse += diffuseColor.rgb * (cdSeaLight(vCdW, wn2, caus) + (vCdW.y > -2. ? cdLampFill(vCdW, wn2) : vec3(0.)));
            #ifndef CD_HAND
            // 阳光在湿滑表皮、鳞片上的亮斑
            float sm = 1. - roughnessFactor;
            vec3 H = normalize(uSeaSunW + normalize(cameraPosition - vCdW));
            reflectedLight.indirectSpecular += uSeaSun * cdDown(vCdW.y) * cdVol(vCdW).g * caus * sm * sm * .5 * pow(max(dot(wn2, H), 0.), mix(6., 90., sm));
            #endif
          }
          #ifndef CD_HAND
          if (uFlood > 0.) reflectedLight.indirectDiffuse += diffuseColor.rgb * cdFloodL(wn2, vCdW);
          #endif
        }`;
    return src;
  };
  SEA.uniforms = () => {
    const vol = new THREE.Data3DTexture(new Uint8Array([255, 255, 128, 128]), 1, 1, 1);
    vol.format = THREE.RGBAFormat; vol.needsUpdate = true;
    const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
    const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType); depth.compareFunction = THREE.LessEqualCompare; depth.needsUpdate = true;
    return {
      uSeaVol: { value: vol }, uSeaVolO: { value: new THREE.Vector3(1e6, 0, 0) }, uSeaVolS: { value: new THREE.Vector3(1, 1, 1) },
      uSeaSun: { value: new THREE.Vector3(1.6, 1.5, 1.3) }, uSeaSky: { value: new THREE.Vector3(.7, .85, .95) }, uSeaSunW: { value: new THREE.Vector3(.2, .95, .2) },
      uSeaFog: { value: new THREE.Vector4(0, 0, 0, 0) },      // x：镜头在空气里；y：浅滩泛绿的程度；z：镜头处的浪高；w：海床铺到多远
      uCloudA: { value: blank }, uCloudB: { value: blank }, uCloudMix: { value: 0 }, uCloudK: { value: new THREE.Vector4(0, 0, .56, 0) }, uWeather: { value: blank },
      uWaveA: { value: blank }, uWaveB: { value: blank }, uMirror: { value: blank }, uMirrorK: { value: new THREE.Vector4() }, uMirrorM: { value: new THREE.Matrix4() }, uUnder: { value: blank }, uFoam: { value: blank },
      uSeaShadow2: { value: depth }, uSeaShadowM2: { value: new THREE.Matrix4() }, uSeaShadowK2: { value: new THREE.Vector4(0, .0012, 1 / 2048, 0) },
      uSeaShadow: { value: depth }, uSeaShadowM: { value: new THREE.Matrix4() }, uSeaShadowK: { value: new THREE.Vector4(0, .0015, 1 / 2048, 0) },
    };
  };
}
