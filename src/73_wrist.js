// 所有潜水员共用左腕仪表；只有完全拟真隐藏屏幕仪表和文字提示。
function hasWrist() { return !game.observer; }
function wristMode() { return hasWrist() && DIFF().id === 'real'; }

function drawWristFace(g, { computer: d, pressure: p, tanks }, blink, warp = false) {
  const white = '#edfff6', blue = '#72eaff', dim = '#a2c4c9', gold = '#ffc46a';
  const red = blink ? '#ff5443' : '#ff9577', mint = '#66f5bd';
  const text = (s, x, y, size, color = white, align = 'left', width = 620, bold = 600) => {
    g.font = bold + ' ' + size + 'px ' + HUDF.num + ',' + HUDF.cjk;
    g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y, width);
  };
  const bar = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const line = '#285058', mid = 'center', right = 'right';
  const deco = d.ceil > .05 || d.plan.firstStop > 0;
  const l = p.loop;
  const poColor = d.po2 < .16 || d.po2 > 1.6 ? red : d.po2 > 1.4 ? gold : mint;
  const gasColor = p.bar < 50 ? red : p.bar <= p.turn ? gold : mint;
  const mins = m => m==null?'—':m >= 99 ? '99+' : Math.max(0, Math.floor(m)) + '′';
  g.textBaseline = 'alphabetic';
  bar(0, 0, 624, 384, '#020c11');
  bar(0, 0, 624, 44, '#0e3039');
  // 顶栏固定五列，长混合气名称和三位心率不会挤占时刻。
  const mix = l ? 'CCR  DIL '+d.gas.mix.replace(/^TX /,'') : (tanks?.[0]?.loop?'OC ':'')+d.gas.mix;
  text(mix, 14, 31, 24, d.gasBad ? red : d.gas.color, 'left', 148);
  text(d.lift == null ? 'DIVE' : 'BCD ' + (d.lift >= 0 ? '+' : '') + d.lift.toFixed(1) + ' L', 242, 31, 22, dim, mid, 144);
  text('♥ ' + Math.round(d.heart), 400, 31, 24, d.heart >= 125 ? red : '#ff9692', right, 78);
  text(d.temp.toFixed(1) + '°C', 486, 31, 22, white, right, 78);
  text('时刻', 498, 30, 19, dim, 'left', 38);
  text(clockHHMM(d.clockMinutes), 610, 31, 25, blue, right, 70);
  const y = l ? 122 : 150, sub = l ? 151 : 184;
  for (const x of [218,421]) bar(x, 54, 2, sub - 49, line);
  text('深度  m', 112, l ? 69 : 76, 23, blue, mid);
  text(l ? '回路 PO₂  bar' : '瓶压  bar', 320, l ? 69 : 76, 23, l ? poColor : gasColor, mid);
  text('已潜时长', 522, l ? 69 : 76, 23, blue, mid);
  text(d.depth.toFixed(1), 112, y, l ? 64 : 80, white, mid, 188);
  if (d.narc > .95 && blink) {
    g.globalAlpha = Math.min(.32, (d.narc - .95) * .42);
    text((d.depth + .9).toFixed(1), 117, y - 2, l ? 64 : 80, '#dcabff', mid, 188);
    g.globalAlpha = 1;
  }
  if (l) {
    text(d.po2.toFixed(2), 320, y, 64, poColor, mid);
    text('目标 SP ' + d.gas.target.toFixed(2), 320, sub, 23, blue, mid);
  } else {
    text(Math.round(Math.max(0, p.bar)), 320, y, 80, gasColor, mid, 183);
    text(p.name + '  约 ' + mins(p.remainMin), 320, sub, 23, dim, mid, 188);
  }
  text(Math.floor(d.diveTime / 60) + ':' + String(Math.floor(d.diveTime % 60)).padStart(2, '0'), 522, l ? y : 145, 62, white, mid, 178);
  text('最深 ' + d.maxDepth.toFixed(1) + ' m', 112, sub, 23, dim, mid, 196);
  text((d.ascRate < 0 ? '↓ ' : '↑ ') + Math.abs(d.ascRate).toFixed(1) + ' m/min', 522, sub, 23, d.ascRate > 12 || (d.depth > 100 && d.ascRate < -14) ? red : dim, mid, 182);
  if (l) {
    // 三路模拟探头独立显示。第三路的偏差来自游戏故障状态。
    CCR.cells(l,d.po2).forEach((v,i)=>{
      const x=8+i*204, fault=CCR.cellFault(l,i);
      bar(x,161,200,54,fault?'#47301a':'#0d282e');
      text('C'+(i+1),x+12,196,25,fault?gold:dim);
      text(v.toFixed(2),x+112,204,44,fault?gold:poColor===mint?white:poColor,mid,118);
      if (fault) text('!',x+188,202,37,gold,right);
    });
  } else {
    const px = v => 14 + 596 * clamp(v / p.startBar, 0, 1);
    bar(14, 202, 596, 10, '#16323b');
    bar(14, 202, px(p.bar) - 14, 10, gasColor);
    bar(px(50) - 2, 199, 4, 16, '#ff6454');
    bar(px(p.turn) - 2, 197, 4, 20, gold);
  }
  if (deco) {
    text('停留', 14, 260, 25, gold);
    text((d.plan.firstStop || Math.ceil(d.ceil / 3) * 3) + 'm  ' + (d.plan.pending||(d.plan.invalid&&!d.plan.short)?'—':Math.max(1, Math.ceil(d.plan.firstTime)) + '′'), 80, 264, 43, gold, 'left', 186);
    text('天花板 ' + d.ceil.toFixed(1) + 'm', 284, 260, 25, d.violation > .4 ? red : white, 'left', 169);
    text(d.plan.short?d.plan.short+'不够':d.plan.invalid?'预测不可用':d.plan.pending?'计算中':'出水 ' + (d.plan.truncated ? '≥' : '') + Math.ceil(d.plan.tts) + '′', 609, 260, 25, gold, right, 148);
  } else {
    text(d.ndl==null?(d.ndlPending?'计算中':'不可用'):'免减压', 14, 260, 26, blue);
    text(casualDive()?'∞':mins(d.ndl), 109, 264, 45, d.ndl < 5 ? gold : white, 'left', 120);
    text(l?'稀释气 '+d.gas.range:'返程 ' + Math.round(p.turn) + ' bar', 245, 260, 25, l?(d.gasBad?red:dim):gold, 'left', 180);
    const motor=game.diver?.dpvHeld ? game.diver : null;
    const status=motor?.dpvSnag>.4 && !motor.dpvFault?'贴绳减速':motor?.driveStatus;
    text(motor ? 'DPV '+status : 'GF ' + Math.round(GF_LO * 100) + '/' + Math.round(GF_HI * 100), 610, 260, 24,
      motor?.dpvFault?red:motor && (motor.dpvSnag>.4 || motor.dpvStrikes || motor.dpvBat<=25)?gold:dim,right,175);
  }
  bar(14, 278, 596, 2, line);
  const ff = d.ffStatus && wristMode(), rho = densityAt(d.gas,d.depth);
  const densityColor = rho>6.2?red:rho>5.2?gold:dim;
  bar(0, 332, 624, 52, '#0c242d');
  if (l) {
    const pressure=(x,label,value,external,color)=>{
      const width=209;
      const c=value<15?red:value<50?gold:color;
      text((external?'外接':'')+label,x,311,22,c,'left',88);
      text(Math.round(value)+' bar',x+width,312,29,c,right,114);
      bar(x,320,width,5,line);
      bar(x,320,width*clamp(value/(external?STAGE_BAR:CCR.pressure),0,1),5,c);
    };
    pressure(14,'氧气',p.bar,l.offO2,mint);
    pressure(249,'稀释',CCR.diluentBar(l),l.offDil,blue);
    text('CNS '+Math.round(d.cns)+'%',610,315,26,d.cns>70?red:white,right,137);
    text(p.alarm || (l.flushLeft?'冲洗 · 补氧中':p.bailout?'OC '+Math.floor(p.bailoutL)+' L'+(p.bailoutShared?' 共用':''):'无合适应急瓶'),14,368,24,p.alarm?red:l.flushLeft||!p.bailout?gold:mint,'left',187);
    text('吸收罐 '+CCR.scrubText(l),316,368,23,l.scrub<=27?red:l.scrub<=54?gold:white,mid,205);
    text(ff?d.ffStatus:densityLabel(d.gas,d.depth),610,368,24,ff?(warp?mint:gold):densityColor,right,178);
    return;
  }
  text('PO₂ ' + d.po2.toFixed(2), 14, 315, 27, poColor===mint?white:poColor);
  text('CNS ' + Math.round(d.cns) + '%', 173, 315, 27, d.cns > 70 ? red : white, 'left', 144);
  if (ff) text(d.ffStatus, 404, 314, 20, warp ? mint : gold, mid, 158);
  else text(densityLabel(d.gas,d.depth),393,315,20,densityColor,mid,136);
  text(d.gas.range,610,315,24,d.gasBad?red:dim,right,145);
  if (tanks?.length > 1) {
    const w = 610 / tanks.length;
    tanks.forEach((t, i) => {
      const x = 7 + w * i, active = t.name === p.name;
      if (active) bar(x + 5, 333, w - 10, 4, d.gas.color);
      text(t.short + ' ' + Math.round(Math.max(0, t.bar)), x + w / 2, 368, 26,
        t.bar < 50 ? red : active ? mint : dim, mid, w - 8);
    });
  } else {
    text(p.name, 14, 368, 26, mint, 'left', 161);
    text(deco ? '返程 ' + Math.round(p.turn) + ' bar' : '升速', 310, 368, 23, dim, mid, 193);
    for (let i = 0; i < 6; i++) bar(433 + 30 * i, 350, 24, 16, d.ascRate > 2 + 2 * i ? (i > 4 ? red : i > 2 ? gold : mint) : '#31505b');
  }
}

// 表镜划痕图：R 是深浅，GB 存「深浅 ×（cos2θ, sin2θ）」。这样抗锯齿边缘和缩小后的贴图都能正确混合走向。
function wristScratches() {
  const c = document.createElement('canvas'), w = c.width = 1024, h = c.height = 630;
  const g = c.getContext('2d', { alpha: false });
  let seed = 4907;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const ink = (angle, k, spread = 1) => {
    const v = f => Math.round(128 + 127 * spread * f(2 * angle));
    return `rgba(255,${v(Math.cos)},${v(Math.sin)},${k.toFixed(3)})`;
  };
  g.fillStyle = 'rgb(0,128,128)'; g.fillRect(0, 0, w, h);
  // 每道划痕是一条微弯的细线，深浅断续，两头渐隐。画布 y 轴朝下，走向按贴图坐标（y 轴朝上）记录。
  const hairline = (x, y, angle, length, width, depth, bend) => {
    const X = x + Math.cos(angle) * length, Y = y - Math.sin(angle) * length;
    const line = g.createLinearGradient(x, y, X, Y), stops = Math.max(3, Math.round(length / 30));
    for (let i = 0; i <= stops; i++) line.addColorStop(i / stops, ink(angle, i % stops ? depth * (.35 + .65 * rnd()) : 0));
    g.strokeStyle = line; g.lineWidth = width;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo((x + X) / 2 + Math.sin(angle) * length * bend, (y + Y) / 2 + Math.cos(angle) * length * bend, X, Y);
    g.stroke();
  };
  // 袖口和岩壁多半蹭在边角，中间的读数区留得更干净。
  for (let i = 0; i < 120; i++) {
    const x = rnd() * w, y = rnd() * h;
    const edge = Math.max(Math.abs(x / w - .5), Math.abs(y / h - .5)) * 2;
    if (rnd() > .22 + .78 * edge * edge) continue;
    const angle = rnd() < .7 ? .42 + (rnd() - .5) * .8 : rnd() * Math.PI;
    hairline(x, y, angle, 16 + 96 * rnd() * rnd(), .8 + .6 * rnd(), .25 + .45 * rnd(), (rnd() - .5) * .12);
  }
  for (const [x, y, angle, length, width, depth, bend] of [
    [70, 470, .55, 330, 1.5, .85, -.03], [610, 150, .30, 290, 1.3, .75, .025],
    [742, 592, .74, 240, 1.6, .9, -.02], [236, 118, -.35, 180, 1.2, .65, .04], [828, 330, 1.18, 150, 1.2, .65, .02]
  ]) hairline(x, y, angle, length, width, depth, bend);
  for (let i = 0; i < 26; i++) {
    const side = rnd() < .5, near = Math.pow(rnd(), 2) * .16, far = rnd() < .5;
    const u = side ? (far ? 1 - near : near) : rnd(), v = side ? rnd() : (far ? 1 - near : near);
    g.fillStyle = ink(0, .35 + .5 * rnd(), 0);
    g.beginPath(); g.arc(u * w, v * h, .8 + 1.1 * rnd(), 0, 7); g.fill();
  }
  const map = new THREE.CanvasTexture(c);
  map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return map;
}
// 屏幕自发光，划痕只在顺着反光方向时才亮：转腕时亮痕会绕着反光点滑动，正对着读数时几乎看不见。
function wristGlass(map) {
  const mat = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uScratch: { value: wristScratches() }, uLCol: U.uLCol, uDayCol: U.uDayCol, uCamDay: U.uCamDay });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEye, vKey;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          mat3 face = mat3(normalize(modelViewMatrix[0].xyz), normalize(modelViewMatrix[1].xyz), normalize(modelViewMatrix[2].xyz));
          vEye = -mvPosition.xyz * face;
          vKey = (vec3(.05, .13, .05) - mvPosition.xyz) * face;
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vEye, vKey;
        uniform sampler2D uScratch; uniform vec3 uLCol, uDayCol; uniform float uCamDay;`)
      .replace('#include <map_fragment>', `
        vec3 mark = texture2D(uScratch, vMapUv).rgb;
        vec2 axis = (mark.gb * 255. - 128.) / 127.;
        diffuseColor.rgb *= texture2D(map, vMapUv + mark.r * vec2(.0014, -.0018)).rgb * (1. - .34 * mark.r);
        vec2 tilt = normalize(normalize(vEye) + normalize(vKey)).xy;
        // 反光方向在划痕走向上的分量：为零时整条划痕最亮。
        float across = max(0., .5 * (dot(tilt, tilt) * mark.r + axis.x * (tilt.x * tilt.x - tilt.y * tilt.y) + 2. * axis.y * tilt.x * tilt.y) / max(mark.r, .01));
        float glint = exp(-across * 45.) * exp(-dot(tilt, tilt) * 3.);
        vec3 lit = min(uLCol * .0068 + uDayCol * uCamDay * .28, vec3(.45)) + vec3(.004, .005, .006);
        diffuseColor.rgb += mark.r * lit * (.16 + .85 * glint);`);
  };
  return mat;
}

function buildWristDisplay(arm) {
  const T = THREE, V = T.Vector3, mats = DiverHands.wristMaterials();
  const face = document.createElement('canvas');
  face.width = 936; face.height = 576;
  const ctx = face.getContext('2d', { alpha: false });
  ctx.scale(1.5, 1.5);
  const map = new T.CanvasTexture(face);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const body = new T.Group(), forearm = arm.forearm;
  const dir = forearm.tanAtDist(.105).negate();
  // 表壳贴在前臂上侧，握持时左右肘保持对称。
  const z = new V(-.50, .87, .06).projectOnPlane(dir).normalize();
  const y = new V().crossVectors(z, dir).normalize();
  const basis = new T.Matrix4().makeBasis(dir, y, z);
  body.quaternion.setFromRotationMatrix(basis);
  body.position.copy(forearm.pointAtDist(.105));
  forearm.group.add(body);
  const add = (geo, mat, x, y, z, parent = body) => {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z); m.layers.set(1); parent.add(m);
    return m;
  };
  const box = (w, h, d, m, x, y, z) => add(new T.BoxGeometry(w, h, d), m, x, y, z);
  function addStraps(watch, arm) {
    // 表壳的 +X 指向腕口，两条表带分别贴合所在位置的袖径。
    for (const x of [-.039, .039]) {
      const r = arm ? arm.sleeveRadiusAt((.105 - x) / arm.totalLen) + .003 : .044;
      add(new T.CylinderGeometry(r, r, .018, 36), mats.cuffStrap, x, 0, 0, watch).rotation.z = Math.PI / 2;
      for (const edge of [-.008, .008]) add(new T.TorusGeometry(r, .0015, 6, 36), mats.bungee, x + edge, 0, 0, watch).rotation.y = Math.PI / 2;
    }
  }
  // 铣角外壳、内沿、侧键和四颗内六角固定螺钉
  const shell = (w, h, depth, z, mat) => {
    const shape = new T.Shape(), x = w / 2, y = h / 2, r = .006;
    shape.moveTo(-x + r, -y);
    for (const [u, v] of [[x-r,-y],[x,-y+r],[x,y-r],[x-r,y],[-x+r,y],[-x,y-r],[-x,-y+r]]) shape.lineTo(u,v);
    shape.closePath();
    add(new T.ExtrudeGeometry(shape, {depth, bevelThickness:.0014, bevelSize:.0014, bevelSegments:2}), mat, 0, 0, z);
  };
  shell(.139, .092, .018, .034, mats.compBody);
  shell(.133, .087, .003, .052, mats.bungee);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      add(new T.CylinderGeometry(.0024, .0024, .001, 12), mats.steel, s*.063, t*.038, .0565).rotation.x = Math.PI/2;
      add(new T.CircleGeometry(.0013, 6), mats.bungee, s*.063, t*.038, .0572);
      box(.005, .019, .010, s === 1 && t === 1 ? mats.amberTab : mats.compBezel, s*.071, t*.020, .044);
    }
    box(.048, .0012, .001, mats.seamLine, 0, s*.040, .056);
  }
  const screen = add(new T.PlaneGeometry(.117, .072), wristGlass(map), 0, 0, .0568);
  body.layers.set(1);
  // 划水袖筒与徒手左手前臂上的表与抬腕共用网格、材质和实时屏幕。
  const swimWatch=body.clone();
  addStraps(swimWatch);
  swimWatch.position.set(0,0,.105);
  swimWatch.rotation.set(-Math.PI/2,0,Math.PI/2);
  SwimStroke.watchMount.add(swimWatch);
  let handWatch=null;
  const hArm=handLight.userData.forearm;
  if (hArm) {
    const hDir=hArm.tanAtDist(.105).negate();
    const hZ=new V(-.42,.90,.06).projectOnPlane(hDir).normalize();
    const hY=new V().crossVectors(hZ,hDir).normalize();
    handWatch=body.clone();
    addStraps(handWatch, hArm);
    handWatch.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(hDir,hY,hZ));
    handWatch.position.copy(hArm.pointAtDist(.105));
    handWatch.traverse(o=>{ o.layers.set(1); });
    hArm.group.add(handWatch);
  }
  addStraps(body, forearm);
  body.updateMatrix(); screen.updateMatrix();
  const anchor = body.matrix.clone().multiply(screen.matrix);
  const pivot = forearm.pointAtDist(0);
  // 窄视野下手臂末端仍可能入镜，延长肘部袖筒。
  const end = forearm.pointAtDist(forearm.totalLen), tangent = forearm.tanAtDist(forearm.totalLen);
  const sleeve = new T.Mesh(new T.CylinderGeometry(.073, .062, .32, 32, 1, true), mats.sleeve);
  sleeve.position.copy(end).addScaledVector(tangent, .14);
  sleeve.quaternion.setFromUnitVectors(new V(0,1,0), tangent);
  sleeve.layers.set(1);
  forearm.group.add(sleeve);
  // 看表时手背朝向镜头，旋转中心固定在袖口。
  const wrist = pivot.clone().applyMatrix4(arm.gripFrame.matrix.clone().invert());
  let free;
  if (arm.goodman) {
    // 古德曼左手：+X 拇指侧、+Y 手背、-Z 指尖；表壳：+X 向手腕、+Y 小指侧、+Z 表背法线。
    const align = new T.Quaternion().setFromRotationMatrix(
      new T.Matrix4().makeBasis(new V(0, -1, 0), new V(0, 0, 1), new V(-1, 0, 0))
    );
    free = body.quaternion.clone().multiply(align)
      .multiply(new T.Quaternion().setFromEuler(new T.Euler(-.66, -.12, .08)));   // 手腕向前压，灯头斜照右前方
  } else {
    free = body.quaternion.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(.72, -.12, -.03)))
      .multiply(new T.Quaternion().setFromAxisAngle(new V(1, 0, -1).normalize(), Math.PI));
    free.slerp(arm.gripFrame.quaternion, .50);
  }
  return {body, handWatch, sleeve, ctx, map, anchor, inverse:anchor.clone().invert(), pivot, wrist, free};
}

// 左手和袖筒只用一份模型。用表面中心做姿态基准，松开后精确回到推进器握把。
const Wrist = (() => {
  const arm = dpvRig.userData.hands.find(h => h.side < 0);
  const right = dpvRig.userData.hands.find(h => h.side > 0);
  const root = new THREE.Group();
  root.matrixAutoUpdate = false;
  root.visible = false; camera.add(root);
  const pose = new THREE.Matrix4();
  const pos = new THREE.Vector3(), scale = new THREE.Vector3(), rot = new THREE.Quaternion();
  const dockPos = new THREE.Vector3(), dockScale = new THREE.Vector3(), dockRot = new THREE.Quaternion();
  const angles = new THREE.Euler(0, 0, 0, 'ZXY');
  const lampPos = new THREE.Vector3(), lampDir = new THREE.Vector3();
  let display, progress = 0, screenTimer = 0;
  // 第一次玩完全拟真：真正抬过一次腕之前，一直提示怎么看表；抬起过就记住，以后不再提示。
  const HINT_KEY = 'wuguang_wrist_hint_v1';
  let hintLearned = false, hintOn = false;
  try { hintLearned = localStorage.getItem(HINT_KEY) === '1'; } catch { /* 存储不可用时本页照常提示 */ }
  function syncHint() {
    if (!hintLearned && progress >= .9) {
      hintLearned = true;
      try { localStorage.setItem(HINT_KEY, '1'); } catch { /* 本页记住即可 */ }
    }
    const on = !hintLearned && wristMode() && game.state === 'diving' && !cine && !game.paused && !game.keys.Wrist
      && !game.packOpen && !game.mapOpen && !game.corpseOpen && !game.stagePickerOpen;
    if (on === hintOn) return;
    hintOn = on;
    const el = $('wristHint');
    if (on) el.innerHTML = '<small>完全拟真没有屏幕仪表</small>' + (IS_TOUCH
      ? '按住<b>「看表」</b>抬腕看潜水电脑，松开放下'
      : '按住 <kbd>鼠标左键</kbd> 抬腕看潜水电脑，松开放下');
    el.classList.toggle('hidden', !on);
  }
  // 左手灯与手套跟随抬腕。
  function setRaisedRig(on) {
    if (root.visible === on) return;
    root.visible = display.sleeve.visible = on;
    if (on) root.add(arm.forearmGroup, arm.handGroup);
    else {
      dpvRig.add(arm.forearmGroup);
      arm.gripFrame.add(arm.handGroup);
      arm.handGroup.position.set(0,0,0);
      arm.handGroup.quaternion.identity();
    }
  }
  function equip(on) {
    if (on && !display) {
      display = buildWristDisplay(arm);
      display.sleeve.visible = false;
      drawWristFace(display.ctx, readDiveInstruments(game.diver), false);
    }
    if (display) {
      display.body.visible = on;
      if (display.handWatch) display.handWatch.visible = on;
    }
    arm.compass.group.visible = handLight.userData.computerMount.visible = right.computerMount.visible = !on;
  }
  function reset() {
    progress = screenTimer = 0;
    game.keys.Wrist = false;
    document.body.classList.remove('reading-wrist');
    post.mComp.uniforms.uWatch.value.z = 0;
    setRaisedRig(false);
    equip(hasWrist());
  }
  function update(dt) {
    const active = hasWrist() && (game.state === 'diving' || game.state === 'dying' || !!cine);
    if (active !== !!display?.body.visible) equip(active);
    const held = active && game.state === 'diving' && game.keys.Wrist;
    progress = active ? clamp(progress + (held ? 1 : -1) * dt / .36, 0, 1) : 0;
    syncHint();
    setRaisedRig(progress > 0);
    // 过场中也用实时读数。手臂完全在视野外时跳过纹理上传。
    if (active && (dpvRig.visible || handLight.visible || root.visible || SwimStroke.watchMount.parent.visible)) {
      screenTimer -= dt;
      if (screenTimer <= 0) {
        const readings = readDiveInstruments(game.diver);
        readings.computer.ffStatus ??= game.diver.ffStatus;
        drawWristFace(display.ctx, readings, (game.t * 2 | 0) % 2 === 0, game.timeWarp);
        display.map.needsUpdate = true;
        screenTimer = .1;
      }
    } else screenTimer = 0;
    const t = smooth(0, 1, progress);
    document.body.classList.toggle('reading-wrist', t > .38);
    const mask = post.mComp.uniforms.uWatch.value;
    if (!root.visible) { mask.z = 0; return; }

    const aspect = camera.aspect, f = Math.tan(camera.fov * Math.PI / 360);
    // 使用推进器时从左手持灯位置转腕。
    const dock = smooth(.5, .94, getDpvBlend());
    const grip = dock * (1 - t);
    const reach = lerp(t, 1, dock);
    const distance = lerp(.33, .17, reach);
    const w = lerp(Math.min(.286, aspect * .25), Math.min(IS_TOUCH ? .75 : .64, aspect * .70), reach);
    const sway = Math.sin(game.t * 2.5) * .001 + hpnsTremor(game.t, 8.3) * (game.state === 'diving' ? game.diver.tremor || 0 : 0) * .0022;
    pos.set(lerp(-.60, IS_TOUCH ? -.20 : -.14, reach) * aspect, lerp(-1.62, IS_TOUCH ? -.06 : -.02, reach) + sway, 0).multiplyScalar(distance * f);
    pos.z = -distance;
    rot.setFromEuler(angles.set(lerp(-.36, -.05, reach), lerp(.48, .135, reach), lerp(.24, .012, reach)));
    scale.setScalar(2 * distance * f * w / .117);
    arm.handGroup.quaternion.copy(display.free).slerp(arm.gripFrame.quaternion, grip);
    arm.handGroup.position.copy(display.wrist).applyQuaternion(arm.handGroup.quaternion).negate().add(display.pivot);
    if (grip > 0) {
      dpvRig.updateMatrix();
      pose.multiplyMatrices(dpvRig.matrix, display.anchor).decompose(dockPos, dockRot, dockScale);
      pos.lerp(dockPos, grip); rot.slerp(dockRot, grip); scale.lerp(dockScale, grip);
      const arc = dock * Math.sin(Math.PI * t) * gearScale();
      pos.x -= .12 * arc;
      pos.z += .035 * arc;
    }
    root.matrix.compose(pos, rot, scale).multiply(display.inverse);
    root.matrixWorldNeedsUpdate = true;
    const radius = .084 * scale.x / (-pos.z * f * 2);
    mask.set(.5 - pos.x / (2 * pos.z * f * aspect), .5 - pos.y / (2 * pos.z * f), radius);
    if (!dpvRig.visible || progress > .1) { arm.setTriggerPull(0); arm.setSwitchPulse(0); }
  }
  // 主灯就在左手背上。抬腕时光束从灯头位置射出并跟着手转开，放下手再照回前方。
  // 返回光束交给手的程度：0 完全跟随视线，1 完全跟随灯头。
  function lampTurn() { return root.visible ? smooth(0, .62, progress) : 0; }
  function lampPose() {
    const lens = dpvRig.userData.headLens;
    lens.getWorldPosition(lampPos); lens.getWorldDirection(lampDir);
    return {pos: lampPos, dir: lampDir};
  }
  return {update, reset, syncHint, lampTurn, lampPose, get raised() { return progress >= .9; },
    get progress() { return progress; }, get visible() { return root.visible; }};
})();
