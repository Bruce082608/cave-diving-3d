// =====================================================================
//  深渊鱼：大型、缓慢巡游的生物，只参与水下渲染和声场
// =====================================================================
function abyssFishGeometry() {
  // 沿鱼身轴由吻部到尾柄，截面依次定义半高、半宽和中心高度。
  const rings = [
    [4.6, 0.10, 0.18, -0.24], [4.15, 0.48, 0.56, -0.12], [3.3, 0.84, 0.95, 0.02],
    [2.2, 1.12, 1.05, 0.10], [0.5, 1.18, 0.87, 0.08], [-1.4, 0.89, 0.62, 0],
    [-3, 0.47, 0.32, -0.04], [-4.6, 0.24, 0.17, 0.03], [-5.65, 0.13, 0.12, 0.09],
  ];
  const positions = [], indices = [], sides = 16;
  for (const [x, ry, rz, y] of rings) {
    for (let j = 0; j < sides; j++) {
      const a = j * Math.PI * 2 / sides;
      positions.push(x, y + Math.cos(a) * ry, Math.sin(a) * rz);
    }
  }
  for (let i = 1; i < rings.length; i++) {
    for (let j = 0; j < sides; j++) {
      const a = (i - 1) * sides + j, b = (i - 1) * sides + (j + 1) % sides;
      indices.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  for (let j = 1; j < sides - 1; j++) {
    const last = (rings.length - 1) * sides;
    indices.push(0, j, j + 1, last, last + j + 1, last + j);
  }
  const fin = (root, ridge, tip, back) => {
    const i = positions.length / 3;
    positions.push(...root, ...ridge, ...tip, ...back);
    indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  };
  fin([-4.8, 0.05, 0], [-6.1, 0.25, 0.15], [-7.55, 2.35, 0.04], [-6.95, 0.30, 0]);
  fin([-4.8, 0.05, 0], [-6.05, -0.15, -0.13], [-7.1, -1.75, -0.10], [-6.95, 0.28, 0]);
  fin([1.4, 0.94, 0], [-0.3, 1.14, 0.12], [-1.2, 2.35, 0], [-2.35, 0.57, 0]);
  for (const side of [-1, 1]) {
    fin([2.1, -0.28, side * 0.76], [0.65, -0.52, side * 1.4], [-1.25, -1.13, side * 2.5], [-0.85, -0.42, side * 0.56]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

class AbyssFish {
  constructor(room, seed) {
    this.room = room;
    this.t = 0;
    this.callIn = 1.8;
    const rnd = mulberry32(seed ^ 0x44f3ab);
    this.fish = [
      [55, 14, 18, 0.085, 0.92], [27, 33, 24, -0.048, 1.16], [3, 44, 32, 0.048, 1.34],
      [-26, 39, 26, -0.049, 1.13], [-44, 24, 19, 0.062, 0.98],
    ].map(([y, rx, rz, speed, size]) => ({ y, rx, rz, speed, size, phase: rnd() * Math.PI * 2, pos: new THREE.Vector3() }));
    const geo = abyssFishGeometry();
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(this.fish.map(f => f.phase)), 1));
    this.mat = waterShader({
      side: THREE.DoubleSide,
      uniforms: { uSwimTime: { value: 0 } },
      vertexShader: `
        attribute float aPhase;
        uniform float uSwimTime;
        varying vec3 vWorld, vNormal, vLocal;
        void main(){
          vec3 p = position;
          float a = uSwimTime * 1.65 + aPhase + p.x * 0.60;
          float w = smoothstep(1.0, 7.5, -p.x);
          p.z += sin(a) * (0.10 + w * w * 0.85);
          vec3 n = normal;
          n.x -= n.z * cos(a) * (0.06 + w * w * 0.51);
          mat4 world = modelMatrix * instanceMatrix;
          vec4 wp = world * vec4(p, 1.0);
          vWorld = wp.xyz; vNormal = mat3(world) * n; vLocal = position;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        varying vec3 vWorld, vNormal, vLocal;
        void main(){
          vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          vec3 ray = vWorld - uLPos;
          float d = max(length(ray), 0.01);
          vec3 l = -ray / d;
          vec3 v = normalize(cameraPosition - vWorld);
          float cone = smoothstep(uLCone.x - 0.015, uLCone.y, dot(-l, uLDir));
          float lam = 0.18 + 0.82 * max(0.0, dot(n, l));
          float shine = pow(max(dot(reflect(-l, n), v), 0.0), 19.0);
          float skin = 0.54 + 0.46 * cdVN(vec2(vLocal.x * 2.4, vLocal.y * 6.0 + abs(vLocal.z) * 2.0));
          float streak = (1.0 - smoothstep(0.025, 0.085, abs(vLocal.y + 0.20 + 0.12 * sin(vLocal.x))))
            * smoothstep(-4.5, -2.9, vLocal.x) * (1.0 - smoothstep(1.5, 2.8, vLocal.x))
            * smoothstep(0.35, 0.67, abs(n.z));
          float eye = 1.0 - smoothstep(0.07, 0.18, length(vec2(vLocal.x - 3.54, vLocal.y - 0.15)));
          vec3 base = vec3(0.071, 0.098, 0.112) * skin;
          vec3 lit = (base * lam + shine * vec3(0.065, 0.096, 0.115)) * uLCol * (cone + 0.012) / (d * d + 1.0)
            + base * cdFloodL(n, vWorld) * 2.5;
          float near = exp(-length(vWorld - cameraPosition) * 0.053);
          vec3 organs = vec3(0.026, 0.089, 0.105) * (0.055 * streak + 0.14 * eye) * near;
          gl_FragColor = vec4(cdWater(lit + organs, vWorld), 1.0);
        }`,
    });
    ALL_PATCHED.push(this.mat);
    this.mesh = new THREE.InstancedMesh(geo, this.mat, this.fish.length);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.pose = new THREE.Object3D();
    this.axis = new THREE.Vector3(1, 0, 0);
    this.dir = new THREE.Vector3();
  }
  update(dt, camera, active) {
    const r = this.room, p = camera.position;
    this.mesh.visible = p.y < r.mouth.y + 15 && p.y > r.floorY - 5
      && Math.hypot(p.x - r.x, p.z - r.z) < Math.max(r.rx, r.rz) + 15;
    if (!this.mesh.visible) {
      this.callIn = 1.8;
      return;
    }
    if (active) this.t += dt;
    this.mat.uniforms.uSwimTime.value = this.t;
    let nearest = null, distSq = Infinity;
    this.fish.forEach((f, i) => {
      const a = f.phase + this.t * f.speed;
      f.pos.set(r.x + Math.cos(a) * f.rx, r.y + f.y + Math.sin(2 * a + f.phase) * 2.5, r.z + Math.sin(a) * f.rz);
      this.dir.set(-Math.sin(a) * f.rx, Math.cos(2 * a + f.phase) * 5, Math.cos(a) * f.rz).multiplyScalar(f.speed).normalize();
      this.pose.quaternion.setFromUnitVectors(this.axis, this.dir);
      this.pose.position.copy(f.pos);
      this.pose.scale.setScalar(f.size);
      this.pose.updateMatrix();
      this.mesh.setMatrixAt(i, this.pose.matrix);
      const d = p.distanceToSquared(f.pos);
      if (d < distSq) { distSq = d; nearest = f; }
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!active || !inHiddenAbyss(r, p)) return;
    this.callIn -= dt;
    if (this.callIn <= 0) {
      this.callIn = 14 + Math.random() * 16;
      const pan = this.dir.set(1, 0, 0).applyQuaternion(camera.quaternion).dot(nearest.pos.clone().sub(p).normalize());
      audio.abyssCall(pan, Math.sqrt(distSq), nearest.size);
    }
  }
}
