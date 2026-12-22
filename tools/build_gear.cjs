// 离线生成装备图。安装 playwright-core 并准备 Chrome 后运行 node tools/build_gear.cjs。
// 游戏和常规 node build.js 使用已生成的内嵌图，不依赖 Playwright。
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

// Blender exports are also used by the shared equipment SVG symbols.
function saveIcons(sprites) {
  for (const key of fs.readdirSync(path.join(root,'assets/gear')).filter(f=>f.endsWith('.webp')).sort().map(f=>f.slice(0,-5))) {
    const data = fs.readFileSync(path.join(root, 'assets/gear', key+'.webp'));
    if (data.toString('ascii',12,16)!=='VP8X') throw Error('Expected transparent WebP: '+key);
    sprites[key]=[data.readUIntLE(24,3)+1,data.readUIntLE(27,3)+1,data.toString('base64')];
  }
  const rows = Object.entries(sprites).map(([k, v]) => '  '+k+': '+JSON.stringify(v));
  fs.writeFileSync(path.join(root,'src/17_gear.js'),
    '// 由 tools/build_gear.cjs 生成。宽、高、透明 WebP。\nconst GEAR_IMAGES = {\n'+rows.join(',\n')+'\n};\n');
}
async function build() {
  if (process.argv.includes('--station')) {
    const data=fs.readFileSync(path.join(root,'src/17_gear.js'),'utf8');
    return saveIcons(JSON.parse(data.slice(data.indexOf('{'),data.lastIndexOf('}')+1)
      .replace(/^  (\w+):/gm,'  "$1":')));
  }
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({channel:'chrome', headless:true, args:[
    '--enable-gpu', '--ignore-gpu-blocklist', '--disable-software-rasterizer',
    ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])
  ]});
  try {
    const page = await browser.newPage();
    const gpu = await page.evaluate(async src => {
      window.T = await import(URL.createObjectURL(new Blob([src], {type:'text/javascript'})));
      window.renderer = new T.WebGLRenderer({alpha:true, antialias:true});
      const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    }, fs.readFileSync(path.join(root,'assets/lib/three.module.min.js'),'utf8'));
    console.log('WebGL renderer', gpu);
    if (!gpu || /swiftshader|llvmpipe|warp|basic render/i.test(gpu)) throw Error('Hardware renderer required');
    const sprites = await page.evaluate(renderGear);
    saveIcons(sprites);
    console.table(Object.fromEntries(Object.entries(sprites).map(([k,[w,h]])=>[k,{w,h}])));
  } finally { await browser.close(); }
}
build().catch(e=>{ console.error(e); process.exitCode=1; });

function renderGear() {
  const {T,renderer} = window, pi = Math.PI, V = T.Vector3;
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1,1,1,-1,.1,100);
  camera.position.z = 20;
  renderer.setSize(1024,1024);
  const studio = new T.Scene();
  studio.background = new T.Color(0x536477);
  for (const [x,y,z,w,h,power] of [[-3,2,2,1.5,7,5],[3,0,1,.65,6,3],[0,4,-2,7,3,5],[-2,-1,-3,1,6,4]]) {
    const panel = new T.Mesh(new T.PlaneGeometry(w,h), new T.MeshBasicMaterial({color:new T.Color(power,power,power)}));
    panel.position.set(x,y,z); panel.lookAt(0,0,0); studio.add(panel);
  }
  scene.environment = new T.PMREMGenerator(renderer).fromScene(studio,.015).texture;
  scene.add(new T.HemisphereLight(0xe7f5ff,0x829cbb,1));
  for (const [x,y,z,color,power] of [[-4,7,4,0xfff6e6,2.2],[3,1,2,0xc5e5ff,1],[2,4,-4,0x9ce0ff,4]]) {
    const light = new T.DirectionalLight(color,power);
    light.position.set(x,y,z); scene.add(light);
  }
  const paint = (color,metalness=.3,roughness=.37,extra={})=>new T.MeshStandardMaterial({color,metalness,roughness,...extra});
  const steel=paint(0xbecad1,.84,.24), chrome=paint(0xe3ecf7,.94,.16), gun=paint(0x435463,.76,.31),
    blue=paint(0x186783,.55), rubber=paint(0x151d26,.05,.56), dark=paint(0x233446,.57),
    brass=paint(0xe98d16,.61,.27), gold=paint(0xffb31a), orange=paint(0xff5a13), white=paint(0xdde7e8),
    led=paint(0x65efff,.2,.18,{emissive:0x47f4ff}), black=paint(0x060b11,0,.82);
  function add(p,m,x=0,y=0,z=0) { p.add(m); m.position.set(x,y,z); return m; }
  const group=(p,...a)=>add(p,new T.Group(),...a);
  const mesh=(p,geo,m,...a)=>add(p,new T.Mesh(geo,m),...a);
  const box=(p,m,w,h,d,...a)=>mesh(p,new T.BoxGeometry(w,h,d),m,...a);
  const cyl=(p,m,r,h,y=0,x=0,z=0,n=80)=>mesh(p,new T.CylinderGeometry(r,r,h,n),m,x,y,z);
  function ring(p,m,r,t,y=0,x=0,z=0) {
    const o=mesh(p,new T.TorusGeometry(r,t,12,88),m,x,y,z); o.rotation.x=pi/2; return o;
  }
  function lathe(p,m,profile) {
    return mesh(p,new T.LatheGeometry(profile.map(([y,r])=>new T.Vector2(r,y)),96),m);
  }
  function repeat(p,n,fn) {
    for(let i=0;i<n;i++){ const g=group(p); g.rotation.y=2*pi*i/n; fn(g,i); }
  }
  function ribs(p,m,r,h,y,n,t) {
    repeat(p,n,g=>box(g,m,t,h,t,0,y,r));
  }
  function hose(p,m,r,pts,ridges=0) {
    const path=new T.CatmullRomCurve3(pts.map(a=>new V(...a)));
    mesh(p,new T.TubeGeometry(path,96,r,20),m);
    for(let i=0;i<ridges;i++) {
      const t=(i+.5)/ridges, o=ring(p,dark,r,r*.19);
      o.position.copy(path.getPointAt(t)); o.quaternion.setFromUnitVectors(new V(0,0,1),path.getTangentAt(t));
    }
  }
  function plate(p,m,pts,d,b=.035) {
    const s=new T.Shape(pts.map(a=>new T.Vector2(...a)));
    return mesh(p,new T.ExtrudeGeometry(s,{depth:d,bevelSize:b,bevelThickness:b,bevelSegments:5}),m);
  }
  // 在圆柱正面贴上气体代号和印刷标记。
  function label(p,r,y,h,bg,text,ink='#0c1b29') {
    const c=document.createElement('canvas'); c.width=1024; c.height=160;
    const ctx=c.getContext('2d'); ctx.fillStyle=bg; ctx.fillRect(0,0,1024,160);
    ctx.fillStyle=ink; ctx.font='900 118px Arial'; ctx.textAlign='center';
    ctx.fillText(text,512,123,350);
    for(let x=0;x<9;x++) for(const s of [-1,1]) ctx.fillRect(512+s*(226+15*x),40,x%3?6:10,80);
    const map=new T.CanvasTexture(c); map.colorSpace=T.SRGBColorSpace;
    mesh(p,new T.CylinderGeometry(r,r,h,96,1,true,-pi*.9,pi*1.8),paint(0xffffff,.14,.38,{map}),0,y,0);
  }
  function tank(p,band,bg,code,paired=false) {
    lathe(p,steel,[[-1.72,0],[-1.7,.39],[-1.65,.46],[-1.56,.5],[1.03,.5],[1.11,.49],[1.19,.46],[1.26,.4],[1.32,.32],[1.38,.17],[1.45,.16],[1.45,0]]);
    cyl(p,rubber,.514,.23,-1.59); ribs(p,dark,.511,.145,-1.61,40,.025);
    ring(p,gun,.5,.023,-1.47);
    cyl(p,band,.51,.4,.81); label(p,.514,.81,.37,bg,code);
    for(const y of [.58,1.04]) ring(p,gun,.496,.015,y);
    for(const y of [.34,-1.12]) {
      cyl(p,rubber,.52,.136,y); cyl(p,paired?steel:gun,.525,.08,y);
      box(p,chrome,.155,.146,.065,.16,y,.49); box(p,rubber,.09,.075,.03,.16,y,.53);
    }
    cyl(p,band,.505,.09,-1.31);
    cyl(p,brass,.145,.12,1.46,0,0,8); cyl(p,chrome,.124,.28,1.62);
    const valve=group(p,0,1.65); valve.rotation.z=pi/2;
    cyl(valve,steel,.085,.65); cyl(valve,rubber,.123,.23,-.31); ribs(valve,gun,.12,.21,-.31,14,.024);
    cyl(valve,band,.084,.015,-.431);
    cyl(valve,brass,.12,.14,.27,0,0,6);
    const reg=group(p,0,1.65,.17); reg.rotation.x=pi/2;
    cyl(reg,gun,.16,.27); cyl(reg,chrome,.144,.08,.14); cyl(reg,black,.106,.04,.18); cyl(reg,brass,.05,.04,.19);
    if(!paired) {
      hose(p,rubber,.04,[[-.33,1.65,0],[-.62,1.47,.04],[-.58,.44,.18],[-.49,-.43,.25],[-.27,-.63,.43]]);
      hose(p,gun,.022,[[.36,1.3,0],[.56,.42,.03],[.57,-1.13,.02],[.63,-1.37,.06]]);
      ring(p,steel,.086,.022,-1.39,.63,.06).rotation.x=0;
    }
  }
  function lamp(p,small) {
    const tint=small?orange:blue, r=small?.456:.63;
    cyl(p,dark,.32,2,-.31); cyl(p,small?gold:gun,.34,1.17,-.49);
    for(let i=0;i<17;i++) ring(p,small?brass:rubber,.339,.018,-.99+i*.063);
    for(const y of [-1.18,.17]) { cyl(p,rubber,.37,.14,y); ring(p,steel,.36,.02,y); }
    cyl(p,tint,.35,.09,-1.29);
    cyl(p,gun,.39,.35,.405);
    const button=group(p,0,.4,.38); button.rotation.x=pi/2;
    cyl(button,steel,.136,.045); cyl(button,orange,.095,.07,.03);
    lathe(p,dark,[[.54,.385],[.8,r],[1.23,r],[1.24,r*.9],[1.2,0]]);
    for(let i=0;i<5;i++) cyl(p,gun,r+.022,.036,.81+i*.061);
    cyl(p,tint,r+.028,.087,1.126); ring(p,steel,r,.04,1.22);
    cyl(p,black,r*.94,.018,1.235); cyl(p,chrome,r*.856,.02,1.246);
    ring(p,white,r*.73,.025,1.26); ring(p,gun,r*.46,.016,1.26);
    repeat(p,18,g=>box(g,steel,.016,.012,r*.24,0,1.259,r*.592));
    cyl(p,led,r*.33,.03,1.26); cyl(p,white,r*.17,.04,1.27);
  }
  function scooter(p) {
    const core=group(p); core.rotation.x=pi/2;
    lathe(core,dark,[[-2.26,0],[-2.22,.32],[-2.11,.53],[-1.95,.69],[-1.75,.77],[-1.55,.8],[.38,.8],[.5,.78],[.78,.59],[.98,.32],[1.48,.26],[1.5,0]]);
    for(const y of [-1.59,-1.46,.2,.38]) ring(core,gun,.8,.046,y);
    cyl(core,gold,.807,.35,-1.23); cyl(core,blue,.805,.85,-.5);
    repeat(core,12,g=>{box(g,gun,.081,1.17,.078,0,-.44,.802);box(g,steel,.055,.12,.09,0,.1,.81);});
    // 护圈、螺旋桨、辐条
    lathe(core,gun,[[.85,1.04],[.85,1.12],[.9,1.16],[1.47,1.16],[1.54,1.12],[1.54,1.038],[1.5,1.02],[.88,1.02],[.85,1.04]]);
    for(const y of [.91,1.49])ring(core,chrome,1.132,.035,y);
    mesh(core,new T.CylinderGeometry(1.165,1.165,.102,96,1,true),brass,0,1.32);
    repeat(core,5,g=>{
      const blade=group(g,0,1.385,.58); blade.rotation.z=-.42; blade.rotation.y=.27;
      mesh(blade,new T.SphereGeometry(1,32,16),steel).scale.set(.245,.052,.482);
    });
    repeat(core,8,g=>box(g,dark,.055,.065,.86,0,1.54,.65));
    for(const r of [.5,.81,1.085])ring(core,steel,r,.021,1.56);
    repeat(core,16,g=>cyl(g,black,.032,.025,1.566,0,1.092,6));
    cyl(core,steel,.271,.18,1.55);cyl(core,gun,.19,.05,1.65);cyl(core,brass,.097,.045,1.688,0,0,6);
    for(const s of [-1,1]){
      hose(p,steel,.072,[[s*.92,.28,1.09],[s*1.46,.43,1.1],[s*1.48,-.41,1.1],[s*.92,-.32,1.09]]);
      cyl(p,rubber,.13,.61,0,s*1.5,1.11);
      for(let i=0;i<9;i++)ring(p,gun,.123,.015,-.24+i*.06,s*1.5,1.11);
      cyl(p,gold,.14,.086,.317,s*1.49,1.11);cyl(p,orange,.079,.05,.38,s*1.49,1.11);
    }
    box(p,dark,.72,.31,.35,0,1.17,1.33);box(p,gun,.68,.25,.04,0,1.17,1.511);
    for(let i=0;i<5;i++)box(p,led,.079,.083,.025,(i-2)*.114,1.17,1.54);
    cyl(core,gun,.245,.85,.65,0,-1.45);ring(core,steel,.229,.033,1.084,0,-1.45);
    cyl(core,led,.19,.03,1.09,0,-1.45);
  }
  function mask(p,ccr) {
    const glass=paint(0x087590,.57,.12,{emissive:0x002636});
    const lens=document.createElement('canvas'); lens.width=lens.height=256;
    const ctx=lens.getContext('2d'), grad=ctx.createLinearGradient(80,0,160,256);
    for(const [t,c] of [[0,'#54e8f3'],[.26,'#2284a0'],[.6,'#063c58'],[.85,'#05202b'],[1,'#2b9fa5']]) grad.addColorStop(t,c);
    ctx.fillStyle=grad;ctx.fillRect(0,0,256,256);
    ctx.transform(1,0,-.65,1,98,0);ctx.fillStyle='#eaffff42';
    ctx.fillRect(47,0,43,256);ctx.fillRect(97,0,8,256);
    const map=new T.CanvasTexture(lens);map.colorSpace=T.SRGBColorSpace;
    const coating=new T.MeshBasicMaterial({map});
    hose(p,rubber,.125,[[-1,.35,0],[-.8,.28,-.96],[0,.28,-1.23],[.8,.28,-.96],[1,.35,0]]);
    const visor=[[-.45,.25],[-.28,.36],[.24,.33],[.47,.21],[.42,-.19],[.28,-.29],[-.2,-.34],[-.42,-.15]];
    for(const s of [-1,1]) {
      const eye=group(p,s*.53,.38); eye.scale.x=s;eye.rotation.y=s*.23;
      plate(eye,rubber,visor,.21,.132);
      plate(eye,steel,visor,.18,.09).position.z=.123;
      plate(eye,dark,visor,.14,.066).position.z=.205;
      plate(eye,glass,visor,.125,.024).position.z=.28;
      const face=new T.ShapeGeometry(new T.Shape(visor.map(a=>new T.Vector2(...a))));
      const {position,uv}=face.attributes;
      for(let i=0;i<uv.count;i++) uv.setXY(i,position.getX(i)+.5,position.getY(i)*1.32+.5);
      mesh(eye,face,coating,0,0,.431);
      plate(eye,led,[[-.38,.21],[-.27,.284],[.28,.235],[-.27,.25]],.005,.003).position.z=.408;
      box(eye,gun,.18,.47,.31,.57,.006,.082);
      for(let i=-1;i<=1;i++) box(eye,ccr?gold:blue,.136,.061,.045,.58,i*.107,.241);
      if(ccr || s===1){
        const r=ccr?.15:.07;
        hose(p,rubber,r,[[s*.38,-.64,.36],[s*1.23,-.82,.23],[s*1.6,-.36,-.04],[s*1.45,.47,-.46],[s*.8,.57,-.85]],ccr?36:0);
        const seal=group(p,s*.57,-.71,.36);seal.rotation.z=pi/2+s*.22;
        cyl(seal,gun,.214,.24);for(const y of [-.1,.1])ring(seal,brass,.21,.022,y);
      }
    }
    plate(p,dark,[[-.06,.48],[.06,.48],[.25,-.13],[0,-.23],[-.25,-.13]],.46,.051);
    box(p,gun,.47,.13,.12,0,.824,.24);box(p,gold,.25,.054,.044,0,.824,.32);
    const reg=group(p,0,-.62,.36);reg.rotation.x=pi/2;
    cyl(reg,rubber,.46,.42);cyl(reg,gun,.416,.151,.23); ring(reg,steel,.39,.034,.31);
    repeat(reg,20,g=>box(g,black,.046,.042,.14,0,.31,.268));
    cyl(reg,ccr?gold:blue,.19,.06,.334);cyl(reg,dark,.147,.081,.335);
    for(let i=-1;i<=1;i++)box(reg,steel,.146,.013,.018,0,.381,i*.044);
  }
  function battery(p) {
    cyl(p,gold,.595,1.72);label(p,.599,.56,.277,'#ffb21a','CELL');
    for(const s of [-1,1]) {
      cyl(p,rubber,.636,.27,s*.942);ribs(p,gun,.63,.207,s*.948,32,.046);
      ring(p,chrome,.614,.023,s*.795);ring(p,orange,.598,.022,s*.743);
    }
    cyl(p,steel,.5,.054,1.085); cyl(p,dark,.39,.067,1.102);cyl(p,brass,.228,.111,1.181);
    for(let i=0;i<3;i++)ring(p,steel,.598,.015,-.56+i*.048);
    plate(p,rubber,[[-.2,-.092],[-.018,.308],[.155,.308],[.036,.053],[.21,.053],[-.12,-.363],[-.036,-.092]],.026,.008).position.z=.593;
  }
  function spool(p) {
    cyl(p,rubber,.76,.97);
    for(let i=0;i<20;i++)ring(p,i%3?gold:brass,.76,.028,-.45+i*.047);
    for(const s of [-1,1]) {
      const side=group(p,0,s*.54); if(s<0)side.rotation.z=pi;
      const shape=new T.Shape(); shape.absarc(0,0,1,0,2*pi);
      function hole(x,y,r) { const path=new T.Path(); path.absarc(x,y,r,0,2*pi,true);shape.holes.push(path); }
      hole(0,0,.238);
      for(let i=0;i<14;i++)hole(.752*Math.cos(pi*i/7),.752*Math.sin(pi*i/7),.115);
      mesh(side,new T.ExtrudeGeometry(shape,{depth:.077,bevelSegments:4,bevelSize:.021,bevelThickness:.018,curveSegments:24}),gun).rotation.x=-pi/2;
      ring(side,steel,.987,.023,.089); ring(side,brass,.539,.025,.095);
      cyl(side,blue,.463,.13,.066);ring(side,chrome,.25,.045,.135);cyl(side,black,.216,.014,.139);
      repeat(side,6,g=>cyl(g,steel,.036,.031,.144,0,.37,6));
    }
    hose(p,gold,.022,[[.67,-.31,.12],[1.17,-.41,.04],[1.362,.08,.05],[1.18,.47,.16],[.924,.53,.08]]);
    hose(p,chrome,.037,[[1.36,.1,.04],[1.25,.24,.05],[1.11,.02,.03],[.97,-.62,.02],[1.14,-.68,.06],[1.36,.1,.04]]);
  }
  function sticks(p) {
    for(const s of [-1,1]) {
      const stick=group(p,s*.276,0,s*.1);stick.rotation.z=s*.113;
      const tint=s===1?0x65ff58:0xbfff39;
      const neon=paint(tint,.06,.24,{emissive:tint,emissiveIntensity:.6});
      cyl(stick,neon,.148,2.34);
      cyl(stick,white,.024,2.18,0,-.05,.124);
      for(const y of [-1.181,1.181]) {
        cyl(stick,blue,.171,.222,y);
        for(const dy of [-.079,0,.079])ring(stick,gun,.17,.017,y+dy);
      }
      ring(stick,neon,.111,.041,1.407).rotation.x=0;
      cyl(stick,neon,.13,.044,-1.306);
    }
  }

  // 统一棚拍，正交投影，超采样后仅保存紧贴轮廓的透明区域。
  const out={};
  function shot(key,build,rx,ry,rz,size=352) {
    const model=group(scene);build(model);
    model.rotation.set(rx,ry,rz,'ZXY');
    const bounds=new T.Box3().setFromObject(model,true);
    model.position.sub(bounds.getCenter(new V()));
    const {x,y}=bounds.getSize(new V()), extent=Math.max(x,y)*1.026;
    camera.zoom=2/extent; camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    const canvas=document.createElement('canvas');
    const w=canvas.width=Math.ceil(size*(x/extent+.025)),h=canvas.height=Math.ceil(size*(y/extent+.025));
    const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(renderer.domElement,(w-size)/2,(h-size)/2,size,size);
    out[key]=[w,h,canvas.toDataURL('image/webp',.96).split(',')[1]];
    scene.remove(model);
  }
  shot('stage',p=>tank(p,white,'#dce7ed','AIR'),.145,-.136,.044);
  shot('stageTx',p=>tank(p,gold,'#ffcf26','TX'),.145,-.136,.044);
  shot('stageDeep',p=>tank(p,orange,'#ff691a','TX8'),.145,-.136,.044);
  shot('back',p=>{
    for(const x of [-.54,.54])tank(group(p,x),white,'#dce7ed','AIR',true);
    for(const y of [.34,-1.12])box(p,gun,.58,.153,.064,0,y,.461);
    cyl(p,chrome,.065,1.08,1.65).rotation.z=pi/2;
  },.16,-.24,.036);
  shot('dpv',scooter,.31,-.86,-.08,480);
  shot('ccr',p=>mask(p,true),.13,-.21,.04,480);
  shot('mask',p=>mask(p,false),.13,-.21,.04);
  shot('primary',p=>lamp(p,false),.57,0,-1.027);
  shot('backup',p=>lamp(p,true),.48,0,-1.027);
  shot('bat',battery,.38,-.145,-.43);
  shot('reel',spool,.73,0,.624);
  shot('glow',sticks,.17,-.13,-.56);
  return out;
}

