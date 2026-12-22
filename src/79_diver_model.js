function shadeDiver(shader) {
  shader.uniforms.dpvLabel={value:dpvRig.userData.stencil};
  shader.uniforms.dpvCarbon={value:dpvRig.userData.carbon};
  const varyings='varying vec3 vSurf, vBind; varying vec2 vLabel;\n';
  shader.vertexShader=varyings+'attribute vec3 surface;\n'+
    shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vSurf=surface; vBind=position; vLabel=uv;`);
  shader.fragmentShader=varyings+'uniform sampler2D dpvLabel, dpvCarbon;\n'+
    shader.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vSurf.x;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vSurf.y;')
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      if(vSurf.z>3.5) {
        diffuseColor.rgb*=texture2D(dpvCarbon,vLabel*vec2(5.,3.)).rgb*3.1;
      } else if(vSurf.z>2.5) {
        vec3 ink=texture2D(dpvLabel,vLabel).rgb;
        diffuseColor.rgb*=ink*ink;
      } else if(vSurf.z>1.5) {
        // 镀膜镜片随观察方向变色，亮度仍取自场景光。
        vec3 ray=reflect(-normalize(vViewPosition),normalize(vNormal));
        float band=smoothstep(-.16,.72,ray.y+.25*ray.x+vBind.y*13.);
        band+=.24*smoothstep(.024,.026,vBind.y-.16*vBind.x);
        diffuseColor.rgb=mix(vec3(.006,.017,.024),vec3(.15,.46,.54),band);
      } else if(vSurf.z>.5) {
        // 织纹固定在绑定姿态上，远处滤去细纹。
        vec2 uvCloth=vec2(vBind.x+.71*vBind.z,vBind.y-.62*vBind.z);
        vec2 thread=uvCloth*1780.;
        float fade=1.-smoothstep(1.,3.,length(fwidth(thread)));
        float weave=sin(thread.x+sin(thread.y))*sin(thread.y);
        vec3 fibre=fract(floor(vBind*640.)*vec3(.1031,.1030,.0973));
        fibre+=dot(fibre,fibre.yzx+33.33);
        float grain=fract((fibre.x+fibre.y)*fibre.z)-.5;
        diffuseColor.rgb*=1.+fade*(.23*weave+.38*grain);
      }`);
}

// 米制坐标，原点为双眼中点。所有零件在绑定姿势中合成一个带骨骼的网格，
// 软管在头和躯干之间混合权重，硬质装备与各自的骨骼刚性绑定。
// fallen：遗体用。推进器不带握把上的手，另备五个侧挂瓶、线轴、电池和荧光棒，各占一根骨骼，逐件显隐。
function buildDiverPattern(accent, title=false, fallen=false) {
  // 标题镜头只展示背挂双瓶。不要复制推进器、循环呼吸器与第一人称手套的全部顶点。
  const low=title && MOBILE_RENDER;
  const bones = [], positions = [], normals = [], colors = [], indices = [], joints = [], weights = [];
  const surfaces=[], texcoords=[];
  const black=0x10151a, seam=0x48545c, suit=0x242f38, panel=0x3b4b55, steel=0x99a8af;
  const brass=0xd59b49, white=0xcbd9d5, glass=0x163b47, half=Math.PI/2;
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
  const markers=[], tankMarks=[], limbs=[], pieces=[];
  const openRig=bone(body,'OpenKit'), loopRig=bone(body,'ClosedKit');
  const hoses=bone(head,'LoopHoses');
  // 单次绘制。surface.xy 是粗糙度、金属度，z 区分织物、镜片、铭牌和碳纤维。
  function append(parent,geo,color,matrix,other=null,mat=null) {
    if (title && (parent===dpv || parent===loopRig || parent===hoses)) return;
    const base=positions.length/3, col=new THREE.Color(color);
    if(mat && geo.attributes.color) col.multiplyScalar(.46);
    const {position:p, normal:n, uv, color:tint}=geo.attributes;
    const metallic=color===steel||color===brass;
    const kind=mat?.map===dpvRig.userData.carbon?4:mat?.map===dpvRig.userData.stencil?3:color===glass?2:
      color===suit||color===panel||tint?1:0;
    const rough=mat?.roughness ?? (metallic ? .31 : kind===2 ? .14 : kind===1 ? .82 : .59);
    const metal=mat?.metalness ?? (metallic ? .62 : kind===2 ? .32 : .035);
    const normalMatrix=new THREE.Matrix3().getNormalMatrix(matrix), tmp=v();
    for(let i=0;i<p.count;i++) {
      tmp.fromBufferAttribute(p,i).applyMatrix4(matrix);
      positions.push(tmp.x,tmp.y,tmp.z);
      tmp.fromBufferAttribute(n,i).applyNormalMatrix(normalMatrix);
      normals.push(tmp.x,tmp.y,tmp.z);
      if(tint) colors.push(col.r*tint.getX(i),col.g*tint.getY(i),col.b*tint.getZ(i));
      else colors.push(col.r,col.g,col.b);
      surfaces.push(rough,metal,kind);
      texcoords.push(uv?.getX(i)||0,uv?.getY(i)||0);
      const w=other?smooth(.18,.9,uv.getX(i)):0;
      joints.push(parent.userData.index,other?.userData.index||0,0,0);
      weights.push(1-w,w,0,0);
    }
    if (color===accent) markers.push([base,base+p.count]);
    const last=pieces[pieces.length-1];
    if(last?.bone!==parent) pieces.push({bone:parent,start:indices.length});
    const mirrored=matrix.determinant()<0;
    const index=i=>base+(geo.index?geo.index.getX(i):i);
    for(let i=0;i<(geo.index?.count??p.count);i+=3) {
      indices.push(index(i),index(i+(mirrored?2:1)),index(i+(mirrored?1:2)));
    }
  }
  function add(parent,geo,color,x=0,y=0,z=0,rx=0,ry=0,rz=0,other=null) {
    const matrix=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx,ry,rz));
    matrix.setPosition(x,y,z).premultiply(parent.matrixWorld);
    append(parent,geo,color,matrix,other);
    geo.dispose();
  }
  // 从第一人称装备取局部几何，不复制相机的缩放、视野补偿和手臂。
  function bake(parent,node,matrix=parent.matrixWorld) {
    if (node===dpvRig.userData.propHub || dpvRig.userData.hands.some(h=>node===h.forearmGroup)) return;
    node.updateMatrix();
    const local=matrix.clone().multiply(node.matrix);
    if(node.isMesh) {
      const m=node.material;
      const color=m.isMeshBasicMaterial?0x293d44:m.map===dpvRig.userData.stencil?0xffffff:m.color;
      append(parent,node.geometry,color,local,null,m);
    }
    for(const child of node.children) bake(parent,child,local);
  }
  const oval=(b,c,x,y,z,w,h,l,...r)=>add(b,new THREE.SphereGeometry(.5,low?9:16,low?6:12).scale(w,h,l),c,x,y,z,...r);
  const box=(b,c,x,y,z,w,h,l,...r)=>add(b,new THREE.BoxGeometry(w,h,l),c,x,y,z,...r);
  const cyl=(b,c,x,y,z,r,h,rx=0,rz=0)=>add(b,new THREE.CylinderGeometry(r,r,h,low?10:24),c,x,y,z,rx,0,rz);
  const ring=(b,c,x,y,z,r,t,rx=0,ry=0)=>add(b,new THREE.TorusGeometry(r,t,low?4:8,low?12:28),c,x,y,z,rx,ry);
  function pipe(b,c,r,points,other=null) {
    const curve=new THREE.CatmullRomCurve3(points.map(a=>v(...a)));
    add(b,new THREE.TubeGeometry(curve,Math.max(8,points.length*(low?2:4)),r,low?5:8),c,0,0,0,0,0,0,other);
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
  // 面罩沿眉弓外展，内缘给鼻袋让位。三道不同的倒角分别形成硅胶裙、压框与镀膜镜片。
  loft(head,suit,[[.134,.015,.023,.026],[.129,.044,.055,.024],[.114,.068,.083,.021],
    [.089,.086,.103,.019],[.056,.097,.114,.018],[.015,.101,.119,.017],
    [-.023,.099,.117,.016],[-.052,.091,.111,.013],[-.083,.08,.103,.007],
    [-.107,.067,.09,-.005],[-.126,.051,.07,-.016],[-.132,.033,.044,-.035]],.91);
  oval(body,suit,0,-.137,.038,.174,.202,.182);
  for(let i=0;i<4;i++) cyl(body,i===1?seam:black,0,-.117-i*.009,.04,.089+i*.006,.011);
  loft(head,black,[[.019,.015,.012,-.111],[-.015,.018,.026,-.12],[-.04,.03,.029,-.128],
    [-.051,.031,.02,-.128],[-.06,.022,.01,-.124]],.72);
  for (const s of [-1,1]) {
    for(const [c,scale,z,d,b] of [[black,1.18,-.128,.042,.005],[seam,1.08,-.134,.011,.002],
      [black,1,-.137,.007,.002],[glass,.925,-.141,.003,.001]]) {
      const lens=new THREE.Shape();
      lens.moveTo(-.039,.015);
      lens.bezierCurveTo(-.04,.039,.019,.037,.037,.029);
      lens.bezierCurveTo(.049,.024,.043,-.022,.027,-.032);
      lens.bezierCurveTo(.006,-.046,-.019,-.044,-.025,-.031);
      lens.quadraticCurveTo(-.035,-.016,-.039,.015);
      const geo=new THREE.ExtrudeGeometry(lens,{depth:d,bevelThickness:b,bevelSize:b,bevelSegments:2,curveSegments:7});
      const m=new THREE.Matrix4().makeRotationY(-s*.21).scale(v(s*scale,scale,1)).setPosition(s*.047,.009,z);
      append(head,geo,c,m);
      geo.dispose();
    }
    // 快调扣和绕过枕骨的分叉镜带。
    box(head,black,s*.099,.01,-.061,.014,.039,.076,0,s*.18);
    box(head,seam,s*.107,.01,-.066,.008,.029,.032);
    box(head,black,s*.111,.01,-.066,.007,.022,.022);
    for(let i=-1;i<=1;i++) box(head,accent,s*.115,.01,-.066+i*.005,.002,.016,.002);
    for(const e of [-1,1]) {
      pipe(head,black,.0065,[[s*.102,.01+e*.006,-.056],[s*.103,.012+e*.01,.024],
        [s*.081,.012+e*.021,.097],[s*.04,.011+e*.026,.13],[0,.01+e*.026,.136]]);
      pipe(head,seam,.0014,[[s*(.063+e*.003),.053,-.078],[s*(.06+e*.003),.098,-.047],
        [s*(.054+e*.003),.122,.018],[s*(.049+e*.003),.108,.089],[s*(.045+e*.003),.06,.122]]);
    }
    oval(head,black,s*.096,-.021,.031,.021,.075,.064);
    for(let i=-1;i<=1;i++) box(head,seam,s*.107,-.022+i*.008,.031,.002,.002,.021,.15);
    pipe(head,black,.012,[[0,-.087,-.131],[s*.035,-.09,-.132],[s*.066,-.084,-.124]]);
    cyl(head,seam,s*.064,-.085,-.125,.014,.007,0,half);
  }
  // 二级头、排气导流翼、放射状排水孔和中央排气按钮。
  cyl(head,black,0,-.076,-.138,.042,.058,half);
  for(const [c,r,z] of [[seam,.042,-.162],[steel,.039,-.168],[black,.036,-.171],[seam,.02,-.174]])
    ring(head,c,0,-.076,z,r,.0024);
  cyl(head,black,0,-.076,-.172,.034,.009,half);
  for(let i=0;i<18;i++) {
    const a=i*Math.PI/9;
    box(head,seam,.027*Math.cos(a),-.076+.027*Math.sin(a),-.177,.014,.0026,.003,0,0,a+.22);
  }
  cyl(head,seam,0,-.076,-.178,.018,.006,half);
  cyl(head,black,0,-.076,-.182,.014,.004,half);
  for(let i=0;i<3;i++) box(head,accent,.005-i*.005,-.076,-.184,.002,.013,.001,0,0,.46);
  // 头灯散热环和凹面反射杯。
  cyl(head,black,0,.106,-.074,.03,.124,half);
  for(let i=0;i<5;i++) ring(head,i===4?accent:seam,0,.106,-.089-i*.009,.03,.002);
  ring(head,steel,0,.106,-.136,.028,.002);
  cyl(head,0x183038,0,.106,-.136,.026,.002,half);
  for(const x of [-.011,0,.011]) cyl(head,steel,x,.106,-.138,.004,.001,half);
  const regulator=bone(head,'OpenHose');
  pipe(regulator,black,.009,[[.032,-.073,-.144],[.125,-.076,-.132],[.205,-.118,-.02],[.189,-.105,.172],[.1,-.127,.257]],body);
  for(let i=0;i<8;i++) cyl(regulator,i<2?brass:seam,.043+i*.006,-.073,-.143+i*.0006,.014-i*.00045,.004,0,half);
  // 裁片横截面以毫米标注。沿肢体插值，肘、膝用连续皮肤权重；褶峰随周向偏转。
  function garment(b,next,profiles,folds,s=1) {
    const pos=[],ix=[],tints=[],blend=[],N=low?14:36;
    const top=profiles[0][0],bottom=profiles[profiles.length-1][0];
    const rows=Math.ceil((top-bottom)/(low?14:4.8));
    const textile=new THREE.Color(suit),reinforced=new THREE.Color(panel);
    let k=1;
    for(let i=0;i<=rows;i++) {
      const y=lerp(top,bottom,i/rows);
      while(k<profiles.length-1 && profiles[k][0]>y) k++;
      const a=profiles[k-1],c=profiles[k],t=(y-a[0])/(c[0]-a[0]);
      const rx=lerp(a[1],c[1],t),rz=lerp(a[2],c[2],t),z=lerp(a[3],c[3],t);
      for(let j=0;j<N;j++) {
        const u=j*2*Math.PI/N,cs=Math.cos(u),sn=Math.sin(u);
        let dr=1.3*Math.sin(7*u+y*.023)+.9*Math.sin(11*u-y*.034),shade=.94;
        for(const [h,depth,w,tilt,phase] of folds) {
          const d=(y-h+tilt*Math.sin(u+phase)+4*Math.sin(3*u+phase))/w;
          if(Math.abs(d)>3.4) continue;
          const amount=depth*Math.max(0,.42+.33*Math.cos(2*u-phase)+.19*Math.sin(3*u+h*.094));
          const valley=Math.exp(-d*d);
          dr+=amount*(.8*Math.exp(-((d-1.32)**2))-valley);
          shade*=1-.55*valley*amount/depth;
        }
        const joint=next?next.position.y*1000:0;
        const seamLine=Math.abs(sn+.45+.12*Math.sin(y*.016));
        const insert=next?cs*s>.25 && sn>-.45+.12*Math.sin(-y*.016):y>-265;
        if(seamLine<.07 && s*cs>0) {dr+=1.3;shade*=1.38;}
        const col=insert?reinforced:textile;
        if(next) shade*=.66+.34*smooth(0,55,Math.abs(joint-y));
        else shade*=.55+.45*smooth(0,45,Math.abs(Math.abs(rx*cs)-132));
        tints.push(col.r*shade,col.g*shade,col.b*shade);
        pos.push((rx+dr)*cs*.001,y*.001,(z+(rz+dr)*sn)*.001);
        blend.push(next?smooth(-67,67,joint-y):0);
        if(i) {
          const p=(i-1)*N+j,q=(i-1)*N+(j+1)%N;
          ix.push(p,q,p+N,q,q+N,p+N);
        }
      }
    }
    for(let j=1;j<N-1;j++) ix.push(0,j+1,j,rows*N,rows*N+j,rows*N+j+1);
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
    geo.setIndex(ix);geo.computeVertexNormals();
    const start=weights.length;
    add(b,geo,0xffffff);
    if(next) blend.forEach((w,i)=>{
      joints[start+4*i+1]=next.userData.index;
      weights[start+4*i]=1-w;
      weights[start+4*i+1]=w;
    });
  }
  // 防水拉链由左肩斜跨至右腰。领口与腰带覆盖衣片边界。
  garment(body,null,[[-105,65,68,48],[-131,158,91,53],[-163,206,120,56],[-236,221,146,54],
    [-290,212,150,51],[-371,191,133,48],[-461,174,116,46],[-532,171,114,46],
    [-581,166,112,49],[-635,187,121,52],[-698,181,112,53],[-745,146,87,55],[-771,62,53,52]],
    [[-174,5,8,13,2],[-266,4,6,18,3],[-387,7,11,21,1],[-427,9,10,24,3],
     [-469,7,9,-16,2],[-498,10,8,22,1],[-532,8,9,-15,4],[-640,7,9,-17,1],[-673,5,10,23,3]]);
  const zip=[[-.16,-.159,-.04],[-.09,-.225,-.099],[0,-.339,-.103],[.071,-.437,-.074],[.136,-.536,-.042]];
  pipe(body,black,.013,zip);
  pipe(body,seam,.003,zip.map(([x,y,z])=>[x,y,z-.012]));
  for(const s of [-1,1]) {
    // 圆弧马蹄气囊，滚边沿外侧返回背板。
    const path=[[s*.057,-.168,.193],[s*.167,-.19,.174],[s*.213,-.289,.156],
      [s*.211,-.428,.161],[s*.197,-.538,.17],[s*.153,-.6,.165],[s*.069,-.576,.155]];
    pipe(body,black,.062,path);
    pipe(body,seam,.003,path.map(([x,y,z])=>[x,y,z+.061]));
  }
  loft(body,black,[[-.15,.154,.08,.155],[-.234,.237,.107,.158],[-.446,.219,.11,.158],[-.61,.187,.074,.153]],.65);
  loft(body,black,[[-.548,.185,.131,.046],[-.617,.19,.134,.046]],.72);
  box(body,steel,0,-.58,-.091,.094,.052,.014);
  box(body,black,0,-.58,-.1,.072,.036,.01);
  box(body,accent,0,-.58,-.107,.04,.018,.007);
  box(body,black,0,-.323,-.101,.274,.035,.02);
  box(body,seam,0,-.323,-.116,.064,.036,.018);
  box(body,black,0,-.323,-.126,.041,.029,.008);
  for(const s of [-1,1]) {
    box(body,steel,s*.025,-.323,-.126,.005,.026,.006);
    box(body,seam,0,-.323+s*.009,-.131,.034,.003,.004);
  }
  cyl(body,seam,0,-.232,-.093,.036,.03,half);
  cyl(body,black,0,-.232,-.111,.03,.019,half);
  ring(body,steel,0,-.232,-.12,.024,.002);
  cyl(body,seam,0,-.232,-.122,.017,.008,half);
  for(let j=0;j<5;j++) box(body,black,0,-.242+j*.005,-.127,.021,.002,.002);
  pipe(body,black,.006,[[-.02,-.232,-.112],[-.077,-.227,-.108],[-.098,-.177,-.075],[-.115,-.127,.07],[-.119,-.139,.212]]);
  cyl(body,brass,-.043,-.232,-.112,.011,.031,0,half);
  for (const s of [-1,1]) {
    const x=s*.096;
    loft(body,black,[[-.127,.034,.069,.041],[-.18,.034,.125,.033],[-.31,.032,.145,.042],
      [-.404,.03,.135,.041],[-.527,.027,.118,.048],[-.565,.029,.124,.046]],.38,s*.132);
    // 织带包边、反光段、梯扣和弯折 D 环。
    const strap=s*.132;
    for(const e of [-1,1]) {
      pipe(body,seam,.0018,[[strap+e*.026,-.144,-.049],[strap+e*.026,-.201,-.1],
        [strap+e*.026,-.306,-.105],[strap+e*.026,-.395,-.094],[strap+e*.023,-.555,-.073]]);
      box(body,steel,strap+e*.031,-.361,-.107,.005,.031,.009);
      box(body,seam,strap,-.361+e*.013,-.107,.062,.005,.009);
    }
    for(let j=0;j<3;j++) box(body,j===2?white:accent,strap,-.217-j*.023,-.105,.04,.015,.004,.047,0,s*.23);
    box(body,black,strap,-.365,-.106,.049,.024,.009);
    pipe(body,steel,.004,[[strap-.02,-.374,-.108],[strap-.021,-.395,-.121],
      [strap,-.41,-.13],[strap+.021,-.395,-.121],[strap+.02,-.374,-.108]]);
    loft(body,black,[[-.473,.019,.048],[-.488,.034,.063],[-.553,.036,.064],[-.573,.031,.058]],.45,s*.178,0,.012);
    cyl(body,seam,s*.193,-.48,.015,.028,.014);
    pipe(body,accent,.0025,[[s*.165,-.134,.103],[s*.181,-.138,.005],[s*.167,-.19,-.063],[s*.164,-.274,-.09]]);
    // CCR 背架中间是吸收罐，两侧是独立小瓶。闭路双管从咬嘴绕过肩膀。
    const bx=s*.148;
    cyl(loopRig,steel,bx,-.416,.266,.058,.39);
    for (const y of [-.222,-.61]) oval(loopRig,seam,bx,y,.266,.116,.078,.116);
    cyl(loopRig,brass,bx,-.178,.266,.02,.053);
    for (const y of [-.29,-.53]) cyl(loopRig,black,bx,y,.266,.06,.038);
    cyl(loopRig,s>0?0x5ac398:accent,bx,-.385,.266,.059,.072);
    const loop=new THREE.CatmullRomCurve3([v(s*.025,-.076,-.142),v(s*.133,-.098,-.136),
      v(s*.185,-.105,-.02),v(s*.156,-.103,.145),v(s*.068,-.16,.293)]);
    const bellows=new THREE.TubeGeometry(loop,144,.026,12);
    const {position:p,uv}=bellows.attributes;
    for(let i=0;i<p.count;i++) {
      const t=uv.getX(i),a=loop.getPointAt(t);
      const pt=v().fromBufferAttribute(p,i).sub(a).multiplyScalar(1+.095*Math.cos(72*Math.PI*t)).add(a);
      p.setXYZ(i,pt.x,pt.y,pt.z);
    }
    bellows.computeVertexNormals();
    add(hoses,bellows,black,0,0,0,0,0,0,loopRig);
    cyl(hoses,seam,s*.076,-.087,-.142,.03,.034,0,half);
    // 铝瓶、瓶阀、气路、双束带与瓶底保护套。
    loft(openRig,steel,[[-.164,.026,.026],[-.18,.06,.06],[-.207,.082,.082],[-.235,.088,.088],
      [-.652,.088,.088],[-.703,.083,.083],[-.726,.059,.059]],1,x,0,.271);
    cyl(openRig,black,x,-.146,.271,.028,.06);
    cyl(openRig,brass,x,-.127,.271,.021,.089,0,half);
    cyl(openRig,seam,x+s*.058,-.127,.271,.026,.034,0,half);
    cyl(openRig,accent,x+s*.074,-.127,.271,.023,.008,0,half);
    cyl(openRig,black,x+s*.079,-.127,.271,.017,.004,0,half);
    cyl(openRig,steel,x+s*.082,-.127,.271,.007,.004,0,half);
    for(let i=0;i<12;i++) {
      const a=i*Math.PI/6;
      box(openRig,black,x+s*.059,-.127+.026*Math.cos(a),.271+.026*Math.sin(a),.029,.005,.006,a);
    }
    cyl(openRig,seam,x,-.129,.305,.026,.039,half);
    ring(openRig,steel,x,-.129,.323,.025,.003);
    cyl(openRig,black,x,-.129,.328,.018,.012,half);
    cyl(openRig,brass,x,-.129,.336,.009,.008,half);
    ring(openRig,steel,x,-.176,.271,.047,.006,half);
    for (const y of [-.294,-.536]) {
      cyl(openRig,black,x,y,.271,.091,.044);
      cyl(openRig,seam,x,y,.271,.092,.018);
      box(openRig,steel,x,y,.362,.048,.033,.009);
      box(openRig,black,x,y,.367,.037,.025,.005);
      box(openRig,seam,x,y,.371,.027,.028,.005);
      cyl(openRig,steel,x,y,.376,.006,.006,half);
    }
    cyl(openRig,accent,x,-.626,.271,.089,.041);
    cyl(openRig,white,x,-.65,.271,.09,.011);
    cyl(openRig,black,x,-.696,.271,.089,.063);
    for (const y of [-.681,-.701,-.721]) ring(openRig,seam,x,y,.271,.089,.0025,half);
    pipe(openRig,black,.011,[[x,-.145,.244],[s*.191,-.135,.22],[s*.226,-.234,.138],[s*.204,-.411,.095],[s*.171,-.515,.012]]);
  }
  cyl(openRig,steel,0,-.127,.271,.016,.175,0,half);

  for (const s of [-1,1]) {
    const side=s<0?'Left':'Right';
    const arm=bone(body,side+'Shoulder',s*.223,-.206,.055);
    const elbow=bone(arm,side+'Elbow',0,-.301,0);
    const wrist=bone(elbow,side+'Wrist',0,-.257,0);
    garment(arm,elbow,[[89,6,8,0],[83,34,33,0],[65,59,61,1],[36,74,78,1],[4,81,84,0],
      [-64,78,81,0],[-115,75,76,-2],[-162,72,75,-3],[-224,63,66,1],[-274,57,61,2],
      [-304,60,65,3],[-351,64,66,0],[-390,62,64,-3],[-457,51,52,-4],[-521,39,42,0],[-559,32,32,0]],
      [[-35,5,7,12,s],[-138,6,9,11,2],[-183,5,8,-14,1],[-227,7,7,16,s],
       [-256,9,7,-11,2],[-281,7,7,13,1],[-314,8,8,-15,s],[-343,6,8,13,4],
       [-385,4,7,11,1],[-424,7,9,-15,1],[-450,6,7,-11,4]],s);
    loft(arm,black,[[-.059,.082,.085],[-.069,.084,.087],[-.111,.08,.083],[-.119,.078,.081]]);
    loft(arm,accent,[[-.071,.085,.088],[-.093,.083,.086]]);
    loft(arm,white,[[-.098,.082,.085],[-.104,.081,.084]]);
    // 橡胶腕封、压环与双表带。
    loft(elbow,black,[[-.153,.058,.061],[-.168,.056,.058],[-.216,.046,.047],[-.245,.043,.044],[-.264,.034,.036]]);
    for(const [y,r,c] of [[-.164,.058,seam],[-.211,.051,seam],[-.228,.047,black],
      [-.239,.046,accent],[-.247,.045,black]]) cyl(elbow,c,0,y,0,r,.009);
    if(s<0) {
      box(elbow,black,-.047,-.189,0,.029,.069,.082);
      box(elbow,seam,-.062,-.189,0,.006,.059,.072);
      box(elbow,0x092328,-.066,-.189,0,.003,.049,.065);
      for(let j=0;j<4;j++) box(elbow,0x65caca,-.068,-.203+j*.009,.012,.001,.003,.017+j*.006);
      for(let j=0;j<3;j++) cyl(elbow,steel,-.053,-.209+j*.02,-.042,.005,.006,half);
    }
    const glove=bone(wrist,side+'Glove');
    const grip=dpvRig.userData.hands.find(h=>h.side===s).wPosInDpv;
    const handMatrix=new THREE.Matrix4();
    // 中性掌轴 -Z 转向下垂的 -Y，再将手背转向身体外侧。
    handMatrix.makeRotationFromEuler(new THREE.Euler(half,0,s*half,'ZXY')).invert();
    if(title) oval(glove,black,0,-.069,0,.091,.153,.063);
    else for(const child of SwimStroke.glove(s).children) bake(glove,child,glove.matrixWorld.clone().multiply(handMatrix));
    const hip=bone(body,side+'Hip',s*.103,-.693,.052);
    const knee=bone(hip,side+'Knee',0,-.43,0);
    const ankle=bone(knee,side+'Ankle',0,-.391,0);
    const blade=bone(ankle,side+'Fin',0,-.055,-.125);
    const tip=bone(blade,side+'FinTip',0,0,-.225);
    limbs.push({s,arm,elbow,wrist,glove,grip,hip,knee,ankle,blade,tip});
    garment(hip,knee,[[58,55,75,1],[0,92,113,2],[-57,101,119,0],[-147,97,109,-4],
      [-250,86,98,-6],[-344,75,83,-3],[-408,70,76,0],[-443,71,76,1],[-489,69,78,8],
      [-561,74,84,15],[-614,73,79,15],[-688,59,66,7],[-753,52,55,3],[-824,46,49,1]],
      [[-64,7,9,22,1],[-96,6,9,-27,2],[-181,5,9,24,1],[-263,6,8,-18,s],[-308,7,10,21,3],
       [-354,8,9,-18,1],[-396,8,10,19,s],[-434,9,9,-12,3],[-469,7,8,-14,3],
       [-526,6,10,17,s],[-647,6,9,14,3],[-695,7,10,-12,3],[-782,6,8,8,1]],s);
    // 立体风琴袋、压盖和拉环。
    loft(hip,black,[[-.098,.023,.065],[-.12,.032,.081],[-.244,.038,.074],[-.267,.028,.062]],.44,s*.095);
    loft(hip,panel,[[-.097,.029,.067],[-.12,.032,.083],[-.156,.032,.081],[-.168,.027,.052]],.43,s*.108);
    box(hip,black,s*.14,-.143,0,.006,.043,.042);
    box(hip,accent,s*.144,-.143,0,.003,.012,.041);
    ring(hip,steel,s*.143,-.176,0,.012,.0025,0,half);
    loft(knee,black,[[.092,.039,.018],[.068,.064,.031],[.012,.07,.04],[-.062,.056,.028],[-.103,.032,.015]],.76,0,0,-.059);
    for(let j=-3;j<=3;j++) {
      const w=.054-.004*Math.abs(j),y=j*.019,z=-.099+.005*Math.abs(j);
      pipe(knee,panel,.0055,[[-w,y,z+.017],[0,y-.006,z],[w,y,z+.017]]);
    }
    cyl(knee,black,0,-.309,0,.061,.044);
    cyl(knee,accent,0,-.312,0,.062,.012);
    loft(ankle,black,[[.063,.053,.064],[.001,.062,.085,-.02],[-.043,.065,.137,-.068],[-.081,.063,.14,-.069]],.65);
    loft(ankle,0x1e262b,[[-.066,.064,.139],[-.075,.066,.14],[-.083,.064,.136]],.62,0,0,-.069);
    for(let i=0;i<9;i++) box(ankle,black,0,-.084,.031-i*.025,.112-.002*Math.abs(i-4),.007,.013);
    for(const e of [-1,1]) {
      cyl(ankle,black,e*.061,-.027,-.074,.021,.013,0,half);
      cyl(ankle,steel,e*.069,-.027,-.074,.012,.004,0,half);
    }
    pipe(ankle,seam,.009,[[-.063,-.032,-.08],[-.062,-.02,.013],[0,-.015,.065],[.062,-.02,.013],[.063,-.032,-.08]]);
    // 一体模压蹼面。外侧导轨抬高，中间两道纵向折槽，末端向内收出鱼尾弧。
    const contour=[[-1,.47],[-.99,1],[-.91,1],[-.85,.56],[-.51,.48],[-.44,.75],[-.37,.42],
      [0,.28],[.37,.42],[.44,.75],[.51,.48],[.85,.56],[.91,1],[.99,1],[1,.47]];
    const section=contour.concat(contour.slice().reverse().map(([x,h])=>[x,-h*.78]));
    const N=section.length, pos=[],ix=[],start=weights.length;
    for(let i=0;i<=32;i++) {
      const t=i/32,w=.06+.051*Math.sin(t*1.52)-.008*smooth(.91,1,t);
      for(let j=0;j<N;j++) {
        const [u,h]=section[j];
        const z=-.465*t+(.032*(1-u*u)+.008*Math.pow(u,12))*t**6;
        pos.push(u*w,h*(.023-.014*t)+.011*(u*u-1)*Math.sin(Math.PI*t),z);
        const p=i*N+j,q=i*N+(j+1)%N;
        if(i) ix.push(p-N,q-N,p,q-N,q,p);
        if(Math.abs(u)>.89 || (i>=28 && i<=30)) markers.push([start/4+p,start/4+p+1]);
      }
    }
    for(let i=0;i<contour.length-1;i++) {
      const j=N-i-1,k=32*N;
      ix.push(i,j,i+1,j,j-1,i+1,k+i,k+i+1,k+j,k+j,k+i+1,k+j-1);
    }
    const fin=new THREE.BufferGeometry();
    fin.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    fin.setIndex(ix);fin.computeVertexNormals();
    add(blade,fin,0x242d32);
    for(let j=0;j<pos.length/3;j++) {
      const w=smooth(.15,.305,-pos[3*j+2]);
      joints[start+4*j+1]=tip.userData.index;
      weights[start+4*j]=1-w;
      weights[start+4*j+1]=w;
    }
  }
  const light=handLight.userData;
  const torch=bone(limbs[0].wrist,'HandLamp',-light.wrist.x,-light.wrist.z,light.wrist.y);
  const lampMatrix=torch.matrixWorld.clone().multiply(new THREE.Matrix4().makeRotationX(-half));
  if(title) {
    oval(torch,black,0,-.05,-.03,.106,.139,.096);
    const p=light.lensLocal;
    cyl(torch,black,p.x,p.z+.085,-p.y,.042,.18);
    cyl(torch,steel,p.x,p.z,-p.y,.044,.011);
  } else {
    bake(torch,light.glove,lampMatrix);
    bake(torch,light.lightBody,lampMatrix);
  }
  const hub=dpvRig.userData.propHub;
  const rotor=bone(dpv,'Propeller',0,0,hub.position.z);
  const leftLamp=bone(limbs[0].wrist,'LeftLamp',0,-.105,0);
  if(!title) for(const child of dpvRig.children) if(fallen ? !dpvRig.userData.hands.some(h=>h.gripFrame===child) : child!==dpvRig.userData.hands[0].gripFrame) bake(dpv,child);
  if(!title) for(const child of hub.children) bake(rotor,child);

  loft(loopRig,panel,[[-.14,.077,.055],[-.19,.097,.085],[-.63,.097,.085],[-.66,.08,.063]],.5,0,0,.293);
  for (const y of [-.22,-.58]) box(loopRig,seam,0,y,.378,.17,.024,.009);
  box(loopRig,black,0,-.384,.379,.136,.252,.012);
  for(let j=0;j<9;j++) box(loopRig,seam,0,-.344-j*.017,.388,.109,.006,.011,-.29);
  for(const s of [-1,1]) {
    pipe(loopRig,steel,.006,[[s*.067,-.181,.351],[s*.079,-.224,.39],[s*.079,-.574,.39],[s*.067,-.626,.355]]);
    for(const y of [-.22,-.58]) cyl(loopRig,black,s*.049,y,.388,.008,.01,half);
  }
  box(loopRig,accent,0,-.294,.386,.095,.03,.008);
  for(let j=-1;j<2;j++) box(loopRig,black,j*.014,-.294,.391,.007,.022,.003,0,0,.46);
  if(fallen) looseGear();
  function looseGear() {
    // 侧挂瓶：两肋、两髋和尾挂。原点在瓶阀，瓶身朝脚。
    [[-.36,-.2,-.035,-.06],[.36,-.2,-.035,.06],[-.53,-.4,-.05,-.16],[.53,-.4,-.05,.16],[.04,-.83,.17,.08]].forEach(([x,y,z,turn],i)=>{
      const b=bone(body,'LooseTank'+i,x,y,z), s=x<0?-1:1;
      b.rotation.z=turn; b.updateWorldMatrix(true,false);
      loft(b,steel,[[-.018,.022,.022],[-.034,.05,.05],[-.058,.07,.07],[-.085,.077,.077],[-.49,.077,.077],[-.535,.071,.071],[-.553,.05,.05]]);
      cyl(b,black,0,-.006,0,.025,.05);
      cyl(b,brass,0,.022,0,.019,.066,0,half);
      cyl(b,seam,s*.05,.022,0,.024,.03,0,half);
      for(let j=0;j<10;j++) {
        const a=j*Math.PI/5;
        box(b,black,s*.05,.022+.023*Math.cos(a),.023*Math.sin(a),.026,.005,.006,a);
      }
      cyl(b,seam,0,.026,-.036,.025,.042,half);
      ring(b,steel,0,.026,-.056,.024,.003);
      cyl(b,brass,0,.026,-.061,.01,.01,half);
      const from=positions.length/3;
      cyl(b,white,0,-.2,0,.0785,.12);
      tankMarks.push([from,positions.length/3]);
      for(const h of [-.262,-.138]) cyl(b,black,0,h,0,.0795,.008);
      for(const h of [-.105,-.43]) {
        cyl(b,black,0,h,0,.081,.032);
        box(b,steel,-s*.082,h,0,.012,.026,.034);
        ring(b,steel,-s*.1,h,0,.017,.003,0,half);
      }
      cyl(b,black,0,-.53,0,.079,.05);
      for(const h of [-.515,-.545]) ring(b,seam,0,h,0,.079,.0022,half);
      // 压力表短管和盘在瓶身上的中压管，二级头压在弹力绳下。
      pipe(b,black,.0065,[[0,.026,-.05],[-s*.03,-.03,-.085],[-s*.022,-.1,-.088]]);
      cyl(b,black,-s*.02,-.13,-.088,.027,.018,half);
      ring(b,steel,-s*.02,-.13,-.098,.025,.0022);
      cyl(b,0xb9c6c4,-s*.02,-.13,-.098,.023,.002,half);
      pipe(b,black,.0075,[[0,.03,-.05],[s*.06,-.02,-.075],[s*.052,-.2,-.078],[s*.034,-.38,-.079],[0,-.415,-.082],[-s*.034,-.36,-.08],[-s*.03,-.27,-.082]]);
      cyl(b,black,-s*.024,-.24,-.094,.031,.034,half);
      ring(b,seam,-s*.024,-.24,-.112,.028,.0025);
    });
    const reel=bone(body,'LooseReel',.2,-.63,-.06);
    reel.rotation.set(.5,.4,.3); reel.updateWorldMatrix(true,false);
    cyl(reel,brass,0,0,0,.034,.036);
    for(const h of [-.021,.021]) { cyl(reel,black,0,h,0,.05,.005); ring(reel,accent,0,h,0,.048,.003,half); }
    for(let j=0;j<9;j++) ring(reel,j%2?0xd9a24a:0xb77f2f,0,-.015+j*.0037,0,.036,.0024,half);
    pipe(reel,steel,.0045,[[0,.03,0],[.045,.034,0],[.07,.01,0],[.07,-.03,0]]);
    cyl(reel,black,.07,-.045,0,.011,.05);
    const cell=bone(body,'LooseBattery',-.2,-.62,-.05);
    cell.rotation.set(.2,0,.35); cell.updateWorldMatrix(true,false);
    cyl(cell,black,0,0,0,.025,.1); cyl(cell,accent,0,-.012,0,.0255,.044); cyl(cell,steel,0,.053,0,.012,.008);
    for(const h of [-.046,.046]) ring(cell,seam,0,h,0,.0245,.002,half);
    const glow=bone(body,'LooseGlow',.13,-.47,-.13);
    glow.rotation.z=.5; glow.updateWorldMatrix(true,false);
    for(let j=0;j<3;j++) { cyl(glow,0x3f8d48,(j-1)*.022,0,0,.0085,.12); cyl(glow,black,(j-1)*.022,.064,0,.0095,.014); }
    box(glow,black,0,.02,0,.07,.012,.022);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('surface',new THREE.Float32BufferAttribute(surfaces,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(texcoords,2));
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(joints,4));
  geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  geo.setIndex(indices);
  return {geo,bones,limbs,markers,tankMarks,pieces};
}

// 同一房间只建模一次。顶点、法线和蒙皮数据共享，姿势、队色和可见索引独立。
function buildDiverModel(material,accent,pattern) {
  const geo=new THREE.BufferGeometry();
  const {markers,pieces}=pattern;
  for(const [name,attr] of Object.entries(pattern.geo.attributes)) {
    geo.setAttribute(name,name==='color'?attr.clone():attr);
  }
  geo.setIndex(pattern.geo.index.clone().setUsage(THREE.DynamicDrawUsage));
  const bones=pattern.bones.map(b=>b.clone(false));
  const copy=b=>bones[b.userData.index];
  for(const b of pattern.bones) if(b.parent) copy(b.parent).add(copy(b));
  const limbs=pattern.limbs.map(limb=>Object.fromEntries(Object.entries(limb)
    .map(([key,value])=>[key,value.isBone?copy(value):value])));
  const {Body:body,Head:head,Scooter:dpv,OpenKit:openRig,ClosedKit:loopRig,LoopHoses:hoses,
    OpenHose:regulator,Propeller:rotor,LeftLamp:leftLamp,HandLamp:torch}=Object.fromEntries(bones.map(b=>[b.name,b]));
  const mesh = new THREE.SkinnedMesh(geo,material);
  mesh.add(body,head,dpv);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(),2.3);
  mesh.receiveShadow=true;
  // 未携带的装备和备用手型直接从索引中剔除，避免绘制缩小的模型或拉长的残余软管。
  const all=pattern.geo.index.array;
  let variant='';
  function equip(drive,hold,ccr,loop,shown=null) {
    const state=[+drive,+hold,+ccr,+loop,...shown||[]].join();
    if(state===variant) return;
    variant=state;
    const hidden=new Set();
    for(const b of bones) if(b.name.startsWith('Loose') && !shown?.has(b.name)) hidden.add(b);
    if(!drive) {
      if(!shown?.has('Scooter')) {hidden.add(dpv);hidden.add(rotor);}
      hidden.add(leftLamp);
    }
    if(drive) hidden.add(limbs[1].glove);
    if(hold||drive) hidden.add(limbs[0].glove);
    else hidden.add(torch);
    hidden.add(ccr?openRig:loopRig);
    hidden.add(loop?regulator:hoses);
    let n=0;
    for(let i=0;i<pieces.length;i++) {
      const {bone,start}=pieces[i];
      if(hidden.has(copy(bone))) continue;
      const end=pieces[i+1]?.start??all.length;
      geo.index.array.set(all.subarray(start,end),n);
      n+=end-start;
    }
    geo.setDrawRange(0,n);
    geo.index.needsUpdate=true;
  }
  function setColor(hex) {
    const attr=geo.attributes.color, col=new THREE.Color(hex);
    for (const [a,b] of markers) for (let i=a;i<b;i++) attr.setXYZ(i,col.r,col.g,col.b);
    attr.needsUpdate=true;
  }
  function setTankColor(i,hex) {
    const attr=geo.attributes.color, col=new THREE.Color(hex), [a,b]=pattern.tankMarks[i];
    for (let k=a;k<b;k++) attr.setXYZ(k,col.r,col.g,col.b);
    attr.needsUpdate=true;
  }
  setColor(accent);
  equip(false,false,false,false);
  loopRig.scale.setScalar(.00001); hoses.scale.setScalar(.00001);
  return {mesh,body,head,dpv,rotor,leftLamp,torch,limbs,setColor,setTankColor,equip,openRig,loopRig,hoses};
}

