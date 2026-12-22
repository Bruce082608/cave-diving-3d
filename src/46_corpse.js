// =====================================================================
//  潜水员遗体。身体、气瓶和推进器与玩家用同一套高精度模型，
//  摆成俯卧在洞底的姿势，落了一层淤泥。身上余留的装备逐件显示，取走一件少一件。
// =====================================================================
let _fallenPattern = null, _fallenMat = null;
function fallenMaterial() {
  if (_fallenMat) return _fallenMat;
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .53, metalness: .16 }), { caustic: false });
  const water = mat.onBeforeCompile;
  mat.onBeforeCompile = shader => {
    water(shader);
    shadeDiver(shader);
    // 朝上的面积了淤泥，盖住布料的反光和金属光泽。
    shader.fragmentShader = shader.fragmentShader.replace('float metalnessFactor=vSurf.y;', `float metalnessFactor=vSurf.y;
      {
        float bed = smoothstep(.05, .95, normalize(vCdN).y) * (.34 + .5 * cdVN(vCdW.xz * 13. + vCdW.y * 5.));
        vec3 mud = texture2D(uSilt, vCdW.xz * .55).rgb * vec3(.52, .47, .37);
        diffuseColor.rgb = mix(diffuseColor.rgb, mud, bed);
        roughnessFactor = mix(roughnessFactor, .96, bed);
        metalnessFactor *= 1. - bed;
      }`);
  };
  ALL_PATCHED.push(mat);
  return _fallenMat = mat;
}

// 局部坐标：+Y 朝上，-Z 为头朝向，底面贴地 y≈0。
function buildCorpseMesh(corpse) {
  if (!_fallenPattern) _fallenPattern = buildDiverPattern(0xffb83e, false, true);
  const root = new THREE.Group();
  const model = buildDiverModel(fallenMaterial(), 0xffb83e, _fallenPattern);
  const seed = (corpse.id || 1) * 137.5, wave = k => Math.sin(seed * k);
  const { mesh, body, head, dpv, limbs } = model, half = Math.PI / 2;
  // 每个人倒下的姿势略有不同：侧倾、转头和手脚的弯曲都随编号变化。
  const side = wave(1.7) >= 0 ? 1 : -1, tilt = side * (.13 + .09 * Math.abs(wave(1)));
  mesh.position.set(0, .235, -.55);   // 原点落在胸腹之间，头在前、脚在后
  mesh.rotation.z = tilt;
  body.position.set(0, -.085, .015);
  body.rotation.set(-half, 0, 0);
  head.position.y = -.055;
  head.rotation.set(-.3, side * (.5 + .25 * wave(2.1)), side * .16);

  const down = new THREE.Vector3(0, -1, 0), upper = new THREE.Quaternion(), lower = new THREE.Quaternion(), inv = new THREE.Quaternion();
  const dir = new THREE.Vector3();
  // 四肢按目标方向摆放，方向取自身体平放后的坐标。
  const aim = (limb, a, b) => {
    upper.setFromUnitVectors(down, dir.set(...a).normalize());
    lower.setFromUnitVectors(down, dir.set(...b).normalize());
    limb.arm.quaternion.copy(inv.copy(body.quaternion).invert()).multiply(upper);
    limb.elbow.quaternion.copy(inv.copy(upper).invert()).multiply(lower);
  };
  for (const limb of limbs) {
    const { s, wrist, hip, knee, ankle, blade, tip } = limb;
    // 一只手伸在头前，另一只弯在肩旁。
    if (s === side) aim(limb, [s * .62, -.1, -.78], [s * .1, -.04 - s * tilt * .4, -1]);
    else aim(limb, [s * .93, -.08, -.3], [-s * .06, -.05 + s * tilt * .3, -1]);
    wrist.rotation.set(.3 + .15 * wave(3 + s), -s * .5, s * .12);
    const bent = s === side ? .12 : .42 + .14 * wave(4.3);
    hip.rotation.set(-.015 + bent * .1, 0, s * (.13 + .06 * wave(5 + s)));
    knee.rotation.x = -.05 - bent * .62;
    ankle.rotation.set(-1.42 + bent * .2, 0, s * .3);
    blade.rotation.x = tip.rotation.x = .04;
    blade.scale.setScalar(1);
  }
  // 推进器翻倒在头侧的洞底上。
  dpv.scale.setScalar(1);
  dpv.position.set(-side * .66, -.12, -.36);
  dpv.rotation.set(.05, side * .62, side * .5);
  root.add(mesh);
  root.userData = { model, phase: seed };
  syncCorpseVisuals({ mesh: root, loot: corpse.loot, ccr: corpse.ccr });
  return root;
}

function syncCorpseVisuals(corpse) {
  const model = corpse?.mesh?.userData?.model;
  if (!model) return;
  const loot = corpse.loot || {}, tanks = loot.tanks || [], shown = new Set();
  tanks.slice(0, STAGE_MAX).forEach((t, i) => {
    shown.add('LooseTank' + i);
    model.setTankColor(i, (GASES[t.gas] || GASES.air).color);
  });
  if (loot.dpv) shown.add('Scooter').add('Propeller');
  if ((loot.reel || 0) >= 5) shown.add('LooseReel');
  if ((loot.bat || 0) > 0) shown.add('LooseBattery');
  if ((loot.glow || 0) > 0) shown.add('LooseGlow');
  model.openRig.scale.setScalar(corpse.ccr ? .00001 : 1);
  model.loopRig.scale.setScalar(corpse.ccr ? 1 : .00001);
  model.hoses.scale.setScalar(corpse.ccr ? 1 : .00001);
  model.equip(false, true, !!corpse.ccr, !!corpse.ccr, shown);
}

// 躺稳以后再贴合脚下的起伏：躯干不埋进石头，两条腿各自垂到地面上。
function settleCorpse(mesh) {
  const { model } = mesh.userData, at = new THREE.Vector3();
  const clear = (bone, x = 0, y = 0, z = 0) => {
    bone.localToWorld(at.set(x, y, z));
    return WF.field(at.x, at.y, at.z);
  };
  mesh.updateMatrixWorld(true);
  for (let k = 0; k < 3; k++) {
    const low = Math.min(clear(model.head), clear(model.body, 0, -.33), clear(model.body, 0, -.66), ...model.limbs.map(l => clear(l.hip)));
    if (low > .12) break;
    mesh.position.y += Math.min(.25, .14 - low);
    mesh.updateMatrixWorld(true);
  }
  for (const limb of model.limbs) {
    limb.hip.rotation.x = limb.hip.userData.rest ??= limb.hip.rotation.x;
    limb.hip.updateWorldMatrix(true, true);
    for (let k = 0; k < 3; k++) {
      const gap = Math.min(clear(limb.ankle), clear(limb.tip)) - .13;
      limb.hip.rotation.x = clamp(limb.hip.rotation.x + clamp(gap, -.3, .3) * .8, -.45, .5);
      limb.hip.updateWorldMatrix(false, true);
    }
  }
}

// 蹼尖随水流极轻地摆动。
function swayCorpse(mesh, t) {
  const { model, phase } = mesh.userData;
  for (const { s, blade, tip } of model.limbs) {
    blade.rotation.x = .04 + Math.sin(t * .75 + phase + s) * .025;
    tip.rotation.x = .04 + Math.sin(t * .75 + phase + s - .9) * .05;
  }
}
function disposeCorpse(mesh) {
  worldGroup.remove(mesh);
  const m = mesh.userData.model.mesh;
  m.skeleton.dispose(); m.geometry.dispose();
}
