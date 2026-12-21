import {transport} from '../harness-plugin/transport.js'
// Local diagnostics unless an operator explicitly supplies a member file.
import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {source} from '../paths.mjs'

const [file,parent]=process.argv.slice(2)
const warn=msg=>{console.error('[需处理] '+msg);process.exitCode=1}
const pass=msg=>console.log('[通过] '+msg)
const [major,minor,patch]=process.versions.node.split('.').map(Number)
const atLeast=(m,p)=>minor>m||(minor===m&&patch>=p)
if(major>26 || major===26&&atLeast(13,1) || major===24&&atLeast(22,3))pass('Node '+process.versions.node)
else warn('请使用符合 Harness 版本要求的 Node 24.22.3+（24.x）或 26.13.1 以上')
try{
  const {DatabaseSync}=await import('node:sqlite')
  const db=new DatabaseSync(':memory:')
  db.exec('SELECT 1')
  db.close()
  pass('内置 SQLite 可用')
}catch{warn('Node 没有可用的内置 SQLite')}
try{
  const cli=join(source,'apps/cli/lib/bin.js')
  const dist=join(source,'apps/web/dist/index.html')
  const pkg=JSON.parse(readFileSync(join(source,'package.json'),'utf8'))
  if(!existsSync(cli)||!existsSync(dist))throw Error()
  pass('找到 Harness 源码 '+pkg.version+' 及 CLI 和 Web 构建文件。实际版本请再看 Web 左上角。')
}catch{
  warn('未找到 Harness 构建文件。将 HARNESS_SOURCE 设为源码根目录，或用 node scripts/trial.mjs --board-only 先试网页。')
}
if(!file){
  console.log('仅检查本机环境。检查成员配置请追加个人配置文件路径和浏览器中的 Harness 来源。')
}else{
  let config
  try{
    config=JSON.parse(readFileSync(file,'utf8'))
    const {origin,id,web,agent}=config
    if(transport(origin,config.allowPrivateHttp)==='private-http')console.warn('[提示] 内网 HTTP 试用，仅使用模拟数据和试用身份。')
    if(!/^[a-z][a-z0-9_-]{0,31}$/.test(id||'')||!web||web===agent)throw Error()
    if(agent && (!parent || new URL(parent).origin!==parent))throw Error()
    if(parent && new URL(parent).origin!==parent)throw Error()
  }catch{
    warn('检查个人 JSON 文件和 Harness 地址。使用完整来源，例如 http://127.0.0.1:3080，不要附路径、登录参数或末尾斜杠。')
    process.exit(1)
  }
  const {origin,id}=config
  const send=(path,init={})=>fetch(origin+path,{...init,redirect:'error',signal:AbortSignal.timeout(6000)})
  try{
    const health=await send('/healthz')
    if(!health.ok||!(await health.json()).ok)throw Error()
    pass('工作台健康检查')
    for(const kind of config.agent?['web','agent']:['web']){
      const r=await send('/api/check',{method:'POST',headers:{'Content-Type':'application/json',
        'X-Board-Member':id,Authorization:'Bearer '+config[kind]},body:JSON.stringify({kind,parent})})
      if(r.status===403){warn('当前 Harness 地址未列入服务端 parents。核对协议、主机和端口，更新后重启服务。');break}
      if(r.status===401){warn(kind+' 凭据与本人身份不匹配或已失效，请重新领取本人配置。');break}
      if(r.status===404){warn('请先将共享服务升级到支持 /api/check 的版本。');break}
      if(!r.ok)throw Error()
      const data=await r.json()
      if(!data.ok)throw Error()
      if(!config.agent && data.role!=='viewer'){warn('缺少个人 Agent 凭据。');break}
      pass((kind==='web'?'网页':'Agent')+'身份匹配 · '+(data.demo?'本机模拟':data.pilot?'模拟团队试用':'共享服务')+(parent?' · 已允许该来源':''))
    }
  }catch(e){
    const cause=e.cause?.code||''
    warn(/CERT|ISSUER|SELF_SIGNED/.test(cause)?'Node 尚未信任内网证书，请使用管理员提供的 CA。':
      '连接失败。请核对服务状态、域名、内网连接、反向代理和证书。')
  }
}
