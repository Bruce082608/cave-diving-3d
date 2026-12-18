// 纯房间规则，不依赖 DOM 或 WebGL。只由当前房主串行裁决。
const CoopRules = (() => {
  const vector = p => Array.isArray(p) && p.length === 3 && p.every(v => Number.isFinite(v) && Math.abs(v) < 20000);
  const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const fresh = (p,now) => !!p && now - p.at < 650 && p.state === 'diving';
  function vote(ids,states,now) {
    // 只排除明确不在水下的队员。入水过场、缺包和过期姿态一律阻止快进。
    const voters = ids.map(id => states.get(id)).filter(p =>
      !(p && now-p.at<650 && ['shore','surface','dead'].includes(p.state)));
    // 同步的是时间。stop=0 表示安全陪等，由至少一名正在减压的队员提供节奏。
    const yes = voters.filter(p => fresh(p,now) && p.vote && Number.isFinite(p.stop) && p.stop>=0 &&
      Number.isFinite(p.est) && (p.stop>0 ? p.est>0 : p.est===0));
    const working = yes.filter(p=>p.stop>0);
    const all = working.length>0 && ids.length<=4 && yes.length===voters.length;
    return {size:voters.length,count:yes.length,all,stop:all ? Math.max(...working.map(p=>p.stop)) : 0,
      est:all ? Math.max(...working.map(p=>p.est)) : 0};
  }
  const empty = () => ({rev:0,tanks:[],receipts:[],moves:[]});
  // 两人的面镜都必须朝向对方。由房主在相同坐标系内再检查一次洞壁。
  function facing(a,b,now,clear) {
    if (!fresh(a,now) || !fresh(b,now) || !vector(a.p) || !vector(b.p) || !vector(a.f) || !vector(b.f)) return false;
    const r=distance(a.p,b.p);
    if (r<.1 || r>2.2) return false;
    const toward=(p,q)=>p.f.reduce((n,f,i)=>n+f*(q.p[i]-p.p[i]),0)>.56*r*Math.hypot(...p.f);
    return toward(a,b) && toward(b,a) && clear(a.p,b.p);
  }
  const lastMove=(book,id)=>book.moves.find(m=>m.id===id);
  const synced=(book,id,p)=>!lastMove(book,id) || p.seen>=lastMove(book,id).rev;
  const receipt = (book,id) => book.receipts.find(r => r.id === id);
  // A single in-flight operation per diver. Keep receipts even for rejected requests.
  function decide(book,id,op,p,now,limit,canPlace,trade) {
    if (!op || !Number.isSafeInteger(op.seq) || op.seq < 1 || typeof op.key !== 'string' || op.key.length > 96) return book;
    if (op.seq <= (receipt(book,id)?.seq || 0)) return book;
    const t = book.tanks.find(t=>t.key===op.key);
    let error = '', next, moves=book.moves;
    if (!fresh(p,now) || !vector(p.p)) error='位置已过期，请重试';
    else if (!synced(book,id,p)) error='背包同步中，请稍后再试';
    else if ((t?.version || 0) !== op.version) error='气瓶已经被移动';
    else if (op.kind==='give' || op.kind==='grab') {
      const grab=op.kind==='grab', other=trade?.peer;
      const from=grab?op.peer:id, to=grab?id:op.peer, donor=grab?other:p, receiver=grab?p:other;
      const tank=donor?.kit?.find(k=>k.key===op.key);
      // 仅本人发起的赠送能使用 offer；抢取必须从对方实际同步的侧挂列表中选择。
      const item=tank ? {type:'tank',key:tank.key,gas:tank.gas,bar:tank.bar,L:tank.L} : !grab && p.offer;
      if (id===op.peer || !facing(p,other,now,trade?.clear)) error='请在 2.2 米内面对面交接';
      else if (!synced(book,op.peer,other) || (receipt(book,op.peer)?.rev||0)>(other.seen||0) || other.busy || p.busy) error='队友正在整理装备，请稍后重试';
      else if (!item || item.key!==op.key || (!tank && (item.type==='tank' || t)) || !trade.valid(item)) error='装备已移动或正在使用';
      else if (tank && (t ? t.owner!==from || t.gas!==item.gas || t.L!==item.L || item.bar>t.bar+.001 : !item.key.startsWith(from+':'))) error='气瓶归属或气量已变化';
      else if (tank && (!Number.isInteger(receiver.stages) || receiver.stages>=limit)) error='接收方侧挂位已满';
      else if (!tank && !trade.fits(receiver,item)) error='接收方已携带该装备或背包空间不足';
      else {
        if (tank) next={key:item.key,gas:item.gas,bar:item.bar,L:item.L,owner:to};
        // 每人最多保留一条交接记录。收到双方已应用的姿态后方能覆盖，重发不重复扣发。
        moves=moves.filter(m=>m.id!==from && m.id!==to);
        for (const who of [from,to]) moves.push({id:who,rev:book.rev+1,from,to,item,grab});
      }
    }
    else if (op.kind === 'take') {
      if (!t || t.owner !== null) error='气瓶已被队友取走';
      else if (!Number.isInteger(p.stages) || p.stages >= limit) error='侧挂位已满';
      else if (distance(t.np,p.p)>3.3) error='离气瓶太远';
      else next={...t,owner:id};
    } else if (op.kind === 'put') {
      const item = p.kit?.find(k=>k.key===op.key);
      if (!item || (t ? t.owner!==id : !op.key.startsWith(id+':'))) error='气瓶归属不符';
      else if (!vector(op.np) || !vector(op.dir) || distance(p.p,op.np)>5 || !canPlace(op.np)) error='挂点不可用';
      else if (t && (t.gas !== item.gas || t.L !== item.L || item.bar>t.bar+.001)) error='气瓶数据不一致';
      else next={key:op.key,owner:null,np:op.np,dir:op.dir,bar:item.bar,L:item.L,gas:item.gas};
    } else return book;
    const tanks = next ? [...book.tanks.filter(b=>b.key!==op.key), {...next,version:op.version+1}] : book.tanks;
    return {rev:book.rev+1,tanks,moves,receipts:[...book.receipts.filter(r=>r.id!==id),{id,seq:op.seq,rev:book.rev+1,error}]};
  }
  return {vector, fresh, facing, vote, empty, receipt, lastMove, decide};
})();
