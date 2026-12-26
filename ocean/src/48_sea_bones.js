// =====================================================================
//  帕劳 · 大断层崖脚：巨龟的骨架（游戏虚构），和沉在它周围的冷光
//  光来自落在骨头上的发光微生物。人游近时，身边的光点会亮起来，像踩碎了一层星。
// =====================================================================
const SeaBones = (() => {
  const at = new THREE.Vector3(318, 0, 812), turn = .62, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  let batch = null, motes = null, radius = 13;
  // 挡人的几处：头骨、背脊、背甲两侧。模型坐标，[x, y, z, 半径]
  const HARD = [];
  async function load() {
    at.y = WF.height(at.x, at.z) - .35;
    if (SeaModels.has('ao_bones')) {
      const m = await SeaModels.get('ao_bones'), mat = seaMaterial(m, { rig: 'static' }); radius = m.radius;
      batch = m.lods.map(g => { const b = new SeaBatch(g, mat, 1, false); scene.add(b.mesh); return b; });
      for (const s of m.meta.solid || []) HARD.push(s);
    }
    // 光点散在壑底和骨架四周，贴着骨头的更密
    const n = Math.round(2600 * ({ low: .35, medium: .6, high: 1, ultra: 1.3, extreme: 1.6 }[SETTINGS.quality] || 1)), rnd = mulberry32(905), p = new Float32Array(n * 3), k = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const near = i % 3, a = rnd() * 6.283, r = near ? Math.sqrt(rnd()) * 17 : 12 + Math.sqrt(rnd()) * 62, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r;
      p[i * 3] = x; p[i * 3 + 2] = z; p[i * 3 + 1] = Math.max(at.y, WF.heightFast(x, z)) + .15 + Math.pow(rnd(), 2.2) * (near ? 8.5 : 34); k[i * 2] = rnd(); k[i * 2 + 1] = .4 + rnd() * .9;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('k', new THREE.BufferAttribute(k, 2)); g.boundingSphere = new THREE.Sphere(at.clone(), 80);
    motes = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uFogDen: U.uFogDen, uMe: { value: new THREE.Vector3() }, uH: { value: 900 } },
      vertexShader: `attribute vec2 k; uniform float uTime, uFogDen, uH; uniform vec3 uMe; varying float vA; varying float vT;
        void main(){ vec3 p = position; float t = uTime * .13 + k.x * 40.; p += vec3(sin(t) , .6 * sin(t * .7 + 2.), cos(t * .9)) * .55;
          vec4 v = modelViewMatrix * vec4(p, 1.); float d = -v.z, near = exp(-distance(p, uMe) * .42);
          float pulse = .5 + .5 * sin(uTime * (.5 + k.x) + k.x * 60.); vT = k.x;
          vA = (.18 + .5 * pulse * pulse + 1.7 * near) * exp(-d * (uFogDen + .012)) * smoothstep(.4, 1.6, d);
          gl_Position = projectionMatrix * v; gl_PointSize = clamp(uH * .03 * k.y * (1. + near) / max(d, .3), 1.4, 26.); }`,
      fragmentShader: `varying float vA; varying float vT; void main(){ vec2 c = gl_PointCoord - .5; float r = dot(c, c) * 4.; if (r > 1.) discard; float g = exp(-r * 5.5); gl_FragColor = vec4(mix(vec3(.10, .55, .95), vec3(.20, .95, .78), vT) * g * vA * 3.2, 1.); }` }));
    motes.renderOrder = 6; motes.visible = false; scene.add(motes);
  }
  function update() {
    const p = camera.position, d = p.distanceTo(at), on = d < 110 && p.y < -150;
    if (motes) { motes.visible = on; if (on) { motes.material.uniforms.uMe.value.copy(p); motes.material.uniforms.uH.value = post.h || innerHeight; } }
    if (!batch) return;
    for (const b of batch) b.begin();
    if (on) { const b = batch[d < 34 ? 0 : d < 62 ? 1 : 2], o = b.slot(), a = b.data; a[o] = at.x; a[o + 1] = at.y; a[o + 2] = at.z; a[o + 3] = 1; a[o + 4] = q.x; a[o + 5] = q.y; a[o + 6] = q.z; a[o + 7] = q.w; a[o + 8] = .5; a[o + 9] = 1; a[o + 10] = a[o + 11] = 0; }
    for (const b of batch) b.end();
  }
  const l = new THREE.Vector3(), hit = new THREE.Vector3(), inv = q.clone().invert();
  function collide(p, r) {
    if (!HARD.length || Math.abs(p.x - at.x) > radius + 1 || Math.abs(p.z - at.z) > radius + 1) return null;
    let any = null;
    for (const [x, y, z, R] of HARD) {
      l.subVectors(p, at).applyQuaternion(inv); l.x -= x; l.y -= y; l.z -= z; const d = l.length(), m = R + r;
      if (d >= m || d < 1e-4) continue;
      l.multiplyScalar(1 / d).applyQuaternion(q); p.addScaledVector(l, m - d); any = hit.copy(l);
    }
    return any;
  }
  return { load, update, collide, at, get motes() { return motes; } };
})();
