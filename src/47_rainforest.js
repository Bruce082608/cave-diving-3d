// 井口的植物：叶片图集由 tools/bake_foliage.py 画出（小叶枝、大叶枝、蕨、垂藤、复叶、龟背、长带叶、气根各一格），
// 构建时嵌进来。每片叶卡弯成弧面，法线朝树冠外翻，远看是一团团有体积的冠层，近看是一片片叶子。
const ShoreArt = (() => {
  const make = srgb => { const t = new THREE.Texture(); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = MOBILE_RENDER ? 2 : 6; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const color = make(true), shape = make(false);
  const ready = SEA ? Promise.resolve() : Promise.all([[color, 'leaves_c'], [shape, 'leaves_n']].map(async ([t, k]) => {
    const m = new Image(); m.src = 'data:image/webp;base64,' + SHORE_IMG[k]; await m.decode(); t.image = m; t.needsUpdate = true;
  })).catch(e => console.warn('叶片图集读取失败', e));
  return { color, shape, ready };
})();
// 树叶随风的摆动。太阳阴影里用同一份，影子才跟得上
const SHORE_BREEZE_GLSL = 'vec2 shoreBreeze(vec3 p, float t){ return vec2(1., .43) * (sin(dot(p.xz, vec2(.42, .28)) + t * 1.26) + .34 * sin(p.y * 2.1 + t * 2.25) + .16 * sin(dot(p, vec3(3.1, 2.3, 2.7)) + t * 4.1)); }';
function shoreFoliageMaterial(pm) {
  const mat = pm({ map: ShoreArt.color, normalMap: ShoreArt.shape, alphaTest: .40, vertexColors: true, side: THREE.DoubleSide, roughness: .62 }, false);
  const patch = mat.onBeforeCompile;
  mat.onBeforeCompile = shader => {
    patch(shader);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      uniform float uTime; attribute float flutter; ${SHORE_BREEZE_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.xz += shoreBreeze(position, uTime)*flutter;`);
    shader.fragmentShader = shader.fragmentShader
      // 缩小以后叶子会越变越稀，按缩小的级数把透明度补回来
      .replace('#include <alphatest_fragment>', `{ vec2 px = fwidth(vMapUv) * vec2(2048., 1024.); diffuseColor.a *= 1. + .20 * max(0., .5 * log2(max(dot(px, px), 1.))); }\n#include <alphatest_fragment>`)
      // 叶卡不分正反面，法线一律朝树冠外
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''))
      .replace('#include <normal_fragment_maps>', `vec3 leafN = texture2D(normalMap, vNormalMapUv).xyz; normal = normalize(tbn * vec3((leafN.xy * 2. - 1.) * vec2(.9), 1.)); diffuseColor.rgb *= mix(.30, 1.06, leafN.z);`)
      // 薄叶背光时透出黄绿色的光
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (vCdW.y > -.5) {
        vec3 wn = normalize((vec4(normal, 0.) * viewMatrix).xyz), key = cdKeyDir(); float mu = max(dot(normalize(vCdW - cameraPosition), key), 0.);
        totalEmissiveRadiance += diffuseColor.rgb * uKeyLight * cdSunShade(vCdW + key * .28, .02) * cdCloudShade(vCdW) * (.42 * max(-dot(wn, key), 0.) + .10 + .85 * pow(mu, 5.)) * vec3(1.05, 1.12, .34) * mix(.4, 1., leafN.z);
        totalEmissiveRadiance += diffuseColor.rgb * uSkyLight.g * vec3(.34, .30, .05) * mix(.3, 1., leafN.z);      // 叶子之间来回映出的黄绿
      }`);
  };
  return mat;
}

// 井壁上的植被、岩块和树。以井心为极点；phi 是栈桥所在方向，台阶和站牌要让开。
function dressCenoteBanks(group,c,phi,seed,foliageMat,mossMat,barkMat,stairTop) {
  const rnd=mulberry32(seed+9247+c.id*173), tau=2*Math.PI, V=THREE.Vector3, UP=new V(0,1,0);
  const pos=[], nor=[], uv=[], colors=[], motion=[], idx=[], wood=[], rocks=[], few=MOBILE_RENDER;
  const polar=(a,r,y)=>new V(c.x+Math.cos(a)*r,y,c.z+Math.sin(a)*r);
  const offset=(p,a,r,h)=>new V(p.x+Math.cos(a)*r,p.y+h,p.z+Math.sin(a)*r);
  const wall=(a,h)=>wallDist(c.x,c.z,Math.cos(a),Math.sin(a),h,c.R*.35);
  const flat=a=>new V(Math.cos(a),0,Math.sin(a)), some=(...l)=>l[Math.floor(rnd()*l.length)%l.length];
  const P=new V(), S=new V(), F=new V(), O=new V();
  // 一张叶卡：从 p 沿 d 伸出，face 是卡面朝向，drop 是梢头下垂，heart 是冠团中心（法线从那里往外翻）。越靠梢受风越大
  function leaf(tile,p,d,face,width,length,drop,tone,{heart=null,n=2,sway=1,warm=0}={}) {
    S.crossVectors(d,face).normalize(); F.crossVectors(S,d).normalize();
    const u=(tile%4)*.25, v=tile<4?0:.5, hue=rnd()-.5, amp=Math.min(.10,length*.05)*sway;
    for(let i=0;i<=n;i++) {
      const t=i/n; P.copy(p).addScaledVector(d,length*t); P.y-=drop*t*t; const cup=.10*width*Math.sin(t*Math.PI);
      for(const s of [-1,1]) {
        const b=pos.length/3, x=P.x+S.x*s*width*.5-F.x*cup, y=P.y+S.y*s*width*.5-F.y*cup, z=P.z+S.z*s*width*.5-F.z*cup;
        pos.push(x,y,z);
        if(heart) O.set(x-heart.x,(y-heart.y)*1.1+.35*length,z-heart.z).normalize().addScaledVector(F,.25).normalize(); else O.copy(F).addScaledVector(S,s*.28).addScaledVector(d,.30*(t-.4)).normalize();
        nor.push(O.x,O.y,O.z); uv.push(u+.125+s*.1245,v+.001+.498*t);
        const k=tone*(1+.10*hue); colors.push(k*(1+.20*hue+warm),k*(1+.05*hue+.4*warm),k*(1-.25*hue-.3*warm)); motion.push(t*t*amp);
        if(i&&s===1) idx.push(b-3,b-2,b-1,b-1,b-2,b);
      }
    }
  }
  function branch(p,q,r,r2,shade=1) {
    const dir=q.clone().sub(p), g=new THREE.CylinderGeometry(r2,r,dir.length()*1.02,r>.1?9:5,1,true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0,1,0),dir.normalize()));
    g.translate((p.x+q.x)*.5,(p.y+q.y)*.5,(p.z+q.z)*.5);
    wood.push(tintGeo(g,.30*shade,.235*shade,.165*shade));
  }
  // 一团树冠：叶枝斜搭在球面上，顶上受光的发亮，底下和里面暗
  function clump(at,r,tile,tone,count,squash=.78,warm=0) {
    const spin=rnd()*6.28;
    for(let i=0;i<count;i++) {
      const y=1-1.62*(i+.5)/count, q=Math.sqrt(Math.max(0,1-y*y)), a=spin+i*2.39996+(rnd()-.5)*.5, dir=new V(Math.cos(a)*q,y,Math.sin(a)*q);
      const b=a+(rnd()<.5?1:-1)*(1.0+rnd()*.9), along=new V(Math.cos(b)*.9,.05+rnd()*.35,Math.sin(b)*.9).addScaledVector(dir,.42).normalize();
      const p=at.clone().add(new V(dir.x*r*.66,dir.y*r*.66*squash-.10*r,dir.z*r*.66)).addScaledVector(along,-r*.28), L=r*(.70+rnd()*.42);
      leaf(tile,p,along,dir,L*1.02,L,L*.18,tone*(.54+.46*smooth(-.7,.9,y))*(.86+rnd()*.28),{heart:at,warm});
    }
  }
  function fern(p,a,size,tone=1) {
    const count=few?6:9;
    for(let j=0;j<count;j++) {
      const b=a+(j/count-.5)*4.9+(rnd()-.5)*.4, l=size*(.75+rnd()*.55), rise=.55+rnd()*.75, d=flat(b).multiplyScalar(1).add(new V(0,rise,0)).normalize(), face=flat(b).multiplyScalar(-rise).add(UP).normalize();
      leaf(2,p,d,face,l*.62,l,l*(.42+rnd()*.35),tone*(.72+rnd()*.42),{n:4});
    }
  }
  // 凤梨、龟背竹这类贴岩生长的大叶
  function rosette(p,a,size,tone=1) {
    for(let j=0;j<3;j++) { const b=a+(j-1)*1.05+(rnd()-.5)*.5, d=flat(b).multiplyScalar(.55).add(UP).normalize(), face=flat(b).multiplyScalar(-1).add(new V(0,.55,0)).normalize(); leaf(6,p,d,face,size*1.25,size*(.9+rnd()*.3),size*.22,tone*(.75+rnd()*.35),{n:3,sway:.4}); }
  }
  function broad(p,a,size,tone=1) {
    const count=few?4:7;
    for(let j=0;j<count;j++) { const b=a+(rnd()-.5)*3.2, r=.45+rnd()*.7, s=size*(.55+rnd()*.5), q=p.clone().addScaledVector(flat(b),s*r*.55); q.y+=s*(.35+rnd()*.6); branch(p,q,.014,.010,.8); const d=flat(b).multiplyScalar(.95).add(new V(0,.12-rnd()*.5,0)).normalize(); leaf(5,q,d,UP.clone().addScaledVector(flat(b),.35).normalize(),s*.92,s,s*.24,tone*(.72+rnd()*.42),{n:3,sway:.7}); }
  }
  // 从崖沿垂下的藤和气根，顺着井壁往下挂
  function hang(p,a,width,length,tile,tone) {
    const out=flat(a+Math.PI), b=(rnd()-.5)*.7, face=flat(a+Math.PI+b); leaf(tile,p.clone().addScaledVector(out,.05+rnd()*.25),UP.clone().negate().addScaledVector(out,.10).normalize(),face,width,length,0,tone,{n:4,sway:1.1});
  }
  // 井沿的阔叶林：弯着往井心探的树干，几根大枝各托一团冠；林下灌丛挡住地平线，缝里仍漏得出天光。
  const trees=few?36:70;
  for(let i=0;i<trees;i++) {
    const a=phi+(i+rnd())*tau/trees, r=c.R+1.9+rnd()*9.5, foot=polar(a,r,0), gh=groundAt(foot.x,foot.z);
    if(gh==null || gh<4 || WF.field(foot.x,gh-.9,foot.z)>0) continue;
    foot.y=gh-.35;
    for(let j=0;j<(few?2:4);j++) { const q=offset(foot,rnd()*tau,.6+rnd()*2.1,.45+rnd()*.9), s=1.05+rnd()*1.15; clump(q,s,some(0,0,1,4),.62+rnd()*.30,few?9:17,.72); }
    if(foot.distanceTo(stairTop)<1.9) continue;
    const h=4.2+rnd()*8.6, rad=.10+h*.019, lean=a+Math.PI+(rnd()-.5)*1.1, kind=some(0,0,0,1,0,1), tone=.72+rnd()*.42, warm=(rnd()-.35)*.18;
    let q=foot, prev=rad*1.55; const spine=[];
    for(let k=1;k<=4;k++) { const n=offset(q,lean+(rnd()-.5)*1.2,(.10+.13*k)*(.6+rnd()),h*.2), w=rad*(1.12-.17*k); branch(q,n,prev,w,.72+.10*k); prev=w; q=n; spine.push(n); }
    clump(offset(q,rnd()*tau,.2,.55),1.35+h*.085,kind,tone*1.08,few?13:28,.80,warm);
    const arms=few?3:5;
    for(let j=0;j<arms;j++) {
      const base=spine[j<2?2:3], angle=lean+j*2.4+rnd()*.7, elbow=offset(base,angle,.75+rnd()*.95,.45+rnd()*.7), tip=offset(elbow,angle+.4,.5+rnd()*.8,.25+rnd()*.8);
      branch(base,elbow,rad*.52,rad*.32); branch(elbow,tip,rad*.32,.025);
      clump(tip,.95+rnd()*.75+h*.035,kind,tone*(.82+rnd()*.30),few?10:21,.70,warm);
    }
  }
  // 从真实崖顶长出的林缘。高处向外搜索地表，避免把井口上方的空气当成岩壁。
  const rim=Math.ceil(c.R*(few?3:4.6));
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
    const size=.70+rnd()*.85;
    clump(p.clone().add(new V(0,size*.35,0)),size,some(0,0,1,4),.74+rnd()*.32,few?7:13,.70);
    if(i%3===0) fern(p,a+Math.PI,size*1.25,.95); else if(i%7===1) broad(p,a+Math.PI,size*.95,.95); else if(i%5===2) rosette(p,a+Math.PI,size*.9);
    const angle=a-phi;
    const nearStairs=angle>.03 && angle<13/c.R;
    const end=nearStairs ? Math.max(3.3,angle*c.R*.64+1.36) : angle<.2 || angle>tau-.22 ? 3.26 : .76+rnd()*3.45;
    const lip=polar(a,Math.min(rw-.43,Math.hypot(p.x-c.x,p.z-c.z)-.55),gh-.26);
    branch(p,lip,.075,.055,.8);
    if(i%4!==0 && gh>end+.87) for(let j=0;j<(few?2:3);j++) { const l=Math.min(gh-end-.2,1.1+rnd()*3.1), q=polar(a+(j-1)*.75/c.R,Math.hypot(lip.x-c.x,lip.z-c.z)+.12,lip.y+.10); hang(q,a,l*(.42+rnd()*.2),l,j===1&&rnd()<.55?7:3,.70+rnd()*.42); }
    if (nearStairs || angle<.2 || angle>tau-.22 || i%3) continue;
    // 气根分段弯折；一部分扎入水中，沿途攀着藤叶。
    const bottom=rnd()<.42 ? -.45 : end, steps=9;
    let prev=lip;
    for(let j=1;j<=steps;j++) {
      const t=j/steps, q=polar(a+Math.sin(t*8+i)*.22/c.R,rw-.76-.22*Math.sin(t*7+i),lip.y+(bottom-lip.y)*t);
      branch(prev,q,.055*(1-t)+.018,.055*(1-t)+.012,.72);
      if(j%3===1) hang(prev,a,.42,.95,3,.95);
      prev=q;
    }
  }
  // 岩块沿节理成组出现，深色湿痕随实际水位变化，向上的石面才长苔。
  function stone(a,r,y,w,h,d) {
    const center=polar(a,r,y), geo=new THREE.IcosahedronGeometry(1,few?1:2);
    tintGeo(geo,1,1,1);
    const {position,color}=geo.attributes, phase=rnd()*6, tilt=(rnd()-.5)*.45;
    for (let j=0;j<position.count;j++) {
      const x=position.getX(j), b=position.getY(j), z=position.getZ(j);
      const k=1+.15*Math.sin(x*5+z*4+b*2+phase)+.06*Math.sin(x*11-z*9+b*7+phase*2), v=Math.tanh(1.6*b)*.96+tilt*z+.09*Math.sin(x*5+phase);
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
    fern(p,a+Math.PI,.62+rnd()*.5);
    if(i%2) hang(p,a,.5,.7+rnd()*.5,3,1.0);
  }
  const clusters=Math.ceil(c.R*(few?1.05:1.55));
  for(let i=0;i<clusters;i++) {
    const delta=(i+.18+rnd()*.64)*tau/clusters;
    if(delta<2.95/c.R || delta>tau-3.05/c.R) continue;
    const a=phi+delta, stair=delta<15/c.R;
    if(stair && delta*c.R<6) continue;
    const height=stair || rnd()<.57 ? .03+rnd()*.23 : 1.1+rnd()*3.6;
    const s=.72+rnd()*1.21, r=wall(a,height);
    if(r>c.R+4) continue;
    const p=stone(a,r-.08,height,s*1.41,s*.66,s*.85);
    if(i%4===1) broad(p,a+Math.PI,s*.72); else if(i%4===3) rosette(p,a+Math.PI,s*.62); else fern(p,a+Math.PI,s*.92);
    for(let j=0;j<(few?3:5);j++) {
      const b=a+(rnd()-.5)*s*3.2/c.R, y=height+(rnd()-.5)*s*.67, size=s*(.31+rnd()*.48);
      const radius=wall(b,y);
      const q=stone(b,radius-(height<1?rnd()*s*.96:.12),y,size*1.4,size*.69,size*.94);
      if(j%2===0) fern(q,b+Math.PI,size*1.1); else if(j===3) rosette(q,b+Math.PI,size*.8);
      if(y>1.6) hang(q,b,.35+size*.4,size*1.9,3,1.0);
    }
  }
  const leaves=new THREE.BufferGeometry();
  for(const [name,list,n] of [['position',pos,3],['normal',nor,3],['color',colors,3],['uv',uv,2],['flutter',motion,1]]) leaves.setAttribute(name,new THREE.Float32BufferAttribute(list,n));
  leaves.setIndex(idx);
  if(wood.length) group.add(new THREE.Mesh(mergeGeos(wood),barkMat));
  if(rocks.length) group.add(new THREE.Mesh(mergeGeos(rocks),mossMat));
  group.add(new THREE.Mesh(leaves,foliageMat));
}
