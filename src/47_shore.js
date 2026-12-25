// =====================================================================
//  岸上：天空、天坑井口四周的树林与垂下的藤根、水边的木平台（起点）、
//  入水梯、沿井壁上去的木台阶、几件装备
// =====================================================================

// 天空穹顶：只在相机露出水面时显示
function buildSky() {
  const mat = waterShader({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 w = modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying vec3 vD; void main(){ gl_FragColor = vec4(cdSky(normalize(vD), true), 1.0); }',
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(140, 32, 16), mat);
  m.frustumCulled = false; m.renderOrder = 10; m.visible = false; // 井壁和树冠先写深度，天空只填空隙
  return m;
}

// 给几何体整体上色（顶点色），方便合并成一个网格
function tintGeo(g, r, gg, b) {
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

// 沿水平方向从井中心往外找井壁
function wallDist(cx, cz, dx, dz, y, r0) {
  for (let r = r0; r < r0 + 45; r += 0.2) if (WF.field(cx + dx * r, y, cz + dz * r) < 0.06) return r;
  return r0 + 45;
}
function groundAt(x, z) { return marchY(x, 15.5, z, -1, 15); }

function buildShore(world, group) {
  const rnd = mulberry32(world.seed + 4242);
  const pm = (o, caustic=true, tri=false) => { const m = patchMaterial(new THREE.MeshStandardMaterial(o), {caustic,tri,silt:0,shore:true}); ALL_PATCHED.push(m); return m; };
  const barkMat = pm({vertexColors:true,roughness:.95});
  // 树皮：竖向的裂纹，背阴一侧长着苔
  const patchBark = barkMat.onBeforeCompile;
  barkMat.onBeforeCompile = shader => {
    patchBark(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float u = dot(vCdW.xz, vec2(.83, .56)), crack = cdVN(vec2(u * 21., vCdW.y * 2.6)) * .6 + cdVN(vec2(u * 47., vCdW.y * 7.)) * .4, damp = smoothstep(.45, .8, cdVN(vCdW.xz * 1.7 + vCdW.y * .6) + .25 * vCdN.z);
        diffuseColor.rgb *= .48 + .95 * crack; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .110, .030) * (.4 + crack), damp * .7); }`);
  };
  const woodMat = pm({vertexColors:true,map:dockTimber('rail'),roughness:.92});
  solarDocks.length = 0;
  const lampMat = pm({color:0xffcb76,emissive:0xffa338,emissiveIntensity:3.4},false);
  const patchLamp = lampMat.onBeforeCompile;
  lampMat.onBeforeCompile = shader => {
    patchLamp(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance *= uSolar.w;');
  };
  const deckMat = pm({ vertexColors:true, map:dockTimber(), roughness:.84 },false);
  const tableMat = pm({ vertexColors:true, map:dockTimber('table'), roughness:.78 },false);
  const foliageMat = shoreFoliageMaterial(pm);
  const mossMat = pm({vertexColors:true,roughness:1},true,true);
  const metalMat = pm({ color: 0xa9afb5, roughness: 0.32, metalness: 0.35 });
  const gearMat = pm({ vertexColors: true, roughness: 0.55, metalness: 0.15 }, false);
  const flagTex = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 86;
    const g = c.getContext('2d'); g.fillStyle = '#c8211b'; g.fillRect(0, 0, 128, 86);
    g.strokeStyle = '#f4f1ea'; g.lineWidth = 18; g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 86); g.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const flagMat = pm({ map: flagTex, roughness: 0.8, side: THREE.DoubleSide }, false);
  // 旗杆一侧固定，布面随风起伏，复用现有时间 uniform。
  const patchFlag = flagMat.onBeforeCompile;
  flagMat.onBeforeCompile = shader => {
    patchFlag(shader);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float loose = 1.0 - uv.x;
        transformed.z += loose * (0.057*sin(uv.x*9.0+uTime*3.1)+0.022*sin(uv.x*17.0+uv.y*3.0+uTime*4.6));
        transformed.y -= loose * (0.066+0.024*cos(uTime*2.3+uv.x*5.0));`);
  };
  // 所有入口共用一张笔记本待机屏，操作时切换到可交互的大屏视图。
  const lcd = document.createElement('canvas'); lcd.width = 512; lcd.height = 288;
  const g = lcd.getContext('2d');
  g.fillStyle = '#06212b'; g.fillRect(0, 0, 512, 288);
  g.strokeStyle = '#164756'; g.lineWidth = 1;
  for (let x = 0; x < 512; x += 24) g.strokeRect(x, 0, 24, 288);
  for (let y = 0; y < 288; y += 24) g.strokeRect(0, y, 512, 24);
  g.strokeStyle = '#61dfdb'; g.lineWidth = 5; g.beginPath(); g.moveTo(32, 156);
  for (const [x,y] of [[92,156],[160,227],[224,206],[286,238],[360,182],[397,182],[432,156],[480,156]]) g.lineTo(x,y);
  g.stroke(); g.fillStyle = '#bafaff'; g.font = 'bold 34px sans-serif'; g.fillText('潜水规划   /   潜水日志', 32, 112);
  g.fillStyle = '#71ded1'; g.font = 'bold 22px monospace'; g.fillText('DIVE   //   FIELD STATION', 32, 54);
  const display = new THREE.CanvasTexture(lcd); display.colorSpace = THREE.SRGBColorSpace;
  const displayMat = new THREE.MeshBasicMaterial({map:display});
  const shores = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (const c of world.cenotes) {
    const wood = [], metal = [], gear = [], boards = [], tabletop = [], lamps = [];
    // ---------- 选址：与主隧道方向相反的一侧井壁 ----------
    const node = world.nodes[c.id];
    const e = node.adj[0];
    let toT = 0;
    if (e) { const o = world.nodes[e.other(node.id)]; toT = Math.atan2(o.z - c.z, o.x - c.x); }
    const phi = toT + Math.PI;
    const u = new THREE.Vector3(Math.cos(phi), 0, Math.sin(phi));          // 指向井壁（向外）
    const v = new THREE.Vector3(-u.z, 0, u.x);                              // 沿井壁的切向（u × 上）
    // 按后沿整排立柱和步行高度的净空选址，而不是只测中心一点。
    let Rw=Infinity;
    for(const z of [-1.7,-.85,0,.85,1.7]) for(const y of [.48,1.03,1.64,2.18]) {
      const dist=wallDist(c.x+v.x*z,c.z+v.z*z,u.x,u.z,y,c.R*.35);
      Rw=Math.min(Rw,dist);
    }
    const DC = new THREE.Vector3(c.x + u.x * (Rw - 1.58), 0, c.z + u.z * (Rw - 1.58));
    const TOP = 0.55;
    const basis = new THREE.Matrix4().makeBasis(u, up, v);
    const L = (lu, y, lv) => new THREE.Vector3(DC.x + u.x * lu + v.x * lv, y, DC.z + u.z * lu + v.z * lv);
    const box = (arr, w, h, d, p, col, b = basis) => {
      const g = tintGeo(new THREE.BoxGeometry(w, h, d), col[0], col[1], col[2]);
      if(arr===wood) {
        const {position,uv}=g.attributes, alongX=w>=h && w>=d, alongY=h>w && h>=d;
        for(let i=0;i<position.count;i++) {
          const x=position.getX(i), y=position.getY(i), z=position.getZ(i);
          uv.setXY(i,.5+(alongX?z+y:alongY?x+z:x+y)*2,(alongX?x:alongY?y:z)*.62);
        }
      }
      g.applyMatrix4(b.clone().setPosition(p)); arr.push(g);
    };
    const cyl = (arr, r0, r1, a, b, col, seg = 10) => {
      const dir = b.clone().sub(a), len = dir.length();
      const g = tintGeo(new THREE.CylinderGeometry(r1, r0, len, seg), col[0], col[1], col[2]);
      const q = new THREE.Quaternion().setFromUnitVectors(up, dir.normalize());
      g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))); arr.push(g);
    };
    const woodCol = () => { const k = 0.78 + rnd() * 0.35; return [0.40 * k, 0.32 * k, 0.24 * k]; };
    // ---------- 木平台 ----------
    // 负 u 方向伸向水面，正 v 一侧留出台阶入口。
    const front = DOCK_FRONT, pcU = -1.65, gearU = -3.36, jumpV = DOCK_JUMP;
    // 小屏上的毫米级板缝会闪烁，改用一整块承载同一张带缝木纹的甲板。
    const count=MOBILE_RENDER ? 1 : DOCK_BOARDS, pitch=DOCK_BOARDS*DOCK_PITCH/count;
    for (let i=0; i<count; i++) {
      dockBoard(boards,basis,L(front+(i+.5)*pitch,TOP-.023,0),pitch-.005,.046,3.4,i,count);
    }
    for (const lv of [-1.5, 0, 1.5]) box(wood, 6.5, .15, .09, L(-2, TOP - .12, lv), [.28,.22,.16]);
    buildDockSupports({L,basis,TOP,box,cyl,wood,gear});
    for (const lv of [-1.58,1.58]) {
      const end = lv < 0 ? 1.15 : -1;
      for (const h of [.48,.92]) box(wood, end + 5.21, .065, .075, L((end - 5.15)/2, TOP + h, lv), woodCol());
    }
    const ink = [.035,.052,.06], brass = [.95,.52,.06], silver = [.42,.5,.51];
    // 工作台、金属包边、两只带束带气瓶和防水箱。
    for (const x of [-4,-2.5,-1]) for (const z of [-1.41,-.86]) box(gear, .065,.88,.065,L(x,TOP+.44,z), ink);
    dockBoard(tabletop,basis,L(-2.5,TOP+.85,-1.13),3.25,.085,.8,null);
    box(gear, 3.26,.055,.025,L(-2.5,TOP+.85,-.72), ink);
    for (const x of [gearU-.38,gearU-.12]) {
      cyl(gear,.11,.11,L(x,TOP+.89,-1.21),L(x,TOP+1.46,-1.21), x < gearU-.2 ? brass : silver,16);
      cyl(gear,.11,.048,L(x,TOP+1.46,-1.21),L(x,TOP+1.53,-1.21),silver,16);
      cyl(gear,.035,.035,L(x,TOP+1.53,-1.21),L(x,TOP+1.61,-1.21),ink);
      for (const h of [.92,1.33]) cyl(gear,.113,.113,L(x,TOP+h,-1.21),L(x,TOP+h+.055,-1.21),ink,16);
    }
    box(gear,.69,.26,.48,L(-2.87,TOP+1.025,-1.12),ink);
    box(gear,.7,.06,.5,L(-2.87,TOP+1.17,-1.12),[.13,.21,.19]);
    for (const x of [-3.09,-2.65]) box(gear,.058,.11,.025,L(x,TOP+1.12,-.865),brass);
    // 笔记本朝向走道（+v），屏幕与键盘使用同一组基向量。
    box(gear,.62,.032,.395,L(pcU,TOP+.91,-1.095),silver);
    box(gear,.62,.375,.028,L(pcU,TOP+1.11,-1.29),ink);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(.586,.33),displayMat);
    screen.position.copy(L(pcU,TOP+1.115,-1.274)); screen.quaternion.setFromRotationMatrix(basis);
    for (let i=-6;i<=6;i++) for (let j=0;j<4;j++) box(gear,.037,.008,.034,L(pcU+i*.043,TOP+.93,-1.23+j*.044),ink);
    box(gear,.17,.004,.095,L(pcU,TOP+.929,-.982),[.22,.27,.29]);
    dressDiveStation({L,basis,box,cyl,gear,metal,TOP,pcU,gearU,ink,silver,brass});
    // ---------- 入水梯（不锈钢） ----------
    const LV = .98, LU = front - .06;
    for (const s of [-0.22, 0.22]) {
      const at=(x,y)=>L(LU+x,TOP+y,LV+s);
      const bend=new THREE.CatmullRomCurve3([at(0,.46),at(0,.6),at(.055,.718),at(.205,.763),at(.365,.718),at(.42,.6),at(.42,.46)]);
      metal.push(tintGeo(new THREE.TubeGeometry(bend,18,.024,10,false),1,1,1));
      cyl(metal,.024,.024,L(LU,-1.9,LV+s),at(0,.46),[1,1,1]);
      cyl(metal,.024,.024,at(.42,0),at(.42,.46),[1,1,1]);
      cyl(gear,.071,.063,at(.42,0),at(.42,.026),ink,14);
      cyl(metal,.048,.034,at(.42,.026),at(.42,.066),silver,14);
    }
    for (let y=TOP-.3; y>-1.8; y-=.3) {
      box(metal,.102,.032,.45,L(LU,y,LV),silver);
      for(const x of [-.032,0,.032]) box(gear,.018,.006,.39,L(LU+x,y+.018,LV),ink);
    }
    // ---------- 潜水旗 ----------
    cyl(metal,.022,.016,L(-5.15,TOP+1.23,1.58),L(-5.15,TOP+2.23,1.58),silver,10);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(.74,.48,24,6),flagMat);
    flag.position.copy(L(-5.15,TOP+1.94,1.95)); flag.quaternion.setFromRotationMatrix(basis); flag.rotateY(Math.PI/2);
    const {sign,stairTop,lights}=buildBoardwalk({c,phi,Rw,L,basis,TOP,up,wood,gear,lamps,box,cyl,woodCol,ink,brass,pm});
    // 阶梯长短由地形决定，用无效灯位补足固定长度的 uniform 数组。
    solarDocks.push(lights.concat(emptyDockLights).slice(0, DOCK_LIGHT_COUNT));
    const mk = (arr, mat) => { if (!arr.length) return null; const m = new THREE.Mesh(mergeGeos(arr), mat); m.castShadow = false; m.receiveShadow = true; return m; };
    const shoreGroup = new THREE.Group();
    for (const m of [mk(wood,woodMat),mk(metal,metalMat),mk(gear,gearMat),mk(boards,deckMat),mk(tabletop,tableMat),mk(lamps,lampMat),sign,flag,screen]) if (m) shoreGroup.add(m);
    dressCenoteBanks(shoreGroup,c,phi,world.seed,foliageMat,mossMat,barkMat,stairTop);
    group.add(shoreGroup);

    // 过场用的关键位置
    const yaw = Math.atan2(u.x, u.z);                     // 面向水（-u 方向）
    shores[c.id] = {
      cen: c, group: shoreGroup, center: new THREE.Vector3(c.x, 0, c.z), u, v, yaw, deckTop: TOP,
      stand: L(-.42, TOP+1.6, .95), edge: L(front+.14, TOP+1.6, jumpV), drop: L(front-1.22,0,jumpV),
      origin: DC, front, pcU, gearU, jumpV,
      targets: { computer: screen.position.clone() },
      ladderWater: L(LU - 0.55, 0.15, LV), ladderTop: L(LU + 0.55, TOP + 1.6, LV),
    };
  }
  return shores;
}
