// 洞壁和落石、石柱都能挡光。碰撞查询会修改入参，所以只传入采样点。
function fishClear(a,b,r) {
  const n=Math.max(1,Math.ceil(a.distanceTo(b)/.32)), q=new THREE.Vector3();
  for(let i=0;i<=n;i++){
    q.lerpVectors(a,b,i/n);
    if(WF.field(q.x,q.y,q.z)<r || Colliders.resolve(q,r)) return false;
  }
  return true;
}

function fishLit(p,range,axis,size) {
  const light=U.uLCol.value;
  if(light.x<=0) return false;
  const origin=U.uLPos.value, dir=U.uLDir.value, cone=U.uLCone.value.x;
  if(origin.distanceToSquared(p)>(range+size)**2) return false;
  // 沿脊背取样，让灯扫过鱼头或尾柄时也能惊动它。
  const q=new THREE.Vector3(), ray=new THREE.Vector3();
  for(const k of [0,.63,-.65]){
    q.copy(p).addScaledVector(axis,k*size);
    ray.subVectors(q,origin);
    const d=ray.length(), along=ray.dot(dir);
    if(d>range || along<=0 || light.x*Math.exp(-U.uBeamLoss.value*Math.max(0,d-2))<.15*d*d) continue;
    const width=along*Math.sqrt(1-cone*cone)/cone+.16*size;
    if(d*d-along*along<=width*width && fishClear(origin,q,.035)) return true;
  }
  return false;
}

// 用洞道中心线建图。只采用有足够净空的连续路段，短盲道和推进器过不了的窄洞不选。
class CatfishSchool {
  constructor(world) {
    this.fish=[];
    this.junctions=new Map();
    this.lanes=[];
    const V=THREE.Vector3, rnd=mulberry32(world.seed^0x7c55be);
    for(const tunnel of world.tunnels){
      if(tunnel.kind==='narrow' || tunnel.len<18) continue;
      const pts=tunnel.pts.map(p=>new V().copy(p));
      let start=0;
      for(let i=1;i<=pts.length;i++){
        if(i<pts.length && pts[i-1].y<-6 && pts[i].y<-6 &&
          fishClear(pts[i-1],pts[i],1.08)) continue;
        const path=pts.slice(start,i);
        if(path.length>1){
          const dist=[0];
          for(let j=1;j<path.length;j++) dist.push(dist[j-1]+path[j].distanceTo(path[j-1]));
          const length=dist.at(-1);
          if(length>=15){
            const lane={path,dist,length,ends:[start===0?tunnel.e.a:null,i===pts.length?tunnel.e.b:null]};
            this.lanes.push(lane);
            for(const id of lane.ends) if(id!=null){
              if(!this.junctions.has(id)) this.junctions.set(id,[]);
              this.junctions.get(id).push(lane);
            }
          }
        }
        start=i;
      }
    }
    // 优先选择两端通往其他洞道的路线。每个水层错开放置，避免同一洞厅鱼群扎堆。
    const candidates=this.lanes.filter(l=>l.length>=32).map(lane=>({
      lane,score:rnd()+lane.ends.filter(id=>this.junctions.get(id)?.length>1).length*.4
    })).sort((a,b)=>b.score-a.score);
    for(const {lane} of candidates){
      const s=lane.length*(.39+rnd()*.22), pos=this.point(lane,s);
      if(this.fish.some(f=>f.pos.distanceTo(pos)<52)) continue;
      this.fish.push({lane,s,pos,dir:1,heading:new THREE.Quaternion(),beat:rnd()*6.28,
        flee:0,cool:0,speed:.32,travel:0,origin:new V(),size:1.42+rnd()*.16});
      if(this.fish.length===10) break;
    }
  }
  point(lane,s) {
    const {path,dist,length}=lane;
    s=clamp(s,0,length);
    let i=1;
    while(dist[i]<s) i++;
    return path[i-1].clone().lerp(path[i],(s-dist[i-1])/(dist[i]-dist[i-1]));
  }
  // 在分叉口比较前方约 10 米的实际位置，优先钻进远离玩家的长洞道。
  choose(f,p,atEnd) {
    const lane=f.lane, end=f.dir>0?1:0, id=lane.ends[end];
    if(atEnd && id==null){ f.dir*=-1; return; }
    const options=atEnd?(this.junctions.get(id)||[lane]):[lane];
    let best=-Infinity, next=null;
    for(const l of options){
      for(const dir of [-1,1]){
        if(atEnd && l.ends[dir>0?0:1]!==id) continue;
        const s=atEnd?(dir>0?0:l.length):f.s;
        const run=dir>0?l.length-s:s;
        const ahead=this.point(l,s+dir*10);
        const score=ahead.distanceTo(p)+.15*Math.min(22,run)-(atEnd && l===lane?20:0);
        if(score>best){ best=score; next={lane:l,s,dir}; }
      }
    }
    Object.assign(f,next);
  }
  update(dt,p,diver,mesh,pose,color,view) {
    mesh.count=0;
    for(const f of this.fish){
      const d=f.pos.distanceTo(p);
      if(d>48){
        if(dt>0){ f.flee=f.cool=0; f.speed=.32; }
        continue;
      }
      if(dt>0){
        f.cool=Math.max(0,f.cool-dt);
        if(!f.flee && !f.cool && diver && d<10 &&
          fishLit(f.pos,9,new THREE.Vector3(1,0,0).applyQuaternion(f.heading),f.size)){
          this.choose(f,p,false);
          f.origin.copy(p);
          f.travel=0;
          f.flee=.001;
        }
        if(f.flee){
          f.flee+=dt;
          if(d>17 || f.flee>32 || !diver){ f.flee=0; f.cool=3; }
          else if(f.travel>3 && f.origin.distanceTo(p)>3 && d<2.18 && fishClear(p,f.pos,.06)){
            if(earnAchievement('catfishHunter')) writeSave();
            f.flee=0;
            f.cool=6;
          }
        }
        // 开阔水域推进器巡航约 2.8 m/s。先甩尾冲刺，耐力下降后留出追赶窗口。
        const target=f.flee?3.62-1.12*smooth(.35,1.6,f.flee)-.39*smooth(6,13,f.flee):.32;
        f.speed=damp(f.speed,target,f.flee?10:2,dt);
        const step=dt*f.speed;
        f.travel+=step;
        f.s+=step*f.dir;
        if(f.s<=0 || f.s>=f.lane.length){
          f.s=clamp(f.s,0,f.lane.length);
          this.choose(f,p,true);
        }
        f.pos.copy(this.point(f.lane,f.s));
        f.beat+=dt*(2.8+3.65*f.speed);
      }
      const tangent=this.point(f.lane,f.s+.86).sub(this.point(f.lane,f.s-.86)).multiplyScalar(f.dir);
      pose.rotation.set(.045*Math.sin(f.beat*.53),-Math.atan2(tangent.z,tangent.x),
        Math.atan2(tangent.y,Math.hypot(tangent.x,tangent.z)),'YZX');
      if(!f.posed) { f.heading.copy(pose.quaternion); f.posed=true; }
      f.heading.slerp(pose.quaternion,1-Math.exp(-dt*10));
      pose.quaternion.copy(f.heading);
      pose.position.copy(f.pos);
      pose.scale.setScalar(f.size);
      pose.updateMatrix();
      if(view && view.planes.some(plane=>plane.distanceToPoint(pose.position)<-2*f.size)) continue;
      mesh.setMatrixAt(mesh.count,pose.matrix);
      mesh.setColorAt(mesh.count++,color.setRGB(f.beat,.05,smooth(.3,3,f.speed)));
    }
    if(mesh.count) mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
  }
}
