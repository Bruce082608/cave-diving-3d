// 使用实际游戏源码，检查模型不变量，不是现实潜水设备验证。
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),{performance}=require('node:perf_hooks');
const source=fs.readFileSync(require('node:path').join(__dirname,'../src/60_player.js'),'utf8');
const {CCR,Deco,GASES,densityAt,ambP}=vm.runInNewContext(source+'\n;({CCR,Deco,GASES,densityAt,ambP})',{clamp:(x,a,b)=>Math.max(a,Math.min(b,x))});
const near=(a,b,eps=1e-8)=>assert(Math.abs(a-b)<eps,`${a} != ${b}`);
let seed=0x17819abc,maxError=0;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;}
function check(l){
  const a=l.account;
  for(let i=0;i<4;i++){
    const expected=a.initialSpecies[i]+a.added[i]-a.removed[i]-(i===0?a.uptake:0)+(i===3?a.produced-a.captured:0);
    maxError=Math.max(maxError,Math.abs(l.contents[i]-expected));near(l.contents[i],expected);
    assert(Number.isFinite(l.contents[i])&&l.contents[i]>=0);
  }
  near(CCR.total(l),a.initial+a.oxygen+a.diluent-a.uptake+a.produced-a.captured-a.vent-a.leak);
  assert(CCR.total(l)<=CCR.capacity(l.depth,l)+1e-8);
  assert(l.delivery>=0&&l.delivery<=1&&l.scrub>=0&&l.waterL>=0);
  assert(l.beds.every(b=>b.left>=0&&b.heat>=0&&b.heat<=1&&b.wet>=0&&b.wet<=1));
  near(l.scrub,l.beds.reduce((s,b)=>s+b.left,0));
  for(const v of [l.bar,l.dilBar,l.offO2?.bar??0,l.offDil?.bar??0])assert(Number.isFinite(v)&&v>=0);
  const g=CCR.mix(l);if(CCR.total(l)>0)near(g.fO2+g.fN2+g.fHe+g.fCO2,1);
}
for(let j=0;j<100;j++){
  const l=CCR.create(['air','tx','deep'][j%3],1.2,random()*100);
  if(j%3===0){l.offO2={gas:'o2',L:11,bar:207};l.offDil={gas:'tx',L:11,bar:207};}
  const o=l.offO2||l,d=l.offDil||l,o0=o.bar*o.L,d0=(d===l?d.dilBar:d.bar)*d.L;
  for(let i=0;i<40;i++){
    const depth=Math.max(0,l.depth+(random()-.5)*16),work=.7+random()*1.5;
    if(i===10&&j%4===0)l.leak=true;
    if(i===20&&j%8===0)l.flood=true;
    if(i===25&&j%7===0)l.sensorFaults[1]='frozen';
    if(i===30&&j%7===0)l.sensorFaults[2]='bias';
    if(i===24&&j%9===0)l.solenoidFault='closed';
    if(i===28&&j%11===0)l.solenoidFault='open';
    CCR.consume(l,depth,.01+random()*.28,work);
    if(i%11===0)CCR.flush(l,l.depth);
    check(l);
    near(o0-o.bar*o.L,l.account.oxygen);
    near(d0-(d===l?d.dilBar:d.bar)*d.L,l.account.diluent);
  }
}
console.log('PASS: 4000 deterministic transitions, component/cylinder/total inventories; maximum component error',maxError);
{
  const l=CCR.create('tx',1.2,40);
  l.offDil={gas:'tx',L:11,bar:ambP(40)+.01};l.offO2={gas:'o2',L:11,bar:207};
  const snapshot=JSON.stringify(l);
  assert(!CCR.flush(l,40));assert.equal(JSON.stringify(l),snapshot);
  l.offDil.bar=100;const ref=l.offDil,oxygen=l.offO2;
  assert(CCR.flush(l,40));assert.equal(l.offDil,ref);assert.equal(l.offO2,oxygen);
  const cp=CCR.copy(l);cp.offDil.bar=0;cp.readings[0]=0;cp.beds[0].left=0;cp.contents[0]=0;
  assert(l.offDil.bar>0&&l.readings[0]>0&&l.beds[0].left>0&&l.contents[0]>0);
  const before=CCR.mix(l);l.offDil={gas:'deep',L:11,bar:207};
  near(CCR.mix(l).fHe,before.fHe);
  near(CCR.mix(l).po2,before.po2);
  check(l);
}
{
  const l=CCR.create('tx',1.2,40),po2=CCR.mix(l).po2;
  l.bar=l.dilBar=ambP(40);
  CCR.remove(l,CCR.total(l)*.99999);
  CCR.consume(l,40,0,.7);
  near(CCR.mix(l).po2,po2);assert(l.starved&&l.delivery<.001);
  assert.equal(CCR.stock(l,'offDil'),0);assert.equal(CCR.draw(l,'offDil',100),0);
  const T=Deco.tissues(),before=T.slice();
  l.flood=true;CCR.consume(l,40,.01,.7);
  Deco.step(T,40,1,CCR.mix(l));assert.deepEqual(T,before);
  assert(Deco.plan(T,40,0,CCR.mix(l)).invalid);
  assert.equal(Deco.ndl(T,40,CCR.mix(l)),null);
}
{
  // 回路正常时，浅水的免减压时间不能因为吸收剂迟早用完就变成不可用。
  for(const depth of [6,12,18]) {
    const mix=CCR.mix(CCR.create('air',0,depth));
    assert(Deco.ndl(Deco.tissues(),depth,mix)>180,depth+' m');
    assert.equal(Deco.run(Deco.ndlSteps(Deco.tissues(),depth,mix,99)),99);
  }
  // 耗材所剩不多时，仍按正常回路气体推算，与满罐结果接近。
  const low=CCR.create('air',0,24);low.scrub=30;
  assert(Math.abs(Deco.ndl(Deco.tissues(),24,CCR.mix(low))-Deco.ndl(Deco.tissues(),24,CCR.mix(CCR.create('air',0,24))))<4);
}
{
  const l=CCR.create('tx',1.2,40),before=JSON.stringify(l),T=Deco.tissues();
  const start=performance.now(),plan=Deco.plan(T,40,0,CCR.mix(l)),elapsed=performance.now()-start;
  const gen=Deco.planSteps(T,40,0,CCR.mix(l));let result,steps=0;do{result=gen.next();steps++;}while(!result.done);
  assert.deepEqual(result.value,plan);assert.equal(JSON.stringify(l),before);
  assert(steps>1);
  near(densityAt(GASES.tx,0),.62886);
  const g=CCR.mix(l);near(densityAt(g,40),ambP(40)/1.013*(1.429*g.fO2+1.251*g.fN2+.1785*g.fHe+1.977*g.fCO2));
  const down=CCR.consume(l,60,3,.7),hold=CCR.consume(l,60,3,.7),up=CCR.consume(l,40,3,.7);
  assert(down.diluent>hold.diluent&&down.diluent>up.diluent&&hold.oxygen>0&&l.account.vent>0);
  console.log('PASS: pressure headroom, independent stocks, transactional flush, non-mutating forecast, density reference; forecast chunks:',steps,'sync ms:',elapsed.toFixed(2));
}
