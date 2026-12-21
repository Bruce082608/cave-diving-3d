// 构建离线单文件所需的 Worker 源码；使用原始共享模型，不维护第二套计算实现。
const fs=require('node:fs'),path=require('node:path');
function plannerWorkerSource(dir=path.resolve(__dirname,'../src')) {
  const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
  const math=read('10_boot.js').match(/^const (?:clamp|lerp|smooth|damp) = .*$/gm).join('\n');
  return [math,'let game=null; const DIFF=()=>({id:game?.difficulty||"normal"});',
    read('60_player.js'),read('78_plan_engine.js'),`
self.onmessage=({data:{id,input}})=>{
  try{
    game=input.game;
    const result=input.type==='quick'?computeQuickEstimate(input):createPlanEngine(input.S,game,input.stats).solve(input.route);
    self.postMessage({id,result});
  }catch(error){self.postMessage({id,error:String(error?.message||error)});}
};
`].join('\n');
}
module.exports={plannerWorkerSource};
