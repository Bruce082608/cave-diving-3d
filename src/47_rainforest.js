// 林冠、蕨叶、垂藤和阔叶各占一格。用剪影而不是几何球构成林缘，所有井口共享贴图。
function shoreLeafAtlas() {
  const rnd = mulberry32(35018), canvas = document.createElement('canvas');
  canvas.width = canvas.height = MOBILE_RENDER ? 512 : 1024;
  const g = canvas.getContext('2d');
  g.scale(canvas.width / 1024, canvas.height / 1024);
  function twig(x,y,X,Y,w,col) {
    g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x,y); g.lineTo(X,Y); g.stroke();
  }
  function blade(x,y,a,l,w,light,big=false) {
    g.save(); g.translate(x,y); g.rotate(a);
    const col = k => `rgb(${k*129|0},${k*178|0},${k*74|0})`;
    const tip = (rnd()-.5)*w*.9;
    for (const s of [-1,1]) {
      g.fillStyle = col(light*(s<0 ? .84 : 1));
      g.beginPath(); g.moveTo(0,1);
      g.bezierCurveTo(s*w*.94,-l*.08,s*w*.78,-l*.59,tip,-l);
      g.quadraticCurveTo(0,-l*.37,0,1); g.fill();
    }
    if (big) {
      g.save(); g.globalCompositeOperation='destination-out';
      for (const s of [-1,1]) for (let i=0;i<6;i++) {
        const y=-l*(.15+.1*i+.035*rnd());
        g.beginPath(); g.moveTo(s*w,y-l*.12); g.lineTo(s*w*(.08+.28*rnd()),y);
        g.lineTo(s*w,y-l*.17); g.fill();
      }
      g.restore();
      for (let i=1;i<35;i++) {
        const t=i/36, y=-t*l;
        for (const s of [-1,1]) twig(t*t*tip,y,t*t*tip+s*w*.49*Math.pow(Math.sin(t*Math.PI),.72),y-.075*l,1.8,'#cfe17852');
      }
    }
    twig(0,1,tip*.25,-l*.5,Math.max(1,w*.04),col(light*1.25));
    g.restore();
  }
  // 大枝末端分成短枝，小叶互相遮盖，外缘留出透光的缝隙。
  function spray(x,y,a,len,level) {
    const X=x+Math.sin(a)*len, Y=y-Math.cos(a)*len;
    twig(x,y,X,Y,level*2+2,level ? '#665833' : '#77793c');
    if (level) {
      for (const s of [-1,0,1]) spray(X,Y,a*.69+s*.78+(rnd()-.5)*.48,len*(.66+rnd()*.23),level-1);
    } else {
      for(let i=0;i<12;i++) {
        const t=i/12;
        blade(x+(X-x)*t,y+(Y-y)*t,a+(i%2?1:-1)*(.45+rnd()*.94),24+rnd()*37,14+rnd()*17,.6+.56*rnd());
      }
    }
  }
  g.save(); g.beginPath(); g.rect(6,6,500,500); g.clip();
  g.translate(256,505); g.scale(.67,.94);
  for (const a of [-.87,.04,.86]) spray(0,0,a,135,3);
  g.restore();
  g.save(); g.translate(512,0);
  for (let i=0;i<22;i++) {
    const t=i/22, y=456-394*t, x=256+18*Math.sin(t*4);
    for (const s of [-1,1]) blade(x,y+rnd()*8,s*(1.32-.73*t),(.58+.42*Math.sin(1.6+t*3.6))*210,26-13*t,.8+.39*rnd());
    twig(x,y,256+18*Math.sin((t+1/22)*4),y-19,7-5*t,'#aec766');
  }
  blade(242,67,0,58,16,1.14); g.restore();
  g.save(); g.translate(0,512);
  for (let n=0;n<5;n++) {
    let x=94+n*80, y=506;
    const steps=n===2 ? 20 : 8+Math.floor(rnd()*10);
    for (let i=0;i<steps;i++) {
      const X=x+Math.sin(n+i*.8)*12, Y=y-22;
      twig(x,y,X,Y,4,'#727435');
      blade(x,y,(i%2?1:-1)*(.48+rnd()*.94),42+rnd()*25,28+rnd()*23,.62+rnd()*.54);
      x=X; y=Y;
    }
  }
  g.restore();
  blade(766,1017,0,496,307,1.04,true);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function shoreFoliageMaterial(pm) {
  const mat=pm({map:shoreLeafAtlas(),alphaTest:.38,vertexColors:true,side:THREE.DoubleSide,roughness:.92},false);
  const patch=mat.onBeforeCompile;
  mat.onBeforeCompile=shader=>{
    patch(shader);
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      uniform float uTime; attribute float flutter;`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        float breeze = sin(dot(position.xz,vec2(.42,.28))+uTime*1.26) + .34*sin(position.y*2.1+uTime*2.25);
        transformed.xz += vec2(1.,.43)*breeze*flutter;`);
    // 薄叶背光时仍有少量透射光，保留深浅层次。
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * vec3(.50,.525,.17) * uSkyLight * smoothstep(.0,8.,vCdW.y);`);
  };
  return mat;
}

// 三批静态几何：木质分枝和气根、带湿痕的石灰岩、顺着叶脉弯曲的叶片。以井心为极点。
function dressCenoteBanks(group,c,phi,seed,foliageMat,mossMat,barkMat,stairTop) {
  const rnd=mulberry32(seed+9247+c.id*173), tau=2*Math.PI, V=THREE.Vector3;
  const pos=[], uv=[], colors=[], motion=[], idx=[], wood=[], rocks=[];
  const polar=(a,r,y)=>new V(c.x+Math.cos(a)*r,y,c.z+Math.sin(a)*r);
  const offset=(p,a,r,h)=>new V(p.x+Math.cos(a)*r,p.y+h,p.z+Math.sin(a)*r);
  const wall=(a,h)=>wallDist(c.x,c.z,Math.cos(a),Math.sin(a),h,c.R*.35);
  // 叶柄固定；越靠叶尖受风越大。rise 为柄的初始坡度，drop 为重力下垂。
  function spray(tile,p,a,width,reach,rise,drop,tone) {
    const dx=Math.cos(a), dz=Math.sin(a), n=tile===0?2:4;
    const u=(tile%2)*.5, v=tile<2 ? .5 : 0, sway=Math.min(.105,width*.045);
    const hue=rnd(), lean=(rnd()-.5)*width*.3;
    for (let i=0;i<=n;i++) {
      const t=i/n, x=p.x+dx*reach*t, z=p.z+dz*reach*t, y=p.y+rise*t-drop*t*t;
      const k=tone*(tile===2 ? 1-.35*t : .55+.61*t);
      for (const s of [-1,1]) {
        const w=s*.5*width+lean*t*t, b=pos.length/3;
        pos.push(x-dz*w,y+s*lean*.55,z+dx*w);
        uv.push(u+.25+s*.249,v+.001+.498*t);
        colors.push(k*(.6+.53*hue),k*(.87+.18*hue),k*(1.56-.79*hue));
        motion.push(t*t*sway);
        if(i && s===1) idx.push(b-3,b-2,b-1,b-1,b-2,b);
      }
    }
  }
  function branch(p,q,r,r2,shade=1) {
    const dir=q.clone().sub(p), g=new THREE.CylinderGeometry(r2,r,dir.length(),r>.1?7:5,1,true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0,1,0),dir.normalize()));
    g.translate((p.x+q.x)*.5,(p.y+q.y)*.5,(p.z+q.z)*.5);
    wood.push(tintGeo(g,.17*shade,.115*shade,.067*shade));
  }
  function fern(p,a,size) {
    const count=MOBILE_RENDER?6:9;
    for (let j=0;j<count;j++) {
      const l=size*(.64+rnd()*.69), upright=j%3===0;
      spray(upright?3:1,p,a+(rnd()-.5)*4.3,l*(upright ? .59 : .72),l*(upright ? .55 : 1),l*(upright?1.7:1.23),l*(.68+.64*rnd()),.77+rnd()*.65);
    }
  }
  // 井沿的阔叶林：向井心探出的树干、分叉、林下矮树和错落的冠层。
  const trees=MOBILE_RENDER?40:64;
  for (let i=0;i<trees;i++) {
    const a=phi+(i+rnd())*tau/trees, r=c.R+1.7+rnd()*8.5;
    const foot=polar(a,r,0), gh=groundAt(foot.x,foot.z);
    if (gh==null || gh<4 || WF.field(foot.x,gh-.9,foot.z)>0) continue;
    foot.y=gh-.35;
    // 林下第二层遮住远处的地平线，交错的低枝仍露出天光。
    for(let j=0;j<3;j++) {
      const az=a+Math.PI+j*2.1;
      spray(0,foot,az,5.5+rnd()*3.6,1.4+rnd(),3.2+rnd()*4.3,1,.54+rnd()*.29);
    }
    if (foot.distanceTo(stairTop)<1.9) continue;
    const h=3.3+rnd()*9, rad=.085+h*.016, lean=a+Math.PI+rnd()-.5;
    const fork=offset(foot,lean,.8*rnd(),h*.44), head=offset(fork,lean,.5+rnd()*1.7,h*.31);
    branch(foot,fork,rad*1.35,rad,.76); branch(fork,head,rad,rad*.61);
    for(let j=0;j<4;j++) {
      const angle=lean+j*2.4+rnd()*.65, base=j===0?fork:head;
      const elbow=offset(base,angle,.68+rnd()*.76,.6+rnd()*.86);
      const tip=offset(elbow,angle+.4,.5+rnd(),.4+rnd()*1.4);
      branch(base,elbow,rad*.59,rad*.36); branch(elbow,tip,rad*.37,.018);
      const scale=1.65+rnd()*1.65, shade=.69+rnd()*.6;
      for (let k=0;k<(MOBILE_RENDER?3:5);k++) {
        const az=angle+k*2.4;
        spray(0,elbow,az,scale*1.55,scale*(.6+rnd()*.65),scale*(1.1+rnd()*.52),scale*(.59+.64*rnd()),shade);
      }
      spray(0,tip,angle,scale*1.3,.7,scale*.94,.43,shade*1.14);
    }
  }
  // 从真实崖顶长出的林缘。高处向外搜索地表，避免把井口上方的空气当成岩壁。
  const rim=Math.ceil(c.R*(MOBILE_RENDER?3.5:5.5));
  for(let i=0;i<rim;i++) {
    const a=phi+(i+rnd())*tau/rim, rw=wall(a,4.7);
    let p,gh;
    for(let d=-.6;d<=3.5;d+=.45) {
      p=polar(a,rw+d,0); gh=groundAt(p.x,p.z);
      if(gh!=null && gh>4.8) break;
    }
    if(gh==null || gh<=4.8) continue;
    p.y=gh-.18;
    if(p.distanceTo(stairTop)<1.35) continue;
    const size=.74+rnd()*1.67;
    for(let n=0;n<4;n++) spray(0,p,a+Math.PI+(rnd()-.5)*3.6,size*1.72,size*.87,size*(1+rnd()),size*(.4+rnd()),.88+rnd()*.38);
    if(i%3===0) fern(p,a+Math.PI,size*.87);
    const angle=a-phi;
    const nearStairs=angle>.03 && angle<13/c.R;
    const end=nearStairs ? Math.max(3.3,angle*c.R*.64+1.36) : angle<.2 || angle>tau-.22 ? 3.26 : .76+rnd()*3.45;
    const lip=polar(a,Math.min(rw-.43,Math.hypot(p.x-c.x,p.z-c.z)-.55),gh-.26);
    branch(p,lip,.095,.075);
    if(i%4!==0 && gh>end+.87) {
      for(let j=0;j<3;j++) {
        const w=.48+rnd()*1.22;
        spray(2,lip,a+Math.PI+(j-1)*1.23,w,w*.75,-.52,Math.min(gh-end-.8,w*(1.3+rnd()*1.7)),.8+rnd()*.64);
      }
    }
    if (nearStairs || angle<.2 || angle>tau-.22 || i%3) continue;
    // 气根分段弯折；一部分扎入水中，短枝末端长出攀藤。
    const bottom=rnd()<.36 ? -.45 : end, steps=9;
    let prev=lip;
    for(let j=1;j<=steps;j++) {
      const t=j/steps, q=polar(a+Math.sin(t*8+i)*.22/c.R,rw-.76-.22*Math.sin(t*7+i),lip.y+(bottom-lip.y)*t);
      branch(prev,q,.071*(1-t)+.022,.071*(1-t)+.015,.63);
      if(j%3===1) spray(2,prev,a+Math.PI+rnd()-.5,.75,.32,-.9,.94,1.16);
      prev=q;
    }
  }
  // 岩块沿节理成组出现，深色湿痕随实际水位变化，向上的石面才长苔。
  function stone(a,r,y,w,h,d) {
    const center=polar(a,r,y), geo=new THREE.IcosahedronGeometry(1,1);
    tintGeo(geo,1,1,1);
    const {position,color}=geo.attributes, phase=rnd()*6, tilt=(rnd()-.5)*.45;
    for (let j=0;j<position.count;j++) {
      const x=position.getX(j), b=position.getY(j), z=position.getZ(j);
      const k=1+.17*Math.sin(x*7+z*6+b*2+phase), v=Math.tanh(1.6*b)*.96+tilt*z+.09*Math.sin(x*5+phase);
      position.setXYZ(j,x*d*k,v*h,z*w*k);
      const wet=.43+.57*smooth(.02,.48,y+v*h), moss=smooth(.16,.76,b+.24*Math.sin(z*6+phase));
      const l=wet*(.69+.25*v+.16*k);
      color.setXYZ(j,l*(.52-.32*moss),l*(.47+.07*moss),l*(.39-.28*moss));
    }
    geo.rotateY(-a).translate(center.x,y,center.z); geo.computeVertexNormals(); rocks.push(geo);
    return polar(a,r-d*.44,y+h*.76);
  }
  // 后方岩隙的小蕨丛，限定在站牌上方和台阶的另一侧。
  for(let i=0;i<10;i++) {
    const a=phi-(.3+rnd()*4.9)/c.R, y=3.68+rnd()*1.6, r=wall(a,y);
    if(r>c.R+3) continue;
    const p=stone(a,r+.03,y,.58+rnd()*.56,.18+rnd()*.23,.42);
    fern(p,a+Math.PI,.64+rnd()*.6);
    spray(2,p,a+Math.PI,.65,.57,-.37,.36+rnd()*.63,1.08);
  }
  const clusters=Math.ceil(c.R*(MOBILE_RENDER?1.05:1.55));
  for(let i=0;i<clusters;i++) {
    const delta=(i+.18+rnd()*.64)*tau/clusters;
    if(delta<2.95/c.R || delta>tau-3.05/c.R) continue;
    const a=phi+delta, stair=delta<15/c.R;
    if(stair && delta*c.R<6) continue;
    const height=stair || rnd()<.57 ? .03+rnd()*.23 : 1.1+rnd()*3.6;
    const s=.72+rnd()*1.21, r=wall(a,height);
    if(r>c.R+4) continue;
    const p=stone(a,r-.08,height,s*1.41,s*.66,s*.85);
    fern(p,a+Math.PI,s*.96);
    for(let j=0;j<(MOBILE_RENDER?3:5);j++) {
      const b=a+(rnd()-.5)*s*3.2/c.R, y=height+(rnd()-.5)*s*.67, size=s*(.31+rnd()*.48);
      const radius=wall(b,y);
      const q=stone(b,radius-(height<1?rnd()*s*.96:.12),y,size*1.4,size*.69,size*.94);
      if(j%2===0) fern(q,b+Math.PI,size*1.22);
      if(y>1.6) spray(2,q,b+Math.PI,.6+size,.62,-.35,size*1.76,1.18);
    }
  }
  const leaves=new THREE.BufferGeometry();
  leaves.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  leaves.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  leaves.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  leaves.setAttribute('flutter',new THREE.Float32BufferAttribute(motion,1));
  leaves.setIndex(idx); leaves.computeVertexNormals();
  if(wood.length) group.add(new THREE.Mesh(mergeGeos(wood),barkMat));
  if(rocks.length) group.add(new THREE.Mesh(mergeGeos(rocks),mossMat));
  group.add(new THREE.Mesh(leaves,foliageMat));
}
