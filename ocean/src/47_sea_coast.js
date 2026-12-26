// =====================================================================
//  帕劳 · 岸站：鲤鱼岛的木栈桥，以及系在外海潜点上的浮台
//  平台的局部坐标、工作台、电脑、梯子和跳水口与洞穴岸站完全一致，Dock、过场动画、补给绳都能直接用。
//  u 指向陆地（浮台上指向船尾），v 向右。人面朝 -u 跳水。
// =====================================================================
function seaMats() {
  const pm = (o, caustic = true) => { const m = patchMaterial(new THREE.MeshStandardMaterial(o), { caustic, silt: 0 }); ALL_PATCHED.push(m); return m; };
  const rail = dockTimber('rail');
  const lamp = pm({ color: 0xffcb76, emissive: 0xffa338, emissiveIntensity: 3.4 }, false), patch = lamp.onBeforeCompile;
  lamp.onBeforeCompile = s => { patch(s); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= uSolar.w;'); };
  return { pm, lamp, wood: pm({ vertexColors: true, map: rail, roughness: .92 }), deck: pm({ vertexColors: true, map: dockTimber(), roughness: .84 }), table: pm({ vertexColors: true, map: dockTimber('table'), roughness: .78 }, false),
    metal: pm({ color: 0xa9afb5, roughness: .32, metalness: .35 }), gear: pm({ vertexColors: true, roughness: .55, metalness: .15 }, false), cloth: pm({ vertexColors: true, roughness: .95, side: THREE.DoubleSide }, false) };
}
function seaStation(site, mats) {
  const float = site.id > 0, TOP = .55, up = new THREE.Vector3(0, 1, 0), rnd = mulberry32(900 + site.id);
  const u = new THREE.Vector3(0, 0, -1), v = new THREE.Vector3(-u.z, 0, u.x);
  // 浮台系在出水圈中央，跳水口正对海面开阔处
  const [ox, oz] = site.station || [site.x, site.z - 4.2], DC = new THREE.Vector3(ox, 0, oz);
  const basis = new THREE.Matrix4().makeBasis(u, up, v), L = (a, y, b) => new THREE.Vector3(DC.x + u.x * a + v.x * b, y, DC.z + u.z * a + v.z * b);
  const wood = [], metal = [], gear = [], boards = [], tabletop = [], lamps = [], cloth = [];
  const box = (arr, w, h, d, p, col, b = basis) => {
    const g = tintGeo(new THREE.BoxGeometry(w, h, d), col[0], col[1], col[2]);
    if (arr === wood) {
      const { position, uv } = g.attributes, ax = w >= h && w >= d, ay = h > w && h >= d;
      for (let i = 0; i < position.count; i++) { const x = position.getX(i), y = position.getY(i), z = position.getZ(i); uv.setXY(i, .5 + (ax ? z + y : ay ? x + z : x + y) * 2, (ax ? x : ay ? y : z) * .62); }
    }
    g.applyMatrix4(b.clone().setPosition(p)); arr.push(g);
  };
  const cyl = (arr, r0, r1, a, b, col, seg = 10) => {
    const dir = b.clone().sub(a), len = dir.length(), g = tintGeo(new THREE.CylinderGeometry(r1, r0, len, seg), col[0], col[1], col[2]);
    g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()), new THREE.Vector3(1, 1, 1))); arr.push(g);
  };
  const woodCol = () => { const k = .82 + rnd() * .35; return [.44 * k, .36 * k, .27 * k]; };
  const ink = [.035, .052, .06], brass = [.95, .52, .06], silver = [.42, .5, .51], rope = [.72, .6, .4];
  const front = DOCK_FRONT, pcU = -1.65, gearU = -3.36, jumpV = DOCK_JUMP;
  const count = MOBILE_RENDER ? 1 : DOCK_BOARDS, pitch = DOCK_BOARDS * DOCK_PITCH / count;
  for (let i = 0; i < count; i++) dockBoard(boards, basis, L(front + (i + .5) * pitch, TOP - .023, 0), pitch - .005, .046, 3.4, i, count);
  for (const z of [-1.5, 0, 1.5]) box(wood, 6.5, .15, .09, L(-2, TOP - .12, z), [.28, .22, .16]);
  if (float) seaPontoon({ L, basis, TOP, box, cyl, wood, gear, metal, cloth, up, site, rnd });
  else buildDockSupports({ L, basis, TOP, box, cyl, wood, gear });
  for (const z of [-1.58, 1.58]) {
    const end = float ? 1.15 : z < 0 ? 1.15 : -1;
    for (const h of [.48, .92]) box(wood, end + 5.21, .065, .075, L((end - 5.15) / 2, TOP + h, z), woodCol());
    if (float) for (const x of [-5.15, -3, -1, 1.15]) box(wood, .12, 1.05, .12, L(x, TOP + .5, z), woodCol());
  }
  // 工作台、电脑、气瓶、防水箱
  for (const x of [-4, -2.5, -1]) for (const z of [-1.41, -.86]) box(gear, .065, .88, .065, L(x, TOP + .44, z), ink);
  dockBoard(tabletop, basis, L(-2.5, TOP + .85, -1.13), 3.25, .085, .8, null);
  box(gear, 3.26, .055, .025, L(-2.5, TOP + .85, -.72), ink);
  for (const x of [gearU - .38, gearU - .12]) {
    cyl(gear, .11, .11, L(x, TOP + .89, -1.21), L(x, TOP + 1.46, -1.21), x < gearU - .2 ? brass : silver, 16);
    cyl(gear, .11, .048, L(x, TOP + 1.46, -1.21), L(x, TOP + 1.53, -1.21), silver, 16); cyl(gear, .035, .035, L(x, TOP + 1.53, -1.21), L(x, TOP + 1.61, -1.21), ink);
    for (const h of [.92, 1.33]) cyl(gear, .113, .113, L(x, TOP + h, -1.21), L(x, TOP + h + .055, -1.21), ink, 16);
  }
  box(gear, .69, .26, .48, L(-2.87, TOP + 1.025, -1.12), ink); box(gear, .7, .06, .5, L(-2.87, TOP + 1.17, -1.12), [.13, .21, .19]);
  for (const x of [-3.09, -2.65]) box(gear, .058, .11, .025, L(x, TOP + 1.12, -.865), brass);
  box(gear, .62, .032, .395, L(pcU, TOP + .91, -1.095), silver); box(gear, .62, .375, .028, L(pcU, TOP + 1.11, -1.29), ink);
  for (let i = -6; i <= 6; i++) for (let j = 0; j < 4; j++) box(gear, .037, .008, .034, L(pcU + i * .043, TOP + .93, -1.23 + j * .044), ink);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(.586, .33), mats.screen);
  screen.position.copy(L(pcU, TOP + 1.115, -1.274)); screen.quaternion.setFromRotationMatrix(basis);
  dressDiveStation({ L, basis, box, cyl, gear, metal, TOP, pcU, gearU, ink, silver, brass });
  // 入水梯
  const LV = .98, LU = front - .06;
  for (const s of [-.22, .22]) {
    const at = (x, y) => L(LU + x, TOP + y, LV + s);
    metal.push(tintGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0, .46), at(0, .6), at(.055, .718), at(.205, .763), at(.365, .718), at(.42, .6), at(.42, .46)]), 18, .024, 10, false), 1, 1, 1));
    cyl(metal, .024, .024, L(LU, -1.9, LV + s), at(0, .46), [1, 1, 1]); cyl(metal, .024, .024, at(.42, 0), at(.42, .46), [1, 1, 1]);
  }
  for (let y = TOP - .3; y > -1.8; y -= .3) { box(metal, .102, .032, .45, L(LU, y, LV), silver); for (const x of [-.032, 0, .032]) box(gear, .018, .006, .39, L(LU + x, y + .018, LV), ink); }
  // 潜水旗
  cyl(metal, .022, .016, L(-5.15, TOP + 1.23, 1.58), L(-5.15, TOP + 2.23, 1.58), silver, 10);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(.74, .48, 24, 6), mats.flag);
  flag.position.copy(L(-5.15, TOP + 1.94, 1.95)); flag.quaternion.setFromRotationMatrix(basis); flag.rotateY(Math.PI / 2);
  // 灯
  const lights = [], lamp = p => {
    const at = h => p.clone().addScaledVector(up, h); lights.push(at(.138));
    cyl(gear, .105, .092, at(0), at(.049), ink, 12); cyl(lamps, .069, .069, at(.049), at(.227), [1, 1, 1], 12);
    cyl(gear, .113, .045, at(.218), at(.278), ink, 12); cyl(gear, .045, .036, at(.278), at(.299), brass, 12);
  };
  for (const z of [-1.58, 1.58]) lamp(L(-5.15, TOP + .94, z));
  cyl(gear, .033, .027, L(-1, TOP + .94, -1.58), L(-1, TOP + 1.57, -1.58), ink); lamp(L(-1, TOP + 1.57, -1.58)); lamp(L(1.15, TOP + 1.005, -1.58));
  if (!float) seaBoardwalk({ L, box, cyl, wood, gear, lamp, up, woodCol, rope, ink });
  solarDocks.push(lights.concat(emptyDockLights).slice(0, DOCK_LIGHT_COUNT));
  const group = new THREE.Group(), mk = (arr, mat) => { if (!arr.length) return; const m = new THREE.Mesh(mergeGeos(arr), mat); m.receiveShadow = true; m.userData.sun = true; group.add(m); };
  mk(wood, mats.wood); mk(metal, mats.metal); mk(gear, mats.gear); mk(boards, mats.deck); mk(tabletop, mats.table); mk(lamps, mats.lamp); mk(cloth, mats.cloth);
  group.add(flag, screen);
  worldGroup.add(group);
  return { cen: site, group, center: new THREE.Vector3(site.x, 0, site.z), u, v, yaw: Math.atan2(u.x, u.z), deckTop: TOP,
    stand: L(-.42, TOP + 1.6, .95), edge: L(front + .14, TOP + 1.6, jumpV), drop: L(front - 1.22, 0, jumpV), origin: DC, front, pcU, gearU, jumpV,
    targets: { computer: screen.position.clone() }, ladderWater: L(LU - .55, .15, LV), ladderTop: L(LU + .55, TOP + 1.6, LV) };
}
// 沿崖脚通往沙滩的木栈道：木桩立在礁石上，外侧拉绳栏
function seaBoardwalk({ L, box, cyl, wood, gear, lamp, up, woodCol, rope, ink }) {
  const V = THREE.Vector3, path = new THREE.CatmullRomCurve3([[1.5, -899.7, .55], [7, -901.6, .75], [16, -906, 1.05], [27, -913, 1.3], [38, -922.5, 1.45], [48, -933.5, 1.55], [57, -945, 1.6], [66, -955, 1.62]].map(([x, z, y]) => new V(x + SEA_HOME.x, y, z + SEA_HOME.z)));
  const len = path.getLength(), n = Math.floor(len / .27), oak = [.33, .26, .17];
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const p = path.getPointAt(i / n), t = path.getTangentAt(i / n).setY(0).normalize(), side = new V(-t.z, 0, t.x), b = new THREE.Matrix4().makeBasis(side, up, t);
    box(wood, 1.42, .05, .235, p.clone().addScaledVector(up, -.025), woodCol(), b);
    if (i % 9 && i !== n) continue;
    const posts = [-.62, .62].map(s => {
      const top = p.clone().addScaledVector(side, s), bed = WF.height(top.x, top.z), h = top.y - bed + .7;
      box(wood, .13, h, .13, top.clone().addScaledVector(up, -h / 2 - .05), oak, b);
      if (s > 0) { box(wood, .1, 1.02, .1, top.clone().addScaledVector(up, .5), woodCol(), b); }
      return top;
    });
    box(wood, 1.5, .13, .1, p.clone().addScaledVector(up, -.12), oak, b);
    if (prev) {
      for (const s of [0, 1]) { const a = prev[s].clone().addScaledVector(up, -.13), c = posts[s].clone().addScaledVector(up, -.13), d = c.clone().sub(a), l = d.length(), z = d.normalize(), x = up.clone().cross(z).normalize(); box(wood, .09, .14, l, a.lerp(c, .5), oak, new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z)); }
      for (const h of [.5, .92]) { const a = prev[1].clone().addScaledVector(up, h), c = posts[1].clone().addScaledVector(up, h), m = a.clone().lerp(c, .5); m.y -= .09; cyl(gear, .015, .015, a, m, rope, 6); cyl(gear, .015, .015, m, c, rope, 6); }
    }
    prev = posts;
    if (i % 54 === 27) lamp(posts[1].clone().addScaledVector(up, 1.02));
  }
}
// 外海浮台：两排浮筒、铁架和遮阳篷，锚链通向海底
function seaPontoon({ L, basis, TOP, box, cyl, wood, gear, metal, cloth, up, site }) {
  const blue = [.05, .2, .32], steel = [.5, .54, .55], white = [.86, .85, .8];
  for (const z of [-1.25, 1.25]) for (let k = 0; k < 5; k++) {
    const a = -4.75 + k * 1.36, p = L(a, .02, z), q = L(a + 1.18, .02, z);
    cyl(gear, .4, .4, p, q, blue, 20); cyl(gear, .33, .4, L(a - .07, .02, z), p, blue, 20); cyl(gear, .4, .33, q, L(a + 1.25, .02, z), blue, 20);
    for (const f of [.3, .88]) cyl(gear, .41, .41, L(a + f, .02, z), L(a + f + .045, .02, z), [.07, .09, .1], 20);
  }
  for (const x of [-5, -3, -1, 1]) box(wood, .16, .14, 3.2, L(x, .42, 0), [.27, .21, .14]);
  // 篷：四根立柱，帆布两坡
  for (const x of [-4.4, .95]) for (const z of [-1.52, 1.52]) cyl(metal, .028, .028, L(x, TOP, z), L(x, TOP + 2.35, z), steel, 10);
  const tent = new THREE.PlaneGeometry(6, 3.7, 24, 14), pos = tent.attributes.position;
  tintGeo(tent, ...white);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getY(i), e = Math.abs(z) / 1.85, s = Math.abs(x) / 3;
    const w = L(-1.72 + x, TOP + 2.78 - .42 * e - .1 * Math.sin((1 - e) * Math.PI) - .07 * (1 - s * s) * (1 - e), z); pos.setXYZ(i, w.x, w.y, w.z);
    const band = Math.floor((x + 3) / .75) % 2; tent.attributes.color.setXYZ(i, band ? .86 : .1, band ? .85 : .34, band ? .8 : .46);
  }
  tent.computeVertexNormals(); cloth.push(tent);
  const [lx, lz, ly] = site.line || [site.x, site.z, -30];
  // 四角的浮球
  for (const x of [-5.3, 1.3]) for (const z of [-1.95, 1.95]) { const g = tintGeo(new THREE.SphereGeometry(.21, 18, 12), .92, .3, .06); g.applyMatrix4(new THREE.Matrix4().makeTranslation(...L(x, .03, z).toArray())); gear.push(g); }
}
function seaCoast(world) {
  solarDocks.length = 0;
  const mats = seaMats();
  const c = document.createElement('canvas'); c.width = 128; c.height = 86;
  const g = c.getContext('2d'); g.fillStyle = '#c8211b'; g.fillRect(0, 0, 128, 86); g.strokeStyle = '#f4f1ea'; g.lineWidth = 18; g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 86); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  mats.flag = mats.pm({ map: t, roughness: .8, side: THREE.DoubleSide }, false);
  const pf = mats.flag.onBeforeCompile;
  mats.flag.onBeforeCompile = s => { pf(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
    float loose = 1. - uv.x; transformed.z += loose * (.07 * sin(uv.x * 9. + uTime * 4.1) + .026 * sin(uv.x * 17. + uv.y * 3. + uTime * 6.)); transformed.y -= loose * .05;`); };
  // 笔记本待机屏
  const lcd = document.createElement('canvas'); lcd.width = 512; lcd.height = 288;
  const q = lcd.getContext('2d'); q.fillStyle = '#06212b'; q.fillRect(0, 0, 512, 288); q.strokeStyle = '#164756';
  for (let x = 0; x < 512; x += 24) q.strokeRect(x, 0, 24, 288); for (let y = 0; y < 288; y += 24) q.strokeRect(0, y, 512, 24);
  q.fillStyle = '#bafaff'; q.font = 'bold 34px sans-serif'; q.fillText(bi('潜水规划   /   潜水日志', 'DIVE PLAN   /   LOG'), 32, 112); q.fillStyle = '#71ded1'; q.font = 'bold 22px monospace'; q.fillText('PALAU   //   FIELD STATION', 32, 54);
  const d = new THREE.CanvasTexture(lcd); d.colorSpace = THREE.SRGBColorSpace; mats.screen = new THREE.MeshBasicMaterial({ map: d });
  return world.cenotes.map(site => seaStation(site, mats));
}
