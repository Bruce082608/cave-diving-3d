// node build.js && node tools/test_updates.cjs（与 test_menu.cjs 共用 Chrome / puppeteer-core）
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const puppeteer=require('puppeteer-core');
const {archive,append}=require('./updates.cjs');

async function test() {
  const tmp=fs.mkdtempSync(path.join(process.env.PI_SCRATCH_DIR || os.tmpdir(),'notes-'));
  let browser;
  try {
    const first=path.join(tmp,'0001.json');
    fs.copyFileSync(path.join(__dirname,'../updates/0001.json'),first);
    const original=fs.readFileSync(first,'utf8');
    for (let n=2;n<=103;n++) {
      const long=n===54;
      append([long?'长标题'.repeat(60):`测试 ${n}`,'项目',long?'X'.repeat(5000):`内容 ${n}`,'备注',`关键词_${n}_`],tmp,Date.UTC(2027,0,n));
    }
    const data=archive(tmp);
    assert.equal(data.length,103);
    assert.equal(data[0].id,'103');
    assert.equal(data.at(-1).id,'01');
    assert.equal(fs.readFileSync(first,'utf8'),original);
    assert.throws(()=>append(['错误格式','没有正文'],tmp));
    fs.unlinkSync(path.join(tmp,'0042.json'));
    assert.throws(()=>archive(tmp),/0042/);
    // 只装载真实游戏的样式和手记模块；测试档案绝不进入正式构建。
    const game=fs.readFileSync(path.join(__dirname,'../洞穴潜水.html'),'utf8');
    const code=fs.readFileSync(path.join(__dirname,'../src/79_updates.js'),'utf8');
    const file=path.join(tmp,'notes.html');
    fs.writeFileSync(file,game.slice(0,game.indexOf('</style>'))+`</style></head><body class="touch"><button id="btnUpdates">打开</button>
      <script>const game={},$=id=>document.getElementById(id);${code}
      if(!localStorage.getItem('cave.updates.read'))localStorage.setItem('cave.updates.read','102');
      mountUpdates(${JSON.stringify(data).replace(/</g,'\\u003c')});</script>`);
    browser=await puppeteer.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
    const p=await browser.newPage(), errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.setViewport({width:1366,height:768,hasTouch:true});
    await p.goto(pathToFileURL(file).href);
    assert(await p.$eval('#btnUpdates',b=>b.classList.contains('unread')));
    assert.equal(await p.$eval('#updateLog',d=>d.open),false);
    await p.tap('#btnUpdates');
    await p.waitForSelector('#updateLog[open]');
    const all=await p.evaluate(()=>{
      const ids=[];
      while(true){
        ids.push(...Array.from(document.querySelectorAll('#updateLog nav b'),b=>b.textContent));
        if(document.querySelector('#indexNext').disabled) return ids;
        document.querySelector('#indexNext').click();
      }
    });
    assert.deepEqual(all,data.map(i=>i.id));
    await p.click('[data-issue="102"]');
    assert(await p.$eval('#notesNext',b=>b.disabled));
    await p.click('#notesPrev');
    assert.equal(await p.$eval('#updateLog output',el=>el.textContent),'102 / 103');
    await p.select('#indexJump','0');
    await p.click('[data-issue="4"]');
    await p.click('#notesNext');
    assert.equal(await p.$eval('#indexJump',el=>el.selectedIndex),1);
    await p.type('#notesSearch','2026.12.16');
    assert.equal(await p.$$eval('[data-issue]',nodes=>nodes.length),1);
    await p.click('#notesLatest');
    await p.setViewport({width:390,height:844,hasTouch:true});
    await p.tap('#notesBrowse');
    await p.type('#notesSearch','关键词_54_');
    await p.tap('[data-issue="49"]');
    const rect=await p.$eval('#updateLog article',el=>{
      const {x,y,width,height}=el.getBoundingClientRect();
      return {x:x+width/2,y:y+height*.8,overflow:el.scrollWidth-el.clientWidth};
    });
    assert(rect.overflow<=1);
    await p.$eval('#updateLog article',el=>{
      el.addEventListener('scrollend',()=>{el.dataset.settled='yes';},{once:true});
    });
    await p.touchscreen.touchStart(rect.x,rect.y);
    for (let i=1;i<=8;i++) await p.touchscreen.touchMove(rect.x,rect.y-i*18);
    await p.touchscreen.touchEnd();
    await p.waitForFunction(()=>document.querySelector('#updateLog article').scrollTop>0,{timeout:3000});
    assert.equal(await p.$eval('#updateLog output',el=>el.textContent),'50 / 103');
    await p.waitForSelector('#updateLog article[data-settled=yes]',{timeout:4000});
    await p.tap('#notesClose');
    await p.waitForFunction(()=>localStorage.getItem('cave.updates.read')==='103');
    await p.reload();
    assert.equal(await p.$eval('#updateLog',el=>el.open),false);
    await p.tap('#btnUpdates');
    assert.equal(await p.$eval('#updateLog output',el=>el.textContent),'1 / 103');
    for (const [width,height] of [[844,390],[932,270],[667,375],[740,360],[390,844]]) {
      await p.setViewport({width,height,hasTouch:true});
      await p.waitForSelector('#notesBrowse',{visible:true});
      await p.tap('#notesBrowse');
      await p.waitForSelector('#notesReturn',{visible:true});
      await p.tap('#notesReturn');
      assert(await p.$eval('#notesClose',b=>b.offsetHeight>=44));
      assert(await p.$eval('#updateLog article',el=>el.clientHeight>70 && el.scrollWidth<=el.clientWidth+1));
      await p.tap('#notesClose');
      assert.equal(await p.$eval('#updateLog',d=>d.open),false);
      await p.tap('#btnUpdates');
    }
    await p.setViewport({width:844,height:390,hasTouch:true});
    await p.touchscreen.tap(2,2);
    assert.equal(await p.$eval('#updateLog',d=>d.open),false);
    await p.addStyleTag({content:'#updateLog:not(.simple){width:0;height:0}'});
    await p.tap('#btnUpdates');
    await p.waitForSelector('#updateLog.simple[open]');
    await p.tap('#notesClose');
    assert.equal(await p.$eval('#updateLog',d=>d.open),false);
    await p.addStyleTag({content:'#updateLog.simple{height:0}'});
    await p.tap('#btnUpdates');
    await p.waitForSelector('#updateLog:not([open])',{timeout:2000});
    assert.deepEqual(errors,[]);
    console.log('PASS: 103 issues, 21 index pages, old entries intact, missing file, jump/search, touch scroll, read and reopen');
  } finally {
    await browser?.close();
    fs.rmSync(tmp,{recursive:true,force:true});
  }
}
test().catch(e=>{console.error(e);process.exitCode=1;});
