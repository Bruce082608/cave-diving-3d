// 米制坐标，原点为双眼中点。所有零件在绑定姿势中合成一个带骨骼的网格，
// 软管在头和躯干之间混合权重，硬质装备与各自的骨骼刚性绑定。
function buildDiverModel(material, accent) {
  const bones = [], positions = [], normals = [], colors = [], indices = [], joints = [], weights = [];
  const black=0x0b1118, seam=0x384c59, suit=0x192936, panel=0x293e4d, steel=0xa2b7bc;
  const brass=0xd59b49, white=0xcbd9d5, glass=0x116086, half=Math.PI/2;
  const v = (x,y,z) => new THREE.Vector3(x,y,z);
  function bone(parent,name,x=0,y=0,z=0) {
    const node=new THREE.Bone();
    node.position.set(x,y,z);
    node.name=name;
    node.userData.index=bones.length;
    bones.push(node);
    if (parent) parent.add(node);
    node.updateWorldMatrix(true,false);
    return node;
  }
  const body=bone(null,'Body'), head=bone(null,'Head'), dpv=bone(null,'Scooter');
  const markers=[], limbs=[];
  function add(parent,geo,color,x=0,y=0,z=0,rx=0,ry=0,rz=0,other=null) {
    const base=positions.length/3, col=new THREE.Color(color);
    const matrix=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx,ry,rz));
    matrix.setPosition(x,y,z).premultiply(parent.matrixWorld);
    geo.applyMatrix4(matrix);
    const {position:p, normal:n, uv}=geo.attributes;
    for (let i=0;i<p.count;i++) {
      positions.push(p.getX(i),p.getY(i),p.getZ(i));
      normals.push(n.getX(i),n.getY(i),n.getZ(i));
      colors.push(col.r,col.g,col.b);
      const w=other?smooth(.18,.9,uv.getX(i)):0;
      joints.push(parent.userData.index,other?.userData.index||0,0,0);
      weights.push(1-w,w,0,0);
    }
    if (color===accent) markers.push([base,base+p.count]);
    for (let i=0;i<geo.index.count;i++) indices.push(base+geo.index.getX(i));
    geo.dispose();
  }
  const oval=(b,c,x,y,z,w,h,l,...r)=>add(b,new THREE.SphereGeometry(.5,16,12).scale(w,h,l),c,x,y,z,...r);
  const box=(b,c,x,y,z,w,h,l,...r)=>add(b,new THREE.BoxGeometry(w,h,l),c,x,y,z,...r);
  const cyl=(b,c,x,y,z,r,h,rx=0,rz=0)=>add(b,new THREE.CylinderGeometry(r,r,h,24),c,x,y,z,rx,0,rz);
  const ring=(b,c,x,y,z,r,t,rx=0,ry=0)=>add(b,new THREE.TorusGeometry(r,t,8,28),c,x,y,z,rx,ry);
  function pipe(b,c,r,points,other=null) {
    const curve=new THREE.CatmullRomCurve3(points.map(a=>v(...a)));
    add(b,new THREE.TubeGeometry(curve,Math.max(8,points.length*4),r,8),c,0,0,0,0,0,0,other);
  }
  // 横截面由上向下排列；可调整每一圈的椭圆长短轴、中心、圆角程度。
  function loft(b,c,rows,shape=1,x=0,y=0,z=0,rx=0) {
    const pos=[],ix=[],N=24, power=a=>Math.sign(a)*Math.pow(Math.abs(a),shape);
    for (const [height,w,h,depth=0] of rows) {
      for (let j=0;j<N;j++) {
        const a=j*Math.PI*2/N;
        pos.push(w*power(Math.cos(a)),height,depth+h*power(Math.sin(a)));
      }
    }
    const last=(rows.length-1)*N;
    for (let j=0;j<N;j++) {
      const k=(j+1)%N;
      for (let i=0;i<last;i+=N) ix.push(i+j,i+k,i+j+N,i+k,i+k+N,i+j+N);
      if (j>0 && j<N-1) ix.push(0,k,j,last,last+j,last+k);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setIndex(ix); geo.computeVertexNormals();
    add(b,geo,c,x,y,z,rx);
  }
  // 头套、双镜片面裙和减压调节器。
  loft(head,suit,[[.139,.026,.04,.022],[.123,.076,.09,.02],[.081,.105,.117,.018],
    [.025,.116,.13,.018],[-.056,.108,.114,.018],[-.114,.083,.092,.01],[-.143,.055,.068]],.87);
  oval(body,black,0,-.143,.039,.189,.192,.192);
  cyl(body,seam,0,-.139,.04,.105,.037);
  cyl(body,black,0,-.132,.04,.109,.018);
  box(head,black,0,.006,-.105,.193,.073,.045);
  oval(head,black,0,-.026,-.131,.056,.071,.057);
  for (const s of [-1,1]) {
    // 镜框包边、偏蓝的玻璃和镜片上缘反射。
    const lensX=s*.051;
    for (const [c,w,h,z] of [[black,.054,.049,-.125],[seam,.049,.044,-.138],[glass,.044,.039,-.144]]) {
      loft(head,c,[[h,w*.58,.007],[h*.75,w,.011],[-h*.36,w*.93,.012],[-h,w*.51,.007]],.42,lensX,.008,z);
    }
    pipe(head,0x7cc7d9,.003,[[s*.017,.027,-.154],[s*.03,.039,-.155],[s*.078,.037,-.154]]);
    box(head,black,s*.11,.008,.003,.021,.045,.156);
    box(head,accent,s*.116,.006,-.051,.022,.028,.032);
    oval(head,black,s*.109,-.01,.04,.027,.09,.089);
    ring(head,seam,s*.121,-.01,.04,.028,.004,0,half);
    pipe(head,seam,.003,[[s*.069,.076,-.086],[s*.066,.119,-.03],[s*.055,.126,.059],[s*.052,.078,.119]]);
  }
  cyl(head,black,0,-.075,-.141,.046,.062,half);
  ring(head,steel,0,-.075,-.173,.04,.004);
  cyl(head,seam,0,-.075,-.175,.03,.009,half);
  for(let i=-2;i<=2;i++) box(head,black,0,-.075+i*.009,-.181,.047-Math.abs(i)*.008,.005,.004);
  cyl(head,black,0,.108,-.068,.034,.136,half);
  cyl(head,accent,0,.108,-.121,.036,.02,half);
  ring(head,seam,0,.108,-.136,.032,.005);
  pipe(head,black,.012,[[.03,-.076,-.145],[.147,-.083,-.13],[.248,-.135,.026],[.218,-.123,.207],[.1,-.117,.258]],body);
  cyl(head,brass,.053,-.075,-.144,.016,.025,0,half);
  // 干衣、防寒领、浮力背心、肩带、胸扣、腰封。
  loft(body,suit,[[-.106,.08,.076,.05],[-.15,.19,.119,.055],[-.225,.224,.142,.054],
    [-.32,.209,.148,.051],[-.46,.174,.116,.046],[-.57,.156,.11,.046],
    [-.638,.185,.121,.052],[-.707,.183,.108,.053],[-.762,.142,.08,.058]],.84);
  loft(body,black,[[-.15,.154,.08,.155],[-.234,.237,.107,.158],[-.446,.219,.11,.158],[-.61,.187,.074,.153]],.65);
  loft(body,black,[[-.548,.185,.131,.046],[-.617,.19,.134,.046]],.72);
  box(body,steel,0,-.58,-.091,.094,.052,.014);
  box(body,black,0,-.58,-.1,.072,.036,.01);
  box(body,accent,0,-.58,-.107,.04,.018,.007);
  box(body,black,0,-.323,-.101,.274,.035,.02);
  box(body,steel,0,-.323,-.116,.055,.031,.019);
  cyl(body,seam,0,-.232,-.093,.036,.03,half);
  cyl(body,black,0,-.232,-.111,.027,.012,half);
  for (const s of [-1,1]) {
    const x=s*.096;
    loft(body,black,[[-.127,.034,.069,.041],[-.18,.034,.125,.033],[-.31,.032,.145,.042],
      [-.404,.03,.135,.041],[-.527,.027,.118,.048],[-.565,.029,.124,.046]],.38,s*.132);
    box(body,accent,s*.132,-.243,-.105,.047,.096,.012,.135);
    box(body,white,s*.132,-.271,-.115,.045,.012,.006,.135);
    box(body,seam,s*.132,-.366,-.099,.071,.036,.028);
    ring(body,steel,s*.132,-.405,-.114,.025,.005);
    box(body,panel,s*.18,-.526,.011,.068,.105,.138);
    pipe(body,accent,.005,[[s*.165,-.134,.103],[s*.19,-.135,.005],[s*.169,-.19,-.063],[s*.17,-.274,-.09]]);
    // 铝瓶、瓶阀、气路、双束带与瓶底保护套。
    loft(body,steel,[[-.164,.026,.026],[-.18,.06,.06],[-.207,.082,.082],[-.235,.088,.088],
      [-.652,.088,.088],[-.703,.083,.083],[-.726,.059,.059]],1,x,0,.271);
    cyl(body,black,x,-.146,.271,.028,.06);
    cyl(body,brass,x,-.127,.271,.021,.089,0,half);
    cyl(body,seam,x+s*.058,-.127,.271,.026,.034,0,half);
    cyl(body,accent,x+s*.074,-.127,.271,.025,.008,0,half);
    ring(body,steel,x,-.176,.271,.047,.006,half);
    for (const y of [-.294,-.536]) {
      cyl(body,black,x,y,.271,.091,.044);
      cyl(body,seam,x,y,.271,.092,.018);
      box(body,steel,x,y,.362,.042,.032,.009);
    }
    cyl(body,accent,x,-.616,.271,.089,.07);
    cyl(body,white,x,-.65,.271,.09,.011);
    cyl(body,black,x,-.696,.271,.089,.063);
    for (const y of [-.681,-.701,-.721]) ring(body,seam,x,y,.271,.089,.0025,half);
    pipe(body,black,.011,[[x,-.145,.244],[s*.191,-.135,.22],[s*.226,-.234,.138],[s*.204,-.411,.095],[s*.171,-.515,.012]]);
  }
  cyl(body,steel,0,-.127,.271,.016,.175,0,half);

  for (const s of [-1,1]) {
    const side=s<0?'Left':'Right';
    const arm=bone(body,side+'Shoulder',s*.223,-.206,.055);
    const elbow=bone(arm,side+'Elbow',0,-.301,0);
    const wrist=bone(elbow,side+'Wrist',0,-.257,0);
    oval(arm,panel,0,0,0,.176,.18,.184);
    loft(arm,suit,[[.03,.077,.079],[-.05,.082,.09],[-.178,.074,.076],[-.255,.06,.066],[-.305,.063,.062]]);
    cyl(arm,accent,0,-.08,0,.087,.047);
    cyl(arm,white,0,-.11,0,.084,.012);
    oval(elbow,black,0,0,0,.131,.136,.134);
    loft(elbow,panel,[[0,.06,.062],[-.066,.069,.076],[-.13,.065,.066],[-.222,.046,.049],[-.261,.047,.046]]);
    for (let i=0;i<3;i++) cyl(elbow,black,0,-.032-i*.019,0,.068+i*.002,.008);
    cyl(elbow,black,0,-.197,0,.058,.065);
    cyl(elbow,accent,0,-.239,0,.053,.021);
    if(s<0) {
      box(elbow,black,-.048,-.192,0,.042,.072,.088);
      box(elbow,0x4dc7c2,-.071,-.192,0,.006,.049,.065);
      for (let j=0;j<3;j++) box(elbow,steel,-.055,-.212+j*.02,-.044,.017,.01,.009);
    }
    oval(wrist,black,0,0,0,.089,.092,.082);
    loft(wrist,suit,[[0,.039,.04],[-.058,.038,.054],[-.103,.03,.05]],.67);
    oval(wrist,black,s*.026,-.057,0,.033,.089,.088);
    for(let j=0;j<4;j++) {
      const len=[.079,.091,.087,.066][j], z=(j-1.5)*.024;
      oval(wrist,black,-s*.008,-.096-len*.33,z,.032,len,.025,0,0,-s*.22);
      oval(wrist,panel,s*.022,-.091,z,.023,.031,.022);
      oval(wrist,black,-s*.029,-.097-len*.69,z,.044,.029,.023,0,0,s*.42);
    }
    oval(wrist,black,-s*.018,-.06,-.054,.04,.083,.035,.46,0,-s*.35);
    const hip=bone(body,side+'Hip',s*.103,-.693,.052);
    const knee=bone(hip,side+'Knee',0,-.43,0);
    const ankle=bone(knee,side+'Ankle',0,-.391,0);
    const blade=bone(ankle,side+'Fin',0,-.055,-.125);
    const tip=bone(blade,side+'FinTip',0,0,-.225);
    limbs.push({s,arm,elbow,wrist,hip,knee,ankle,blade,tip});
    loft(hip,suit,[[.035,.075,.098],[-.033,.104,.12],[-.153,.102,.113],[-.306,.079,.091],[-.43,.071,.076]]);
    box(hip,panel,s*.09,-.178,0,.05,.174,.15);
    box(hip,black,s*.106,-.129,0,.035,.058,.159);
    box(hip,accent,s*.124,-.131,0,.007,.019,.098);
    pipe(hip,seam,.004,[[s*.069,-.04,-.089],[s*.073,-.185,-.077],[s*.064,-.3,-.055],[s*.051,-.388,-.054]]);
    oval(knee,black,0,0,0,.156,.181,.164);
    oval(knee,panel,0,.01,-.057,.13,.171,.083);
    for(let j=-1;j<=1;j++) box(knee,black,0,j*.023,-.096,.089,.009,.009);
    loft(knee,suit,[[0,.069,.069],[-.084,.078,.09,.014],[-.151,.079,.089,.019],[-.262,.063,.068,.006],[-.356,.051,.057],[-.4,.05,.05]]);
    cyl(knee,black,0,-.31,0,.064,.051);
    cyl(knee,accent,0,-.301,0,.065,.025);
    loft(ankle,black,[[.063,.053,.064],[.001,.062,.085,-.02],[-.043,.065,.137,-.068],[-.081,.063,.14,-.069]],.65);
    box(ankle,seam,0,-.077,-.067,.125,.016,.26);
    pipe(ankle,seam,.009,[[-.063,-.032,-.08],[-.062,-.02,.013],[0,-.015,.065],[.062,-.02,.013],[.063,-.032,-.08]]);
    // 蹼面两段弯曲，凹槽、侧筋和反光条随蹼尖一起运动。
    loft(blade,black,[[0,.064,.009],[-.085,.081,.012],[-.23,.094,.008]],.42,0,0,0,half);
    loft(tip,panel,[[.009,.094,.008],[-.187,.111,.008],[-.238,.103,.005]],.4,0,0,0,half);
    box(tip,accent,0,.002,-.197,.213,.016,.046);
    for(const e of [-1,1]) {
      pipe(blade,accent,.009,[[e*.056,0,0],[e*.075,0,-.086],[e*.09,0,-.225]]);
      pipe(tip,accent,.008,[[e*.09,0,0],[e*.105,0,-.186],[e*.102,0,-.24]]);
      box(blade,seam,e*.038,.009,-.114,.009,.012,.223);
      box(tip,black,e*.038,.008,-.086,.01,.013,.177);
    }
  }
  // 手持灯随右腕走，筒身沿掌侧，灯头朝指尖方向。
  const torch=bone(limbs.find(l=>l.s>0).wrist,'HandLamp',-.043,-.075,0);
  cyl(torch,black,0,0,0,.023,.18);
  cyl(torch,brass,0,.073,0,.025,.016);
  cyl(torch,seam,0,-.078,0,.036,.056);
  for (const y of [-.065,-.077,-.089]) cyl(torch,steel,0,y,0,.038,.004);
  cyl(torch,glass,0,-.107,0,.031,.005);
  // 推进器与握把。
  cyl(dpv,panel,0,0,-.08,.107,.42,half);
  oval(dpv,black,0,0,-.281,.215,.21,.154);
  cyl(dpv,accent,0,0,-.246,.109,.052,half);
  cyl(dpv,black,0,0,.105,.131,.102,half);
  ring(dpv,steel,0,0,.161,.127,.008);
  for(let i=0;i<5;i++) box(dpv,seam,0,0,.16,.247,.011,.01,0,0,i*Math.PI/5);
  box(dpv,steel,0,.042,.086,.405,.033,.033);
  for(const s of [-1,1]) cyl(dpv,black,s*.177,.042,.086,.022,.105,0,half);

  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(joints,4));
  geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  geo.setIndex(indices);
  const mesh = new THREE.SkinnedMesh(geo,material);
  mesh.add(body,head,dpv);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.boundingSphere=new THREE.Sphere(v(0,0,0),2.3);
  mesh.receiveShadow=true;
  function setColor(hex) {
    const attr=geo.attributes.color, col=new THREE.Color(hex);
    for (const [a,b] of markers) for (let i=a;i<b;i++) attr.setXYZ(i,col.r,col.g,col.b);
    attr.needsUpdate=true;
  }
  return {mesh,body,head,dpv,torch,limbs,setColor};
}

