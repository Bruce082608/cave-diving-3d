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
    for (const override of [{vote:false},{state:'dead'},{at:100},{stop:3},{stop:0}]) {
      states.set(id,{...diver(),...override}); assert.equal(vote().all,false);
    }
    states.delete(id); assert.equal(vote().all,false);
    states.set(id,diver());
  }
}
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
