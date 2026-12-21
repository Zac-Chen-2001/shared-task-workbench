// Disposable, separate from both production and the desktop demo. No account is shared by default.
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {root} from '../paths.mjs'
import {binding,privateIP} from '../harness-plugin/transport.js'
import {demoTeam,provision,readJSON} from '../accounts.mjs'
import {service} from '../server.mjs'
import {seed} from '../seed.mjs'

const [mode,ip,addresses,extra]=process.argv.slice(2)
const direct=mode==='--http'
if(extra||!(mode==='--tunnel'&&!ip || direct&&privateIP(ip)&&addresses)){
  console.error('用法  node scripts/pilot.mjs --tunnel  或  node scripts/pilot.mjs --http 服务器私网IPv4 办公电脑IPv4列表（逗号分隔）')
  process.exit(1)
}
const dir=join(root,'runtime',direct?'pilot-http':'pilot-tunnel')
const port=4317
const origin='http://'+(direct?ip:'127.0.0.1')+':'+port
const parents=['127.0.0.1','localhost'].flatMap(h=>[3080,4318].map(p=>'http://'+h+':'+p))
const config={port,origin,dir,parents,demo:false,pilot:true,allowPrivateHttp:direct,clients:addresses?.split(',')}
const {host}=binding(config)
process.umask(0o077)
const fresh=!existsSync(join(dir,'identities.json'))
if(fresh&&existsSync(join(dir,'tasks.sqlite')))throw Error('已有试用数据库，身份文件缺失，拒绝重新发放')
if(fresh)provision(dir,origin,demoTeam,direct)
else if(readJSON(join(dir,'members/lin.local.json')).origin!==origin)throw Error('试用地址已变化，请另用新目录初始化，保留旧目录备份')
const {server,board}=service(config)
if(fresh)seed(board)
server.on('error',e=>{
  console.error(e.code==='EADDRINUSE'?'端口已被占用，请先检查其他服务。':'监听失败，请检查服务器网卡地址和端口。')
  process.exitCode=1
})
server.listen(port,host,()=>{
  console.log('模拟团队试用已启动',origin)
  console.log(direct?'HTTP 明文传输，限已批准的隔离测试网和模拟数据。':'仅监听回环，其他电脑需使用已批准的 SSH 隧道。')
  console.log('每人只领取自己的文件，目录',join(dir,'members'))
  console.log('仅用于试用，按 Ctrl+C 停止。')
})
