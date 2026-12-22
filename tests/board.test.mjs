import {privateIP,transport,binding} from '../harness-plugin/transport.js'
import {Readable} from 'node:stream'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {once} from 'node:events'
import {demoTeam,provision,readJSON} from '../accounts.mjs'
import {service} from '../server.mjs'
import {Board,day} from '../store.mjs'
import {root} from '../paths.mjs'

function setup(t){
  const b=new Board(':memory:',demoTeam.map(([id,name,role,job])=>({id,name,role,job})))
  t.after(()=>b.db.close())
  const who=id=>b.people.find(m=>m.id===id)
  const run=(id,d)=>b.transact(()=>b.update(who(id),d))
  const agent=(id,d)=>b.agent(who(id),'workbench_change',d)
  const publish=(id,r)=>run(id,{action:'publish',draft:r.draft})
  return {b,who,run,agent,publish}
}
test('Agent 录入、组长分派与重启前权限检查',t=>{
  const {b,who,run,agent,publish}=setup(t)
  const d=agent('lin',{action:'create',title:'修复知识库引用'})
  assert.equal(b.snapshot(who('zhou')).tasks.length,0)
  assert.throws(()=>publish('chen',d),{status:409})
  const task=publish('lin',d)
  const a={action:'assign',id:task.id,version:task.version,owner:'xu'}
  assert.throws(()=>agent('lin',a),{status:403})
  assert.throws(()=>run('viewer',a),{status:403})
  const assigned=publish('zhou',agent('zhou',a))
  assert.equal(assigned.owner,'xu')
  assert.throws(()=>run('lin',{...a,action:'claim'}),{status:409})
  assert.match(assigned.history[0].via,/Agent/)
})
test('拒绝冒名、伪造确认、危险链接和过期写入，已授权日常进度才直发',t=>{
  const {b,who,run,agent,publish}=setup(t)
  run('zhou',{action:'create',title:'评测',owner:'lin'})
  const p={id:1,version:1,action:'progress',status:'doing',note:'回归执行中'}
  assert.throws(()=>agent('chen',p),{status:403})
  for(const extra of [{confirmed:true},{owner:'chen'},{by:'chen'},{link:'javascript:alert(1)'},{note:'password=example'}]){
    assert.throws(()=>agent('lin',{...p,...extra}),{status:400})
  }
  assert.throws(()=>agent('lin',{id:1,version:1,action:'accept'}))
  const draft=agent('lin',p)
  assert.equal(b.read(1).status,'todo')
  assert.equal(b.snapshot(who('zhou')).drafts.length,0)
  run('lin',{id:1,version:1,action:'authorize',allowed:true})
  assert.throws(()=>publish('lin',draft),{status:409})
  run('lin',{action:'discard',draft:draft.draft})
  assert.equal(agent('lin',{...p,version:2}).published,true)
  assert.throws(()=>run('lin',{...p,version:2}),{status:409})
  const approval=agent('lin',{...p,version:3,status:'done',link:'https://example.org/pr/1'})
  assert.ok(approval.pending)
  assert.equal(b.read(1).status,'doing')
  run('zhou',{action:'assign',id:1,version:3,owner:'chen'})
  assert.equal(b.read(1).allowed,false)
  assert.throws(()=>publish('lin',approval),{status:409})
  assert.equal(b.snapshot(who('lin')).drafts.length,1)
  run('lin',{action:'discard',draft:approval.draft})
  assert.throws(()=>agent('lin',{...p,version:4}),{status:403})
})
test('协助人、贡献人和负责人独立，同一需求周期内去重，验收独立',t=>{
  const {b,who,run,agent,publish}=setup(t)
  run('zhou',{action:'create',title:'评测',owner:'lin'})
  publish('lin',agent('lin',{action:'progress',status:'blocked',note:'等待接口',helper:'chen',id:1,version:1}))
  const help={action:'help',note:'完成接口联调',id:1,version:2}
  assert.throws(()=>agent('xu',help),{status:403})
  publish('chen',agent('chen',help))
  publish('xu',agent('xu',{id:1,version:3,action:'output',note:'补充测试报告'}))
  assert.equal(b.read(1).helped,true)
  const done=publish('lin',agent('lin',{action:'progress',id:1,version:4,status:'done',note:'合入准备就绪'}))
  assert.equal(done.acceptance,'待验收')
  const report=args=>b.agent(who('lin'),'workbench_report',args)
  assert.equal(report({}).total,3)
  assert.equal(report({}).uniqueTasks,1)
  assert.equal(report({member:'xu'}).total,1)
  assert.equal(report({start:'2000-01-01',end:'2000-01-02'}).total,0)
})
test('Agent 只能交付，合并上线不算完成，人工退回、再交付与验收有记录',t=>{
  const {b,who,run,agent,publish}=setup(t)
  run('zhou',{action:'create',title:'知识库评测',owner:'lin'})
  const report=()=>b.agent(who('lin'),'workbench_report',{})
  const mine=()=>b.agent(who('lin'),'workbench_mine',{}).total
  const action=(action,extra={})=>({action,id:1,version:b.read(1).version,note:'核对回归用例',...extra})
  const accept=()=>action('accept',{acceptance:'已验收'})
  const submit=()=>publish('lin',agent('lin',action('progress',{status:'done'})))
  run('lin',action('authorize',{allowed:true}))
  const candidate=agent('lin',action('progress',{status:'done'}))
  assert.equal(candidate.pending,true)
  assert.equal(b.read(1).status,'todo')
  const submitted=publish('lin',candidate)
  assert.equal(submitted.allowed,false)
  assert.equal(submitted.completed,false)
  assert.equal(mine(),1)
  assert.equal(report().delivered,1)
  assert.equal(report().accepted,0)
  for(const id of ['lin','zhou']){
    assert.throws(()=>agent(id,accept()),{status:400})
    assert.throws(()=>agent(id,action('accept',{acceptance:'已退回'})),{status:400})
    assert.throws(()=>agent(id,action('release',{release:'已上线'})),{status:400})
    assert.throws(()=>agent(id,action('progress',{status:'done',acceptance:'已验收'})),{status:400})
  }
  for(const id of ['chen','viewer'])assert.throws(()=>run(id,accept()),{status:403})
  assert.throws(()=>run('zhou',{...accept(),note:''}),{status:400})
  assert.throws(()=>run('zhou',{...accept(),acceptance:'已合并'}),{status:400})
  for(const release of ['已合并','已上线']){
    const recorded=run('lin',action('release',{release}))
    assert.equal(recorded.acceptance,'待验收')
    assert.equal(recorded.completed,false)
    assert.equal(report().accepted,0)
  }
  const back=run('zhou',action('accept',{acceptance:'已退回',note:'补齐跨文档回归'}))
  assert.equal(back.status,'doing')
  assert.equal(back.outputs[0].acceptance,'已退回')
  assert.match(back.note,/跨文档/)
  assert.equal(b.read(1).allowed,false)
  assert.throws(()=>run('zhou',accept()),{status:403})
  assert.equal(submit().acceptance,'待验收')
  assert.equal(report().accepted,0)
  const accepted=run('lin',accept())
  assert.equal(accepted.completed,true)
  assert.equal(accepted.history[0].by,'lin')
  assert.equal(accepted.history[0].via,'网页')
  assert.equal(mine(),0)
  assert.equal(report().delivered,1)
  assert.equal(report().accepted,1)
  assert.equal(report().total,2)
  assert.equal(report().outputs[1].verification,'已退回')
  run('lin',action('accept',{acceptance:'已退回'}))
  assert.equal(report().accepted,0)
  submit()
  assert.equal(run('zhou',accept()).completed,true)
  assert.equal(report().accepted,1)
})
test('快捷筛选按北京时间、真实姓名与编号定位，未处理协助和可接续分列',t=>{
  const {b,who,run}=setup(t)
  const search=(q={})=>b.agent(who('lin'),'workbench_search',q)
  const create=(title,due,owner='lin')=>run('zhou',{action:'create',title,owner,due})
  create('知识库评审',day())
  create('模型回归','2020-02-02','chen')
  create('发布说明',day())
  assert.equal(search({q:'#1'}).total,1)
  assert.equal(search({q:'#11'}).total,0)
  assert.equal(search({q:'陈宁'}).total,1)
  assert.equal(search({focus:'late'}).tasks[0].id,2)
  run('lin',{action:'progress',id:3,version:1,status:'done',note:'提交说明'})
  run('lin',{action:'progress',id:1,version:1,status:'blocked',helper:'chen',note:'请检查回归集'})
  assert.equal(search({q:'陈宁'}).total,2)
  assert.deepEqual(search().counts,{today:1,late:1,waiting:1,resume:0,review:1})
  assert.equal(search({focus:'today'}).total,1)
  assert.equal(search({focus:'review'}).tasks[0].id,3)
  assert.throws(()=>search({focus:'other'}),{status:400})
  run('chen',{action:'help',id:1,version:2,note:'已检查回归集'})
  assert.equal(search({focus:'resume'}).tasks[0].id,1)
  assert.equal(search({focus:'waiting'}).total,0)
  assert.throws(()=>create('password=example',day()),{status:400})
})
test('HTTP 登录隔离、越权、并发冲突、304 和磁盘恢复',async t=>{
  mkdirSync(join(root,'runtime'),{recursive:true})
  const dir=mkdtempSync(join(root,'runtime/test-'))
  provision(dir,'http://127.0.0.1:4337',demoTeam)
  const {server,origin}=service({dir,port:4337})
  server.listen(4337,'127.0.0.1'); await once(server,'listening')
  t.after(()=>{if(server.listening)server.close()})
  const {web,agent}=readJSON(join(dir,'members/lin.local.json'))
  const req=(path,key,body,headers={})=>fetch(origin+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',...headers},body:body?JSON.stringify(body):undefined})
  assert.equal((await req('/api/board','')).status,401)
  assert.equal((await req('/api/session',agent,{})).status,401)
  assert.equal((await req('/api/session',web,{},{Origin:'https://example.org'})).status,403)
  assert.equal((await req('/agent/workbench_mine',web,{})).status,401)
  for(const [kind,key] of [['agent',agent],['web',web]]){
    const head={'X-Board-Member':'lin'}
    const check={kind,parent:'http://127.0.0.1:4318'}
    assert.equal((await req('/api/check',key,check,head)).status,200)
    assert.equal((await req('/api/check',key,check,{'X-Board-Member':'chen'})).status,401)
    assert.equal((await req('/api/check',key,{...check,parent:'http://127.0.0.1:4323'},head)).status,403)
    assert.equal((await req('/api/check',key,{...check,kind:'id'},head)).status,400)
  }
  assert.equal((await req('/api/session',web,{parent:'http://127.0.0.1:4323'})).status,403)
  assert.equal((await req('/agent/workbench_mine',agent,{}, {'X-Board-Member':'chen'})).status,401)
  const login=async()=> (await (await req('/api/session',web,{})).json()).token
  const token=await login()
  const snap=await req('/api/board',token)
  const data=await snap.json()
  assert.ok(!JSON.stringify(data).includes(agent))
  assert.equal((await req('/api/board',token,null,{'If-None-Match':snap.headers.get('etag')})).status,304)
  const first=data.tasks.find(t=>t.owner==='lin'&&t.status==='doing')
  const post=note=>req('/api/change',token,{id:first.id,version:first.version,action:'progress',status:'doing',note})
  const results=await Promise.all([post('第一版'),post('第二版')])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
  const saved=await results.find(r=>r.ok).json()
  server.close();await once(server,'close')
  const next=service({dir,port:4337})
  assert.equal(next.board.read(first.id).note,saved.note)
  next.board.db.close()
})
test('总览和任务链接只提供网页，身份、只读权限和草稿仍隔离',async t=>{
  mkdirSync(join(root,'runtime'),{recursive:true})
  const dir=mkdtempSync(join(root,'runtime/links-'))
  const {server,origin,host,port}=service({dir,port:4338})
  server.listen(port,host); await once(server,'listening')
  t.after(()=>server.close())
  const {web}=readJSON(join(dir,'members/viewer.local.json'))
  const {agent}=readJSON(join(dir,'members/lin.local.json'))
  const post=(path,key,body)=>fetch(origin+path,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)})
  for(const path of ['/dashboard','/dashboard/','/tasks/11','/tasks/11/?source=chat','/mine','/report']){
    const page=await fetch(origin+path)
    assert.equal(page.status,200)
    assert.equal(page.headers.get('referrer-policy'),'no-referrer')
    const html=await page.text()
    assert.ok(html.includes('id="login"')&&!html.includes('引用错位')&&!html.includes(web))
  }
  for(const path of ['/tasks/11/edit','/tasks/%2e%2e/identities.json','/api/board','/agent/workbench_search']){
    assert.equal((await fetch(origin+path)).status,401)
  }
  const login=await post('/api/session',web,{rememberViewer:true})
  assert.equal(login.headers.has('set-cookie'),false)
  const {token}=await login.json()
  const result=await (await post('/agent/workbench_search',agent,{q:'#11'})).json()
  assert.equal(result.dashboardUrl,origin+'/dashboard')
  assert.equal(result.tasks[0].taskUrl,origin+'/tasks/11')
  const data={action:'progress',id:11,version:result.tasks[0].version,status:'doing',note:'暂未确认的私有草稿'}
  assert.equal((await post('/api/change',token,data)).status,403)
  const draft=await (await post('/agent/workbench_change',agent,data)).json()
  assert.ok(draft.pending && !draft.taskUrl)
  const snap=await fetch(origin+'/api/board',{headers:{Authorization:'Bearer '+token}})
  assert.ok(!(await snap.text()).includes(data.note))
})
test('内网 HTTP 须主动开启并限制源地址，SSH 回环和 HTTPS 默认只监听本机',async t=>{
  // Synthetic values and in-memory requests only. No real network interface.
  const ip=n=>[10,255,255,n].join('.')
  const origin='http://'+ip(10)+':4317'
  const options={origin,port:4317,allowPrivateHttp:true,clients:[ip(11)]}
  assert.equal(privateIP(ip(10)),true)
  assert.equal(privateIP([172,31,0,9].join('.')),true)
  assert.equal(privateIP([172,32,0,9].join('.')),false)
  assert.equal(privateIP([192,168,1,9].join('.')),true)
  assert.equal(binding({origin:'https://tasks.example.org',port:4317}).host,'127.0.0.1')
  assert.equal(binding({origin:'http://127.0.0.1:4317',port:4317}).host,'127.0.0.1')
  assert.throws(()=>transport(origin))
  for(const address of ['http://0.0.0.0:4317','http://tasks.example.org','http://203.0.113.4:4317',origin+'/path']){
    assert.throws(()=>transport(address,true))
  }
  for(const clients of [[],['*'],['203.0.113.4']])assert.throws(()=>binding({...options,clients}))
  assert.throws(()=>binding({...options,port:4000}))
  const dir=mkdtempSync(join(root,'runtime/lan-'))
  provision(dir,origin,demoTeam,true)
  const member=readJSON(join(dir,'members/lin.local.json'))
  assert.equal(transport(member.origin,member.allowPrivateHttp),'private-http')
  assert.throws(()=>service({...options,dir,demo:false}))
  const {server,board,host}=service({...options,dir,demo:false,pilot:true})
  t.after(()=>board.db.close())
  assert.equal(host,ip(10))
  const check=async(src,kind)=>{
    const req=Readable.from([Buffer.from(JSON.stringify({kind,parent:'http://127.0.0.1:3080'}))])
    Object.assign(req,{socket:{remoteAddress:src},method:'POST',url:'/api/check',headers:{
      host:new URL(origin).host,origin,authorization:'Bearer '+member[kind],'content-type':'application/json',
      'x-board-member':'lin','x-forwarded-for':ip(11)}})
    const res={setHeader(){},writeHead(code){this.code=code},end(){}}
    await server.listeners('request')[0](req,res)
    return res.code
  }
  for(const kind of ['web','agent']){
    assert.equal(await check(ip(11),kind),200)
    assert.equal(await check(ip(12),kind),403)
  }
  assert.equal(server.listening,false)
})
