// =====================================================================
//  帕劳 · 地面材质：沙、珊瑚碎屑、活礁石、石灰岩、洞穴钙华、林下草土
//  六层贴图数组，三平面投影，按底质权重和各层自己的高低起伏混合。权重由网格顶点带来。
// =====================================================================
const SEA_GROUND = ['sand', 'rubble', 'reef', 'cliff', 'cave', 'turf'];
const SeaGround = { color: { value: null }, normal: { value: null } };
async function seaGroundTextures() {
  const n = SEA_GROUND.length, S = SEA_LEAN.level === 2 ? 256 : SEA_LEAN.level || SETTINGS.quality === 'low' ? 512 : 1024, col = new Uint8Array(S * S * 4 * n), nor = new Uint8Array(S * S * 4 * n);
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d', {willReadFrequently: true});
  const read = async name => { const b = await SeaPack.image(name, false); g.globalCompositeOperation = 'copy'; g.drawImage(b, 0, 0, S, S); b.close(); return g.getImageData(0, 0, S, S).data; };
  for (let k = 0; k < n; k++) {
    const id = SEA_GROUND[k], at = k * S * S * 4;
    if (SeaPack.has(`ground/${id}_c.webp`)) {
      // _c 颜色，_n 法线 xy，_m：红=起伏 绿=粗糙 蓝=遮蔽
      const c = await read(`ground/${id}_c.webp`), q = await read(`ground/${id}_n.webp`), m = await read(`ground/${id}_m.webp`);
      for (let i = 0; i < S * S * 4; i += 4) {
        col[at + i] = c[i]; col[at + i + 1] = c[i + 1]; col[at + i + 2] = c[i + 2]; col[at + i + 3] = m[i];
        nor[at + i] = q[i]; nor[at + i + 1] = q[i + 1]; nor[at + i + 2] = m[i + 1]; nor[at + i + 3] = m[i + 2];
      }
    } else {
      const base = [[214, 200, 170], [176, 164, 142], [150, 112, 110], [168, 164, 152], [196, 184, 158], [70, 88, 44]][k], f = makeTileNoise(31 + k);
      const h = (x, y) => .5 * f(x * 8, y * 8, 8) + .28 * f(x * 24, y * 24, 24) + .22 * f(x * 96, y * 96, 96);
      for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4) {
        const u = x / S, v = y / S, a = h(u, v), dx = h((x + 1) / S, v) - a, dy = h(u, (y + 1) / S) - a, q = .72 + .5 * a;
        for (let c = 0; c < 3; c++) col[at + i + c] = Math.min(255, base[c] * q);
        col[at + i + 3] = 255 * a; nor[at + i] = clamp(128 - dx * 1800, 0, 255); nor[at + i + 1] = clamp(128 - dy * 1800, 0, 255); nor[at + i + 2] = 230; nor[at + i + 3] = 255;
      }
    }
    await nextFrame();
  }
  const make = (data, srgb) => {
    const t = new THREE.DataArrayTexture(data, S, S, n);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = Math.min(MOBILE_RENDER ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    t.onUpdate = () => { t.image.data = null; t.onUpdate = null; };
    return t;
  };
  SeaGround.color.value = make(col, true); SeaGround.normal.value = make(nor, false);
}
const SEA_GROUND_GLSL = /* glsl */`
  uniform highp sampler2DArray uGroundC, uGroundN;
  varying vec4 vGround, vTint;
  vec3 seaP, seaDx, seaDy, seaN, seaW;      // 投影坐标、导数、法线、三平面权重
  // 一层材质：颜色+起伏、世界法线、粗糙度
  void seaLayer(float L, float s, out vec4 c, out vec3 nn, out vec2 m){
    c = vec4(0.); nn = vec3(0.); m = vec2(0.);
    vec3 p = seaP * s, dx = seaDx * s, dy = seaDy * s;
    if (seaW.x > 0.) { vec4 q = textureGrad(uGroundN, vec3(p.zy, L), dx.zy, dy.zy); vec2 t = q.xy * 2. - 1.;
      c += textureGrad(uGroundC, vec3(p.zy, L), dx.zy, dy.zy) * seaW.x; nn += vec3(seaN.x, t.y + seaN.y, t.x + seaN.z) * seaW.x; m += q.zw * seaW.x; }
    if (seaW.y > 0.) { vec4 q = textureGrad(uGroundN, vec3(p.xz, L), dx.xz, dy.xz); vec2 t = q.xy * 2. - 1.;
      c += textureGrad(uGroundC, vec3(p.xz, L), dx.xz, dy.xz) * seaW.y; nn += vec3(t.x + seaN.x, seaN.y, t.y + seaN.z) * seaW.y; m += q.zw * seaW.y; }
    if (seaW.z > 0.) { vec4 q = textureGrad(uGroundN, vec3(p.xy, L), dx.xy, dy.xy); vec2 t = q.xy * 2. - 1.;
      c += textureGrad(uGroundC, vec3(p.xy, L), dx.xy, dy.xy) * seaW.z; nn += vec3(t.x + seaN.x, t.y + seaN.y, seaN.z) * seaW.z; m += q.zw * seaW.z; }
  }
  vec3 seaWN; float seaRough;
  // 远处的林冠：一团团的树头，中间亮、缝里黑，法线朝外翻
  float seaH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec4 seaCrown(vec2 p){
    vec2 i = floor(p), f = fract(p), v = vec2(0.); float d1 = 9., d2 = 9., id = 0.;
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { vec2 g = vec2(float(a), float(b)), o = g + .5 + .42 * (vec2(seaH(i + g), seaH(i + g + 17.)) * 2. - 1.) - f; float d = dot(o, o); if (d < d1) { d2 = d1; d1 = d; v = -o; id = seaH(i + g + 5.); } else if (d < d2) d2 = d; }
    return vec4(v, sqrt(d2) - sqrt(d1), id);
  }
`;
function seaGroundMaterial(far) {
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0 }), { silt: 0 });
  mat.defines[far ? 'SEA_FAR_LAND' : 'SEA_LAND'] = '';
  const patch = mat.onBeforeCompile;
  mat.onBeforeCompile = shader => {
    patch(shader);
    shader.uniforms.uGroundC = SeaGround.color; shader.uniforms.uGroundN = SeaGround.normal;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 ground, tint; varying vec4 vGround, vTint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vGround = ground; vTint = tint;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + SEA_GROUND_GLSL)
      .replace('#include <map_fragment>', /* glsl */`
      {
        seaN = normalize(vCdN); seaP = vCdW; seaDx = dFdx(vCdW); seaDy = dFdy(vCdW);
        seaW = pow(abs(seaN), vec3(5.)); seaW = max(seaW / (seaW.x + seaW.y + seaW.z) - .14, 0.); seaW /= seaW.x + seaW.y + seaW.z;
        float dist = length(vCdW - cameraPosition), y = vCdW.y;
        float sand = vGround.x, live = vGround.y, green = vGround.z, inside = vGround.w;
        float n1 = cdVN(vCdW.xz * .11 + y * .07), n2 = cdVN(vCdW.xz * .53 + y * .31 + 7.);
        // 六层的权重
        float land = smoothstep(.2, 1.6, y);
        float w0 = sand * mix(1., .55, smoothstep(.45, .8, live)), w5 = green * land;
        float w1 = (1. - sand) * .25 * (1. - inside) * (1. - land) + sand * (1. - sand) * 2.2 * (1. - land) + smoothstep(.55, .8, n2) * live * .5 * smoothstep(.7, .95, seaN.y);
        float w2 = live * 1.35 * (1. - land), w4 = inside * (1. - sand) * 1.2;
        float w3 = (1. - inside) * (1. - sand) * max(land * (1. - green), .9 - live);
        w0 *= 1. - w5;
        float L0 = 3., L1 = 4., a = w3, b = -1.;
        float ws[6]; ws[0] = w0; ws[1] = w1; ws[2] = w2; ws[3] = w3; ws[4] = w4; ws[5] = w5;
        a = -1.; L0 = 0.; L1 = 1.;
        for (int i = 0; i < 6; i++) { float w = ws[i]; if (w > a) { b = a; L1 = L0; a = w; L0 = float(i); } else if (w > b) { b = w; L1 = float(i); } }
        vec4 c0, c1; vec3 q0, q1; vec2 m0, m1;
        #define SEA_SCALE(L) (L < .5 ? .42 : L < 1.5 ? .62 : L < 2.5 ? .46 : L < 3.5 ? .21 : L < 4.5 ? .27 : .4)
        seaLayer(L0, SEA_SCALE(L0), c0, q0, m0);
        float k = 0.;
        if (b > .06 * a) {
          seaLayer(L1, SEA_SCALE(L1), c1, q1, m1);
          float t = b / (a + b), h0 = c0.a * .55 + (1. - t), h1 = c1.a * .55 + t, top = max(h0, h1) - .16;
          float e0 = max(h0 - top, 0.), e1 = max(h1 - top, 0.); k = e1 / (e0 + e1);
          c0 = mix(c0, c1, k); q0 = mix(q0, q1, k); m0 = mix(m0, m1, k);
        }
        float reef = (L0 == 2. ? 1. - k : 0.) + (L1 == 2. ? k : 0.);
        vec3 c = c0.rgb;
        // 远处用大尺度的明暗打破重复
        c *= .8 + .4 * n1;
        // 活礁石上一片片的壳状藻、海绵、草皮
        if (reef > .01) {
          float h = cdVN(vCdW.xz * .37 + vec2(y * .23, 3.)), g = cdVN(vCdW.zx * .81 + vec2(5., y * .4));
          vec3 crust = mix(vec3(1.18, .82, .92), vec3(.86, .96, .62), smoothstep(.35, .7, h));
          crust = mix(crust, vec3(1.38, .74, .46), smoothstep(.74, .86, g)); crust = mix(crust, vec3(.74, .7, 1.2), smoothstep(.8, .9, h * g + .3 * h));
          c *= mix(vec3(1.), crust, reef * .8);
        }
        // 石灰岩崖面：一层层的岩床，雨水从檐口淌下来留下的黑色藻痕，几处铁锈黄
        float rockW = (L0 == 3. ? 1. - k : 0.) + (L1 == 3. ? k : 0.);
        if (rockW > .01 && y > -.5) {
          vec4 mc; vec3 mn; vec2 mm; seaLayer(3., .053, mc, mn, mm); c *= mix(1., .55 + .95 * dot(mc.rgb, vec3(.33)) / .42, .62 * rockW); q0 = mix(q0, mn, .42 * rockW);
          // 崖面上的横坐标：朝东西的面用 z，朝南北的面用 x，中间两份掺着。不能按法线去乘坐标，离原点几百米时法线抖一点纹路就全乱了
          float vert = smoothstep(.75, .25, abs(seaN.y)), side = smoothstep(.36, .64, abs(seaN.x) / (abs(seaN.x) + abs(seaN.z) + 1e-4));
          #define SEA_WALL(K, O, Y) mix(cdVN(vec2(vCdW.x * (K) + (O), Y)), cdVN(vec2(vCdW.z * (K) + (O) + 3.7, Y)), side)
          float sag = 3.4 * SEA_WALL(.021, 0., 4.) + 1.2 * n1, bed = SEA_WALL(.06, 0., (y + sag) * 1.15), fine = SEA_WALL(.15, 0., (y + sag) * 4.6 + n2 * 2.), fadeB = 1. - .86 * smoothstep(50., 170., dist);
          c *= mix(1., (.80 + .30 * bed) * (.92 + .14 * fine), rockW * fadeB);
          float run = SEA_WALL(1.15, 0., y * .075 + n1) * .58 + SEA_WALL(3.7, 5., y * .16) * .42, drip = smoothstep(.50, .80, run) * vert * smoothstep(.6, 4., y);
          c = mix(c, c * vec3(.27, .29, .30), drip * .86 * rockW);
          float rust = smoothstep(.62, .86, SEA_WALL(.62, 31., y * .13)) * vert; c = mix(c, c * vec3(1.16, .90, .62), rust * .75 * rockW);
          float moss = smoothstep(.45, .8, mix(cdVN(vCdW.xz * .33), SEA_WALL(.30, n1 * 1.6, y * .085 + n1 * 2.), vert) + .35 * seaN.y) * smoothstep(2.5, 7., y); c = mix(c, vec3(.060, .092, .030) * (.7 + .8 * n2), moss * .62 * rockW);
        }
        // 潮间带：湿石发黑，长一圈绿藻
        float tide = smoothstep(1.5, .25, y) * smoothstep(-1.2, .1, y) * (1. - sand);
        c = mix(c, c * vec3(.42, .46, .36), tide * .8);
        // 沙滩被浪打湿的边缘
        float wet = sand * smoothstep(.75, .12, y + .12 * n2) * smoothstep(-.5, 0., y);
        c *= 1. - .42 * wet;
        float keepN = 0., dry = sand * smoothstep(.35, 1.1, y);
        // 岸上的干沙被风抹平，只剩浅浅的起伏和细粒
        q0 = mix(q0, normalize(seaN + vec3(cdVN(vCdW.xz * .55) - .5, 0., cdVN(vCdW.zx * .55 + 7.) - .5) * .16), dry * .90); c = mix(c, vec3(dot(c, vec3(.4, .4, .2))) * vec3(1.10, 1.02, .88) * (.92 + .10 * n2 + .05 * cdVN(vCdW.xz * 19.)), dry * .55);
        #if defined(SEA_FAR_LAND)
          vec4 cr = seaCrown(vec2(vCdW.x + vCdW.y * .35 * sign(seaN.x), vCdW.z + vCdW.y * .55 * sign(seaN.z)) / 5.6);
          vec3 leaf = mix(vec3(.022, .050, .012), vec3(.082, .125, .030), cr.w) * (.55 + .8 * n2); leaf *= .30 + .95 * smoothstep(.02, .55, cr.z);
          float gw = smoothstep(.18, .42, green + (cdVN(vCdW.xz * .21) - .5) * .22) * smoothstep(.38, .62, abs(normalize(cross(seaDx, seaDy)).y));       // 按这一面真正的坡度，不按顶点插出来的法线 c = mix(c, leaf, gw); q0 = normalize(mix(q0, normalize(seaN + vec3(cr.x, .25, cr.y) * 1.15), gw)); m0 = mix(m0, vec2(.85, 1.), gw); keepN = gw;
        #endif
        diffuseColor.rgb = c * vTint.rgb * mix(1., vTint.a, .92) * mix(1., m0.y, .7);
        seaRough = mix(m0.x, .28, max(wet * .8, tide * .5)); seaWN = normalize(mix(q0, seaN, smoothstep(26., 70., dist) * .6 * (1. - keepN)));
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = seaRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(seaWN, 0.)).xyz);');
  };
  ALL_PATCHED.push(mat);
  return mat;
}
