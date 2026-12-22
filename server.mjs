import {createServer} from 'node:http'
import {readFileSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Board,check,day} from './store.mjs'
import {digest,secret,provision,readJSON,demoTeam} from './accounts.mjs'
import {demoDir,root} from './paths.mjs'
import {seed} from './seed.mjs'
import {binding} from './harness-plugin/transport.js'

const assets = new Map([['/',['index.html','text/html']],['/dashboard.js',['dashboard.js','text/javascript']],['/dashboard.css',['dashboard.css','text/css']],['/app.js',['app.js','text/javascript']],['/focus.js',['focus.js','text/javascript']],['/style.css',['style.css','text/css']]])
const pagePath=/^\/(?:dashboard|mine|report|tasks\/[1-9]\d{0,15})\/?$/
const viewerCookie='__Host-team-board-viewer'
const sessionSeconds=8*3600
function withLinks(result,origin) {
  const url=id=>origin+'/tasks/'+id
  if(result.pending)return result
  result.dashboardUrl=origin+'/dashboard'
  if(result.published)result.taskUrl=url(result.id)
  if(result.task)result.task.taskUrl=url(result.task.id)
  for(const t of result.tasks||[])t.taskUrl=url(t.id)
  for(const o of result.outputs||[])o.taskUrl=url(o.task)
  return result
}
async function body(req) {
  check(req.headers['content-type']?.split(';')[0]==='application/json','需要 JSON',415)
  let size=0
  const bytes=[]
  for await (const chunk of req){size+=chunk.length;check(size<=24000,'请求过大',413);bytes.push(chunk)}
  let data
  try{data=JSON.parse(Buffer.concat(bytes).toString())}catch{check(false,'JSON 格式错误')}
  check(data && typeof data==='object' && !Array.isArray(data))
  return data
}
export function service({dir=demoDir,demo=true,pilot=false,allowPrivateHttp=false,clients,port=4317,origin='http://127.0.0.1:'+port,
  parents=[4318,4319,4320,4321,3080].map(n=>'http://127.0.0.1:'+n)}={}) {
  const ids=join(dir,'identities.json')
  const dbFile=join(dir,'tasks.sqlite')
  check(!demo || origin==='http://127.0.0.1:'+port,'请检查演示服务地址')
  check(allowPrivateHttp!==true||pilot===true,'明文内网直连只用于模拟试用')
  const {host,accepts}=binding({origin,port,allowPrivateHttp,clients})
  check(new URL(origin).origin===origin && parents.every(p=>new URL(p).origin===p && (p.startsWith('https:')||p.startsWith('http://127.0.0.1:')||p.startsWith('http://localhost:'))),'请使用明确的访问来源')
  if(demo && !existsSync(ids) && !existsSync(dbFile))provision(dir,origin,demoTeam)
  const identities=readJSON(ids)
  const board=new Board(dbFile,identities)
  if(demo && !board.db.prepare('SELECT 1 FROM tasks LIMIT 1').get())seed(board)
  const sessions=new Map()
  const epoch=secret().slice(0,10)
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'self' "+parents.join(' '))
    res.setHeader('Referrer-Policy','no-referrer')
    const send=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))}
    try {
      check(accepts(req.socket.remoteAddress),'该来源未开放',403)
      check(req.headers.host===new URL(origin).host,'不接受该地址',403)
      check(!req.headers.origin || req.headers.origin===origin,'跨站请求已拒绝',403)
      const path=req.url.split('?')[0]
      if(path==='/favicon.ico'){res.writeHead(204);res.end();return}
      const asset=assets.get(pagePath.test(path)?'/':path)
      if(req.method==='GET' && asset){
        const [file,mime]=asset
        const bytes=readFileSync(join(root,'web',file))
        res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'});res.end(bytes);return
      }
      if(req.method==='GET' && path==='/healthz')return send({ok:!!board.db.prepare('SELECT count(*) FROM tasks').get()})
      const auth=req.headers.authorization
      const secure=origin.startsWith('https://')
      const cookie=secure&&req.headers.cookie?.split(/;\s*/).find(k=>k.startsWith(viewerCookie+'='))?.slice(viewerCookie.length+1)
      const setViewer=(value,seconds)=>res.setHeader('Set-Cookie',viewerCookie+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+seconds)
      // A remembered viewer can only restore the read-only board or end that session.
      const restore=!auth && cookie && req.headers['x-board-viewer']==='1' &&
        ((path==='/api/board'&&req.method==='GET')||(path==='/api/logout'&&req.method==='POST'))
      check(restore||auth?.startsWith('Bearer '),'需要登录',401)
      const key=digest(restore?cookie:auth.slice(7))
      const member=req.headers['x-board-member']
      const valid=i=>!member||i.id===member
      if(req.method==='POST' && path==='/api/check'){
        const {parent,kind}=await body(req)
        check(['web','agent'].includes(kind)&&member,'需要区分身份和用途')
        const who=identities.find(i=>valid(i)&&i[kind]===key)
        check(who,'成员配置无效',401)
        check(!parent||parents.includes(parent),'未允许该 Harness 来源',403)
        return send({ok:true,role:who.role,demo,pilot})
      }
      if(req.method==='POST' && path==='/api/session'){
        const {parent,rememberViewer}=await body(req)
        const who=identities.find(i=>valid(i)&&i.web===key)
        check(who,'成员码无效',401)
        check(!parent||parents.includes(parent),'未允许该 Harness 来源',403)
        for(const [k,s] of sessions)if(s.until<=Date.now())sessions.delete(k)
        const token=secret()
        sessions.set(digest(token),{id:who.id,until:Date.now()+sessionSeconds*1000})
        if(secure && who.role==='viewer' && !parent && rememberViewer===true)setViewer(token,sessionSeconds)
        return send({token})
      }
      if(req.method==='POST' && path.startsWith('/agent/')){
        const who=identities.find(i=>valid(i)&&i.agent===key)
        check(who,'Agent 凭据无效',401)
        return send(withLinks(board.agent(who,path.slice(7),await body(req)),origin))
      }
      const session=sessions.get(key)
      check(session && session.until>Date.now(),'登录已过期，请重新进入',401)
      const m=identities.find(i=>valid(i)&&i.id===session.id)
      check(m&&(!restore||m.role==='viewer'),'成员配置无效',401)
      if(req.method==='GET' && path==='/api/board'){
        const etag='"'+[epoch,day(),board.revision,m.id].join('-')+'"'
        if(req.headers['if-none-match']===etag){res.writeHead(304);res.end();return}
        res.setHeader('ETag',etag)
        return send({...board.snapshot(m),demo,pilot,parents})
      }
      if(req.method==='POST' && path==='/api/logout'){
        sessions.delete(key)
        if(cookie && digest(cookie)===key)setViewer('',0)
        return send({ok:true})
      }
      if(req.method==='POST' && path==='/api/change'){
        const d=await body(req)
        return send(board.transact(()=>board.update(m,d)))
      }
      send({error:'未知操作'},404)
    } catch(e) {
      if(!e.status)console.error('服务错误',e.code || e.name)
      send({error:e.status ? e.message : '服务异常，请稍后重试'},e.status || 500)
    }
  })
  server.on('close',()=>board.db.close())
  return {server,board,port,origin,host}
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const env=process.env
  const config=env.BOARD_CONFIG?{...readJSON(env.BOARD_CONFIG),demo:false,pilot:false}:{}
  const {server,port,origin,host}=service(config)
  server.listen(port,host,()=>console.log('团队任务 '+origin+(config.demo===false?'':' · 本机模拟数据，个人配置在 runtime/demo-dev/members')))
}
