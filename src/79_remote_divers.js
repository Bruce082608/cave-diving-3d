// 远端潜水员仅参与渲染。原点在面镜，局部 -Z 为视线，+Y 为背部。
const RemoteDivers = (() => {
  const pool = [], colors = [0xffb83e, 0x46e0cd, 0xff7150, 0x89aaff];
  const forward = new THREE.Vector3(), offset = new THREE.Vector3(), origin = new THREE.Vector3();
  const lamp = new THREE.Vector3(0, .109, -.139);
  const range = 24, angle = .16;

  function suitMaterial(options) {
    const mat = patchMaterial(new THREE.MeshStandardMaterial(options), { caustic: false });
    const water = mat.onBeforeCompile;
    // 整套装备使用同一屏幕网点渐隐，保留不透明深度，防止看到背面和重叠零件。
    mat.onBeforeCompile = shader => {
      water(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        float coverage = opacity * smoothstep(.13, .48, distance(cameraPosition, vCdW));
        if (coverage < 1.0 && coverage <= fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.00584))))) discard;
        #include <map_fragment>`);
    };
    ALL_PATCHED.push(mat);
    return mat;
  }

  function makeBeam() {
    // 锥壳只画迎光的一层，轮廓按视线夹角软化；实际岩面照明由 SpotLight 负责。
    const geo = new THREE.CylinderGeometry(.025, .025 + Math.tan(angle), 1, 24, 1, true);
    geo.translate(0, -.5, 0).rotateX(Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { power: { value: 0 }, reach: { value: 1 }, uAbsorb: U.uAbsorb,
        uTurb: U.uTurb, uScat: U.uScat, uSiltScat: U.uSiltScat, uBeamLoss: U.uBeamLoss },
      vertexShader: `
        varying vec3 vPos, vNormalEye;
        varying float vT;
        uniform float reach;
        void main() {
          vT = -position.z;
          vec3 p = position;
          p.xy *= (.025 + vT * .16138 * reach) / (.025 + vT * .16138);
          p.z *= reach;
          vPos = (modelViewMatrix * vec4(p, 1.)).xyz;
          vNormalEye = normalMatrix * normal;
          gl_Position = projectionMatrix * vec4(vPos, 1.);
        }`,
      fragmentShader: `
        varying vec3 vPos, vNormalEye;
        varying float vT;
        uniform vec3 uAbsorb;
        uniform float reach, power, uScat, uTurb, uSiltScat, uBeamLoss;
        void main() {
          float d = length(vPos), z = vT * reach;
          float edge = smoothstep(0., .82, dot(normalize(vNormalEye), -normalize(vPos)));
          float fade = smoothstep(.18,.7,d) * (1. - smoothstep(.68,1.,vT));
          vec3 trans = exp(-(uAbsorb + uTurb) * (z + d) - uBeamLoss * max(0.,z-2.));
          float scatter = power * (uScat + .65*uSiltScat) * .12 / (.45 + z);
          gl_FragColor = vec4(vec3(1.,.96,.9) * trans * scatter * edge * fade, 1.);
        }`
    });
    const beam = new THREE.Mesh(geo, mat);
    beam.position.copy(lamp);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -range / 2), range * .54);
    return beam;
  }

  function makeDiver() {
    const root = new THREE.Group(), rig = new THREE.Group(), legs = [];
    const suit = 0x1d2831, rubber = 0x10181e, steel = 0xa6b3b5, trim = null;
    const material = suitMaterial({ roughness: .58, metalness: .12 });
    const batches = [];
    function joint(parent, x, y, z) {
      const node = new THREE.Object3D();
      node.position.set(x, y, z);
      parent.add(node);
      return node;
    }
    // 骨架独立于场景，按几何形状合批，关节动画只上传实例矩阵。
    function shape(geo) {
      const parts = [];
      batches.push({ geo, parts });
      return (parent, color, x, y, z, w, h, l, rx = 0, ry = 0, rz = 0) => {
        const node = joint(parent, x, y, z);
        node.rotation.set(rx, ry, rz);
        node.scale.set(w, h, l);
        node.updateMatrix();
        node.matrixAutoUpdate = false;
        parts.push({ node, color });
      };
    }
    const oval = shape(new THREE.SphereGeometry(.5, 12, 8));
    const box = shape(new THREE.BoxGeometry());
    const tube = shape(new THREE.CylinderGeometry(.5, .5, 1, 16).rotateX(Math.PI / 2));
    oval(rig, suit, 0, -.064, .41, .414, .28, .744);
    oval(rig, rubber, 0, -.052, .28, .48, .31, .45);
    box(rig, rubber, 0, -.06, .61, .37, .245, .076);
    oval(rig, suit, 0, 0, .018, .232, .272, .265);
    box(rig, rubber, 0, .012, -.094, .207, .096, .069);
    tube(rig, rubber, 0, -.071, -.118, .087, .087, .068);
    tube(rig, steel, 0, -.071, -.154, .054, .054, .009);
    tube(rig, rubber, 0, lamp.y, -.069, .08, .08, .13);
    tube(rig, trim, 0, lamp.y, -.119, .083, .083, .018);
    for (const s of [-1, 1]) {
      oval(rig, 0x477888, s*.049, .016, -.129, .091, .069, .024);
      box(rig, trim, s*.111, .015, -.01, .019, .034, .129);
      // 双瓶、瓶肩、阀门、束带和队色环。
      const x = s * .091;
      tube(rig, steel, x, .145, .435, .162, .162, .52);
      oval(rig, steel, x, .145, .177, .162, .162, .129);
      tube(rig, rubber, x, .145, .106, .061, .061, .056);
      tube(rig, trim, x, .145, .647, .165, .165, .067);
      for (const z of [.282, .542]) tube(rig, rubber, x, .145, z, .171, .171, .038);
      tube(rig, rubber, x, .145, .693, .164, .164, .04);
      oval(rig, suit, s*.23, -.143, .15, .14, .14, .349, -.55, -s*.25);
      oval(rig, trim, s*.255, -.211, .043, .132, .132, .084, -.55);
      oval(rig, suit, s*.224, -.224, -.09, .116, .115, .334, 0, s*.31);
      oval(rig, rubber, s*.164, -.22, -.264, .114, .104, .153, 0, s*.35);
      const hip = joint(rig, s*.098, -.077, .652);
      const knee = joint(hip, 0, 0, .404), ankle = joint(knee, 0, 0, .377);
      oval(hip, suit, 0, 0, .184, .184, .202, .536);
      oval(knee, rubber, 0, -.023, 0, .156, .144, .18);
      oval(knee, suit, 0, 0, .175, .142, .155, .452);
      oval(ankle, rubber, 0, 0, .06, .118, .112, .255);
      box(ankle, rubber, 0, -.021, .272, .173, .021, .412);
      box(ankle, trim, 0, -.021, .444, .175, .025, .051);
      for (const side of [-1, 1]) box(ankle, suit, side*.078, -.012, .26, .014, .037, .4);
      legs.push({ s, hip, knee, ankle });
    }
    const dpv = joint(rig, 0, -.272, -.367);
    tube(dpv, suit, 0, 0, -.084, .213, .213, .425);
    oval(dpv, trim, 0, 0, -.293, .214, .214, .169);
    tube(dpv, rubber, 0, 0, .114, .265, .265, .093);
    box(dpv, steel, 0, .047, .089, .365, .03, .032);
    for (const batch of batches) {
      const mesh = batch.mesh = new THREE.InstancedMesh(batch.geo, material, batch.parts.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, .6), 1.55);
      mesh.receiveShadow = true;
      root.add(mesh);
    }
    const lens = new THREE.Mesh(new THREE.SphereGeometry(.03, 12, 8),
      suitMaterial({ color: 0xb3c7ce, emissive: 0xfff6e5 }));
    lens.position.copy(lamp);
    lens.scale.z = .35;
    const beam = makeBeam();
    root.add(lens, beam);
    // 灯与可隐藏的模型平级，人数、开关和渐隐都不改变场景灯数。
    const spot = new THREE.SpotLight(0xfff6e5, 0, range, angle, .55, 1.7);
    scene.add(root, spot, spot.target);
    return { root, rig, legs, dpv, material, batches, lens, beam, spot, id: null, slot: -1 };
  }

  const tint = new THREE.Color();
  function pose(d, p, dt) {
    const drive = p.dpv ? 0 : smooth(.04, 1.35, p.speed);
    d.phase += dt * (1.55 + 5.8 * drive);
    for (const { s, hip, knee, ankle } of d.legs) {
      const kick = s * Math.sin(d.phase), lag = s * Math.cos(d.phase);
      hip.rotation.set(.095 + kick * (.033 + .24 * drive), s*.075, 0);
      knee.rotation.x = -.29 + .17 * (p.dpv ? 1 : 0) - drive * (.19 + lag*.18);
      ankle.rotation.x = .165 + lag * (.048 + .29 * drive);
    }
    d.dpv.scale.setScalar(p.dpv ? 1 : 0);
    d.rig.updateMatrixWorld(true);
    for (const { mesh, parts } of d.batches) {
      let count = 0;
      for (const { node, color } of parts) {
        if (!p.dpv && node.parent === d.dpv) continue;
        if (d.slot !== p.slot || count >= mesh.count) mesh.setColorAt(count, tint.setHex(color ?? colors[p.slot]));
        mesh.setMatrixAt(count++, node.matrixWorld);
      }
      if (d.slot !== p.slot || count > mesh.count) mesh.instanceColor.needsUpdate = true;
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }
    d.slot = p.slot;
  }

  function draw(d, p, dt) {
    const { root, spot, beam, lens } = d;
    if (d.id !== p.id) {
      d.id = p.id;
      d.phase = p.slot * 1.87;
      d.yaw = 0;
    }
    root.position.fromArray(p.p);
    forward.fromArray(p.f).normalize();
    const horizontal = Math.hypot(forward.x, forward.z);
    if (horizontal > .0001) d.yaw = Math.atan2(-forward.x, -forward.z);
    root.rotation.set(Math.atan2(forward.y, horizontal), d.yaw, p.roll, 'YXZ');
    // 相机可能从背后穿过蛙鞋，需按整条身体轴线而非只按头部测距。
    offset.subVectors(camera.position, root.position);
    const dist = offset.length();
    offset.addScaledVector(forward, clamp(-offset.dot(forward), p.dpv ? -.62 : -.14, 1.84));
    const fade = smooth(.26, .72, offset.length()) * (1 - smooth(48, 60, dist));
    root.visible = fade > 0;
    spot.intensity = 0;
    if (!root.visible) return;
    pose(d, p, dt);
    d.material.opacity = lens.material.opacity = fade;
    const power = p.light * (p.dpv ? DPV_I : PRIMARY_I) * .68 * (1 - .8 * U.uFlood.value);
    lens.material.emissiveIntensity = power * .12;
    beam.visible = false;
    if (power <= 0) return;
    origin.copy(lamp).applyQuaternion(root.quaternion).add(root.position);
    if (WF.field(origin.x, origin.y, origin.z) < .04) return;
    const hit = traceField(origin, forward, range);
    spot.position.copy(origin);
    spot.target.position.copy(origin).add(forward);
    // 给光斑留出平滑衰减的余量，光束本身止于第一处岩壁。
    spot.distance = Math.min(range, hit * 1.45 + .5);
    spot.intensity = power * fade * smooth(.08, .54, hit) * Math.exp(-U.uTurb.value * hit);
    beam.visible = hit > .1;
    beam.material.uniforms.reach.value = hit;
    beam.material.uniforms.power.value = power * fade;
  }

  function update(dt, peers) {
    if (!pool.length && peers.length) for (let i = 0; i < 3; i++) pool.push(makeDiver());
    for (const d of pool) {
      if (d.id !== null && peers.some(p => p.id === d.id)) continue;
      d.id = null;
      d.root.visible = false;
      d.spot.intensity = 0;
    }
    for (const p of peers) {
      const d = pool.find(a => a.id === p.id) || pool.find(a => a.id === null);
      if (d) draw(d, p, dt);
    }
  }

  function clear() {
    for (const d of pool) {
      scene.remove(d.root, d.spot, d.spot.target);
      for (const { mesh, geo } of d.batches) { mesh.dispose(); geo.dispose(); }
      for (const mat of [d.material, d.lens.material]) {
        const index = ALL_PATCHED.indexOf(mat);
        if (index >= 0) ALL_PATCHED.splice(index, 1);
        mat.dispose();
      }
      d.lens.geometry.dispose();
      d.beam.geometry.dispose();
      d.beam.material.dispose();
      d.spot.dispose();
    }
    pool.length = 0;
  }

  return { update, clear };
})();
