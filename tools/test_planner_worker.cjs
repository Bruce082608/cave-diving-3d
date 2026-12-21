// Node Worker Threads 运行构建时嵌入浏览器的同一份后台脚本。
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {Worker}=require('node:worker_threads'),{performance}=require('node:perf_hooks');
const {plannerWorkerSource}=require('./planner_worker.cjs');
const workerSource=plannerWorkerSource();
const scheduler=fs.readFileSync(path.join(__dirname,'../src/78_plan_jobs.js'),'utf8');
const {createPlannerJobs}=vm.runInNewContext(scheduler+'\n;({createPlannerJobs})',{setTimeout,clearTimeout});
let syncResult;
const self={postMessage:r=>{syncResult=structuredClone(r);}};
vm.runInNewContext(workerSource,{self,console});
const input={
  S:{cen:0,bottom:5,dpv:true,ccr:true,dual:true},stats:{n:0},
  route:[{x:0,y:0,z:0,depth:0,s:0,surface:0},{x:0,y:-46,z:0,depth:46,s:46},{x:350,y:-46,z:0,depth:46,s:396},{x:350,y:0,z:0,depth:0,s:442,surface:1}],
  game:{difficulty:'real',restMinutes:720,loadout:{setpoint:1.2},diver:{T:Array.from({length:32},(_,i)=>i<16?.750737:0),cns:0},staged:[],world:{cenotes:[{id:0,name:'入口'},{id:1,name:'出口'}]}}
};
function sync(x){self.onmessage({data:{id:1,input:x}});assert(!syncResult.error);return syncResult.result;}
let created=0,terminated=0;
function factory(){
  created++;
  const w=new Worker(`const {parentPort}=require('node:worker_threads');const self={postMessage:v=>parentPort.postMessage(v)};\n${workerSource}\nparentPort.on('message',data=>self.onmessage({data}));`,{eval:true});
  const bridge={postMessage:v=>w.postMessage(v),terminate(){terminated++;w.terminate();}};
  w.on('message',data=>bridge.onmessage?.({data}));w.on('error',error=>bridge.onerror?.(error));w.on('messageerror',()=>bridge.onmessageerror?.());
  return bridge;
}
const jobs=createPlannerJobs(factory,0);
const run=x=>new Promise((resolve,reject)=>jobs.request(x,resolve,reject));
(async()=>{
  try{
    const expected=sync(input),snapshot=structuredClone(input);assert(!expected.err && expected.scenarios.length===4);
    const t=performance.now(),actual=await run(input);assert.deepEqual(actual,expected);assert.deepEqual(input,snapshot);
    assert.strictEqual(actual.ev,actual.runs.at(-1)); // Worker structured clone preserves shared references.
    console.log('PASS: actual background thread matches synchronous CCR four-scenario result; elapsed', (performance.now()-t).toFixed(1),'ms');
    const firstCount=created;assert.strictEqual(await run(input),actual);assert.equal(created,firstCount);
    const large=structuredClone(input);large.route[2].x=1200;large.route[2].s=1246;large.route[3].x=1200;large.route[3].s=1292;
    let stale=false;jobs.request(large,()=>{stale=true;},()=>{stale=true;});
    await new Promise(r=>setTimeout(r,15));assert(jobs.pending);
    // 联机测绘会反复提交相同输入：沿用正在进行的计算，只回调最新一次。
    {
      const made=created,again=structuredClone(input);again.S.bottom=7;let first=false;
      jobs.request(again,()=>{first=true;},assert.fail);await new Promise(r=>setTimeout(r,15));
      const stopped=terminated,result=await run(again);
      assert(!first&&result.ev&&terminated===stopped&&created<=made+1);
    }
    jobs.request(large,()=>{stale=true;},()=>{stale=true;});await new Promise(r=>setTimeout(r,15));
    const quick={type:'quick',depth:40,minutes:12,mix:'ccr',game:structuredClone(input.game)};
    const safe=await run(quick);assert.deepEqual(safe,sync(quick));assert(!stale&&terminated>=1);
    assert.equal(jobs.pending,false);
    console.log('PASS: cancel in-flight job, ignore obsolete result, quick estimate parity, exact input cache');
    const failJobs=createPlannerJobs(()=>{throw Error('unsupported');},0);
    const error=await new Promise(resolve=>failJobs.request(input,()=>assert.fail('unexpected result'),resolve));
    assert.match(error,/unsupported/);assert(!failJobs.pending);failJobs.close();
    console.log('PASS: unavailable Worker reports failure instead of blocking on main thread');
  } finally{jobs.close(true);}
})().catch(error=>{console.error(error);process.exitCode=1;});
