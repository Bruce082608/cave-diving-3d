const {test}=require('node:test')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {createServer}=require('node:http')
const {mkdtempSync,readFileSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {feedback,setKey}=require('./feedback.cjs')

test('公共留言、作者权限、编辑冲突、跨域访客和重启恢复',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'cave-mail-'))
  let app, server, origin, cookie
  async function start() {
    app=feedback({dir,proxy:true,door:'/feedback/x/'})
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
  // 完整版的入口只给登录过的会话
  const pass=async headers=>(await fetch(origin+'/feedback/pass',{headers})).status
  assert.deepEqual([await pass({}),await pass({cookie}),await pass({cookie:'cave_author='+'0'.repeat(64)}),await pass({cookie,origin:'null'})],[403,204,403,403])
  assert.equal((await call('',null,200,{cookie})).door,'/feedback/x/')
  assert.equal('door' in await call(),false)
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
  assert.deepEqual(await call(),{author:false,rev:4,notice:null,more:false,posts:[]})
  await call('/logout',{},200,{cookie})
  await call('/reply',edit,403,{cookie})
  for(let i=1;i<=22;i++) await call('',post,200,{'x-real-ip':'192.0.2.'+i})
  const p=await call()
  assert.equal(p.more,true)
  assert.equal(p.posts.length,20)
  const next=await call('?before='+p.posts.at(-1).changed)
  assert.deepEqual(next.posts.map(p=>p.id),[3,2])
  assert.equal(next.more,false)
  // 作者改用自己的密钥：无需重启，磁盘上没有明文，旧密钥立即失效。
  const mine='author-pass-1234'
  assert.throws(()=>setKey(dir,'short'),/8/)
  setKey(dir,' '+mine+'\n')
  assert(!readFileSync(join(dir,'author.key'),'utf8').includes(mine))
  await call('/login',{key},403)
  await call('/login',{key:''},403)
  await call('/login',{key:mine})
  // 统一回复：整批生效；其中一条已变更时一条也不写。
  const three=(await call()).posts.slice(0,3), pick=list=>list.map(({id,changed})=>({id,changed}))
  await call('/reply',{items:pick(three),body:'已处理',status:'done'},403)
  await call('/reply',{items:[...pick(three).slice(0,2),{id:three[2].id,changed:1}],body:'半批'},409,{cookie})
  assert.equal((await call('?filter=pending')).posts.filter(p=>p.reply).length,0)
  await call('/reply',{items:pick(three),body:'已处理',status:'bad'},400,{cookie})
  await call('/reply',{items:pick(three),body:'已处理',status:'done'},200,{cookie})
  const done=(await call('?filter=done')).posts
  assert.deepEqual(done.map(p=>[p.reply,p.status]),Array(3).fill(['已处理','done']))
  assert.equal(new Set(done.map(p=>p.changed)).size,3)
  // 只改状态时保留原回复。
  await call('/reply',{id:done[0].id,changed:done[0].changed,status:'accepted'},200,{cookie})
  assert.equal((await call('?filter=accepted')).posts[0].reply,'已处理')
  // 公告只有作者能发，固定单列，不能点赞或回复。
  await call('/notice',{body:'冒充公告'},403)
  await call('',{body:'冒充公告',kind:'notice'},400,{'x-real-ip':'192.0.2.90'})
  await call('/notice',{body:'本期已更新'},200,{cookie})
  const board=await call('?filter=pending')
  assert.equal(board.notice.body,'本期已更新')
  assert(!board.posts.some(p=>p.id===board.notice.id || p.status))
  // 点赞：同一浏览器一票，可撤回，不改变留言版本。
  const target=board.posts.at(-1), v=c=>c.repeat(32), vote=(voter,on=true,code=200)=>call('/vote',{id:target.id,voter,on},code)
  assert.equal((await vote(v('a'))).votes,1)
  assert.equal((await vote(v('a'))).votes,1)
  assert.equal((await vote(v('b'))).votes,2)
  assert.equal((await vote(v('b'),false)).votes,1)
  await vote('x',true,400)
  await call('/vote',{id:board.notice.id,voter:v('a'),on:true},400)
  const hot=await call('?sort=hot')
  assert.equal(hot.posts[0].id,target.id)
  assert.equal(hot.rev,board.rev)
  const rest=await call('?sort=hot&skip='+hot.posts.length)
  assert.equal(new Set([...hot.posts,...rest.posts].map(p=>p.id)).size,hot.posts.length+rest.posts.length)
  // 全服统计：遇难必须对应一次下水，每次下水最多一次；离线版不计。
  const stat=async(data,status=200,headers={})=>{
    const r=await fetch(origin+'/stats',{headers:{origin,'Content-Type':'application/json',...headers},
      ...(data?{method:'POST',body:JSON.stringify(data)}:{})})
    assert.equal(r.status,status)
    return r.json()
  }
  await stat({type:'dive',world:'solo'},403,{origin:'null'})
  await stat({type:'dive',world:'nowhere'},400)
  const {id}=await stat({type:'dive',world:'shared'})
  await stat({type:'dive',world:'solo'})
  assert.deepEqual([await stat({type:'death',id}),await stat({type:'death',id}),await stat({type:'death',id:'no'})].map(r=>r.counted),[true,false,false])
  assert.deepEqual(await stat(),{today:{dives:2,deaths:1},total:{dives:2,deaths:1},shared:{dives:1,deaths:1}})
  await stop()
  await start()
  assert.equal((await stat()).total.dives,2)
  assert.equal((await call('?sort=hot')).posts[0].votes,1)
})

test('旧版数据库升级后保留留言和回复',async()=>{
  const {DatabaseSync}=require('node:sqlite')
  const dir=mkdtempSync(join(tmpdir(),'cave-old-'))
  const old=new DatabaseSync(join(dir,'feedback.sqlite'))
  old.exec("CREATE TABLE posts(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL,"+
    "reply TEXT, replied INTEGER, hidden INTEGER NOT NULL DEFAULT 0, changed INTEGER NOT NULL);"+
    "INSERT INTO posts VALUES(1,'bug','旧留言',5,'旧回复',6,0,1)")
  old.close()
  const app=feedback({dir}), server=createServer(app.handle).listen(0,'127.0.0.1')
  await once(server,'listening')
  try {
    const p=(await (await fetch('http://127.0.0.1:'+server.address().port+'/feedback')).json()).posts[0]
    assert.deepEqual([p.body,p.reply,p.status,p.votes],['旧留言','旧回复',null,0])
  } finally {
    app.close()
    await new Promise(resolve=>server.close(resolve))
    rmSync(dir,{recursive:true,force:true})
  }
})
