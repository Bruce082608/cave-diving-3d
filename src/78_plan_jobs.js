function createPlannerWorker() {
  const url=URL.createObjectURL(new Blob([PLANNER_WORKER_SOURCE],{type:'text/javascript'}));
  try{return new Worker(url);}finally{URL.revokeObjectURL(url);}
}
// 岸站计算任务：只接受最新请求，终止过时计算；相同输入复用已完成结果。
// 注入 Worker 工厂便于在 Node 中使用实际后台线程进行回归。
function createPlannerJobs(createWorker,delay=45) {
  let worker=null, pending=null, timer=null, serial=0;
  const cache=new Map();
  function stopWorker() {if(worker){worker.terminate();worker=null;}}
  function cancel() {
    serial++;
    if(timer!==null){clearTimeout(timer);timer=null;}
    if(pending){pending=null;stopWorker();}
  }
  function close(clear=false) {cancel();stopWorker();if(clear)cache.clear();}
  function request(input,onResult,onError) {
    const key=JSON.stringify(input);
    // 输入没变就继续等同一次计算，只把结果交给最新的界面状态。
    if(pending?.key===key){Object.assign(pending,{onResult,onError});return;}
    cancel();
    const id=serial;
    if(cache.has(key)) {
      const result=cache.get(key);cache.delete(key);cache.set(key,result);
      onResult(result);return;
    }
    const job={id,key,onResult,onError};pending=job;
    const fail=error=>{
      if(pending!==job)return;
      pending=null;stopWorker();job.onError(error);
    };
    timer=setTimeout(()=>{
      timer=null;if(pending!==job)return;
      try {
        if(!worker)worker=createWorker();
        const current=worker;
        current.onmessage=({data})=>{
          if(current!==worker||pending!==job||data.id!==id)return;
          if(data.error){fail(data.error);return;}
          pending=null;
          // 仅完整结果可以复用，错误允许重新尝试。
          if(!data.result.err){cache.set(key,data.result);if(cache.size>3)cache.delete(cache.keys().next().value);}
          job.onResult(data.result);
        };
        current.onerror=event=>{event.preventDefault?.();fail(event.message||'后台计算失败');};
        current.onmessageerror=()=>fail('后台结果无法读取');
        current.postMessage({id,input});
      } catch(error){fail(String(error?.message||error));}
    },delay);
  }
  return {request,cancel,close,get pending(){return !!pending;}};
}
