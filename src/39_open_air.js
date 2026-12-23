// =====================================================================
//  井口以上的光：云、太阳阴影、天光、林间光束的着色器
//  天空、水面、岩壁、植被、栈桥和水下抬头看到的天都用这一份，明暗才对得上。
//  第二水域有自己的一套，那时 AIR_GLSL 为空。
// =====================================================================
const AIR_SPAN = 14000;      // 云图首尾相接，一格铺这么多米
// 各档画质：云图边长与步数、太阳阴影边长、倒影与水下画面的比例、环境图边长、波纹图边长、林间光束步数
const AIR_TIERS = {
  low:     { cloud: 320,  steps: 48,  sun: 0,    mirror: 0,   under: .5, env: 128, wave: 128, rays: 0 },
  medium:  { cloud: 512,  steps: 70,  sun: 1024, mirror: .4,  under: .5, env: 256, wave: 192, rays: 8 },
  high:    { cloud: 896,  steps: 104, sun: 2048, mirror: .6,  under: 1,  env: 384, wave: 256, rays: 14 },
  ultra:   { cloud: 1152, steps: 124, sun: 3072, mirror: .75, under: 1,  env: 512, wave: 256, rays: 18 },
  extreme: { cloud: 1536, steps: 144, sun: 4096, mirror: 1,   under: 1,  env: 512, wave: 384, rays: 24 },
};
const airTier = () => {
  const t = AIR_TIERS[SETTINGS.quality] || AIR_TIERS.high;
  return MOBILE_RENDER ? { ...t, mirror: 0, under: .5, sun: Math.min(t.sun, 1024), cloud: Math.min(t.cloud, 512), env: Math.min(t.env, 256), rays: 0 } : t;
};
const AIR_GLSL = SEA ? '' : /* glsl */`
uniform sampler2D uCloudA, uCloudB, uWeather; uniform float uCloudMix; uniform vec4 uCloudK;
uniform highp sampler2DShadow uSunMap; uniform mat4 uSunMapM; uniform vec4 uSunMapK; uniform float uDryView;
// 云：r 直射、g 天光、b 被远处空气洗淡的部分、a 遮住天空的程度
vec4 cdClouds(vec3 d){ vec2 uv = d.xz / (1. + max(d.y, 0.)) * .5 + .5; return mix(texture2D(uCloudA, uv), texture2D(uCloudB, uv), uCloudMix); }
vec4 cdCloudsLod(vec3 d, float l){ return textureLod(uCloudB, d.xz / (1. + max(d.y, 0.)) * .5 + .5, l); }
vec3 cdCloudOver(vec3 sky, vec4 q){
  vec3 c = uKeyLight * q.r * 1.52 + (uSkyLight * 1.02 + uHorizon * .10) * q.g;
  return sky * (1. - q.a) + c * (1. - q.b / max(q.a, 1e-3)) + mix(sky, uHorizon * .92, .55) * q.b;
}
// 云影：沿阳光往上看，头顶那片天有没有云。井口不大，云一过整座井都暗一暗
float cdCloudShade(vec3 p){
  vec3 k = uSunDir.y >= 0. ? uSunDir : -uSunDir; vec2 q = p.xz + k.xz / max(k.y, .22) * 1250.;
  return 1. - .58 * smoothstep(uCloudK.z + .02, uCloudK.z + .28, textureLod(uWeather, (q - uCloudK.xy) / ${AIR_SPAN.toFixed(1)}, 1.).r) * uCloudK.w;
}
// 太阳阴影：树冠、井壁、栈桥、扶手。图外返回负数
float cdSunTap(vec3 p, float soft){
  float lit = -1.; vec4 h = uSunMapM * vec4(p, 1.); vec3 q = h.xyz * .5 + .5; vec2 e = min(q.xy, 1. - q.xy);
  if (uSunMapK.x > 0. && min(e.x, e.y) > 0. && q.z <= 1.) {
  q.z -= uSunMapK.y; float r = uSunMapK.z + soft * uSunMapK.w, a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 1.5708;
  vec2 u = vec2(cos(a), sin(a)) * r, v = vec2(-u.y, u.x);
  lit = .25 * (textureLod(uSunMap, q + vec3(u, 0.), 0.) + textureLod(uSunMap, q + vec3(v * .72, 0.), 0.) + textureLod(uSunMap, q - vec3(u * .86, 0.), 0.) + textureLod(uSunMap, q - vec3(v * .5, 0.), 0.));
  }
  return lit;
}
`;
// 放在 cdOpen 之后：阴影图没有覆盖到的地方，仍按圆形井口估算
const AIR_SUN_GLSL = SEA ? '' : /* glsl */`
float cdSunShade(vec3 p, float soft){
  float s = cdSunTap(p, soft), k = s < 0. ? 0. : uSunMapK.x;
  if (k < 1.) s = mix(cdOpen(p, cdKeyDir()), max(s, 0.), k);
  return s;
}
// 水下一点的阳光从水面哪里进来：顺着折射后的方向回到水面，看那里有没有树影、板影
vec3 cdSunWet(){ vec3 k = cdKeyDir(); vec2 t = k.xz * .75; return vec3(t.x, sqrt(1. - dot(t, t)), t.y); }
float cdSunPool(vec3 p){
  vec3 w = cdSunWet(); vec2 q = p.xz - w.xz / w.y * p.y;
  return cdSunShade(vec3(q.x, .02, q.y), min(-p.y * .035, .5));
}
vec3 cdPondBody(float depth){ return mix(vec3(.030, .135, .130), vec3(.007, .062, .090), smoothstep(1., 13., depth)) * uDayCol; }
`;
function airUniforms() {
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
  const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType); depth.compareFunction = THREE.LessEqualCompare; depth.needsUpdate = true;
  const v4 = (...a) => ({ value: new THREE.Vector4(...a) });
  return {
    uCloudA: { value: blank }, uCloudB: { value: blank }, uWeather: { value: blank }, uCloudMix: { value: 0 }, uCloudK: v4(0, 0, .52, 0),      // 风吹过的距离、起云的门槛、有没有云图
    uDryView: { value: 0 },      // 倒影的镜头在水面以下，画的却是岸上：这时不按水下算雾
    uSunMap: { value: depth }, uSunMapM: { value: new THREE.Matrix4() }, uSunMapK: v4(0, .0012, 1 / 2048, 0),                                     // 强度、深度偏移、半影、每米软化
    uWaveA: { value: blank }, uWaveB: { value: blank }, uMirror: { value: blank }, uMirrorK: v4(0, 0, 1, 0), uMirrorM: { value: new THREE.Matrix4() }, uUnder: { value: blank },
    uPondEnv: { value: null }, uPond: v4(0, 0, 1, 0), uRings: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -99, 0)) },
  };
}

// 林间的光束：清晨和傍晚井口有一层薄薄的水汽，阳光从树缝里斜着穿进来
const AIR_RAYS_GLSL = SEA ? '' : /* glsl */`
vec3 cdAirRays(vec3 ro, vec3 rd, float tMax){
  if (uSunMapK.x <= 0.) return vec3(0.);
  vec3 key = cdKeyDir(); float end = min(tMax, 46.); if (rd.y < -.001) end = min(end, -ro.y / rd.y);
  float jit = cdIGN(), sum = 0.;
  for (int i = 0; i < CD_AIR_N; i++) {
    float t = end * (float(i) + jit) / float(CD_AIR_N); vec3 p = ro + rd * t; float s = cdSunTap(p, 0.); if (s < 0.) s = p.y > 9. ? 1. : 0.;
    float mist = exp(-max(p.y, 0.) * .13) * (.55 + .9 * cdVN(p.xz * .16 + vec2(uTime * .03, p.y * .3)));
    sum += s * mist;
  }
  float mu = max(dot(rd, key), 0.), low = 1. - smoothstep(.25, .95, abs(uSunDir.y));      // 太阳越低，光束越长越浓
  return uKeyLight * cdCloudShade(ro) * sum * end / float(CD_AIR_N) * (.0008 + .0021 * low) * (.35 + 2.6 * pow(mu, 6.));
}
`;
// 井口岩壁：灰白的石灰岩，雨水淌出的黑痕，背阴处的苔，水线上下一圈湿痕和藻，崖顶积着落叶土。返回潮湿程度
const BANK_GLSL = SEA ? '' : /* glsl */`
// 贴图取样用分支外算好的导数，否则显卡会把整段都算一遍，洞里的岩壁也跟着变慢
float cdBank(inout vec3 c, vec3 p, vec3 n, vec3 dx, vec3 dy){
  vec3 tw = pow(abs(n), vec3(4.)); tw /= tw.x + tw.y + tw.z;
  vec3 fa = textureGrad(uRock, p.zy * .97, dx.zy * .97, dy.zy * .97).rgb * tw.x + textureGrad(uRock, p.xz * .97, dx.xz * .97, dy.xz * .97).rgb * tw.y + textureGrad(uRock, p.xy * .97, dx.xy * .97, dy.xy * .97).rgb * tw.z;
  float grit = dot(fa, vec3(.33)) * 2.3;
  float y = p.y, k = smoothstep(-.9, .35, y), vert = smoothstep(.80, .30, abs(n.y)), side = smoothstep(.36, .64, abs(n.x) / (abs(n.x) + abs(n.z) + 1e-4));
  #define CD_WALL(K, O, Y) mix(cdVN(vec2(p.x * (K) + (O), Y)), cdVN(vec2(p.z * (K) + (O) + 3.7, Y)), side)
  float n1 = cdVN(p.xz * .23 + y * .17), n2 = cdVN(p.xz * .91 + y * .62 + 7.), n3 = CD_WALL(3.1, 2., y * 2.7), l = dot(c, vec3(.33));
  vec3 lime = mix(vec3(.47, .43, .355), vec3(.70, .665, .575), n1 * .6 + n3 * .4) * clamp(.34 + 2.1 * l, .30, 1.35);
  lime *= mix(1., clamp(grit, .35, 1.7), .85);
  float sag = 2.2 * CD_WALL(.05, 0., 2.) + .8 * n1, bed = CD_WALL(.14, 0., (y + sag) * 1.7); lime *= .80 + .32 * bed;
  float run = CD_WALL(1.5, 0., y * .11 + n1) * .55 + CD_WALL(4.6, 5., y * .24) * .45, drip = smoothstep(.50, .66, run + .16 * (grit - 1.)) * vert * smoothstep(-.3, .25, y);
  lime = mix(lime, lime * vec3(.25, .27, .27), drip * .82);
  lime = mix(lime, lime * vec3(1.18, .88, .58), smoothstep(.60, .84, CD_WALL(.8, 31., y * .19)) * vert * .65);
  float moss = smoothstep(.42, .78, n2 * .55 + CD_WALL(.42, n1 * 1.4, y * .13) * .5 + .30 * n.y) * smoothstep(-.35, .3, y);
  lime = mix(lime, mix(vec3(.040, .070, .016), vec3(.115, .165, .038), n3) * (.40 + 1.1 * l) * (.45 + .75 * grit), moss * .74);
  float soil = smoothstep(.62, .86, n.y) * smoothstep(3.2, 4.6, y); lime = mix(lime, mix(vec3(.080, .050, .026), vec3(.17, .125, .052), n2) * (.55 + .7 * n3) * (.5 + .6 * grit), soil * .92);
  float wet = smoothstep(.95, .06, y + .60 * (n3 - .5)) * smoothstep(-.7, .0, y); lime *= 1. - .50 * wet;
  lime = mix(lime, vec3(.055, .085, .030) * (.6 + 1.1 * l), smoothstep(.22, .0, y) * smoothstep(-2.4, -.1, y) * .55 * (.4 + .8 * n2));
  c = mix(c, lime, k); return max(wet, drip * .35 * k) * k;
}
`;
