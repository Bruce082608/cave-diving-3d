// =====================================================================
//  水下推进器（DPV）高精度 3D 模型、双手握持与手臂绑定、自带手电及实时仪表动画
// =====================================================================
const dpvRig = new THREE.Group();

{
  const makeCanvasTex = (w, h, draw, repeatX = 1, repeatY = 1) => {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    draw(cv.getContext('2d'), w, h);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    tex.needsUpdate = true;
    return tex;
  };

  // 1. 碳纤维斜纹编织纹理（主耐压电池筒）
  const carbonMap = makeCanvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#14191e';
    g.fillRect(0, 0, w, h);
    const step = 16;
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const phase = ((x / step) + (y / step)) & 1;
        const grd = g.createLinearGradient(x, y, x + step, y + step);
        if (phase === 0) {
          grd.addColorStop(0, '#101419'); grd.addColorStop(0.5, '#2b333b'); grd.addColorStop(1, '#12171c');
        } else {
          grd.addColorStop(0, '#1a2026'); grd.addColorStop(0.5, '#0c1014'); grd.addColorStop(1, '#222a32');
        }
        g.fillStyle = grd;
        g.fillRect(x, y, step - 1, step - 1);
      }
    }
  }, 5, 3);
  const carbonBump = makeCanvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);
    const step = 16;
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const phase = ((x / step) + (y / step)) & 1;
        g.fillStyle = phase === 0 ? '#bcbcbc' : '#585858';
        g.fillRect(x + 1, y + 1, step - 2, step - 2);
      }
    }
  }, 5, 3);

  // 2. 菱形滚花橡胶握把纹理
  const knurlMap = makeCanvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#15181c';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#252a30';
    g.lineWidth = 3;
    for (let i = -h; i < w + h; i += 16) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
      g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke();
    }
  }, 4, 3);
  const knurlBump = makeCanvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#505050';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#dcdcdc';
    g.lineWidth = 4;
    for (let i = -h; i < w + h; i += 16) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
      g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke();
    }
  }, 4, 3);

  // 3. 机身涂装与警示标贴纹理（侧面与顶部可读）
  const stencilTex = makeCanvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#1a2026';
    g.fillRect(0, 0, w, h);
    // 前后警示条纹（高可视工程黄）
    g.fillStyle = '#d39318';
    g.fillRect(0, 8, w, 10);
    g.fillRect(0, h - 18, w, 10);
    g.fillStyle = '#14171a';
    for (let x = -32; x < w + 32; x += 28) {
      g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 12, 8); g.lineTo(x + 4, 18); g.lineTo(x - 8, 18); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(x, h - 18); g.lineTo(x + 12, h - 18); g.lineTo(x + 4, h - 8); g.lineTo(x - 8, h - 8); g.closePath(); g.fill();
    }
    // 左右侧面及顶部技术参数字样（u ≈ 0/1 为顶部，0.25 与 0.75 为左右两侧）
    g.fillStyle = '#b9c6cc';
    g.font = 'bold 18px Consolas, monospace';
    g.textAlign = 'center';
    g.fillText('DPV-X4 // CAVE PRO', w * 0.25, 58);
    g.fillText('DPV-X4 // CAVE PRO', w * 0.75, 58);
    g.fillText('DPV-X4', 0, 58);
    g.fillText('DPV-X4', w, 58);
    g.fillStyle = '#e0a426';
    g.font = 'bold 12px Consolas, monospace';
    g.fillText('150M RATED · UNIVERSAL CELL', w * 0.25, 82);
    g.fillText('150M RATED · UNIVERSAL CELL', w * 0.75, 82);
    g.fillText('CELL BAY · 150M', 0, 82);
    g.fillText('CELL BAY · 150M', w, 82);
  }, 1, 1);

  // 4. 仪表控制面板纹理
  const faceplateTex = makeCanvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#0d1317';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#3e5964';
    g.lineWidth = 3;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.strokeStyle = '#253942';
    g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(14, 64); g.lineTo(w - 14, 64); g.stroke();
    g.fillStyle = '#8db8c4';
    g.font = 'bold 15px Consolas, monospace';
    g.fillText('DPV-X4', 18, 28);
    g.fillStyle = '#5e8894';
    g.font = 'bold 12px Consolas, monospace';
    g.fillText('BAT', 18, 52);
    g.fillText('LED', 22, 92);
    g.fillText('DRV', 110, 92);
    g.fillText('SPD', 194, 92);
  }, 1, 1);

  // 材质工场（全部挂载 CD_HAND 补丁，自动适配水体吸收与近处防过曝）
  const pm = (opts) => {
    const m = patchMaterial(new THREE.MeshStandardMaterial(opts), { caustic: false, hand: true });
    ALL_PATCHED.push(m);
    return m;
  };
  const mCarbon = pm({ color: 0x3b444d, map: carbonMap, bumpMap: carbonBump, bumpScale: 0.0025, roughness: 0.36, metalness: 0.25 });
  const mStencil = pm({ color: 0x5c646c, map: stencilTex, roughness: 0.45, metalness: 0.2 });
  dpvRig.userData.carbon = carbonMap;
  dpvRig.userData.stencil = stencilTex;
  const mAnodDark = pm({ color: 0x1e252c, roughness: 0.34, metalness: 0.72 });
  const mAnodGun = pm({ color: 0x333c44, roughness: 0.30, metalness: 0.78 });
  const mSteel = pm({ color: 0x7e8a92, roughness: 0.24, metalness: 0.90 });
  const mBrass = pm({ color: 0x9c7b38, roughness: 0.32, metalness: 0.85 });
  const mYellow = pm({ color: 0xc28518, roughness: 0.40, metalness: 0.15 });
  const mOrange = pm({ color: 0xc84b1c, roughness: 0.36, metalness: 0.45 });
  const mPropBlade = pm({ color: 0x262f38, roughness: 0.30, metalness: 0.45 });
  const mRubber = pm({ color: 0x16191c, map: knurlMap, bumpMap: knurlBump, bumpScale: 0.003, roughness: 0.78, metalness: 0.04 });
  const mBumper = pm({ color: 0x131619, roughness: 0.84, metalness: 0.02 });
  const mFace = pm({ color: 0x809098, map: faceplateTex, roughness: 0.42, metalness: 0.25 });
  const mReflector = pm({ color: 0xb6c4cc, roughness: 0.14, metalness: 0.96 });
  const mSeal = pm({ color: 0x0b0c0e, roughness: 0.48, metalness: 0.08 });

  const addM = (parent, geo, mat, fn) => {
    const m = new THREE.Mesh(geo, mat);
    if (fn) fn(m);
    parent.add(m);
    return m;
  };

  // ==================== 1. 主推进机身与电池耐压舱 ====================
  const hullGroup = new THREE.Group();
  dpvRig.add(hullGroup);

  // 1a. 碳纤维主电池筒 (z = -0.12 .. -0.37)
  addM(hullGroup, new THREE.CylinderGeometry(0.080, 0.080, 0.25, 36, 1), mCarbon, m => {
    m.rotation.x = -Math.PI / 2;
    m.position.z = -0.245;
  });
  // 技术标贴环带 (z = -0.175 .. -0.305)
  addM(hullGroup, new THREE.CylinderGeometry(0.0806, 0.0806, 0.13, 36, 1, true), mStencil, m => {
    m.rotation.x = -Math.PI / 2;
    m.position.z = -0.24;
  });

  // 1b. 前后 CNC 卡箍环 + 黑色 O 形密封槽 + 左右快拆电池卡扣
  for (const zc of [-0.125, -0.365]) {
    addM(hullGroup, new THREE.CylinderGeometry(0.085, 0.085, 0.022, 32), mAnodGun, m => {
      m.rotation.x = Math.PI / 2; m.position.z = zc;
    });
    addM(hullGroup, new THREE.TorusGeometry(0.085, 0.0025, 8, 32), mSeal, m => {
      m.position.z = zc + (zc > -0.25 ? 0.011 : -0.011);
    });
  }
  for (const side of [-1, 1]) {
    // 电池舱快拆搭扣：直观体现“通用可换电池”结构
    const latch = new THREE.Group();
    latch.position.set(side * 0.086, 0.005, -0.345);
    addM(latch, new THREE.BoxGeometry(0.011, 0.024, 0.048), mSteel);
    addM(latch, new THREE.BoxGeometry(0.014, 0.018, 0.018), mOrange, m => { m.position.set(side * 0.002, 0, -0.022); });
    addM(latch, new THREE.CylinderGeometry(0.003, 0.003, 0.026, 8), mAnodDark, m => { m.position.set(side * 0.002, 0, 0.014); });
    hullGroup.add(latch);
  }

  // 1c. 流体抛物线型导流鼻锥 (z = -0.37 .. -0.53)
  {
    const pts = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const r = Math.max(0.0005, 0.082 * Math.sqrt(Math.max(0, 1 - t * t * 0.96)));
      pts.push(new THREE.Vector2(r, -t * 0.16));
    }
    pts.reverse();
    const noseGeo = new THREE.LatheGeometry(pts, 36);
    noseGeo.rotateX(Math.PI / 2);
    addM(hullGroup, noseGeo, mAnodDark, m => { m.position.z = -0.37; });
    // 防撞橡胶护圈与前拖曳环
    addM(hullGroup, new THREE.TorusGeometry(0.068, 0.007, 10, 28), mBumper, m => { m.position.z = -0.455; });
    addM(hullGroup, new THREE.TorusGeometry(0.015, 0.004, 8, 16), mSteel, m => { m.position.set(0, -0.015, -0.532); m.rotation.y = Math.PI / 2; });
  }

  // 1d. 尾段电机散热舱与 8 颗内六角法兰螺栓 (z = -0.025 .. -0.12)
  {
    const mPts = [
      new THREE.Vector2(0.0001, 0.005),
      new THREE.Vector2(0.040, 0.002),
      new THREE.Vector2(0.052, -0.025),
      new THREE.Vector2(0.064, -0.048),
      new THREE.Vector2(0.072, -0.082),
      new THREE.Vector2(0.082, -0.095),
    ].reverse();
    const mPodGeo = new THREE.LatheGeometry(mPts, 28);
    mPodGeo.rotateX(Math.PI / 2);
    addM(hullGroup, mPodGeo, mAnodGun, m => { m.position.z = -0.028; });
    for (let i = 0; i < 4; i++) {
      const r = 0.056 + i * 0.0055;
      addM(hullGroup, new THREE.TorusGeometry(r, 0.003, 6, 28), mAnodDark, m => { m.position.z = -0.055 - i * 0.014; });
    }
    const boltGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.007, 6);
    boltGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addM(hullGroup, boltGeo, mSteel, m => {
        m.position.set(Math.cos(a) * 0.076, Math.sin(a) * 0.076, -0.114);
      });
    }
  }

  // 1e. 左右侧稳定翼与底部不锈钢防撞滑橇
  {
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(0.16, 0.015);
    finShape.lineTo(0.14, 0.042);
    finShape.lineTo(0.02, 0.036);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.0018, bevelSize: 0.0018, bevelSegments: 2 });
    for (const side of [-1, 1]) {
      addM(hullGroup, finGeo, mAnodDark, m => {
        m.position.set(side * 0.078, -0.012, -0.35);
        m.rotation.y = Math.PI / 2;
        if (side < 0) m.scale.z = -1;
      });
    }
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.055, -0.061, -0.12),
        new THREE.Vector3(side * 0.055, -0.088, -0.133),
        new THREE.Vector3(side * 0.064, -0.098, -0.24),
        new THREE.Vector3(side * 0.052, -0.085, -0.37),
        new THREE.Vector3(side * 0.052, -0.055, -0.376),
      ]);
      addM(hullGroup, new THREE.TubeGeometry(curve, 16, 0.0055, 8, false), mSteel);
    }
  }

  // ==================== 2. 流体导管导流罩（Kort Nozzle）+ 定子叶片 + 防护网 ====================
  {
    // 真实机翼剖面导管环 (z = -0.115 .. +0.022)
    const sPts = [
      new THREE.Vector2(0.105, -0.112),
      new THREE.Vector2(0.097, -0.075),
      new THREE.Vector2(0.096, -0.025),
      new THREE.Vector2(0.099, 0.018),
      new THREE.Vector2(0.107, 0.022),
      new THREE.Vector2(0.114, 0.006),
      new THREE.Vector2(0.115, -0.055),
      new THREE.Vector2(0.112, -0.102),
      new THREE.Vector2(0.105, -0.112),
    ].reverse();
    const shroudGeo = new THREE.LatheGeometry(sPts, 36);
    shroudGeo.rotateX(Math.PI / 2);
    addM(hullGroup, shroudGeo, mAnodDark);

    // 导流罩外部醒目黄色警戒环与后缘倒角环
    addM(hullGroup, new THREE.CylinderGeometry(0.116, 0.116, 0.020, 36, 1, true), mYellow, m => {
      m.rotation.x = Math.PI / 2; m.position.z = -0.045;
    });
    addM(hullGroup, new THREE.TorusGeometry(0.103, 0.0045, 8, 36), mAnodGun, m => { m.position.z = 0.020; });

    // 5 片静止抗扭矩定子导叶（连接电机舱与导流罩内壁）
    const vaneGeo = new THREE.BoxGeometry(0.005, 0.056, 0.036);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const g = new THREE.Group();
      g.rotation.z = a;
      addM(g, vaneGeo, mAnodGun, m => { m.position.set(0, 0.070, -0.078); m.rotation.y = 0.25; });
      hullGroup.add(g);
    }

    // 尾部不锈钢同心防卷入护圈 + 3 根径向支架（通透不遮挡内部旋转桨叶）
    addM(hullGroup, new THREE.TorusGeometry(0.060, 0.0028, 6, 28), mSteel, m => { m.position.z = 0.017; });
    addM(hullGroup, new THREE.TorusGeometry(0.084, 0.0028, 6, 32), mSteel, m => { m.position.z = 0.017; });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      const g = new THREE.Group();
      g.rotation.z = a;
      addM(g, new THREE.CylinderGeometry(0.0024, 0.0024, 0.074, 6), mSteel, m => { m.position.set(0, 0.064, 0.017); });
      hullGroup.add(g);
    }
  }

  // ==================== 3. 4 叶高螺距复合螺旋桨（可转动） ====================
  const propHub = new THREE.Group();
  propHub.position.z = -0.026;
  dpvRig.add(propHub);
  {
    const hubPts = [
      new THREE.Vector2(0.036, -0.012),
      new THREE.Vector2(0.035, 0.008),
      new THREE.Vector2(0.024, 0.026),
      new THREE.Vector2(0.008, 0.036),
      new THREE.Vector2(0.0001, 0.038),
    ];
    const hubGeo = new THREE.LatheGeometry(hubPts, 24);
    hubGeo.rotateX(Math.PI / 2);
    addM(propHub, hubGeo, mSteel);
    addM(propHub, new THREE.CylinderGeometry(0.007, 0.007, 0.010, 6), mAnodDark, m => { m.rotation.x = Math.PI / 2; m.position.z = 0.038; });

    const bShape = new THREE.Shape();
    bShape.moveTo(-0.008, 0.028);
    bShape.quadraticCurveTo(-0.022, 0.062, -0.012, 0.090);
    bShape.quadraticCurveTo(0.002, 0.095, 0.014, 0.086);
    bShape.quadraticCurveTo(0.019, 0.056, 0.009, 0.028);
    bShape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(bShape, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0012, bevelSegments: 2 });
    bladeGeo.translate(0, 0, -0.002);
    const tipGeo = new THREE.BoxGeometry(0.018, 0.010, 0.0068);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i / 4) * Math.PI * 2;
      const blade = new THREE.Group();
      blade.rotation.y = 0.56;   // ~32° 螺距角
      addM(blade, bladeGeo, mPropBlade);
      addM(blade, tipGeo, mYellow, m => { m.position.set(0.001, 0.086, 0); });
      arm.add(blade);
      propHub.add(arm);
    }
  }
  dpvRig.userData.propHub = propHub;

  // ==================== 4. 一体化前置战术 LED 主灯模组（按 F 开关） ====================
  const headlightGroup = new THREE.Group();
  headlightGroup.position.set(0, 0.118, -0.34);
  dpvRig.add(headlightGroup);
  {
    // 双臂鞍形 CNC 抱箍支架 + 4 颗固定螺丝
    addM(headlightGroup, new THREE.BoxGeometry(0.058, 0.026, 0.082), mAnodGun, m => { m.position.set(0, -0.026, 0.01); });
    addM(headlightGroup, new THREE.CylinderGeometry(0.085, 0.085, 0.048, 24, 1, false, -0.55, 1.1), mAnodDark, m => {
      m.rotation.x = Math.PI / 2; m.position.set(0, -0.118, 0.01);
    });
    const screwGeo = new THREE.CylinderGeometry(0.0032, 0.0032, 0.008, 6);
    for (const sx of [-0.022, 0.022]) for (const sz of [-0.020, 0.040]) {
      addM(headlightGroup, screwGeo, mSteel, m => { m.position.set(sx, -0.012, sz); });
    }

    // 阶梯式铝镁合金散热灯身 + 6 道 CNC 散热鳍片
    const lampPts = [
      new THREE.Vector2(0.0001, 0.075),
      new THREE.Vector2(0.022, 0.073),
      new THREE.Vector2(0.026, 0.048),
      new THREE.Vector2(0.030, 0.010),
      new THREE.Vector2(0.036, -0.040),
      new THREE.Vector2(0.038, -0.088),
      new THREE.Vector2(0.030, -0.088),
      new THREE.Vector2(0.028, -0.068),
    ].reverse();
    const lampGeo = new THREE.LatheGeometry(lampPts, 28);
    lampGeo.rotateX(Math.PI / 2);
    addM(headlightGroup, lampGeo, mAnodDark);
    for (let i = 0; i < 6; i++) {
      addM(headlightGroup, new THREE.TorusGeometry(0.033 + (i > 2 ? 0.003 : 0), 0.0022, 6, 28), mAnodGun, m => {
        m.position.z = 0.032 - i * 0.014;
      });
    }

    // 前置齿形不锈钢攻击头圈（带微弱后向漏光槽，玩家从后方能直观看到开灯发光）
    addM(headlightGroup, new THREE.TorusGeometry(0.037, 0.0035, 8, 28), mSteel, m => { m.position.z = -0.088; });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addM(headlightGroup, new THREE.BoxGeometry(0.009, 0.006, 0.010), mSteel, m => {
        m.position.set(Math.cos(a) * 0.036, Math.sin(a) * 0.036, -0.094);
        m.rotation.z = a;
      });
    }
    const headSpillMat = new THREE.MeshBasicMaterial({ color: 0x0b1214 });
    const headSpill = addM(headlightGroup, new THREE.TorusGeometry(0.0365, 0.0024, 6, 24), headSpillMat, m => { m.position.z = -0.068; });
    dpvRig.userData.headSpill = headSpill;

    // 抛物线反射杯 + 三核 LED 珠 + 前透镜
    addM(headlightGroup, new THREE.CylinderGeometry(0.029, 0.014, 0.022, 24, 1, true), mReflector, m => {
      m.rotation.x = Math.PI / 2; m.position.z = -0.075;
    });
    const headLensMat = new THREE.MeshBasicMaterial({ color: 0x10181d });
    const headLens = addM(headlightGroup, new THREE.CircleGeometry(0.031, 24), headLensMat, m => {
      m.position.z = -0.087; m.rotation.y = Math.PI;
    });
    dpvRig.userData.headLens = headLens;

    // 尾部防水接头与铠装电源线（接入主耐压舱航插）
    addM(headlightGroup, new THREE.CylinderGeometry(0.008, 0.009, 0.022, 12), mBrass, m => {
      m.rotation.x = Math.PI / 2; m.position.set(0, -0.004, 0.078);
    });
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.108, -0.255),
      new THREE.Vector3(0.014, 0.104, -0.222),
      new THREE.Vector3(0.026, 0.090, -0.195),
      new THREE.Vector3(0.024, 0.076, -0.175),
    ]);
    addM(hullGroup, new THREE.TubeGeometry(cableCurve, 14, 0.0048, 8, false), mSeal);
    addM(hullGroup, new THREE.CylinderGeometry(0.008, 0.009, 0.016, 10), mBrass, m => {
      m.position.set(0.024, 0.074, -0.175); m.rotation.z = -0.3;
    });
  }
  dpvRig.userData.headlightLocalPos = new THREE.Vector3(0, 0.118, -0.44);

  // ==================== 5. 倾斜式遥测仪表与控制仓（面向玩家视角） ====================
  const podGroup = new THREE.Group();
  podGroup.position.set(0, 0.123, -0.025);
  podGroup.rotation.x = 0.48;   // 朝玩家眼部仰角倾斜
  dpvRig.add(podGroup);
  {
    addM(hullGroup, new THREE.BoxGeometry(0.054, 0.022, 0.028), mAnodDark, m => { m.position.set(0, 0.110, -0.030); });
    addM(podGroup, new THREE.BoxGeometry(0.082, 0.044, 0.020), mAnodGun);
    addM(podGroup, new THREE.PlaneGeometry(0.074, 0.036), mFace, m => { m.position.z = 0.0106; });
    const msGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 0.004, 6);
    msGeo.rotateX(Math.PI / 2);
    for (const sx of [-0.035, 0.035]) for (const sy of [-0.016, 0.016]) {
      addM(podGroup, msGeo, mSteel, m => { m.position.set(sx, sy, 0.010); });
    }

    // 5 格实时通用电池 LED 条
    const batLeds = [];
    for (let i = 0; i < 5; i++) {
      const led = addM(podGroup, new THREE.BoxGeometry(0.0072, 0.0045, 0.0025), new THREE.MeshBasicMaterial({ color: 0x22ff99 }), m => {
        m.position.set(-0.006 + i * 0.0096, 0.003, 0.0112);
      });
      batLeds.push(led);
    }
    dpvRig.userData.batLeds = batLeds;

    // 动力状态 LED（待机浅青 / Shift推进亮青绿 / 没电红）
    dpvRig.userData.modeLed = addM(podGroup, new THREE.CylinderGeometry(0.0032, 0.0032, 0.0025, 12), new THREE.MeshBasicMaterial({ color: 0x35e6ff }), m => {
      m.rotation.x = Math.PI / 2; m.position.set(0.005, -0.011, 0.0112);
    });
    // 自带手电指示 LED（F 开关同步）
    dpvRig.userData.lightLed = addM(podGroup, new THREE.CylinderGeometry(0.0032, 0.0032, 0.0025, 12), new THREE.MeshBasicMaterial({ color: 0xffeed0 }), m => {
      m.rotation.x = Math.PI / 2; m.position.set(-0.022, -0.011, 0.0112);
    });

    // 右侧机械旋钮档位开关（按住 Shift 推进时旋向驱动档）
    const speedDial = new THREE.Group();
    speedDial.position.set(0.028, -0.009, 0.012);
    addM(speedDial, new THREE.CylinderGeometry(0.007, 0.0075, 0.007, 14), mAnodDark, m => { m.rotation.x = Math.PI / 2; });
    addM(speedDial, new THREE.BoxGeometry(0.0024, 0.009, 0.003), mOrange, m => { m.position.set(0, 0.0025, 0.0035); });
    podGroup.add(speedDial);
    dpvRig.userData.speedDial = speedDial;

    // 左侧战术手电微动开关（按 F 时明显下压回弹）
    const lightSwitch = addM(podGroup, new THREE.CylinderGeometry(0.0055, 0.0065, 0.007, 12), mOrange, m => {
      m.rotation.x = Math.PI / 2; m.position.set(-0.032, -0.009, 0.012);
    });
    dpvRig.userData.lightSwitch = lightSwitch;
    dpvRig.userData.lightSwitchBaseZ = 0.012;
  }

  // ==================== 6. 双手对称握把支架、人体工学握把与扳机 ====================
  const triggers = [], hands = [];
  for (const side of [-1, 1]) {
    // 导流罩侧耳连接座
    addM(hullGroup, new THREE.BoxGeometry(0.020, 0.026, 0.034), mAnodGun, m => {
      m.position.set(side * 0.112, -0.014, -0.045);
    });
    // 弯曲 CNC 铝合金握把臂
    const yokeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.114, -0.014, -0.045),
      new THREE.Vector3(side * 0.146, -0.016, -0.018),
      new THREE.Vector3(side * 0.164, -0.014, 0.028),
    ]);
    addM(hullGroup, new THREE.TubeGeometry(yokeCurve, 14, 0.011, 10, false), mAnodGun);

    // 握把局部坐标系：自然八字微倾握持角
    const gripFrame = new THREE.Group();
    gripFrame.position.set(side * 0.164, -0.014, 0.036);
    gripFrame.rotation.set(0.24, side * -0.18, side * 0.14);
    dpvRig.add(gripFrame);

    // 握把套筒 + 滚花防滑橡胶 + 上下端盖与配重块
    addM(gripFrame, new THREE.CylinderGeometry(0.0175, 0.0185, 0.112, 20), mRubber);
    addM(gripFrame, new THREE.CylinderGeometry(0.021, 0.021, 0.012, 18), mAnodDark, m => { m.position.y = 0.056; });
    addM(gripFrame, new THREE.CylinderGeometry(0.020, 0.018, 0.014, 18), mAnodGun, m => { m.position.y = -0.058; });
    addM(gripFrame, new THREE.CylinderGeometry(0.012, 0.012, 0.008, 12), mSteel, m => { m.position.y = 0.064; });

    // 高可视阳极氧化红橙色推进扳机（位于握把前侧，食指扣动）
    const trigPivot = new THREE.Group();
    trigPivot.position.set(0, 0.038, -0.018);
    addM(trigPivot, new THREE.BoxGeometry(0.010, 0.038, 0.014), mOrange, m => { m.position.set(0, -0.016, -0.006); m.rotation.x = -0.18; });
    gripFrame.add(trigPivot);
    triggers.push(trigPivot);

    // ==================== 7. 高精度左右潜水手套、干衣前臂与腕部仪表 ====================
    const handRig = DiverHands.buildDpvHandRig({ side, gripFrame, dpvRig });
    hands.push(handRig);
    if (side === 1) {
      dpvRig.userData.wristScreen = handRig.wristScreen;
      dpvRig.userData.diveComp = handRig.diveComp;
    } else {
      dpvRig.userData.leftCompass = handRig.compass;
    }
  }
  dpvRig.userData.leftTrigger = triggers[0];
  dpvRig.userData.rightTrigger = triggers[1];
  dpvRig.userData.hands = hands;

  // 默认挂载位置与状态初始化（紧凑比例与偏下前移位置，留出开阔洞穴前方视野）
  dpvRig.scale.setScalar(0.88);
  dpvRig.userData.base = new THREE.Vector3(0, -0.212, -0.55);
  dpvRig.position.copy(dpvRig.userData.base);
  dpvRig.visible = false;
  dpvRig.traverse(o => { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; o.layers.set(1); });
  camera.add(dpvRig);
}

// ==================== 动画与状态同步 ====================
let dpvBlend = 0, dpvPropVel = 0, dpvSway = 0, dpvTrigVis = 0, dpvSwitchPulse = 0, dpvBubAcc = 0, dpvTuck = 0;
const _dq = new THREE.Quaternion(), _dm = new THREE.Matrix4(), _dv = new THREE.Vector3(), _dz = new THREE.Vector3();
const _axX = new THREE.Vector3(1, 0, 0), _axY = new THREE.Vector3(0, 1, 0), _axZ = new THREE.Vector3(0, 0, 1);
const _dBank = new THREE.Quaternion(), _dPit = new THREE.Quaternion(), _dYaw = new THREE.Quaternion();
const _dpvLocalHead = new THREE.Vector3(), _dpvBubPos = new THREE.Vector3(), _dpvBack = new THREE.Vector3();

function dpvTriggerSwitchAnim() {
  dpvSwitchPulse = 1;
}

function resetDpvPose() {
  dpvBlend = dpvTrigVis = dpvTuck = dpvSwitchPulse = 0;
}

function getDpvBlend() {
  return dpvBlend;
}

function getDpvHeadlightWorldPos(out) {
  dpvRig.updateWorldMatrix(true, false);
  return out.copy(dpvRig.userData.headlightLocalPos).applyMatrix4(dpvRig.matrixWorld);
}

// 根据垂直视角调整装备在相机空间中的占比，竖屏时额外给双手留出横向空间。
function gearScale() {
  return Math.tan(camera.fov * Math.PI / 360) / Math.tan(75 * Math.PI / 360);
}

function updateDpvRig(dt, d, lightDir, wantDpv, cine, bubblesSys, beamPower) {
  dpvBlend = clamp(dpvBlend + (wantDpv ? 1 : -1) * dt * 3.4, 0, 1);
  dpvSwitchPulse = Math.max(0, dpvSwitchPulse - dt * 5.5);

  const visibleBase = game.state === 'diving' || game.state === 'dying' || !!cine;
  dpvRig.visible = visibleBase && dpvBlend >= .5;
  handLight.visible = visibleBase && dpvBlend < .5;

  if (!dpvRig.visible) return;

  // 平滑出场 / 收起插值
  // 前半段收回手电，后半段抬起推进器，避免同时露出两只右手。
  const smoothB = smooth(.5, 1, dpvBlend);
  const stowDrop = (1 - smoothB) * .43;
  const climbDrop = cine ? (cine.drop || 0) : 0;

  // 推进状态：按住 Shift 且有电时高速转动，常规游动时水流被动微转
  const propelling = (d.dpvThrust || 0) > 0.1 && d.dpvBat > 0;
  const targetProp = propelling ? 38 : (d.kicking && d.dpvHeld ? 5.5 : 0);
  dpvPropVel = damp(dpvPropVel, targetProp, propelling ? 9 : 3.2, dt);
  dpvRig.userData.propHub.rotation.z -= dpvPropVel * dt;

  // 扳机、食指与旋钮动画
  dpvTrigVis = damp(dpvTrigVis, propelling ? 1 : 0, 14, dt);
  dpvRig.userData.leftTrigger.rotation.x = -0.34 * dpvTrigVis;
  dpvRig.userData.rightTrigger.rotation.x = -0.34 * dpvTrigVis;
  for (const hand of dpvRig.userData.hands) {
    hand.setTriggerPull(dpvTrigVis);
    if (hand.side < 0) hand.setSwitchPulse(dpvSwitchPulse);
  }
  dpvRig.userData.speedDial.rotation.z = lerp(0.55, -0.75, dpvTrigVis);
  dpvRig.userData.lightSwitch.position.z = dpvRig.userData.lightSwitchBaseZ - dpvSwitchPulse * 0.0045;

  // 朝向追随光束方向（带水中阻力迟滞与转向倾角）
  _dq.copy(camera.quaternion).invert();
  _dv.copy(lightDir).applyQuaternion(_dq);
  _dm.lookAt(_dz.set(0, 0, 0), _dv, _axY);
  dpvRig.quaternion.setFromRotationMatrix(_dm);
  const yawDiff = clamp(Math.atan2(Math.sin(d.yaw - d.vy), Math.cos(d.yaw - d.vy)), -0.35, 0.35);
  dpvRig.quaternion.multiply(_dBank.setFromAxisAngle(_axZ, yawDiff * 0.35));
  dpvRig.quaternion.multiply(_dYaw.setFromAxisAngle(_axY, -yawDiff * 0.15));
  dpvRig.quaternion.multiply(_dPit.setFromAxisAngle(_axX, -0.04 * dpvTrigVis - stowDrop * 0.9));

  // 贴近水底或前方岩壁时，推进器轻微向胸前收紧并微抬，避免物理上插入泥沙/岩壁
  let wantTuck = 0;
  if (typeof WF !== 'undefined' && WF.field && game.state === 'diving') {
    camera.updateMatrixWorld(false);
    _dpvLocalHead.set(0, -0.34, -0.92).applyMatrix4(camera.matrixWorld);
    const fNose = WF.field(_dpvLocalHead.x, _dpvLocalHead.y, _dpvLocalHead.z);
    _dpvLocalHead.set(0, -0.44, -0.58).applyMatrix4(camera.matrixWorld);
    const fBot = WF.field(_dpvLocalHead.x, _dpvLocalHead.y, _dpvLocalHead.z);
    wantTuck = clamp(1 - Math.min(fNose, fBot) / 0.42, 0, 1);
  }
  dpvTuck = damp(dpvTuck, wantTuck, 8, dt);

  // 游动晃动、Shift 推力前拉与高频马达微震
  const kick = d.kicking ? (d.boosting ? 0.9 : 0.45) : 0.1;
  dpvSway += dt * (propelling ? 18 : 4.2);
  const vib = propelling ? Math.sin(game.t * 68) * 0.0011 : 0;
  const vibY = propelling ? Math.cos(game.t * 53) * 0.0009 : 0;
  const b = dpvRig.userData.base;
  const view = gearScale();
  dpvRig.scale.setScalar(.88 * view * Math.min(1, camera.aspect / .80));
  dpvRig.position.set(
    b.x + Math.sin(dpvSway * 0.5) * 0.003 * kick + vib,
    b.y * view + Math.sin(dpvSway) * 0.0045 * kick + vibY - stowDrop * view - climbDrop * 0.22 + dpvTuck * 0.065,
    b.z - 0.025 * dpvTrigVis + stowDrop * 0.25 + dpvTuck * 0.12
  );

  // 自带手电发光体 & 漏光环 & 腕表背光
  const lensK = beamPower > 0 ? 1.25 * beamPower : 0.04;
  dpvRig.userData.headLens.material.color.setRGB(lensK * 0.95, lensK, lensK);
  if (beamPower > 0) dpvRig.userData.headSpill.material.color.setRGB(0.28, 0.34, 0.38).multiplyScalar(beamPower);
  else dpvRig.userData.headSpill.material.color.setRGB(0.015, 0.02, 0.025);
  if (!hasWrist()) {
    dpvRig.userData.diveComp.update({
      depth: d.depth,
      diveTime: d.diveTime,
      bar: d.bar,
      ndl: d.ndl,
      ceil: d.ceil,
      bat: d.dpvBat,
      po2: d.po2,
    });
  }
  if (dpvRig.userData.leftCompass.group.visible) {
    dpvRig.userData.leftCompass.setHeading(d.yaw);
  }

  // 仪表盘 5 格电量 LED + 模式 LED + 手电 LED
  const pct = clamp(d.dpvBat || 0, 0, 100);
  const blink = (game.t * 4 | 0) % 2 === 0;
  const leds = dpvRig.userData.batLeds;
  for (let i = 0; i < 5; i++) {
    const lit = pct > i * 20 + 2;
    const mat = leds[i].material;
    if (!lit || (pct < 12 && i === 0 && !blink)) {
      mat.color.setRGB(0.02, 0.03, 0.035);
    } else if (pct > 55) {
      mat.color.setRGB(0.18, 0.92, 0.58);
    } else if (pct > 25) {
      mat.color.setRGB(0.98, 0.68, 0.16);
    } else {
      mat.color.setRGB(1.0, 0.22, 0.18);
    }
  }
  const mMat = dpvRig.userData.modeLed.material;
  if (pct <= 0) mMat.color.setRGB(blink ? 0.95 : 0.15, 0.08, 0.08);
  else if (propelling) mMat.color.setRGB(0.25, 1.0, 0.72);
  else mMat.color.setRGB(0.14, 0.52, 0.65);

  const lMat = dpvRig.userData.lightLed.material;
  if (beamPower > 0) lMat.color.setRGB(0.95, 0.96, 0.85).multiplyScalar(beamPower);
  else lMat.color.setRGB(0.02, 0.03, 0.035);

  // 推进器高速旋转时从导流罩后方逸出少量微气泡（克制频率避免遮挡视线）
  if (propelling && bubblesSys && game.state === 'diving' && !game.paused && d.pos.y < -0.25) {
    dpvBubAcc += dt * 16;
    if (dpvBubAcc >= 1) {
      const n = Math.min(3, Math.floor(dpvBubAcc));
      dpvBubAcc -= n;
      dpvRig.updateWorldMatrix(true, false);
      _dpvLocalHead.set((Math.random() - 0.5) * 0.09, (Math.random() - 0.5) * 0.09, 0.03);
      _dpvBubPos.copy(_dpvLocalHead).applyMatrix4(dpvRig.matrixWorld);
      _dpvBack.set(0, 0, 1).transformDirection(dpvRig.matrixWorld);
      bubblesSys.spawn(_dpvBubPos.addScaledVector(_dpvBack, 0.06), n, 0.04);
    }
  } else {
    dpvBubAcc = 0;
  }
}
