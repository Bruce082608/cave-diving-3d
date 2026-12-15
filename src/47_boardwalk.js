// 木框珐琅站牌朝向平台，地名和编号来自本局入口。
function dockSign(c,pm) {
  const canvas=document.createElement('canvas'); canvas.width=768; canvas.height=256;
  const g=canvas.getContext('2d'), cream='#f5eed3', amber='#f5bc54';
  g.fillStyle='#123c3c'; g.fillRect(0,0,768,256);
  g.strokeStyle='#397066'; g.lineWidth=2;
  for(let i=0;i<18;i++) {
    g.beginPath();
    for(let j=0;j<=100;j++) {
      const t=j*Math.PI*.02, r=38+i*16+Math.sin(t*3+i*.11)*13+Math.sin(t*7)*6;
      g.lineTo(690+Math.cos(t)*r,80+Math.sin(t)*r*.68);
    }
    g.stroke();
  }
  g.strokeStyle=cream; g.lineWidth=3; g.strokeRect(12,12,744,232);
  g.fillStyle=amber; g.fillRect(40,45,41,25); g.fillStyle='#123c3c';
  g.beginPath(); g.moveTo(40,45); g.lineTo(51,45); g.lineTo(81,70); g.lineTo(70,70); g.fill();
  g.fillStyle=cream; g.font='bold 26px monospace'; g.fillText('CENOTE  /  FIELD STATION',100,68);
  g.font='bold 83px sans-serif'; g.fillText(c.name,36,163,468);
  g.fillStyle=amber; g.font='bold 22px monospace'; g.fillText('CAVE DIVING   •   BASE CAMP',40,213);
  g.font='bold 148px monospace'; g.fillText(String(c.id+1).padStart(2,'0'),545,178);
  const tex=new THREE.CanvasTexture(canvas); tex.colorSpace=THREE.SRGBColorSpace;
  const mat=pm({map:tex,roughness:.68,emissiveMap:tex,emissive:0x8a806b},false);
  return new THREE.Mesh(new THREE.PlaneGeometry(1.68,.56),mat);
}

function buildBoardwalk({c,phi,Rw,L,basis,TOP,up,wood,gear,lamps,box,cyl,woodCol,ink,brass,pm}) {
  const V=THREE.Vector3, beamCol=[.25,.16,.09], rope=[.64,.51,.33];
  // 用连接点定向梁材；倾斜段和弯道不留断口。
  function beam(p,q,w,h,col) {
    const z=q.clone().sub(p), length=z.length(); z.normalize();
    const x=up.clone().cross(z).normalize(), y=z.clone().cross(x);
    box(wood,w,h,length+.032,p.clone().lerp(q,.5),col,new THREE.Matrix4().makeBasis(x,y,z));
  }
  const lights=[];
  function lamp(p) {
    const at=h=>p.clone().addScaledVector(up,h);
    lights.push(at(.138));
    cyl(gear,.105,.092,at(0),at(.049),ink,12);
    cyl(lamps,.069,.069,at(.049),at(.227),[1,1,1],12);
    for(let j=0;j<4;j++) {
      const a=j*Math.PI/2, d=new V(.076*Math.cos(a),0,.076*Math.sin(a));
      cyl(gear,.007,.007,at(.04).add(d),at(.23).add(d),ink,5);
    }
    cyl(gear,.081,.081,at(.122),at(.132),ink,12);
    cyl(gear,.113,.045,at(.218),at(.278),ink,12);
    cyl(gear,.045,.036,at(.278),at(.299),brass,12);
  }
  const sign=dockSign(c,pm);
  sign.position.copy(L(.999,TOP+1.54,-.21));
  sign.quaternion.setFromRotationMatrix(basis); sign.rotateY(-Math.PI/2);
  box(wood,.085,.64,1.78,L(1.046,TOP+1.54,-.21),beamCol);
  box(wood,.21,.065,1.95,L(1.035,TOP+1.89,-.21),woodCol());
  box(gear,.23,.017,1.97,L(1.035,TOP+1.93,-.21),ink);
  for (const z of [-.96,.54]) {
    box(wood,.105,1.9,.105,L(1.143,TOP+.95,z),woodCol());
    for(const h of [.07,1.08]) box(gear,.114,.115,.114,L(1.143,TOP+h,z),ink);
    for(const h of [1.3,1.78]) cyl(gear,.016,.016,L(.986,TOP+h,z),L(1.006,TOP+h,z),brass,8);
  }
  for(const h of [.48,.92]) box(wood,.075,.066,3.2,L(1.15,TOP+h,0),woodCol());
  // 前排两灯标示入水/返程方向；工作灯略高于电脑，照到键盘和装备。
  for(const z of [-1.58,1.58]) lamp(L(-5.15,TOP+.94,z));
  cyl(gear,.033,.027,L(-1,TOP+.94,-1.58),L(-1,TOP+1.57,-1.58),ink);
  lamp(L(-1,TOP+1.57,-1.58));
  lamp(L(1.15,TOP+1.005,-1.58));
  box(wood,1.18,.075,.22,L(0,TOP-.0375,1.815),woodCol());
  // 梯脚落在平台开口。先测整段岩壁，再限制相邻踏步的径向偏移，防止井口处突然跳远。
  const r0=Math.hypot(Rw-1.58,1.7), start=phi+Math.atan2(1.7,Rw-1.58);
  const path=[], rise=.182, run=.29;
  let a=start, r=r0;
  for(let i=0;i<54;i++) {
    const y=TOP+i*rise, dx=Math.cos(a), dz=Math.sin(a);
    const hit=wallDist(c.x,c.z,dx,dz,Math.min(y+.45,5.3),c.R*.35);
    const wall=Math.min(hit,c.R+2.4);
    path.push({a,y,r:Math.min(wall-.98,r0+i*.10),wall});
    const gh=groundAt(c.x+dx*(wall+2),c.z+dz*(wall+2));
    if(gh!=null && y>gh+.06 && y>5) break;
    r+=clamp(wall-.98-r,-.11,.11); a+=run/r;
  }
  for(let i=path.length-2;i>0;i--) path[i].r=Math.min(path[i].r,path[i+1].r+.105);
  path[0].r=r0;
  let last,post,stairTop;
  for(let i=0;i<path.length;i++) {
    const s=path[i];
    if(i) s.r=clamp(s.r,path[i-1].r-.105,path[i-1].r+.105);
    const out=new V(Math.cos(s.a),0,Math.sin(s.a)), along=new V(-out.z,0,out.x);
    const b=new THREE.Matrix4().makeBasis(out,up,along);
    const p=new V(c.x,s.y,c.z).addScaledVector(out,s.r);
    const at=(x,y,z=0)=>p.clone().addScaledVector(out,x).addScaledVector(up,y).addScaledVector(along,z);
    const end=i===path.length-1;
    if(i) {
      box(wood,1.13,.075,.32,at(0,-.0375),woodCol(),b);
      box(gear,1.04,.006,.033,at(0,.002,-.11),ink,b);
      for(const x of [-.44,.44]) beam(last(x,-.135),at(x,-.135),.11,.185,beamCol);
    }
    if(i%4===0 || end) {
      const reach=s.wall-s.r+.52;
      beam(at(-.59,-.26),at(reach,-.26),.14,.16,beamCol);
      beam(at(-.41,-.29),at(reach,-1.31),.11,.12,beamCol);
      box(wood,.093,1.28,.093,at(-.52,.355),woodCol(),b);
      for(const y of [-.18,.42,.93]) box(gear,.107,.07,.107,at(-.52,y),ink,b);
      if(post) {
        beam(post(-.52,.93),at(-.52,.93),.088,.07,woodCol());
        cyl(gear,.016,.016,post(-.52,.42),at(-.52,.42),rope,7);
      }
      if(i%12===0) lamp(at(-.52,1));
      post=at;
    }
    if(end) {
      const length=s.wall+2-s.r;
      for(let j=0;j<length;j+=.24) box(wood,.235,.075,1.05,at(j+.12,-.0375,.68),woodCol(),b);
      for(const z of [.26,1.1]) beam(at(-.52,-.13,z),at(length,-.13,z),.11,.16,beamCol);
      box(wood,.62,.075,1.05,at(-.31,-.0375,.68),woodCol(),b);
      stairTop=at(length,0,.68);
    }
    last=at;
  }
  return {sign,stairTop,lights};
}
