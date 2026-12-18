// node tools/test_coop.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=name=>readFileSync(new URL(`../src/${name}.js`,import.meta.url),'utf8');
const rules=vm.runInNewContext(read('79_coop_rules')+'\nCoopRules');
const members=['A','B','C','D'];
const diver=()=>({at:1000,p:[1,2,3],state:'diving',stages:1,vote:true,stop:6,est:5});
for (let n=2;n<=4;n++) {
  const ids=members.slice(0,n), states=new Map(ids.map(id=>[id,diver()]));
  const vote=()=>rules.vote(ids,states,1050);
  assert.equal(vote().all,true);
  for (const id of ids) {
    for (const override of [{vote:false},{state:'entering'},{state:'exiting'},{state:'shore',at:100},{at:100},{stop:0}]) {
      states.set(id,{...diver(),...override}); assert.equal(vote().all,false);
    }
    for (const next of [{stop:3,est:8},{stop:0,est:0}]) {
      states.set(id,{...diver(),...next}); assert(vote().all);
      assert.equal(vote().est,next.est || 5);
    }
    for (const state of ['dead','surface','shore']) {
      states.set(id,{...diver(),state,vote:false});
      assert.equal(vote().all,true);
      assert.equal(vote().size,n-1);
      assert.equal(vote().count,n-1);
    }
    states.delete(id); assert.equal(vote().all,false);
    states.set(id,diver());
  }
}
assert.equal(rules.vote(['A'],new Map([['A',diver()]]),1050).all,true);
assert.equal(rules.vote(['A'],new Map([['A',{...diver(),state:'shore'}]]),1050).all,false);
const waiting=new Map(members.map(id=>[id,{...diver(),stop:0,est:0}]));
assert.equal(rules.vote(members,waiting,1050).all,false);
waiting.get('A').stop=3; waiting.get('A').est=2;
assert.equal(rules.vote(members,waiting,1050).all,true);
waiting.get('D').vote=false;
assert.equal(rules.vote(members,waiting,1050).all,false);
const kit={key:'A:1',gas:'air',bar:117,L:11};
const op={kind:'put',seq:1,key:kit.key,version:0,np:[1,2,3],dir:[1,0,0]};
const take={kind:'take',key:kit.key,version:1,seq:2};
let book=rules.empty();
function apply(id,request,overrides={}) {
  book=rules.decide(book,id,request,{...diver(),kit:[kit],...overrides},1000,5,()=>true);
  return rules.receipt(book,id)?.error;
}
assert.equal(apply('A',op),'');
assert.ok(apply('D',{...take,seq:1},{stages:5}));
assert.ok(apply('C',{...take,seq:1},{p:[10,5,1]}));
assert.equal(book.tanks[0].owner,null);
for (const id of ['B','C','A','D']) apply(id,take);
assert.equal(book.tanks.length,1);assert.equal(book.tanks[0].owner,'B');
assert.equal(book.receipts.filter(r=>!r.error).length,1);
const prev=book;apply('B',take);assert.equal(book,prev);
assert.equal(apply('B',{...op,version:2,seq:3},{kit:[{...kit,bar:72}]}),'');
assert.ok(apply('C',{...take,seq:3})); // stale take after a second deposit
assert.equal(book.tanks[0].owner,null);
assert.equal(apply('D',{...take,seq:3,version:3}),'');
assert.equal(book.tanks[0].bar,72);
assert.equal(book.tanks[0].owner,'D');
console.log('PASS: unanimous 2/3/4, stale votes, contested tank, capacity, distance, duplicate & delayed packets, gas conservation');

// 面对面抢瓶只读取原主人的同步瓶组，不能伪造道具或从过时快照再次扣走。
const a={...diver(),p:[0,-5,0],f:[0,0,1],kit:[kit],seen:0};
const b={...diver(),p:[0,-5,1],f:[0,0,-1],kit:[],seen:0};
const grab={kind:'grab',peer:'A',key:kit.key,seq:1,version:0};
const trade=(ledger,who,req,me,peer,clear=true,fits=true)=>rules.decide(ledger,who,req,me,1050,5,()=>true,
  {peer,clear:()=>clear,valid:()=>true,fits:()=>fits});
for (const bad of [{at:100},{p:[0,-5,5]},{f:[0,0,1]},{stages:5},{state:'shore'}]) {
  assert(rules.receipt(trade(rules.empty(),'B',grab,{...b,...bad},a),'B').error);
}
assert(rules.receipt(trade(rules.empty(),'B',grab,b,a,false),'B').error);
const stolen=trade(rules.empty(),'B',grab,b,a);
assert.equal(stolen.tanks[0].owner,'B');
assert.equal(stolen.tanks[0].bar,117);
assert.equal(trade(stolen,'B',grab,b,a),stolen);
assert(rules.receipt(trade(stolen,'C',grab,b,a),'C').error);
const restage=(ledger,seq,np)=>rules.decide(ledger,'B',{...op,seq,version:1,np},{...b,seen:1,kit:[kit]},1050,5,()=>true);
const distant=restage(stolen,2,op.np);
assert.equal(rules.receipt(distant,'B').error,'挂点不可用');
const again=restage(distant,3,[0,-5,2]);
assert.equal(rules.receipt(again,'B').error,'');
assert.equal(again.tanks[0].owner,null);
const give={kind:'give',peer:'B',key:'gear:8',seq:1,version:0};
const sender={...a,offer:{type:'glow',key:give.key,amount:3}};
assert(rules.receipt(trade(rules.empty(),'A',give,sender,b,true,false),'A').error);
const gifted=trade(rules.empty(),'A',give,sender,b);
assert.equal(rules.lastMove(gifted,'B').item.amount,3);
assert.equal(trade(gifted,'A',give,sender,b),gifted);
assert(rules.receipt(trade(gifted,'A',{...give,seq:2},sender,b),'A').error);
assert(rules.receipt(trade(rules.empty(),'B',{...grab,key:give.key},b,sender),'B').error);
console.log('PASS: trade reach, occlusion, stale inventory, contested theft, restaging, capacity and retries');
