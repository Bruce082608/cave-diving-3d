// 两种鱼共用截面、鳍膜和锥形曲线工具。局部 +X 为吻端，所有部件合并后按物种实例化。
function deepFishGeometry(cat) {
  const V=THREE.Vector3, C=THREE.Color, PI=Math.PI, {sin,cos}=Math;
  const xyz=[], colors=[], ids=[], jaw=[], skin=[], flex=[];
  const dorsal=new C(cat?0x374338:0x483c3b), flank=new C(cat?0x878661:0x847472);
  const belly=new C(cat?0xe3cfa6:0xb7a69a), fin=new C(cat?0x716647:0x635554);
  const lip=new C(0xa08e66), gum=new C(cat?0x594136:0x572729);
  const ink=new C(0x110e13), ivory=new C(0xeee1c6);
  let lower=false;
  function vertex(p,c,texture=0,bend=0) {
    // 鳃褶、鳍根与躯干共享截面变形，肩部宽厚，向尾柄和吻端平滑收细。
    if(!cat){
      const trunk=smooth(-1.22,-.54,p.x)*(1-smooth(.12,.77,p.x));
      p.y*=1.16+.57*trunk;
      p.z*=1.16+.68*trunk;
    }
    xyz.push(p.x,p.y,p.z);
    colors.push(c.r,c.g,c.b);
    jaw.push(lower?smooth(.55,.98,p.x):0);
    skin.push(texture);
    flex.push(bend);
  }
  // 每一行沿同一截面采样。闭合环共用接缝顶点，以免背上出现亮线。
  function surface(rows,cols,sample,wrap=false) {
    for(let i=0;i<=rows;i++) for(let j=0;j<=cols-(wrap?1:0);j++){
      const k=skin.length;
      sample(i/rows,j/cols);
      if(i && (j||wrap)){
        const n=cols+(wrap?0:1), m=j?k-1:k+n-1;
        ids.push(m-n,m,k,k,k-n,m-n);
      }
    }
  }
  function oval(x,y,z,rx,ry,rz,c,n=12) {
    surface(n,n+8,(u,v)=>{
      const a=u*PI,b=v*2*PI;
      vertex(new V(x+rx*cos(a),y+ry*sin(a)*cos(b),z+rz*sin(a)*sin(b)),c);
    },true);
  }
  function tube(path,r,c,end=r,bend=0,steps=path.length*3) {
    const curve=new THREE.CatmullRomCurve3(path), frame=curve.computeFrenetFrames(steps,false);
    surface(steps,7,(u,v)=>{
      const a=2*PI*v, i=Math.round(u*steps), width=lerp(r,end,u);
      vertex(curve.getPointAt(u).addScaledVector(frame.normals[i],cos(a)*width)
        .addScaledVector(frame.binormals[i],sin(a)*width),c,0,bend*u*u);
    },true);
  }
  function paint(y) {
    return dorsal.clone().lerp(flank,smooth(.9,-.32,y)).lerp(belly,smooth(-.31,-.94,y));
  }
  // 尾柄至颅底的 (x, 中心高, 半高, 半宽)，鲶鱼的头向两侧展宽，皱腮鲨呈细长鳗形。
  const profile=cat?[
    [-.86,.01,.062,.018],[-.72,.012,.087,.042],[-.43,.015,.139,.081],
    [-.12,.01,.18,.125],[.16,0,.214,.18],[.37,.002,.213,.224],[.55,0,.18,.248]
  ]:[
    [-1.23,.104,.001,.001],[-1.07,.073,.037,.016],[-.84,.025,.062,.033],
    [-.58,.002,.082,.058],[-.32,0,.104,.085],[.02,0,.127,.119],
    [.26,0,.14,.138],[.43,0,.147,.145],[.55,0,.151,.152]
  ];
  const w=profile.at(-1)[3], h=profile.at(-1)[2];
  const centerline=new THREE.CatmullRomCurve3(profile.map(([x,y,r])=>new V(x,y,r)));
  const widths=new THREE.CatmullRomCurve3(profile.map(([x,,,r])=>new V(x,r,0)));
  surface(88,48,(t,v)=>{
    const {x,y,z:r}=centerline.getPoint(t), a=2*PI*v, k=cos(a);
    const fold=cat?1:1+.026*sin(a*19+x*5)*smooth(-.55,.4,x)*smooth(.55,.44,x);
    const hinge=cat?0:-.058*(1-k*k)*smooth(.41,.55,x);
    const line=Math.exp(-850*(k-.07-.025*sin(7*x))**2);
    vertex(new V(x,y+hinge+r*k*fold,widths.getPoint(t).y*sin(a)*fold),paint(k).lerp(belly,line*.22),1);
  },true);

  // 皱腮鲨。用同一片颅面采样眼眶、鼻瓣和伤痕，眼球嵌入眼眶内。
  function frilledHead() {
    const rnd=mulberry32(932865), bone=new C(0xd4c49c), rootColor=new C(0x87473c);
    const hide=new C(0x675952), blood=new C(0x431d21), throat=new C(0x130910);
    const gauss=x=>Math.exp(-x*x);
    // t 从关节到吻端。扁平颅顶，颊侧下陷，吻尖不规则地向前伸出。
    function margin(t,s,z) {
      const m=1-t, k=sin(t*PI*.5);
      const width=.152*cos(t*PI*.5)*(1+.51*k*k);
      const twist=k*(.005*sin(23*t+z*k)+.006*z+.002*sin(t*63+z*4))*smooth(0,.22,m);
      const y=s>0 ? -.058+.118*k-.011*gauss(m/.105) : -.058-.078*k-.017*sin(PI*t);
      return new V(.55+(s>0?.428:.409)*(1-m**1.82)+.009*z*k*m,
        y+twist,width*z);
    }
    function face(t,a,s){
      const b=sin(a), z=cos(a), p=margin(t,s,z);
      const orbit=gauss((t-.336)/.093)*gauss((b-.56)/.23);
      const crown=s>0?.151-.026*t-.02*gauss((t-.48)/.19):-.151-.047*sin(PI*t);
      const arc=lerp(b,b**.72,smooth(0,.3,t));
      p.y+=arc*(crown-p.y)*smooth(1,.76,t)**.36;
      // 在颌关节处与躯干平滑衔接。
      p.y-=.058*b*(1-b)*(1-smooth(0,.25,t));
      const crease=.004*sin(40*b+12*t+sin(t*45)*.39)+.0016*sin(88*b-20*t);
      const cheek=gauss((t-.24)/.21)*gauss((b-.36)/.47);
      p.z+=z*sin(PI*t)*(crease*(s>0?1:.52)-.021*cheek);
      if(s>0){
        p.z+=z*(.022*gauss((b-.8+.38*(t-.31))/.115)*gauss((t-.32)/.23)-.016*orbit);
        p.y+=sin(PI*t)*(.01*sin(15*z+3*t)*b-.013*orbit);
      }
      return p;
    }
    for(const s of [1,-1]){
      lower=s<0;
      surface(84,76,(t,u)=>{
        const a=u*PI,b=sin(a), p=face(t,a,s);
        const pit=s>0?gauss((t-.336)/.105)*gauss((b-.56)/.24):0;
        const c=paint(s*b).lerp(hide,.44*t).lerp(ink,.96*pit);
        c.lerp(rootColor,.5*smooth(.34,0,b)*smooth(0,.32,t));
        vertex(p,c,1);
      });
      // 咽腔逐层变暗，褶皱沿上腭向深处汇聚。
      surface(56,44,(t,u)=>{
        const p=margin(t,s,u*2-1), depth=sin(PI*u)*(1-t);
        p.y+=s*depth*(.068+.006*sin(104*t+4*cos(PI*u)));
        vertex(p,blood.clone().lerp(throat,smooth(0,.45,depth+.15*(1-t))));
      });
      // 不规则牙床。外侧的破损翻边遮住部分牙根，内侧沉入暗红色的口腔。
      for(const z of [-1,1]){
        surface(112,14,(t,u)=>{
          const p=margin(t,s,z), a=PI*(u*1.33-.35);
          const scallop=.012+.003*sin(102*t+z*4)+.002*cos(59*t+u*3)+.001*sin(132*t+u);
          p.z+=z*(cos(a)*scallop-.004)*(1-t*t);
          p.x+=t**3*(cos(a)*scallop-.009);
          p.y-=s*(sin(a)*scallop+.004*sin(53*t+z));
          const c=hide.clone().lerp(rootColor,smooth(.0,.52,u)).lerp(blood,smooth(.42,1,u));
          vertex(p,c.multiplyScalar(.72+.22*sin(t*134+4*u)+.16*cos(t*45)),.46);
        });
        // 牙簇有三条独立弯曲的齿尖，长短、磨损、倾角与根部色泽各异。
        for(let row=0;row<2;row++) for(let j=0;j<14;j++){
          const t=(j+.65+.36*row+.31*rnd())/14.5;
          const base=margin(t,s,z), radial=t**2.1;
          base.x-=radial*(.008+.022*row);
          base.z*=.958-.143*row;
          const rake=.17+.49*rnd(), cant=rnd()*.44-.22;
          const length=(.018+.092*sin(t*1.62))*(.57+.55*rnd())*(row?.69:1);
          for(let cusp=-1;cusp<=1;cusp++){
            const len=length*(cusp?.43+.49*rnd():1);
            const lean=cant+cusp*(.11+.14*rnd()), r=(cusp?.0041:.0064)*(.76+.55*rnd());
            const tooth=bone.clone().multiplyScalar(.61+.38*rnd());
            surface(6,6,(u,v)=>{
              const a=2*PI*v, radius=r*(1-u)**1.26+.0001;
              const fan=cusp*.006+lean*len*u;
              const hook=len*u*(u*rake-.205);
              const p=base.clone();
              p.x+=fan*(1-radial)-hook*(.53+radial)+radius*cos(a);
              p.z+=z*(-fan*radial-hook*(1-radial)*.8)+radius*sin(a);
              p.y-=s*len*u;
              vertex(p,rootColor.clone().lerp(tooth,smooth(.0,.44,u)).lerp(ivory,.34*u));
            },true);
          }
        }
      }
    }
    lower=false;
    // 封住上下腭后缘。咽壁向后凹入，纵向肌褶在暗处收拢。
    surface(32,44,(v,u)=>{
      const p=margin(0,1,u*2-1), depth=sin(PI*u)*sin(PI*v);
      p.y+=(2*v-1)*sin(PI*u)*(.068+.006*sin(4*cos(PI*u)));
      p.x-=depth*(.097+.006*sin(66*u+23*v));
      vertex(p,blood.clone().lerp(throat,smooth(.04,.7,depth)).multiplyScalar(.49+.21*cos(49*u)));
    });
    for(const z of [-1,1]){
      // 嘴角两侧薄膜的下缘跟随下颌，避免张嘴时露出背后的洞壁。
      surface(32,12,(u,v)=>{
        const t=u*(.22-.094*sin(PI*v));
        const p=margin(t,1,z).lerp(margin(t,-1,z),v);
        p.z*=1-.084*sin(PI*v)*u;
        vertex(p,blood.clone().lerp(rootColor,.55*u+.14*sin(95*t)));
        jaw[jaw.length-1]=v*smooth(.55,.98,p.x);
      });
      // 沿表面铺设狭长的眼裂。浑浊的角膜压在骨脊下，眼球不突出头部轮廓。
      function onFace(t,b,lift=0) {
        const a=Math.asin(b), p=face(t,z>0?a:PI-a,1);
        p.z+=z*lift;
        p.y+=.32*lift;
        return p;
      }
      surface(15,44,(u,v)=>{
        const a=2*PI*v, x=cos(a)*u, y=sin(a)*u*(1-.4*Math.abs(x));
        const p=onFace(.34+.075*x,.56+.154*y-.084*x,.002+.014*(1-u*u));
        const iris=gauss((x-.09)/.45)*gauss(y/.89);
        const c=ink.clone().lerp(new C(0xa2b5ae),iris*(.94+.14*cos(38*a)));
        c.lerp(ink,.85*gauss((x-.14)/.087)*gauss(y/.68));
        vertex(p,c);
      },true);
      for(const up of [1,-1]) surface(36,9,(u,v)=>{
        const x=u*2-1;
        const b=.56-.084*x+up*sin(PI*u)**.7*(.112+v*.13);
        const p=onFace(.34+.085*x,b,(.005+.012*sin(PI*v))*sin(PI*u));
        vertex(p,ink.clone().lerp(hide,v*.88),.84);
      });
      // 凹陷的鼻裂、纵向皱褶和侧线感觉孔。
      surface(10,28,(u,v)=>{
        const a=2*PI*v;
        vertex(onFace(.681+.058*u*cos(a),.39+.14*u*sin(a)+.1*u*cos(a),.002+.009*gauss((u-.88)/.18)),
          ink.clone().lerp(hide,smooth(.64,.94,u)),.53);
      },true);
      for(let j=0;j<15;j++){
        const t=.1+j*.054, p=onFace(t,.16+.035*sin(19*t+z),.001);
        oval(p.x,p.y,p.z,.0025,.0016,.0016,ink,4);
      }
    }
  }

  if(cat){
    // 上、下颌分别封口。口腔、唇线和牙根沿同一条弧生成，随下颌同步张合。
    function edge(t,s,z) {
      const a=t*PI*.5, k=sin(a);
      return new V(.55+(s<0?.439:.393)*k,
        k*(-.037+s*.013)-.024*sin(2*a),
        w*z*cos(a)*(1+.25*k));
    }
    for(const s of [1,-1]){
      lower=s<0;
      surface(40,32,(t,u)=>{
        const a=u*PI, k=sin(a), p=edge(t,s,cos(a));
        const crown=cos(t*PI*.5)**.69;
        p.y+=s*h*k*crown*(1-(s<0?.48:.16)*t);
        vertex(p,paint(s*k),1);
      });
      surface(32,24,(t,u)=>{
        const p=edge(t,s,2*u-1), depth=sin(PI*u)*(1-t);
        p.y+=s*.025*depth;
        vertex(p,gum.clone().lerp(ink,Math.min(1,depth*3+.24)));
      });
      const rim=Array.from({length:61},(_,i)=>edge(1-Math.abs(i-30)/30,s,i<30?1:-1));
      tube(rim,.012,lip);
      tube(rim.map(p=>new V(p.x-.005,p.y-s*.006,p.z*.936)),.009,gum);
    }
    lower=false;
    for(const z of [-1,1]){
      const x=.811, y=.054;
      const side=.158, r=.019;
      oval(x,y,z*(side-.008),r*1.83,r*1.39,r*1.19,flank);
      oval(x,y,z*(side+r*.31),r*1.17,r,r*.83,ink);
      oval(x+.002,y,z*(side+r*.63),r*.93,r*.83,r*.61,new C(0xd6a45a));
      oval(x+.004,y,z*(side+r*.88),r*.68,r*.71,r*.46,ink);
      oval(x+.011,y+.008,z*(side+r*1.26),.004,.004,.003,ivory);
      const nose=edge(.766,1,z*.75);
      oval(nose.x,nose.y+.034,nose.z,.015,.008,.009,ink);
      // 靠近嘴角的一对长须和颏下两对短须，须尖单独受水流和冲刺牵引。
      tube([edge(.62,1,z),new V(.88,-.028,z*.34),new V(.69,.011,z*.51),
        new V(.38,-.036,z*.61),new V(.04,-.125,z*.59)],.012,belly,.0014,z,36);
      lower=true;
      for(const k of [0,1]) tube([new V(.905,-.083,z*(.048+k*.067)),
        new V(.898,-.206,z*(.086+k*.097)),new V(.674-k*.102,-.242,z*(.152+k*.147)),
        new V(.54-k*.18,-.202,z*(.199+k*.154))],.008,belly,.001,z*.54);
      lower=false;
      tube([new V(.526,.119,z*.17),new V(.47,.013,z*.246),
        new V(.50,-.097,z*.211),new V(.57,-.15,z*.104)],.008,gum,.004);
    }
  } else {
    frilledHead();
    for(const z of [-1,1]){
      // 六道外翻鳃褶。前一对在喉部相接，暗红鳃丝藏在波状皮褶内。
      for(let j=0;j<6;j++){
        const x0=.513-.048*j, r=.151-j*.0027;
        function frill(t,b){
          const start=.57+.16*sin(j*1.3);
          const a=start+t*((j?2.63+.13*cos(j):PI)-start);
          const f=sin(PI*t), lip=r+f*(.008+b*.021+.006*sin(t*49+j)+.005*sin(t*26-j)+.003*sin(t*117+3*j));
          return new V(x0+f*(.013-.044*b+.006*sin(t*34+j))+.013*cos(a),lip*cos(a),z*lip*sin(a));
        }
        surface(38,6,(t,b)=>vertex(frill(t,b),gum.clone().lerp(new C(0xb75848),b*.56+.29*sin(t*139+j)+.12*cos(45*t-j))));
        tube(Array.from({length:29},(_,i)=>frill(i/28,1)),.004,flank,.002);
      }
    }
  }
  // 鳍条之间的弧形薄膜，末端有浅凹和深浅相间的放射纹。
  function finWeb(base,outline,rays) {
    const curve=new THREE.CatmullRomCurve3(outline);
    surface(rays*4,9,(t,u)=>{
      const rib=cos(2*PI*t*rays);
      const p=base(t).lerp(curve.getPoint(t),u*(.99+.01*rib));
      p.z+=.012*sin(PI*u)*sin(PI*t)+.002*rib*u;
      vertex(p,fin.clone().lerp(belly,.085+.08*rib+.21*u**6));
    });
  }
  for(const z of [-1,1]){
    const k=cat?.21:.118, x=cat?.408:.23;
    finWeb(t=>new V(x-.16*t,-.056,z*k*.84),[new V(x,-.05,z*k),
      new V(x-.21,-.118,z*k*2.12),new V(x-.31,-.14,z*k*2.15),new V(x-.325,-.11,z*k)],18);
    finWeb(t=>new V(-.233-.14*t,-.082,z*.04),[new V(-.2,-.076,z*.042),
      new V(-.401,-.185,z*.138),new V(-.475,-.14,z*.089)],11);
  }
  if(cat){
    finWeb(t=>new V(-.755,.079-.14*t,0),[new V(-.85,.075,0),new V(-1.078,.168,0),
      new V(-1.149,.034,0),new V(-1.118,-.112,0),new V(-.863,-.068,0)],32);
    finWeb(t=>new V(-.085-.814*t,-.145+.105*t,0),[new V(-.09,-.16,0),
      new V(-.234,-.218,0),new V(-.652,-.16,0),new V(-.96,-.09,0)],84);
    finWeb(t=>new V(.19-.155*t,.19,0),[new V(.191,.2,0),new V(.054,.309,0),new V(-.022,.211,0)],9);
  } else {
    finWeb(t=>new V(-.718-.493*t,.021+.075*t,0),[new V(-.723,-.039,0),
      new V(-.912,-.116,0),new V(-1.06,-.042,0),new V(-1.228,.102,0)],30);
    for(const s of [-1,1]) finWeb(t=>new V(-.36-.249*t,.067*s,0),
      [new V(-.361,.09*s,0),new V(-.591,.193*s,0),new V(-.67,.155*s,0),new V(-.605,.07*s,0)],15);
  }
  const geo=new THREE.BufferGeometry();
  for(const [key,data,n] of [['position',xyz,3],['aTint',colors,3],['aSkin',skin,1],['aJaw',jaw,1],['aFlex',flex,1]])
    geo.setAttribute(key,new THREE.Float32BufferAttribute(data,n));
  geo.setIndex(ids);
  geo.computeVertexNormals();
  return geo;
}
