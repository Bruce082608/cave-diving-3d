// 两个视角共用一条腕部轨迹和相位。以面镜为原点，米制，-Z 朝前，左手镜像。
const SwimStroke = (() => {
  const V=THREE.Vector3;
  const loop=points=>new THREE.CatmullRomCurve3(points.map(p=>new V(...p)),true,'catmullrom',.48);
  // 前伸滑行、分手抓水、向外向后推、收到胸前、再前送。
  const path=loop([
    [.145,-.151,-.32], [.193,-.136,-.33], [.296,-.143,-.302], [.437,-.177,-.229],
    [.51,-.295,-.046], [.37,-.38,.029], [.207,-.335,-.112], [.145,-.226,-.246]
  ]);
  // 前送时拇指略低，分水后掌心转向身后，回收时以掌缘切水。
  const turn=loop([
    [.32,.36,.43], [.30,.31,.54], [.065,.10,.70], [-.41,-.16,.48],
    [-.76,.16,.12], [-.36,.77,.45], [.14,.52,.81], [.21,.32,.69]
  ]);
  const wrist=new V(), angles=new V(), reach=new V(), bend=new V(), back=new V(0,0,1);
  const arms=[DiverHands.buildSwimArm(-1),DiverHands.buildSwimArm(1)];
  let stroke=.74, effort=0, left=0, right=0, lamp=1;
  function reset() {
    stroke=.74; effort=left=right=0; lamp=1;
    for (const a of arms) a.root.visible=false;
  }
  // 肩到腕的连线决定肘关节的圆周，肘尖向外下方。backDir 从腕指向肘。
  const backDir=new V(), upperDir=new V();
  function sample(side,phase) {
    const t=phase-Math.floor(phase);
    path.getPoint(t,wrist); turn.getPoint(t,angles);
    wrist.x*=side; angles.y*=side; angles.z*=side;
    solve(side,wrist,side*.223,-.062,.206);
  }
  // 共用双骨 IK，目标和肩关节都在面镜坐标系下。
  function solve(side,target,x,y,z) {
    reach.set(target.x-x,target.y-y,target.z-z);
    const length=Math.max(.001,reach.length());
    reach.normalize();
    const along=(length*length+.301**2-.257**2)/(2*length);
    bend.set(side,-.65,0).projectOnPlane(reach).normalize();
    backDir.copy(reach).multiplyScalar(along-length).addScaledVector(bend,Math.sqrt(Math.max(0,.301**2-along**2)));
    upperDir.copy(reach).multiplyScalar(length).add(backDir);
  }
  function update(d,dt) {
    const diving=game.state==='diving' && !game.observer && !cine;
    if (!diving) { reset(); return; }
    const free=!d.dpvHeld && getDpvBlend()===0;
    const moving=SETTINGS.armStroke && free && d.swimmingForward && !game.paused;
    // 不依赖瞬时亮度，灯光闪烁时仍然握灯。换手在画面下方完成。
    lamp=clamp(lamp+(d.light.mode==='off'?-1:1)*dt*5,0,1);
    effort=clamp(effort+(moving?4:-5)*dt,0,1);
    if (effort>0) stroke=(stroke+dt*(d.boosting ? .92 : .54+.17*smooth(0,1.6,d.speed)))%1;
    else stroke=.74;
    const amount=smooth(0,1,effort)*(1-smooth(0,.48,getDpvBlend()));
    left=amount*(1-Math.max(smooth(0,.32,Wrist.progress),smooth(0,.48,lamp)));
    right=d.reel.laying || d.onLine ? 0 : amount;
    const view=gearScale(), narrow=Math.min(1,camera.aspect/1.24);
    for (const {root,side,hand,sleeve,setGrip} of arms) {
      const weight=side<0?left:right;
      root.visible=weight>.001;
      if (!root.visible) continue;
      sample(side,stroke);
      // 镜头内略向前让出近裁面，竖屏缩小横向占幅，肘部始终从画面下缘伸入。
      root.position.set(wrist.x*view*narrow,(wrist.y-.42*(1-weight))*view,wrist.z-.064);
      root.scale.setScalar(.95*view*Math.sqrt(narrow));
      hand.rotation.set(angles.x,angles.y,angles.z,'YXZ');
      backDir.y=Math.min(backDir.y,-.115);
      sleeve.quaternion.setFromUnitVectors(back,backDir.normalize());
      setGrip(smooth(.14,.40,wrist.x*side));
    }
  }
  function motion() {
    return {stroke,strokeL:left,strokeR:right,watch:Wrist.progress,torch:lamp>.5};
  }
  return {reset,update,motion,sample,solve,wrist,angles,upperDir,backDir,
    get lamp(){return smooth(.48,1,lamp);},
    get visible(){return arms.some(a=>a.root.visible);},
    glove:side=>arms.find(a=>a.side===side).hand,
    watchMount:arms[0].sleeve};
})();
