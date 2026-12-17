// 在木平台的局部坐标中绘制纹理。长边为 u，短边为 v，所有天坑共用。
const DOCK_FRONT = -5.28, DOCK_PITCH = .155, DOCK_BOARDS = 42, DOCK_JUMP = -.28;
function dockTimber(surface='deck') {
  const table=surface!=='deck', rail=surface==='rail';
  const rnd = mulberry32(rail ? 1182 : table ? 1183 : 1184);
  const canvas = document.createElement('canvas');
  const w = canvas.width = table ? 320 : (MOBILE_RENDER ? 1024 : 2048);
  const h = canvas.height = table ? 1024 : w / 2;
  const ctx = canvas.getContext('2d'), count = rail ? 3 : table ? 5 : DOCK_BOARDS, bw = w / count;
  const image = ctx.createImageData(w,h), pixels = image.data;
  const noise = makeTileNoise(731);
  for (let i=0; i<count; i++) {
    const phase = rnd()*30, tone = .84 + rnd()*.26, knot = rnd()*.8+.1, center = .22+rnd()*.56;
    for (let y=0; y<h; y++) {
      const t = y/h, dy = (t-knot)*9, offset = .019*Math.sin(phase+t*11)+.009*Math.sin(t*39+phase);
      for (let x=Math.ceil(i*bw); x<(i+1)*bw; x++) {
        const s = x/bw-i, dx = s-center, r = dx*dx+dy*dy;
        const line = s+offset+.09*dx/(.14+r);
        const grain = noise((i+line)*17, t*8, 256), fiber = noise((i+line)*42,t*41,256);
        const growth = Math.sin(phase+line*66+grain*3);
        const edge = Math.min(s,1-s);
        let k = (1 + .27*(grain-.5) + .17*(fiber-.5) + .095*growth + .115*(rnd()-.5)) * tone;
        k *= .84+.16*smooth(0,.09,edge);
        if (r<.024) k *= .48+r*15;
        if (!table) k *= .75+.25*smooth(0,.23,Math.min(t,1-t));
        if (!table) {
          const dapple=.6*noise(x/w*12,t*7,256)+.4*noise(x/w*31,t*16,256);
          const edgeShade=smooth(.12,.46,Math.abs(t-.5))+.4*smooth(.54,1,x/w);
          k*=1-.245*smooth(.45,.68,dapple)*edgeShade;
        }
        const p=(y*w+x)*4;
        pixels[p]=k*(rail?222:181); pixels[p+1]=k*(rail?199:138); pixels[p+2]=k*(rail?165:99); pixels[p+3]=255;
      }
    }
  }
  ctx.putImageData(image,0,0);
  if (rail) {
    const tex=new THREE.CanvasTexture(canvas); tex.colorSpace=THREE.SRGBColorSpace;
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    return tex;
  }
  // 漆面剥落与木材纵向裂纹。
  ctx.save(); ctx.scale(w/(count*DOCK_PITCH), h/3.4); ctx.translate(table ? 0 : -DOCK_FRONT,1.7);
  if (!table) {
    ctx.save(); ctx.translate(DOCK_FRONT+.54,DOCK_JUMP);
    ctx.lineWidth=.058; ctx.strokeStyle='#f1b635'; ctx.strokeRect(-.42,-.59,.84,1.18);
    ctx.lineWidth=.067;
    for (const x of [-.16,.06]) {
      ctx.beginPath(); ctx.moveTo(x+.13,-.24); ctx.lineTo(x-.025,0); ctx.lineTo(x+.13,.24); ctx.stroke();
    }
    for (let i=0;i<1150;i++) {
      ctx.fillStyle=rnd()<.5?'#6b463b60':'#e3cb9945';
      ctx.fillRect(rnd()-.5,rnd()*1.3-.65,.001+rnd()*.008,rnd()*.04);
    }
    ctx.restore();
  }
  for (let i=0; i<count; i++) {
    const x=(table ? 0 : DOCK_FRONT)+i*DOCK_PITCH;
    for (let j=0;j<45;j++) {
      ctx.fillStyle=rnd()<.45?'#23160f55':'#f1dcad50';
      ctx.fillRect(x+rnd()*.15, rnd()*3.4-1.7, .0008+rnd()*.003, rnd()*.29);
    }
    for (const z of [-1.49,0,1.49]) for (const a of [.038,.117]) {
      const px=x+a, py=z+rnd()*.008;
      ctx.fillStyle='#412e22'; ctx.beginPath(); ctx.arc(px,py,.009,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='#a29b85'; ctx.beginPath(); ctx.arc(px-.001,py-.002,.0065,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='#463934'; ctx.fillRect(px-.005,py-.002,.01,.003);
    }
  }
  // 接触阴影留在承重面上，不需要增加实时阴影灯。
  const shade = (x,z,rx,rz,k) => {
    ctx.save(); ctx.translate(x,z); ctx.scale(rx,rz);
    const grad=ctx.createRadialGradient(0,0,0,0,0,1);
    grad.addColorStop(0,`rgba(13,20,21,${k})`); grad.addColorStop(.56,`rgba(13,20,21,${k*.75})`); grad.addColorStop(1,'rgba(13,20,21,0)');
    ctx.fillStyle=grad; ctx.fillRect(-1,-1,2,2); ctx.restore();
  };
  if (!table) {
    shade(-2.5,-1.12,2.56,.99,.52);
    for (const x of [-4,-2.5,-1]) for(const z of [-1.41,-.86]) shade(x,z,.19,.17,.64);
    for (const x of [-5.15,-3,-1,1.15]) for (const z of [-1.58,1.58]) shade(x,z,.26,.25,.58);
    shade(.91,-.48,.64,.5,.57); shade(-4.95,.98,.36,.51,.34);
    shade(.94,-1.15,.22,.2,.63); shade(-2.18,-1.125,.45,.46,.58);
    for(const z of [.04,.34]) shade(.77,z,.26,.15,.61);
    for(const z of [.76,1.2]) shade(-4.92,z,.16,.13,.77);
    // 落叶和飞溅的水渍集中在边缘，留出黄色入水标识。
    for(let i=0;i<86;i++) {
      const x=-5.18+rnd()*6.25, z=(i%3 ? 1 : -1)*(.61+Math.sqrt(rnd())*.99);
      if(x<-4.22 && z<.44) continue;
      const size=.026+rnd()*.095;
      shade(x,z,size*.6,size*.43,.36);
      ctx.save(); ctx.translate(x,z); ctx.rotate(rnd()*6.28); ctx.scale(size,size);
      ctx.fillStyle=['#a17330','#705129','#67612d','#b48c48','#656733'][i%5];
      ctx.beginPath(); ctx.moveTo(-.55,0); ctx.quadraticCurveTo(0,-.48,.51,.02);
      ctx.quadraticCurveTo(.04,.39,-.55,0); ctx.fill();
      ctx.fillStyle='#4f381b94'; ctx.fillRect(-.63,-.013,.96,.027); ctx.restore();
    }
    for(let i=0;i<260;i++) {
      const x=-5.24+rnd()*1.52, z=.38+rnd()*1.28, s=.003+rnd()**4*.036;
      shade(x,z,s,s*.82,.38);
    }
  } else {
    for (const [x,z,xr,zr] of [[-1.65,-1.1,.49,.34],[-2.87,-1.12,.55,.43],[-3.74,-1.21,.21,.21],[-3.48,-1.21,.21,.21]])
      shade((z+1.53)*.775/.8,(x+2.5)*3.4/3.25,zr*.775/.8,xr*3.4/3.25,.68);
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(canvas); tex.flipY=false; tex.colorSpace=THREE.SRGBColorSpace;
  tex.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  return tex;
}

// 上表面共用连续的甲板标记，侧面压暗。移动端用木纹代替实体板缝。
function dockBoard(arr, basis, pos, width, height, length, index, count=1) {
  const geo = tintGeo(new THREE.BoxGeometry(width,height,length),1,1,1);
  const {position,normal,uv,color} = geo.attributes;
  for (let i=0;i<position.count;i++) {
    const x=position.getX(i)/width+.5, z=position.getZ(i)/length+.5;
    if (index === null) uv.setXY(i,z,x);
    else uv.setXY(i,(index+x)/count,z);
    if (normal.getY(i)<.5) color.setXYZ(i,.32,.29,.25);
  }
  arr.push(geo.applyMatrix4(basis.clone().setPosition(pos)));
}

// 天坑下方可能是十几米深的竖井。两侧桁架沿各自的高度探入井壁，梯口与跳水区留空。
function buildDockSupports({L,basis,TOP,box,cyl,wood,gear}) {
  const wet=[.23,.19,.125], oak=[.31,.24,.15], iron=[.055,.083,.085], bolt=[.39,.43,.4];
  const front=-5.15, cap=-.16, sill=-1.36;
  const posts=[front,-3,-1,1.15];
  for (const z of [-1.58,1.58]) {
    const beam=(a,h,b,k,w,col) => {
      const frame=basis.clone().multiply(new THREE.Matrix4().makeRotationZ(Math.atan2(k-h,b-a)));
      box(wood,Math.hypot(b-a,k-h),w,.175,L((a+b)/2,(h+k)/2,z),col,frame);
    };
    function anchor(y) {
      // 越过表层一定深度，避免粗网格或倾斜岩面使梁端露在水中。
      for (let end=front;end<40;end+=.12) {
        const p=L(end,y,z);
        if (WF.field(p.x,p.y,p.z)<-.32) return end;
      }
      return null;
    }
    for (const y of [cap,sill]) {
      beam(front-.11,y,Math.max(1.26,anchor(y) ?? 1.26),y,.205,wet);
    }
    // 下斜撑把前端荷载传到更深的岩壁。下方若有侧洞，避免把长梁架到洞口对岸。
    const foot=anchor(-3.45);
    if (foot!==null && foot>-.5 && foot<7) {
      beam(-3,sill,foot,-3.45,.205,wet);
      const y=sill+(-3.45-sill)*2/(foot+3);
      box(wood,.15,sill-y,.15,L(-1,(sill+y)/2,z),oak);
      box(gear,.19,.19,.205,L(-1,y,z),iron);
      cyl(gear,.026,.026,L(-1,y,z-.12),L(-1,y,z+.12),bolt,6);
    }
    for (const [i,x] of posts.entries()) {
      box(wood,.18,TOP+.94-sill+.1,.18,L(x,(TOP+.94+sill-.1)/2,z),oak);
      // 钢箍和贯穿螺栓压住榫接处。
      for (const y of [cap,sill]) {
        box(gear,.218,.225,.205,L(x,y,z),iron);
        cyl(gear,.029,.029,L(x,y,z-.119),L(x,y,z+.119),bolt,6);
        if (!i) cyl(gear,.032,.032,L(x-.13,y,z),L(x-.1,y,z),bolt,6);
      }
      if (i) beam(posts[i-1],i%2?cap:sill,x,i%2?sill:cap,.144,oak);
    }
  }
  // 横枕承托甲板纵梁，水下横梁连接两侧桁架，梯架另用两个短托座锁紧。
  for (const x of posts) {
    box(wood,.165,TOP-.195-cap,3.33,L(x,(TOP-.195+cap)/2,0),wet);
    box(wood,.18,.18,3.16,L(x,cap,0),oak);
  }
  for (const x of [front,-1]) box(wood,.155,.155,3.16,L(x,sill,0),wet);
  for (const z of [.98-.22,.98+.22]) {
    cyl(gear,.036,.036,L(DOCK_FRONT-.06,sill,z),L(front,sill,z),bolt);
    cyl(gear,.042,.042,L(DOCK_FRONT-.06,sill-.043,z),L(DOCK_FRONT-.06,sill+.043,z),iron);
  }
}

// 小件全部并入原有的金属和装备网格，不为每个零件单独提交绘制。
function dressDiveStation({L, basis, box, cyl, gear, metal, TOP, pcU, gearU, ink, silver, brass}) {
  const P = (x,y,z) => L(x,TOP+y,z);
  const linen = [.76,.72,.56], red = [.9,.094,.022], rubber = [.012,.018,.022];
  const ring = (p,r,thick,col,flat=false,arc=Math.PI*2,angle=0) => {
    const segments = r>.29 ? 44 : r>.15 ? 24 : 16;
    const g = tintGeo(new THREE.TorusGeometry(r,thick,thick>.03?10:5,Math.max(4,Math.ceil(arc*segments/(2*Math.PI))),arc), ...col);
    g.rotateZ(angle); if (flat) g.rotateX(-Math.PI/2);
    gear.push(g.applyMatrix4(basis.clone().setPosition(p)));
  };
  const hose = (pts,r,col,n=20) => {
    const line = new THREE.CatmullRomCurve3(pts.map(p=>P(...p)));
    gear.push(tintGeo(new THREE.TubeGeometry(line,n,r,6,false),...col));
  };
  // 临水侧救生圈、四段反光带、外圈抓绳和挂钩。
  const life = P(-3.83,.62,1.415);
  ring(life,.298,.076,red); ring(life,.408,.009,linen);
  for (let j=0;j<4;j++) {
    const a = j*Math.PI/2+.785;
    ring(life,.298,.078,linen,false,.31,a-.155);
    const on = r=>P(-3.83+r*Math.cos(a),.62+r*Math.sin(a),1.415);
    cyl(gear,.012,.012,on(.36),on(.413),linen,6);
  }
  for (const x of [-3.94,-3.72]) box(gear,.035,.095,.22,P(x,.97,1.5),ink);
  for (const z of [-1.58,1.58]) for (const x of [-5.15,-3,-1,1.15]) {
    cyl(gear,.083,.076,P(x,.95,z),P(x,1.005,z),ink,12);
    for (let n=0;n<4;n++) ring(P(x,.72+n*.025,z),.078,.012,linen,true);
    cyl(gear,.08,.08,P(x,.001,z),P(x,.08,z),rubber,12);
  }
  for (const z of [-1.58,1.58]) for (const x of [-5.15,-3]) {
    const end = x === -3 ? -1 : -3;
    hose([[x,.7,z],[(x+end)/2,.56,z],[end,.7,z]],.014,linen,12);
  }
  // 气瓶阀、肩部标识、短管和压力表。
  for (const x of [gearU-.38,gearU-.12]) {
    cyl(metal,.021,.021,P(x-.088,1.58,-1.21),P(x+.082,1.58,-1.21),silver);
    cyl(gear,.041,.041,P(x+.055,1.58,-1.21),P(x+.095,1.58,-1.21),rubber,12);
    cyl(gear,.111,.111,P(x,1.414,-1.21),P(x,1.443,-1.21),x<gearU-.2?linen:[.04,.35,.23],18);
    cyl(gear,.037,.037,P(x,1.58,-1.21),P(x,1.58,-1.135),silver,12);
    hose([[x,1.58,-1.14],[x-.09,1.55,-1.024],[x-.13,1.3,-.99],[x-.06,1.07,-.965],[x+.04,1.14,-.972]],.012,rubber);
    cyl(gear,.053,.053,P(x+.04,1.14,-.991),P(x+.04,1.14,-.953),ink,18);
    cyl(gear,.043,.043,P(x+.04,1.14,-.953),P(x+.04,1.14,-.95),linen,18);
    cyl(gear,.003,.003,P(x+.04,1.14,-.948),P(x+.019,1.165,-.948),red,6);
  }
  // 带防撞筋的硬箱，箱盖上放一只绕好黄线的手轮。
  for(const x of [-3.17,-3.03,-2.71,-2.57]) {
    box(gear,.03,.24,.495,P(x,1.025,-1.12),rubber);
    box(gear,.035,.013,.43,P(x,1.206,-1.12),ink);
  }
  for(const x of [-2.97,-2.77]) box(gear,.024,.034,.066,P(x,1.04,-.851),silver);
  box(gear,.214,.03,.027,P(-2.87,1.04,-.821),rubber);
  for (let j=0;j<7;j++) ring(P(-2.87,1.217+j*.009,-1.15),.079,.006,brass,true);
  for (const h of [1.203,1.282]) {
    ring(P(-2.87,h,-1.15),.1,.009,ink,true);
    for (let j=0;j<6;j++) cyl(gear,.008,.008,P(-2.87,h,-1.15),P(-2.87+.1*Math.cos(j*Math.PI/3),h,-1.15+.1*Math.sin(j*Math.PI/3)),ink,6);
  }
  cyl(gear,.024,.024,P(-2.87,1.204,-1.15),P(-2.87,1.305,-1.15),silver);
  // 防水记录板、夹子、铅笔和笔记本电脑的转轴、指示灯。
  box(gear,.29,.014,.37,P(-2.23,.902,-1.12),ink);
  box(gear,.267,.004,.342,P(-2.23,.911,-1.12),linen);
  box(gear,.12,.012,.045,P(-2.23,.92,-1.28),silver);
  for (let j=0;j<8;j++) box(gear,.21,.001,.002,P(-2.23,.914,-1.217+.032*j),[.16,.27,.26]);
  cyl(gear,.007,.007,P(-2.12,.922,-1.21),P(-2.17,.922,-1.01),brass,8);
  for (const x of [pcU-.23,pcU+.23]) cyl(gear,.023,.023,P(x-.04,.936,-1.27),P(x+.04,.936,-1.27),ink);
  box(gear,.03,.006,.004,P(pcU+.24,.909,-.896),[.13,1,.48]);
  // 工作台下盘好的绳索。
  for (let n=0;n<7;n++) ring(P(-2.18,.016,-1.125),.125+n*.026,.014,linen,true);
  hose([[-2.45,.019,-1.11],[-2.41,.019,-.86],[-2.2,.019,-.81],[-2.04,.019,-.92]],.013,linen);
  // 备用瓶、固定束带、带折叠提手的防水急救箱。
  const tank=h=>P(.95,h,-1.23);
  cyl(gear,.115,.115,tank(.02),tank(.69),brass,18);
  cyl(gear,.115,.055,tank(.69),tank(.76),brass,18);
  cyl(metal,.036,.036,tank(.76),tank(.85),silver);
  cyl(metal,.022,.022,P(.95,.822,-1.31),P(.95,.822,-1.14),silver);
  cyl(gear,.038,.038,P(.95,.822,-1.17),P(.95,.822,-1.123),rubber);
  for(const y of [0,.46,.59]) cyl(gear,.119,.119,tank(y),tank(y+.056),y===.59?linen:rubber,18);
  box(gear,.029,.045,.068,P(.826,.488,-1.23),silver);
  box(gear,.44,.33,.54,P(.88,.17,-.56),[.055,.255,.19]);
  box(gear,.46,.055,.56,P(.88,.346,-.56),ink);
  for(const z of [-.77,-.35]) {
    box(gear,.455,.325,.032,P(.88,.167,z),rubber);
    box(gear,.022,.103,.058,P(.643,.295,z),brass);
    box(gear,.42,.018,.044,P(.88,.38,z),ink);
  }
  hose([[.89,.37,-.67],[.89,.422,-.65],[.89,.422,-.47],[.89,.37,-.45]],.014,rubber,12);
  box(gear,.006,.135,.048,P(.655,.171,-.56),linen);
  box(gear,.007,.048,.135,P(.654,.171,-.56),linen);
  // 靠栏的脚蹼：渐宽、内凹的蹼面，包胶导流筋，脚套和回弹跟带。
  for(const z of [.035,.323]) {
    const fin=tintGeo(new THREE.BoxGeometry(.018,1,1,1,6,4),.032,.38,.39);
    const {position}=fin.attributes;
    for(let i=0;i<position.count;i++) {
      const t=position.getY(i)+.5, s=position.getZ(i)*2;
      position.setXYZ(i,.76+.188*t+position.getX(i)+.016*(1-s*s),.006+.62*t+.034*(1-t)*(1-s*s),z+s*(.124-.055*t));
    }
    fin.computeVertexNormals(); gear.push(fin.applyMatrix4(basis.clone().setPosition(P(0,0,0))));
    for(const side of [-1,1]) {
      cyl(gear,.012,.019,P(.76,.014,z+side*.124),P(.958,.66,z+side*.065),rubber,7);
      cyl(gear,.006,.01,P(.768,.09,z+side*.057),P(.92,.568,z+side*.025),ink,6);
    }
    const cuff=tintGeo(new THREE.SphereGeometry(1,12,8),...ink);
    cuff.scale(.063,.142,.079).rotateZ(-.28);
    gear.push(cuff.applyMatrix4(basis.clone().setPosition(P(.927,.637,z))));
    hose([[.95,.68,z-.074],[1.014,.845,z-.053],[1.03,.86,z+.053],[.95,.68,z+.074]],.013,rubber,14);
    for(const s of [-1,1]) box(gear,.045,.056,.019,P(.955,.684,z+s*.076),brass);
  }
}
