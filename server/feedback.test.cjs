const {test}=require('node:test')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {createServer}=require('node:http')
const {mkdtempSync,readFileSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {feedback}=require('./feedback.cjs')

test('公共留言、作者权限、编辑冲突、跨域访客和重启恢复',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'cave-mail-'))
  let app, server, origin, cookie
  async function start() {
    app=feedback({dir,proxy:true})
    server=createServer(app.handle).listen(0,'127.0.0.1')
    await once(server,'listening')
    origin='http://127.0.0.1:'+server.address().port
  }
  async function stop() {
    app.close()
    await new Promise(resolve=>server.close(resolve))
  }
  await start()
  t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true})})
  const key=readFileSync(join(dir,'author.key'),'utf8').trim()
  async function call(path='',data,status=200,headers={}) {
    const r=await fetch(origin+'/feedback'+path,{
      headers:{origin,'Content-Type':'application/json',...headers},
      ...(data?{method:'POST',body:JSON.stringify(data)}:{})
    })
    assert.equal(r.status,status,path)
    if (path==='/login' && r.ok) {
      const set=r.headers.get('set-cookie')
      assert.match(set,/HttpOnly; SameSite=Strict/)
      cookie=set.split(';')[0]
    }
    return r.json()
  }
  await call('',{body:'  ',kind:'bug'},400)
  await call('',{body:'A'.repeat(601),kind:'idea'},400)
  await call('',{body:'x',kind:'bad'},400)
  await call('',{body:'x',kind:'idea'},403,{origin:'https://other.example'})
  const post={body:'文字 <img> ',kind:'idea',reply:'假回复',author:true}
  async function checkStream(rev) {
    const events=await fetch(origin+'/feedback/events',{headers:{origin:'null'},signal:AbortSignal.timeout(3000)})
    assert.equal(events.headers.get('access-control-allow-origin'),'null')
    const reader=events.body.getReader()
    const first=await reader.read()
    await reader.cancel()
    assert.equal(new TextDecoder().decode(first.value),'retry: 5000\ndata: '+rev+'\n\n')
  }
  await checkStream(0)
  await call('',post,200,{origin:'null'})
  await call('',post,429)
  const edit={id:1,changed:1,body:'收到'}
  await call('/reply',edit,403)
  await call('/login',{key:'no'},403)
  await call('/login',{key},403,{origin:'null'})
  await call('/login',{key})
  await call('/hide',edit,403,{origin:'null',cookie})
  assert.equal((await call('',null,200,{cookie})).author,true)
  assert.equal((await call('',null,200,{origin:'null',cookie})).author,false)
  const first=(await call('?filter=pending')).posts[0]
  assert.equal(first.body,'文字 <img>')
  assert.equal(first.reply,null)
  assert.equal((await call('?filter=bug')).posts.length,0)
  await call('/reply',edit,200,{cookie})
  await call('/hide',edit,409,{cookie})
  await call('/reply',{...edit,body:'已修复',changed:2},200,{cookie})
  await stop()
  await start()
  await checkStream(3)
  const page=await call('?filter=idea',null,200,{cookie})
  assert.equal(page.author,false)
  assert.equal(page.posts[0].reply,'已修复')
  assert.equal((await call('?filter=pending')).posts.length,0)
  await call('/login',{key})
  await call('/hide',{...edit,changed:3},200,{cookie})
  assert.deepEqual(await call(),{author:false,rev:4,more:false,posts:[]})
  await call('/logout',{},200,{cookie})
  await call('/reply',edit,403,{cookie})
  for(let i=1;i<=22;i++) await call('',post,200,{'x-real-ip':'192.0.2.'+i})
  const p=await call()
  assert.equal(p.more,true)
  assert.equal(p.posts.length,20)
  const next=await call('?before='+p.posts.at(-1).changed)
  assert.deepEqual(next.posts.map(p=>p.id),[3,2])
  assert.equal(next.more,false)
})
