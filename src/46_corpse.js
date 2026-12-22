// =====================================================================
//  潜水员遗体独立 3D 建模（全套干衣、双瓶背瓶、面镜/呼吸调节器、蛙鞋、
//  护膝、配重背带、手腕电脑，以及随身上余留装备动态显隐的侧挂瓶/推进器/线轴等）
// =====================================================================
let _corpseRes = null;
function corpseAssets() {
  if (_corpseRes) return _corpseRes;
  const pm = (o, opts = {}) => {
    const m = patchMaterial(new THREE.MeshStandardMaterial(o), opts);
    ALL_PATCHED.push(m);
    return m;
  };
  const mSuit = pm({ color: 0x1a1f24, roughness: 0.88, metalness: 0.04 }, { silt: 0.42 });
  const mPad = pm({ color: 0x2b3238, roughness: 0.82, metalness: 0.06 }, { silt: 0.35 });
  const mStrap = pm({ color: 0x101316, roughness: 0.9, metalness: 0.05 }, { silt: 0.25 });
  const mTrim = pm({ color: 0x996d1a, roughness: 0.72, metalness: 0.1 }, { silt: 0.2 });
  const mSteel = pm({ color: 0x3f464c, roughness: 0.48, metalness: 0.38 }, { silt: 0.3 });
  const mMetal = pm({ color: 0x7b858d, roughness: 0.35, metalness: 0.65 }, { silt: 0.12 });
  const mMaskFrame = pm({ color: 0x14191e, roughness: 0.55, metalness: 0.15 }, { silt: 0.15 });
  const mGlass = pm({ color: 0x0b1a20, roughness: 0.12, metalness: 0.45 }, { caustic: false });
  const mSkin = pm({ color: 0x4b4c49, roughness: 0.85 }, { silt: 0.25 });
  const mComp = pm({ color: 0x1b4c56, roughness: 0.35, metalness: 0.2 }, { caustic: false });
  const mAl = pm({ color: 0x353b40, roughness: 0.62, metalness: 0.2 }, { silt: 0.25 });
  const mBand = {
    air: pm({ color: 0x5c6468, roughness: 0.82 }, { silt: 0.2 }),
    tx: pm({ color: 0x8e7614, roughness: 0.82 }, { silt: 0.2 }),
    deep: pm({ color: 0x8c3912, roughness: 0.82 }, { silt: 0.2 }),
    ean: pm({ color: 0x238856, roughness: 0.82 }, { silt: 0.2 }),
    o2: pm({ color: 0x3585ac, roughness: 0.82 }, { silt: 0.2 }),
    mix: pm({ color: 0x7a5cb8, roughness: 0.82 }, { silt: 0.2 }),
  };
  const mDpv = pm({ color: 0x1d242b, roughness: 0.48, metalness: 0.35 }, { silt: 0.22 });
  const mDpvStripe = pm({ color: 0xaa7816, roughness: 0.65, metalness: 0.15 }, { silt: 0.18 });
  const mReel = pm({ color: 0xb46818, roughness: 0.72, metalness: 0.1 }, { silt: 0.15 });
  const mGlow = pm({ color: 0x26632a, roughness: 0.45, metalness: 0.05 }, { silt: 0.1 });
  const mBat = pm({ color: 0x2b505c, roughness: 0.45, metalness: 0.35 }, { silt: 0.15 });

  // 共享几何体
  const geo = {
    torso: new THREE.CapsuleGeometry(0.165, 0.36, 7, 12),
    pelvis: new THREE.SphereGeometry(0.155, 10, 8),
    wing: new THREE.BoxGeometry(0.36, 0.08, 0.48),
    head: new THREE.SphereGeometry(0.112, 12, 10),
    neck: new THREE.CylinderGeometry(0.058, 0.068, 0.08, 10),
    maskFrame: new THREE.BoxGeometry(0.15, 0.082, 0.048),
    maskGlass: new THREE.BoxGeometry(0.132, 0.062, 0.012),
    regBody: new THREE.CylinderGeometry(0.032, 0.032, 0.045, 10),
    upperArm: new THREE.CapsuleGeometry(0.052, 0.21, 5, 8),
    foreArm: new THREE.CapsuleGeometry(0.044, 0.20, 5, 8),
    hand: new THREE.BoxGeometry(0.068, 0.032, 0.095),
    thigh: new THREE.CapsuleGeometry(0.078, 0.30, 6, 10),
    calf: new THREE.CapsuleGeometry(0.058, 0.30, 6, 10),
    boot: new THREE.BoxGeometry(0.095, 0.085, 0.20),
    finBlade: new THREE.BoxGeometry(0.175, 0.016, 0.42),
    finRib: new THREE.BoxGeometry(0.024, 0.030, 0.40),
    backTank: new THREE.CylinderGeometry(0.088, 0.088, 0.62, 14),
    backDome: new THREE.SphereGeometry(0.088, 12, 8),
    manifold: new THREE.CylinderGeometry(0.016, 0.016, 0.20, 8),
    valve: new THREE.CylinderGeometry(0.022, 0.026, 0.065, 8),
    knob: new THREE.CylinderGeometry(0.022, 0.022, 0.024, 8),
    strap: new THREE.BoxGeometry(0.045, 0.016, 0.48),
    belt: new THREE.BoxGeometry(0.37, 0.05, 0.05),
    dRing: new THREE.TorusGeometry(0.024, 0.005, 6, 12),
    wristComp: new THREE.BoxGeometry(0.055, 0.018, 0.070),
    stageTank: new THREE.CylinderGeometry(0.072, 0.072, 0.56, 12),
    stageBand: new THREE.CylinderGeometry(0.074, 0.074, 0.13, 12),
    stageDome: new THREE.SphereGeometry(0.072, 10, 6),
    dpvHull: new THREE.CylinderGeometry(0.095, 0.105, 0.46, 14),
    dpvNose: new THREE.SphereGeometry(0.095, 12, 8),
    dpvShroud: new THREE.CylinderGeometry(0.115, 0.115, 0.14, 14, 1, true),
    dpvStripe: new THREE.CylinderGeometry(0.102, 0.106, 0.07, 14),
    dpvHandle: new THREE.TorusGeometry(0.075, 0.013, 6, 12, Math.PI),
    reelSpool: new THREE.CylinderGeometry(0.048, 0.048, 0.036, 12),
    glowStick: new THREE.CylinderGeometry(0.011, 0.011, 0.14, 8),
    batCell: new THREE.CylinderGeometry(0.026, 0.026, 0.11, 10),
  };

  // 弯曲调节器低压管
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.09, 0.24, -0.30),
    new THREE.Vector3(0.22, 0.20, -0.44),
    new THREE.Vector3(0.25, 0.10, -0.58),
    new THREE.Vector3(0.16, 0.05, -0.66),
  ]);
  geo.hose = new THREE.TubeGeometry(hoseCurve, 14, 0.009, 6, false);

  _corpseRes = {
    geo, mSuit, mPad, mStrap, mTrim, mSteel, mMetal, mMaskFrame, mGlass, mSkin, mComp,
    mAl, mBand, mDpv, mDpvStripe, mReel, mGlow, mBat,
  };
  return _corpseRes;
}

// 根据遗体数据构造完整 3D 潜水员遗体（局部坐标系：+Y 朝上，-Z 为头朝向，+Z 为脚朝向，底面贴地 y≈0）
function buildCorpseMesh(corpse) {
  const A = corpseAssets(), G = A.geo;
  const root = new THREE.Group();
  const body = new THREE.Group();
  // 整体微微侧伏在洞底淤泥上（不同遗体姿态略有自然差异）
  const seed = (corpse.id || 1) * 137.5;
  const tiltSide = Math.sin(seed) * 0.34 + (Math.cos(seed * 1.7) >= 0 ? 0.22 : -0.22);
  body.position.y = 0.16;
  body.rotation.z = tiltSide;
  root.add(body);

  // 1) 躯干与骨盆（俯卧姿态）
  const torso = new THREE.Mesh(G.torso, A.mSuit);
  torso.rotation.x = Math.PI / 2;
  torso.scale.set(1.08, 1.0, 0.78);
  torso.position.set(0, 0.02, -0.08);
  body.add(torso);

  const pelvis = new THREE.Mesh(G.pelvis, A.mSuit);
  pelvis.scale.set(1.05, 0.74, 0.95);
  pelvis.position.set(0, 0.0, 0.18);
  body.add(pelvis);

  // 技术潜水背飞 BCD 气囊与织带背带
  const wing = new THREE.Mesh(G.wing, A.mPad);
  wing.position.set(0, 0.135, -0.06);
  body.add(wing);

  for (const sx of [-0.11, 0.11]) {
    const st = new THREE.Mesh(G.strap, A.mStrap);
    st.position.set(sx, 0.095, -0.07);
    body.add(st);
    const dr = new THREE.Mesh(G.dRing, A.mMetal);
    dr.position.set(sx * 1.15, 0.03, -0.18);
    dr.rotation.x = Math.PI / 2;
    body.add(dr);
  }
  const belt = new THREE.Mesh(G.belt, A.mStrap);
  belt.position.set(0, 0.01, 0.13);
  body.add(belt);
  // 干衣肩部反光饰条
  for (const sx of [-0.155, 0.155]) {
    const tr = new THREE.Mesh(G.wristComp, A.mTrim);
    tr.scale.set(0.65, 0.7, 1.8);
    tr.position.set(sx, 0.07, -0.22);
    body.add(tr);
  }

  // 2) 双瓶背瓶（两支深色钢瓶 + 阀桥 + 阀门）
  for (const sx of [-0.098, 0.098]) {
    const tk = new THREE.Mesh(G.backTank, A.mSteel);
    tk.rotation.x = Math.PI / 2;
    tk.position.set(sx, 0.23, -0.05);
    body.add(tk);
    const dmF = new THREE.Mesh(G.backDome, A.mSteel);
    dmF.position.set(sx, 0.23, -0.36);
    body.add(dmF);
    const dmB = new THREE.Mesh(G.backDome, A.mSteel);
    dmB.position.set(sx, 0.23, 0.26);
    body.add(dmB);
    const vl = new THREE.Mesh(G.valve, A.mMetal);
    vl.rotation.x = Math.PI / 2;
    vl.position.set(sx, 0.23, -0.44);
    body.add(vl);
    const kn = new THREE.Mesh(G.knob, A.mStrap);
    kn.rotation.z = Math.PI / 2;
    kn.position.set(sx * 1.38, 0.23, -0.45);
    body.add(kn);
  }
  const man = new THREE.Mesh(G.manifold, A.mMetal);
  man.rotation.z = Math.PI / 2;
  man.position.set(0, 0.23, -0.44);
  body.add(man);

  // 3) 头部、头套、面镜与脱落的二级头呼吸调节器
  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0.02, -0.42);
  headGrp.rotation.set(0.28, Math.sin(seed * 2.1) * 0.55 + 0.35, -tiltSide * 0.5);
  body.add(headGrp);

  const neck = new THREE.Mesh(G.neck, A.mSuit);
  neck.rotation.x = Math.PI / 2;
  neck.position.set(0, 0, 0.09);
  headGrp.add(neck);

  const head = new THREE.Mesh(G.head, A.mSuit);
  head.scale.set(0.95, 1.0, 1.08);
  headGrp.add(head);

  const face = new THREE.Mesh(G.head, A.mSkin);
  face.scale.set(0.72, 0.56, 0.45);
  face.position.set(0, -0.055, -0.058);
  headGrp.add(face);

  const mFrame = new THREE.Mesh(G.maskFrame, A.mMaskFrame);
  mFrame.position.set(0, -0.088, -0.055);
  mFrame.rotation.x = Math.PI * 0.38;
  headGrp.add(mFrame);

  const mGlass = new THREE.Mesh(G.maskGlass, A.mGlass);
  mGlass.position.set(0, -0.106, -0.068);
  mGlass.rotation.x = Math.PI * 0.38;
  headGrp.add(mGlass);

  // 松脱的呼吸调节器与管路（微微随水流摆动）
  const hoseGrp = new THREE.Group();
  const hose = new THREE.Mesh(G.hose, A.mStrap);
  hoseGrp.add(hose);
  const reg = new THREE.Mesh(G.regBody, A.mMaskFrame);
  reg.position.set(0.16, 0.05, -0.66);
  reg.rotation.set(0.5, 0.3, 0.4);
  hoseGrp.add(reg);
  body.add(hoseGrp);

  // 4) 双臂（左臂微前伸带手腕潜水电脑，右臂自然半屈）
  const makeArm = (side, shRot, elRot, hasComp) => {
    const sh = new THREE.Group();
    sh.position.set(side * 0.20, 0.01, -0.26);
    sh.rotation.set(shRot[0], shRot[1], shRot[2]);
    body.add(sh);
    const ua = new THREE.Mesh(G.upperArm, A.mSuit);
    ua.rotation.x = Math.PI / 2;
    ua.position.set(0, 0, -0.14);
    sh.add(ua);
    const el = new THREE.Group();
    el.position.set(0, 0, -0.28);
    el.rotation.set(elRot[0], elRot[1], elRot[2]);
    sh.add(el);
    const fa = new THREE.Mesh(G.foreArm, A.mSuit);
    fa.rotation.x = Math.PI / 2;
    fa.position.set(0, 0, -0.13);
    el.add(fa);
    const hd = new THREE.Mesh(G.hand, A.mStrap);
    hd.position.set(0, -0.005, -0.27);
    el.add(hd);
    if (hasComp) {
      const comp = new THREE.Mesh(G.wristComp, A.mComp);
      comp.position.set(0, 0.044, -0.20);
      el.add(comp);
    }
  };
  makeArm(-1, [0.06, 0.42, 0.08], [0.04, -0.26, 0], true);
  makeArm(1, [0.10, -0.58, -0.12], [0.06, 0.72, 0], false);

  // 5) 双腿与经典喷射式技术潜水蛙鞋
  const fins = [];
  const makeLeg = (side, hipRot, kneeRot) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, -0.01, 0.25);
    hip.rotation.set(hipRot[0], hipRot[1], hipRot[2]);
    body.add(hip);
    const th = new THREE.Mesh(G.thigh, A.mSuit);
    th.rotation.x = Math.PI / 2;
    th.position.set(0, 0, 0.19);
    hip.add(th);
    const knPad = new THREE.Mesh(G.pelvis, A.mPad);
    knPad.scale.set(0.42, 0.34, 0.52);
    knPad.position.set(0, -0.035, 0.38);
    hip.add(knPad);
    const knee = new THREE.Group();
    knee.position.set(0, 0, 0.40);
    knee.rotation.set(kneeRot[0], kneeRot[1], kneeRot[2]);
    hip.add(knee);
    const cf = new THREE.Mesh(G.calf, A.mSuit);
    cf.rotation.x = Math.PI / 2;
    cf.position.set(0, 0, 0.19);
    knee.add(cf);
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.02, 0.40);
    ankle.rotation.set(-0.22, side * 0.18, side * 0.12);
    knee.add(ankle);
    const boot = new THREE.Mesh(G.boot, A.mStrap);
    boot.position.set(0, -0.01, 0.07);
    ankle.add(boot);
    const fin = new THREE.Group();
    fin.position.set(0, -0.02, 0.14);
    const blade = new THREE.Mesh(G.finBlade, A.mStrap);
    blade.position.set(0, 0, 0.21);
    fin.add(blade);
    for (const rx of [-0.078, 0.078]) {
      const rib = new THREE.Mesh(G.finRib, A.mPad);
      rib.position.set(rx, 0.004, 0.20);
      fin.add(rib);
    }
    ankle.add(fin);
    fins.push({ fin, baseX: fin.rotation.x, ph: seed + side * 1.4 });
  };
  makeLeg(-1, [0.05, -0.14, 0.06], [0.18, 0.06, 0]);
  makeLeg(1, [0.08, 0.22, -0.08], [0.28, -0.12, 0]);

  // 6) 可拾取装备挂件（随玩家拾取动态显隐！）
  const lootProps = { tanks: [], dpv: null, reel: null, bat: null, glow: null };
  // 6a) 五个侧挂瓶槽位，第五瓶位于右侧外沿，避开左侧推进器。
  const stageOffsets = [
    [-0.31, 0.04, 0.02, 0.14],
    [0.31, 0.04, 0.04, -0.18],
    [-0.46, 0.01, 0.16, 0.34],
    [0.46, 0.01, 0.16, -0.32],
    [0.61, 0.01, 0.25, -0.32],
  ];
  for (let i = 0; i < stageOffsets.length; i++) {
    const [ox, oy, oz, ry] = stageOffsets[i];
    const sg = new THREE.Group();
    sg.position.set(ox, oy, oz);
    sg.rotation.set(Math.PI / 2, ry, 0);
    const cyl = new THREE.Mesh(G.stageTank, A.mAl);
    const band = new THREE.Mesh(G.stageBand, A.mBand.air);
    band.position.y = 0.05;
    const dome = new THREE.Mesh(G.stageDome, A.mAl);
    dome.position.y = -0.28;
    const vl = new THREE.Mesh(G.valve, A.mMetal);
    vl.position.y = -0.35;
    sg.add(cyl, band, dome, vl);
    sg.visible = false;
    root.add(sg);
    lootProps.tanks.push({ group: sg, band });
  }
  // 6b) 水下推进器（落在遗体左前方淤泥上）
  const dpvGrp = new THREE.Group();
  dpvGrp.position.set(-0.46, 0.11, -0.56);
  dpvGrp.rotation.set(0.06, 0.55, 0.22);
  const hull = new THREE.Mesh(G.dpvHull, A.mDpv); hull.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(G.dpvNose, A.mDpv); nose.position.z = -0.23;
  const stripe = new THREE.Mesh(G.dpvStripe, A.mDpvStripe); stripe.rotation.x = Math.PI / 2; stripe.position.z = -0.08;
  const shroud = new THREE.Mesh(G.dpvShroud, A.mDpv); shroud.rotation.x = Math.PI / 2; shroud.position.z = 0.25;
  const hdl = new THREE.Mesh(G.dpvHandle, A.mStrap); hdl.position.set(0, 0.05, 0.24); hdl.rotation.x = Math.PI * 0.45;
  dpvGrp.add(hull, nose, stripe, shroud, hdl);
  dpvGrp.visible = false;
  root.add(dpvGrp);
  lootProps.dpv = dpvGrp;

  // 6c) 腰侧线轴、电池、荧光棒挂件
  const reelMesh = new THREE.Mesh(G.reelSpool, A.mReel);
  reelMesh.position.set(0.22, 0.08, 0.15);
  reelMesh.rotation.set(0.4, 0.2, 0.8);
  reelMesh.visible = false;
  body.add(reelMesh);
  lootProps.reel = reelMesh;

  const batMesh = new THREE.Mesh(G.batCell, A.mBat);
  batMesh.position.set(-0.22, 0.09, 0.14);
  batMesh.rotation.set(Math.PI / 2, 0.3, 0);
  batMesh.visible = false;
  body.add(batMesh);
  lootProps.bat = batMesh;

  const glowGrp = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const gl = new THREE.Mesh(G.glowStick, A.mGlow);
    gl.position.set(i * 0.025, 0, 0);
    gl.rotation.x = Math.PI / 2;
    glowGrp.add(gl);
  }
  glowGrp.position.set(0.19, 0.11, -0.02);
  glowGrp.visible = false;
  body.add(glowGrp);
  lootProps.glow = glowGrp;

  root.userData = { hoseGrp, fins, lootProps, phase: seed };
  syncCorpseVisuals({ mesh: root, loot: corpse.loot });
  return root;
}

function syncCorpseVisuals(corpse) {
  if (!corpse || !corpse.mesh || !corpse.mesh.userData) return;
  const A = corpseAssets();
  const lp = corpse.mesh.userData.lootProps;
  const loot = corpse.loot || {};
  const tanks = loot.tanks || [];
  for (let i = 0; i < lp.tanks.length; i++) {
    const slot = lp.tanks[i];
    if (i < tanks.length) {
      slot.group.visible = true;
      slot.band.material = A.mBand[GASES[tanks[i].gas]?.custom ? 'mix' : tanks[i].gas] || A.mBand.air;
    } else {
      slot.group.visible = false;
    }
  }
  if (lp.dpv) lp.dpv.visible = !!loot.dpv;
  if (lp.reel) lp.reel.visible = (loot.reel || 0) >= 5;
  if (lp.bat) lp.bat.visible = (loot.bat || 0) > 0;
  if (lp.glow) lp.glow.visible = (loot.glow || 0) > 0;
}
