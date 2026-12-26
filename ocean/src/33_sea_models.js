// =====================================================================
//  帕劳 · 模型读取与实例材质
//  模型由 ocean/tools/models/*.py 用 Blender 生成（格式见 tools/seakit.py 的 export）。
//  所有生物共用一种实例化方式：每个实例带 位置+大小、朝向四元数、四个随机量，动作在顶点着色器里算。
// =====================================================================
const SeaModels = {
  cache: new Map(), fresh: [], beat: 0, line: [Promise.resolve(), Promise.resolve(), Promise.resolve()], turn: 0,
  // 移动设备上最多同时解三张图，免得几百张解开的图一起占着内存
  queue(job) { if (!SEA_LEAN.level) return job(); const i = this.turn++ % this.line.length, p = this.line[i].then(job); this.line[i] = p.catch(() => {}); return p; },
  // 贴图头一次画到时才传显卡，一张要卡几十毫秒。读进来以后每帧传一张，换潜点、入水时就都备好了；菜单里多传几张
  // 水下隔两帧才传一张：大图连带生成多级缩小图，一张就要占掉大半帧
  feed(ms = 0, every = 1) {
    if (!this.fresh.length || ++this.beat % every) return;
    const t0 = performance.now(); do { const t = this.fresh.shift(); if (!t) return; renderer.initTexture(t); t.userData.up = true; t.userData.landed?.(); } while (performance.now() - t0 < ms);
  },
  nose(name) { const d = SeaPack.json(`models/${name}.json`); return d ? d.lo[0] + d.span[0] : 1; },      // 重心到吻端多远
  has(name) { return this.cache.has(name) || SeaPack.has(`models/${name}.json`); },
  get(name) {
    if (!this.cache.has(name)) this.cache.set(name, this.load(name));
    return this.cache.get(name);
  },
  async load(name) {
    const doc = SeaPack.json(`models/${name}.json`), buf = (await SeaPack.bytes(`models/${name}.bin`)).buffer, [lx, ly, lz] = doc.lo, [sx, sy, sz] = doc.span;
    const lods = doc.lods.map(({nv, ni, at, big}) => {
      const g = new THREE.BufferGeometry(), q = new Uint16Array(buf, at.pos, nv * 4), p = new Float32Array(nv * 3);
      for (let i = 0; i < nv; i++) { p[i * 3] = lx + q[i * 4] / 65535 * sx; p[i * 3 + 1] = ly + q[i * 4 + 1] / 65535 * sy; p[i * 3 + 2] = lz + q[i * 4 + 2] / 65535 * sz; }
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, at.nor, nv * 4), 4, true));
      g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf, at.uv, nv * 2), 2, true));
      g.setAttribute('rig', new THREE.BufferAttribute(new Uint8Array(buf, at.rig, nv * 4), 4, true));
      g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(buf, at.col, nv * 4), 4, true));
      g.setIndex(new THREE.BufferAttribute(big ? new Uint32Array(buf, at.idx, ni) : new Uint16Array(buf, at.idx, ni), 1));
      g.computeBoundingSphere();
      return g;
    });
    const maps = {}, own = [];
    await Promise.all(Object.entries(doc.tex).map(([k, file]) => this.queue(async () => {
      const t = new THREE.Texture(await SeaPack.image('models/' + file, true, seaTexMax()));
      t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = Math.min(MOBILE_RENDER ? 2 : 6, renderer.capabilities.getMaxAnisotropy());
      if (k === 'c') t.colorSpace = THREE.SRGBColorSpace;
      t.name = file; t.needsUpdate = true; maps[k] = t;
      t.onUpdate = () => { t.onUpdate = null; t.image.close(); };      // 已经在显卡里了，解码后的原图立刻放掉
      if (SEA_LEAN.level && game.state === 'loading') renderer.initTexture(t); else { own.push(t); this.fresh.push(t); }
    })));
    // 游到半路才读进来的模型，等贴图都进了显卡再交出去。不然它一露面，两三张大图就挤在同一帧里上传
    if (game.state !== 'loading') await Promise.all(own.filter(t => !t.userData.up).map(t => new Promise(r => { t.userData.landed = r; })));
    return { name, lods, maps, meta: doc.meta || {}, lo: doc.lo, span: doc.span, radius: Math.hypot(...doc.span) / 2 };
  },
};
// 海流与涌浪：越靠近水面摆幅越大。植物、鱼群、潜水员用同一份
const SEA_FLOW_GLSL = `vec3 seaFlow(vec3 p, float t){
  float d = exp(min(p.y, 0.) * .06), s = sin(t * .84 - dot(p.xz, vec2(.071, -.089)));
  vec2 v = vec2(.62, -.78) * (s * d) + .24 * vec2(sin(t * .41 + p.x * .13 + p.z * .07), cos(t * .37 + p.z * .11));
  return vec3(v.x, 0., v.y);
}`;
function seaFlowAt(p, t, out) {
  const d = Math.exp(Math.min(p.y, 0) * .06), s = Math.sin(t * .84 - (p.x * .071 - p.z * .089));
  return out.set(.62 * s * d + .24 * Math.sin(t * .41 + p.x * .13 + p.z * .07), 0, -.78 * s * d + .24 * Math.cos(t * .37 + p.z * .11));
}
// 各类动物的动作。p 是模型坐标（吻朝 +X），n 是法线，a = (相位, 幅度, 转弯, 附加：鱼的胸鳍比尾巴划得勤多少)
const SEA_RIGS = {
  static: '',
  plant: '',
  fish: `
    float s = rig.x, w = a.x - s * uWave.x, amp = a.y * (uWave.y + uWave.z * s * s);
    float bend = sin(w) * amp + a.z * (s - .35) * (s - .35) * sign(s - .35) * 1.3;
    float slope = (cos(w) * uWave.x * amp - sin(w) * 2. * a.y * uWave.z * s + a.z * 2.6 * abs(s - .35)) / uLen;
    float part = floor(rig.z * 255. + .5);
    if ((part == 1. || part == 2.) && uWave.w > 0.) {      // 胸鳍绕着鳍根划：上下扇，同时前后掠，鳍梢慢半拍
      vec3 J = uJ[int(part) - 1]; float side = part == 1. ? 1. : -1., k = smoothstep(0., .3, rig.y) * min(uWave.w, 1.8), q = a.x * (.5 + a.w) + (part - 1.) * .4 - rig.y * .7;
      float u = sin(q) * .42 * k, v = (.12 + .26 * cos(q)) * k * side; vec3 r = p - J;
      r.yz = vec2(r.y * cos(u) + r.z * side * sin(u), r.z * cos(u) - r.y * side * sin(u)); n.yz = vec2(n.y * cos(u) + n.z * side * sin(u), n.z * cos(u) - n.y * side * sin(u));
      r.xz = vec2(r.x * cos(v) + r.z * sin(v), r.z * cos(v) - r.x * sin(v)); n.xz = vec2(n.x * cos(v) + n.z * sin(v), n.z * cos(v) - n.x * sin(v)); p = J + r;
    }
    else if (rig.y > 0.) p.z += sin(w * 1.3 - rig.y * 2.4) * rig.y * .03 * uLen;
    p.z += bend * uLen; n.x += n.z * slope * uLen; `,
  whale: `
    float s = rig.x, w = a.x - s * uWave.x, amp = a.y * (uWave.y + uWave.z * s * s);
    float part = floor(rig.z * 255. + .5), bend = sin(w) * amp;
    if (part == 1. || part == 2.) { float f = sin(a.x * .5 - .6) * .55 + .15; p.y += f * rig.y * rig.y * .16 * uLen; }
    p.y += bend * uLen; p.z += a.z * (s - .3) * (s - .3) * uLen * .7;
    n.x += n.y * (cos(w) * uWave.x * amp - sin(w) * 2. * a.y * uWave.z * s); `,
  ray: `
    float part = floor(rig.z * 255. + .5), k = rig.y, w = a.x - k * 1.15 + (rig.x - .4) * 1.5;
    if (part == 5.) { p.z += sin(a.x * .5 - rig.x * 5.) * (rig.x - .5) * .06 * uLen; }
    else { float lift = (sin(w) * .8 + .22 * sin(w * 2. + .4)) * k * k * a.y; p.y += lift * uLen * .42; p.z *= 1. - .16 * k * abs(sin(w)) * a.y; n.z -= sign(p.z) * cos(w) * k * a.y * .9; }
    p.y += a.z * p.z * .0; `,
  turtle: `
    float part = floor(rig.z * 255. + .5);
    if (part >= 1. && part <= 4.) {
      vec3 J = part == 1. ? uJ[0] : part == 2. ? uJ[1] : part == 3. ? uJ[2] : uJ[3];
      float sd = (part == 1. || part == 3.) ? 1. : -1., k = smoothstep(0., .22, rig.y), ph = a.x;
      vec3 q = p - J;
      float f = part <= 2. ? 1. : .38;
      float up = (sin(ph) * .95 + .12) * a.y * f * k, sweep = (cos(ph) * .55) * a.y * f * k * (part <= 2. ? 1. : -1.), tw = cos(ph + .5) * .6 * a.y * f * rig.y;
      if (part > 2.) up *= .5;
      float c = cos(up), s = sin(up) * sd; q = vec3(q.x, q.y * c + q.z * s, q.z * c - q.y * s);
      c = cos(sweep); s = sin(sweep) * sd; q = vec3(q.x * c - q.z * s, q.y, q.z * c + q.x * s);
      q.y += tw * q.x * .5;
      p = J + q; n = vec3(n.x, n.y * cos(up) + n.z * sin(up) * sd, n.z * cos(up) - n.y * sin(up) * sd);
    } else if (part == 5.) { p.z += a.z * rig.y * .12 * uLen; p.y += sin(a.x * .5) * rig.y * .012 * uLen; } `,
  eel: `
    float s = uWave.w < 0. ? 1. - rig.x : rig.x, w = a.x - s * uWave.x, amp = a.y * smoothstep(0., uWave.w < 0. ? 1. : .35, s + uWave.w) * uWave.y;      // 第四个数为负：根在沙里，越往头部摆得越开
    p.z += sin(w) * amp * uLen; n.x += n.z * cos(w) * amp * uWave.x; `,
  jelly: `
    float part = floor(rig.z * 255. + .5), beat = sin(a.x), sq = .5 + .5 * beat;
    if (part == 0.) { float k = rig.x * rig.x; p.xz *= 1. - .26 * sq * k; p.y += .16 * sq * k * uLen; }
    else { float w = a.x * .7 - rig.x * 4.6; p.xz *= 1. - .18 * sq * (1. - rig.x); p.x += sin(w + rig.w * 9.) * rig.x * .1 * uLen; p.z += cos(w * .83 + rig.w * 5.) * rig.x * .1 * uLen; p.y += .1 * sq * (1. - rig.x) * uLen; } `,
  octopus: `
    float part = floor(rig.z * 255. + .5);
    if (part >= 1. && part <= 8.) { float w = a.x * .8 - rig.x * 4. + part * 1.7; p.y += sin(w) * rig.x * .07 * uLen * a.y; p.z += cos(w * .9) * rig.x * .07 * uLen * a.y; p.x += sin(w * .7 + 1.) * rig.x * .05 * uLen * a.y; }
    else p.xz *= 1. + .025 * sin(a.x * .9); `,
  crawl: `
    float part = floor(rig.z * 255. + .5);
    if (part == 1.) { p.y += sin(a.x + p.z * 9.) * rig.x * rig.x * .12 * uLen; p.z += cos(a.x * .8) * rig.x * rig.x * .1 * uLen; }
    else if (part >= 2. && part <= 3.) p.y += max(0., sin(a.x * 3. + p.x * 40.)) * rig.y * .02 * uLen * a.y; `,
};
const SEA_INSTANCE_GLSL = `attribute vec4 iPos, iRot, iVar; attribute vec4 rig, tint; varying vec4 vSea; varying float vSoft;
  vec3 seaTurn(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }`;
// rig 决定动作；opt：wave 身体波形 [波数, 头部幅度, 尾部幅度, 胸鳍幅度]，joints 关节，soft 透光，tints 两种个体色，sway 植物摆幅
function seaMaterial(model, opt = {}) {
  const kind = opt.rig || model.meta.rig || 'static', len = opt.length || model.meta.length || model.span[0], { c, n, r } = model.maps;
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ map: c || null, normalMap: n || null, roughnessMap: r || null, roughness: r ? 1 : opt.rough ?? .7, metalness: 0, side: opt.side ?? THREE.FrontSide }), { silt: 0 });
  if (n) mat.normalScale.setScalar(opt.bump ?? 1);
  const J = model.meta.joints || {}, own = {
    uWave: { value: new THREE.Vector4(...(opt.wave || [5.2, .01, .075, 1])) }, uLen: { value: len }, uSway: { value: opt.sway ?? .22 },
    uJ: { value: ['1', '2', '3', '4'].map(k => new THREE.Vector3(...(J[k] || [0, 0, 0]))) },
    uTintA: { value: new THREE.Color(...(opt.tints?.[0] || [1, 1, 1])) }, uTintB: { value: new THREE.Color(...(opt.tints?.[1] || [1, 1, 1])) }, uSoft: { value: opt.soft || 0 }, uGlowUp: { value: opt.glow || 0 },
  };
  mat.defines['SEA_RIG_' + kind.toUpperCase()] = ''; if (opt.soft) mat.defines.SEA_SOFT = ''; if (opt.glow) mat.defines.SEA_GLOW = '';
  const vertex = shader => {
    Object.assign(shader.uniforms, own, { uTime: U.uTime });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n uniform vec4 uWave; uniform float uLen, uSway, uTime; uniform vec3 uJ[4]; ${SEA_INSTANCE_GLSL}\n${SEA_FLOW_GLSL}
      void seaPose(inout vec3 p, inout vec3 n, vec4 a){ ${SEA_RIGS[kind] || ''} }`);
  };
  const move = `vec3 transformed = seaTurn(iRot, seaP0 * iPos.w) + iPos.xyz;
    ${kind === 'plant' ? 'transformed += seaFlow(iPos.xyz, uTime - rig.x * .9) * (rig.y * rig.y * uSway * iPos.w * uLen);' : ''}
    vSea = vec4(tint.rgb, tint.a${kind === 'plant' || kind === 'static' ? ' * iVar.y' : ''}); vSoft = rig.w;`;
  const patch = mat.onBeforeCompile;
  mat.onBeforeCompile = shader => {
    patch(shader); vertex(shader);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHue;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal, seaP0 = position; seaPose(seaP0, objectNormal, iVar.xyzw); objectNormal = seaTurn(iRot, normalize(objectNormal + vec3(1e-4, 2e-4, 0.)));')
      .replace('#include <begin_vertex>', move + ' vHue = iVar.x;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vSea; varying float vSoft, vHue; uniform vec3 uTintA, uTintB; uniform float uSoft, uGlowUp;')
      .replace('#include <map_fragment>', `#include <map_fragment>\n diffuseColor.rgb *= vSea.rgb * (vSea.a * .85 + .15)${opt.tints ? ' * mix(uTintA, uTintB, vHue)' : ''};`)
      // 薄的组织（水母、软珊瑚、海扇、鳍）背光时会透出来
      .replace('#include <opaque_fragment>', `#ifdef SEA_SOFT
        { vec4 vv = cdVol(vCdW); vec3 V = normalize(cameraPosition - vCdW); float th = pow(max(dot(-V, uSeaSunW), 0.), 3.);
          outgoingLight += diffuseColor.rgb * cdDown(vCdW.y) * (uSeaSky * vv.r * .32 + uSeaSun * vv.g * (.12 + 1.1 * th)) * uSoft * max(vSoft, .15); }
        #endif
        #ifdef SEA_GLOW
          outgoingLight += diffuseColor.rgb * uGlowUp * vSoft;
        #endif
        #include <opaque_fragment>`);
  };
  mat.userData.own = own;
  mat.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mat.userData.depth.defines = { ['SEA_RIG_' + kind.toUpperCase()]: '' };
  mat.userData.depth.onBeforeCompile = shader => {
    vertex(shader);
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `vec3 seaP0 = position, seaN0 = normal; seaPose(seaP0, seaN0, iVar.xyzw); ${move}`);
  };
  ALL_PATCHED.push(mat);
  return mat;
}
// 一批同种实例。每次重填，只上传用到的一段
class SeaBatch {
  constructor(geo, mat, cap = 64, shadow = false) {
    this.src = geo; this.mat = mat; this.cap = 0; this.n = 0;
    this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), mat);
    this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.receiveShadow = true; this.mesh.customDepthMaterial = mat.userData.depth; this.mesh.visible = false;       // 填进实例之前不画，不然贴图会赶在头一帧一起传
    this.mesh.matrixAutoUpdate = this.mesh.matrixWorldAutoUpdate = false;
    this.grow(cap);
  }
  grow(cap) {
    const old = this.data, g = new THREE.InstancedBufferGeometry();
    for (const [k, a] of Object.entries(this.src.attributes)) g.setAttribute(k, a);
    g.setIndex(this.src.index); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.data = new Float32Array(cap * 12); if (old) this.data.set(old);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, 12).setUsage(THREE.DynamicDrawUsage);
    ['iPos', 'iRot', 'iVar'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    this.mesh.geometry.dispose(); this.mesh.geometry = g; this.cap = cap;
  }
  begin() { this.n = 0; }
  // 返回写入位置，调用者直接往 data 里填 12 个数
  slot() { if (this.n === this.cap) this.grow(Math.ceil(this.cap * 1.7) + 8); return this.n++ * 12; }
  end() {
    this.mesh.geometry.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, this.n * 12); this.buffer.needsUpdate = true; }
  }
}
