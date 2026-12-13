// 天坑里的三种鱼和洞厅里的两种鱼。尺寸为米，巡游速度为米/秒。
const FISH_TYPES = [
  { name: '银线鱼', length: .21, speed: .55, height: .118, width: .071, fork: .12, tail: .15, dorsal: .074, back: 0x145471, flank: 0x8dd7dc, fin: 0xe89644 },
  { name: '金鳍条纹鲷', length: .29, speed: .31, height: .217, width: .094, fork: .029, tail: .17, dorsal: .113, back: 0x3b624e, flank: 0xf4c46a, fin: 0xe77928 },
  { name: '斑点梭鱼', rearFin: true, length: .38, speed: .67, height: .084, width: .063, fork: .104, tail: .14, dorsal: .084, back: 0x284d47, flank: 0xb4c488, fin: 0x78a889 },
  { name: '盲洞脂鲤', length: .16, speed: .24, height: .153, width: .082, fork: .073, tail: .14, dorsal: .079, back: 0xb28786, flank: 0xffe2cd, fin: 0xd68e88, blind: true },
  { name: '蓝纹长鳍鱼', longFin: true, length: .27, speed: .18, height: .133, width: .074, fork: .008, tail: .114, dorsal: .095, back: 0x242c55, flank: 0x628cae, fin: 0x579bb4 },
];

// +X 朝向鱼吻，鱼身、鳍膜和眼睛共用一个网格。沿体轴的截面同时给鳍根和眼窝定位。
function fishGeometry(kind) {
  const H = kind.height, W = kind.width;
  const long = kind.longFin, dart = kind.rearFin;
  const profile = [
    [.48, .02, .02, -.10], [.46, .18, .32, -.09], [.41, .44, .61, -.01],
    [.36, .64, .82, .04], [.30, .81, .94, .08], [.24, .91, 1, .09],
    [.16, .99, .98, .08], [.07, 1, .93, .06], [-.03, .94, .80, .05],
    [-.13, .76, .59, .05], [-.21, .53, .38, .06], [-.275, .33, .25, .07],
    [-.32, .24, .18, .08], [-.36, .25, .11, .08], [-.37, .02, .02, .08]
  ];
  const xyz = [], colors = [], parts = [], indices = [];
  const back = new THREE.Color(kind.back), flank = new THREE.Color(kind.flank);
  const fin = new THREE.Color(kind.fin), belly = new THREE.Color(0xe2e3d4);
  function vertex(x, y, z, col, part, flex = 0) {
    xyz.push(x, y, z); colors.push(col.r, col.g, col.b); parts.push(part, flex);
    return xyz.length / 3 - 1;
  }
  const sides = 20;
  profile.forEach(([x, h, w, mid], i) => {
    for (let j = 0; j < sides; j++) {
      const a = j * Math.PI * 2 / sides, y = Math.cos(a);
      const col = flank.clone().lerp(back, smooth(.04, .95, y)).lerp(belly, smooth(-.21, -.96, y) * .86);
      const k = vertex(x, (mid + y * h) * H, Math.sin(a) * w * W, col, 0);
      const next = j === sides - 1 ? k + 1 - sides : k + 1;
      if (i) indices.push(k - sides, k, next - sides, next - sides, k, next);
    }
  });
  const last = (profile.length - 1) * sides;
  for (let j = 1; j < sides - 1; j++) indices.push(0, j, j + 1, last, last + j + 1, last + j);

  // 每根鳍条有根、中、梢三个顶点。相邻的鳍条之间张开带细褶的鳍膜。
  function fan(count, sample, paired = false) {
    for (let i = 0; i <= count; i++) {
      const t = i / count, [root, edge] = sample(t);
      for (let j = 0; j < 3; j++) {
        const f = j * .5, z = lerp(root[2], edge[2], f);
        const col = fin.clone().lerp(back, j === 0 ? .52 : .08).multiplyScalar(i % 2 ? .74 : 1.13);
        const k = vertex(lerp(root[0], edge[0], f), lerp(root[1], edge[1], f),
          z + (j === 1 ? .006 * Math.sin(4 * t) : 0), col, 1, paired ? f : 0);
        if (i && j) indices.push(k - 4, k - 1, k, k - 4, k, k - 3);
      }
    }
  }
  fan(22, t => {
    const y = 2 * t - 1, curve = kind.fork < .05 ? .058 * y * y : .014 * Math.pow(y, 8);
    return [[-.336, (.08 + .22 * y) * H, 0],
      [-.57 + kind.fork * (1 - Math.pow(Math.abs(y), 1.6)) + curve, .08 * H + kind.tail * y, 0]];
  });
  function medianFin(from, to, dir, height, sweep) {
    fan((to - from) * 4, t => {
      const k = lerp(from, to, t), i = Math.min(to - 1, Math.floor(k));
      const a = profile[i], b = profile[i + 1];
      const x = lerp(a[0], b[0], k - i);
      const y = H * lerp(a[3] + dir * a[1], b[3] + dir * b[1], k - i);
      const span = Math.pow(Math.sin(Math.PI * t), long ? .44 : .73) * (1.32 - .76 * t);
      return [[x, y * .91, 0], [x - sweep * Math.sin(Math.PI * t), y + dir * height * span, 0]];
    });
  }
  medianFin(dart ? 8 : 5, long ? 12 : 10, 1, kind.dorsal, long ? .105 : .061);
  medianFin(8, 11, -1, kind.dorsal * .65, .05);
  for (const side of [-1, 1]) {
    fan(10, t => [[.223 - .048 * t, -H * (.04 + .36 * t), side * W * .88],
      [.065 - .06 * Math.sin(t * Math.PI), -H * (.20 + .85 * t), side * (W + .078 * Math.sin(t * Math.PI * .9))]], true);
    fan(6, t => [[.09 - .06 * t, -.81 * H, side * W * .18],
      [-.035 - t * .066, -H - (long ? .12 : .05) * (1 - t), side * W * .64]], true);
    if (kind.blind) continue;
    // 隆起的眼球，金色虹膜、深色瞳孔和角膜高光
    const r = Math.min(.035, H * .245);
    const eye = [0x142431, 0xf1bb64, 0xffda78, 0x081321, 0x060e16];
    for (let i = 0; i < eye.length; i++) {
      for (let j = 0; j < 14; j++) {
        const a = j * Math.PI / 7, size = r * [1.15, .94, .68, .58, 0][i];
        const col = new THREE.Color(i === 3 && j === 2 ? 0xf0ffff : eye[i]);
        const dx = Math.cos(a) * size, dy = Math.sin(a) * size;
        const k = vertex(.36 + dx, .23 * H + dy, side * (.78 * W + r * (.13 * i + .065) - dx * .26 - dy * .22), col, 2);
        const n = j === 13 ? k - 13 : k + 1;
        if (i && side > 0) indices.push(k - 14, n - 14, k, n - 14, n, k);
        if (i && side < 0) indices.push(k - 14, k, n - 14, n - 14, k, n);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('aTint', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(parts, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function fishMaterial(species) {
  const mat = waterShader({
    side: THREE.DoubleSide,
    defines: { ...DEFINES(), SPECIES: species },
    uniforms: { uHeight: { value: FISH_TYPES[species].height } },
    vertexShader: `
      attribute vec3 aTint;
      attribute vec2 aPart, aSwim;
      varying vec3 vW, vN, vP, vTint;
      varying float vPart;
      void main() {
        vec3 p = position, n = normal;
        float wave = aSwim.x + p.x * 6.3;
        float u = max(0.0, .28 - p.x);
        float amp = .005 + aSwim.y * u * u;
        p.z += sin(wave) * amp;
        n.x -= n.z * (6.3 * cos(wave) * amp - 2.0 * aSwim.y * u * sin(wave));
        p.y += aPart.y * sin(aSwim.x * .62) * .036;
        p.z += aPart.y * sign(p.z) * cos(aSwim.x * .62) * .021;
        mat4 m = modelMatrix * instanceMatrix;
        vec4 w = m * vec4(p, 1.0);
        vW = w.xyz; vN = normalize(mat3(m) * n);
        vP = position; vTint = aTint; vPart = aPart.x;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      varying vec3 vW, vN, vP, vTint;
      varying float vPart;
      uniform float uHeight;
      float band(float d, float w) {
        float aa = max(.001, fwidth(d));
        return 1.0 - smoothstep(w - aa, w + aa, abs(d));
      }
      void main() {
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 v = normalize(cameraPosition - vW);
        float x = vP.x, h = vP.y / uHeight;
        vec3 base = vTint;
        if (vPart < .5) {
          float flank = smoothstep(-.355, -.26, x) * (1.0 - smoothstep(.21, .28, x));
          float line = h - .10 + .07 * sin(x * 9.0);
          #if SPECIES == 0
            base = mix(base, vec3(.014,.052,.094), flank * band(line+.08,.135));
            base = mix(base, vec3(.86,.99,1.0), flank * band(line-.10,.068));
          #elif SPECIES == 1
            float bars = sin((x + .034 * h - .048 * h*h) * 57.0);
            base *= 1.0 - .81 * flank * smoothstep(.05,.68,bars) * smoothstep(-.87,-.21,h);
          #elif SPECIES == 2
            vec2 cells = vec2(x * 12.0, h * 2.6);
            cells.x += floor(cells.y) * .5;
            float dots = length(fract(cells) - .5);
            base *= 1.0 - .78 * flank * band(dots,.235) * smoothstep(-.61,-.28,h);
          #elif SPECIES == 3
            base = mix(base, vec3(.79,.20,.15), .5 * (1.0 - smoothstep(.1,1.0,length(vec2((x-.255)*19.0,h*2.3)))));
          #else
            base = mix(base, vec3(.29,.85,.91), flank * band(abs(line)-.22,.052));
          #endif
          float gill = band(x - .237 - .072 * h*h, .006) * band(h, .59);
          float jaw = band(h + .125 - .9 * (x-.46), .037) * smoothstep(.38,.425,x);
          base *= 1.0 - .68 * max(gill, jaw);
          // 屏幕上足够大时才显出交错鳞片，远处淡出以免闪烁。
          vec2 scaleUV = vec2(x * 43.0, h * 5.4);
          float fade = 1.0 - smoothstep(.12, .6, length(fwidth(scaleUV)));
          scaleUV.x += floor(scaleUV.y) * .5;
          base *= 1.0 + .22 * fade * flank * cos(6.283 * (scaleUV.x + .8 * pow(abs(fract(scaleUV.y)-.5), 2.0)));
        }
        vec3 ray = vW - uLPos;
        float d = max(length(ray), .001);
        vec3 l = -ray / d;
        float beam = smoothstep(uLCone.x - .024, uLCone.y, dot(-l, uLDir));
        float day = cdDay(vW);
        float shine = pow(max(0.0, dot(reflect(-l, n), v)), vPart > 1.5 ? 54.0 : 21.0);
        float lam = mix(.24, 1.0, max(0.0, dot(n,l)));
        vec3 direct = uLCol * (.012 + beam) / (d*d + 9.0 + day * 8.0);
        vec3 sky = uDayCol * day * (.38 + .62 * max(0.0, dot(n, cdDayDir(vW))));
        vec3 col = base * (sky + cdFloodL(n, vW) + .45 * lam * direct)
          + (.095 * shine + .04 * pow(max(0.0, 1.0 - abs(dot(n,v))), 3.0)) * (sky + direct);
        gl_FragColor = vec4(cdWater(col, vW, day), 1.0);
      }`
  });
  ALL_PATCHED.push(mat);
  return mat;
}

class Fish {
  constructor(world) {
    const rnd = this.rnd = mulberry32(world.seed + 31);
    this.mesh = new THREE.Group();
    this.f = [];
    this.schools = [];
    this.pose = new THREE.Object3D();
    this.want = new THREE.Vector3();
    this.delta = new THREE.Vector3();
    this.probe = new THREE.Vector3();
    this.gradient = new Float32Array(3);
    this.time = 0;
    const spawn = (school, species, p) => {
      const kind = FISH_TYPES[species], ph = rnd() * Math.PI * 2;
      const f = { species, kind, p, school, ph, phase: ph, size: kind.length * (.8 + rnd() * .42),
        speed: kind.speed * (.86 + .28 * rnd()), v: new THREE.Vector3(), goal: new THREE.Vector3(),
        escape: new THREE.Vector3(), alarm: 0, cooldown: 0, roll: 0, on: !!school, fade: 1 };
      this.f.push(f);
      return f;
    };
    const school = (species, n, x, y, z, r) => {
      const a = rnd() * Math.PI * 2;
      const s = { home: new THREE.Vector3(x, y, z), a, r, members: [], target: new THREE.Vector3(),
        rate: FISH_TYPES[species].speed / r * (rnd() < .5 ? -1 : 1) };
      this.schools.push(s);
      for (let i = 0; i < n; i++) {
        const p = s.home.clone().add(new THREE.Vector3(Math.cos(a)*r + rnd()*2-1, rnd()-.5, Math.sin(a)*r + rnd()*2-1));
        for (let k = 0; k < 6 && WF.field(p.x, p.y, p.z) < .45; k++) p.lerp(s.home, .45);
        if (WF.field(p.x, p.y, p.z) < .35) continue;
        const f = spawn(s, species, p);
        f.v.set(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(s.rate*r);
        s.members.push(f);
      }
    };
    for (const c of world.cenotes) {
      school(0, 10, c.x, -3, c.z, c.R * .38);
      school(0, 8, c.x, -7, c.z, c.R * .61);
      school(1, 6, c.x, -5, c.z, c.R * .26);
      school(1, 5, c.x, -9, c.z, c.R * .58);
      school(2, 4, c.x, -4.5, c.z, c.R * .47);
    }
    for (const n of world.nodes) {
      if (n.type === 'chamber' && rnd() < .68)
        school(rnd() < .55 ? 3 : 4, 4, n.x, n.y - n.ry * .22, n.z, Math.max(1, Math.min(n.rx, n.rz) * .42));
    }
    this.visitors = Array.from({length: 4}, () => spawn(null, 0, new THREE.Vector3()));
    this.nextVisit = 9 + rnd() * 8;
    // 按鱼种合批，只把近处活跃实例写入缓冲区。
    this.batches = FISH_TYPES.map((kind, i) => {
      const capacity = this.f.filter(f => f.school && f.species === i).length + this.visitors.length;
      const geo = fishGeometry(kind);
      const swim = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
      geo.setAttribute('aSwim', swim.setUsage(THREE.DynamicDrawUsage));
      const mesh = new THREE.InstancedMesh(geo, fishMaterial(i), capacity);
      mesh.name = kind.name;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      this.mesh.add(mesh);
      return mesh;
    });
  }

  // 偶尔横穿视线。逐段校验路径，避免在窄缝内生成或浮出水面。
  visit(player, fwd) {
    const rnd = this.rnd;
    this.nextVisit = 5;
    if (player.y > -1.4 || this.visitors.some(f => f.on)) return;
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    if (right.lengthSq() < .01) right.set(1,0,0);
    right.normalize().multiplyScalar(rnd() < .5 ? -1 : 1);
    const mid = player.clone().addScaledVector(fwd, 2.6 + rnd() * 1.6);
    const species = player.y < -13 ? (rnd() < .5 ? 3 : 4) : Math.floor(rnd() * 3);
    const kind = FISH_TYPES[species];
    const n = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const f = this.visitors[i];
      const center = mid.clone().addScaledVector(fwd, i * .34);
      center.y += (rnd() - .5) * .76;
      if (center.y > -.6) continue;
      for (const span of [4, 2.5, 1.6]) {
        let free = true;
        for (let j = -10; j <= 10; j++) {
          const p = this.probe.copy(center).addScaledVector(right, span * j / 10);
          if (WF.field(p.x, p.y, p.z) < .5) { free = false; break; }
        }
        if (!free) continue;
        f.p.copy(center).addScaledVector(right, -span);
        f.goal.copy(center).addScaledVector(right, span);
        f.kind = kind; f.species = species;
        f.size = kind.length * (.85 + .3 * rnd());
        f.speed = Math.max(.42, kind.speed) * (1.05 + .3 * rnd());
        f.v.copy(right).multiplyScalar(f.speed);
        f.age = f.alarm = f.cooldown = f.roll = f.pitch = 0;
        f.yaw = null;
        f.ttl = 2 * span / f.speed + 3;
        f.on = true;
        this.nextVisit = 26 + rnd() * 35;
        break;
      }
    }
  }

  steer(f, dt, player, fwd, motor) {
    const { p, v, ph, school } = f, want = this.want, delta = this.delta;
    const t = this.time;
    if (school) {
      want.subVectors(school.target, p);
      const catchUp = Math.min(1.5, .65 + want.length() * .48);
      want.setLength(.92);
      // 分离、同向与聚群。只检查同一小群的邻居，受惊后短时间内独立行动。
      for (const other of school.members) {
        if (other === f) continue;
        delta.subVectors(other.p, p);
        const d = delta.length(), gap = .24 + (f.size + other.size) * .68;
        if (d < gap) want.addScaledVector(delta, -1.8 * (gap - d) / (gap * Math.max(.03, d)));
        else if (d < 2.4) want.addScaledVector(delta, .062).addScaledVector(other.v, .09 / f.speed);
      }
      want.y += .24 * Math.sin(t * .94 + ph);
      want.x += .18 * Math.cos(t * 1.1 + ph);
      const glide = .58 + .42 * smooth(-.94, .15, Math.sin(t * 1.38 + ph));
      want.setLength(f.speed * catchUp * glide);
    } else {
      f.age += dt;
      want.subVectors(f.goal, p);
      if (want.lengthSq() < .18) f.ttl = Math.min(f.ttl, f.age + .75);
      if (f.age >= f.ttl) { f.on = false; return; }
      f.fade = smooth(0, .8, Math.min(f.age, f.ttl - f.age));
      want.setLength(f.speed);
      want.y += Math.sin(t * 2.3 + ph) * .073;
    }

    f.cooldown -= dt;
    f.alarm = Math.max(0, f.alarm - dt);
    const dist = p.distanceTo(player);
    if (fwd && dist < 6) {
      const away = delta.subVectors(p, player).normalize();
      const close = dist < (motor ? 4.2 : 1.45);
      let lit = false;
      if (f.cooldown <= 0 && !f.kind.blind && U.uLCol.value.x > 3 && dist < (f.species === 4 ? 5 : 3.8)) {
        const ray = this.probe.subVectors(p, U.uLPos.value).normalize();
        lit = ray.dot(U.uLDir.value) > U.uLCone.value.x;
        // 石壁挡住灯光时，另一侧的鱼不会被惊动。
        for (let step = 1; lit && step < 6; step++) {
          ray.lerpVectors(U.uLPos.value, p, step / 6);
          if (WF.field(ray.x, ray.y, ray.z) < 0) lit = false;
        }
      }
      if ((close || lit) && f.cooldown <= 0) {
        f.alarm = 1;
        f.cooldown = 2.8 + this.rnd() * 1.8;
        f.escape.copy(away).addScaledVector(v, .42);
        if (lit) {
          const sign = Math.sin(ph) < 0 ? -1 : 1;
          f.escape.x -= fwd.z * sign; f.escape.z += fwd.x * sign;
        }
        f.escape.y = f.escape.y * .48 + .24 * Math.sin(ph * 2);
        f.escape.setLength((motor ? 2.35 : 1.4) + f.speed);
      }
      if (close) want.addScaledVector(away, Math.max(0, 1.5 - dist));
    }
    if (f.alarm > 0) want.lerp(f.escape, smooth(0, .78, f.alarm));

    // 预探前方岩壁，消除朝向岩壁的速度分量；最后一段位移仍需验证。
    const probe = this.probe.copy(p).addScaledVector(v, .36);
    const clearance = WF.field(probe.x, probe.y, probe.z);
    if (clearance < .72) {
      WF.grad(probe.x, probe.y, probe.z, this.gradient);
      delta.fromArray(this.gradient);
      want.addScaledVector(delta, Math.max(0, -want.dot(delta)) + (.72 - clearance) * 1.45);
    }
    if (p.y > -.8) want.y = Math.min(want.y, -.25);
    const turn = (v.x * want.z - v.z * want.x) / Math.max(.01, v.length() * want.length());
    f.roll = damp(f.roll, clamp(turn * .59, -.49, .49), 6, dt);
    v.lerp(want, 1 - Math.exp(-dt * (f.alarm > .3 ? 7 : 2.7)));
    probe.copy(p).addScaledVector(v, dt);
    if (probe.y < -.32 && WF.field(probe.x, probe.y, probe.z) > .24) p.copy(probe);
    else { v.multiplyScalar(-.45); f.alarm = 0; }
    // 反向或遇壁时限制每秒转角，防止速度过零导致鱼身瞬间翻面。
    const yaw = -Math.atan2(v.z, v.x);
    if (f.yaw == null) f.yaw = yaw;
    const angle = yaw - f.yaw, limit = dt * (f.alarm > 0 ? 9 : 4);
    f.yaw += clamp(Math.atan2(Math.sin(angle), Math.cos(angle)), -limit, limit);
    f.pitch = damp(f.pitch || 0, Math.atan2(v.y, Math.hypot(v.x, v.z)), 9, dt);
    f.phase += dt * (3.4 + Math.min(25, 3.6 * v.length() / f.size));
  }

  update(dt, player, fwd, motor = false) {
    this.time += dt;
    if (fwd) {
      this.nextVisit -= dt;
      if (this.nextVisit <= 0) this.visit(player, fwd);
    }
    for (const s of this.schools) {
      s.active = s.home.distanceToSquared(player) <= 65 * 65;
      if (!s.active) continue;
      s.a += dt * s.rate * (.76 + .19 * Math.sin(this.time * .48));
      const a = s.a, radius = s.r * (.85 + .15 * Math.sin(3*a));
      s.target.set(Math.cos(a) * radius, .63 * Math.sin(2*a), Math.sin(a) * s.r).add(s.home);
    }
    for (const mesh of this.batches) mesh.count = 0;
    for (const f of this.f) {
      if (!f.on || (f.school && !f.school.active)) continue;
      if (!f.school && !fwd) { f.on = false; continue; }
      this.steer(f, dt, player, fwd, motor);
      if (!f.on || f.fade <= 0 || f.p.distanceToSquared(player) > 48 * 48) continue;
      const mesh = this.batches[f.species], i = mesh.count++;
      const { v } = f;
      this.pose.position.copy(f.p);
      this.pose.rotation.set(f.roll, f.yaw, f.pitch, 'YZX');
      this.pose.scale.setScalar(f.size * f.fade);
      this.pose.updateMatrix();
      mesh.setMatrixAt(i, this.pose.matrix);
      mesh.geometry.attributes.aSwim.setXY(i, f.phase, .045 + .12 * Math.min(1.65, v.length() / f.speed));
    }
    for (const mesh of this.batches) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = mesh.geometry.attributes.aSwim.needsUpdate = true;
    }
  }
}
