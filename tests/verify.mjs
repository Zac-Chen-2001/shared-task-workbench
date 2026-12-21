import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { prepareWeb } from '../scripts/web.mjs'
import { source,root } from '../paths.mjs'
import { service } from '../server.mjs'
import { provision, demoTeam } from '../accounts.mjs'
import { once } from 'node:events'

const chat=process.argv.includes('--chat')
const tls=process.argv.includes('--https')
if(process.argv.length>3)throw Error('请单独运行每个测试选项')
mkdirSync(join(root,'runtime'),{recursive:true})
const dir=mkdtempSync(join(root,'runtime','verify-'))
const origin=tls?'https://127.0.0.1:4349':'http://127.0.0.1:4347'
provision(dir,origin,demoTeam)
const {server,board}=service({dir,origin,demo:!tls,port:4347,parents:['http://127.0.0.1:4348']})
board.db.exec('DELETE FROM tasks')
server.listen(4347,'127.0.0.1')
await once(server,'listening')
const {env,bin,cwd,patch}=prepareWeb(join(dir,'members/lin.local.json'),4348,true,dir)
env.VERIFY_DIR=dir
env.HARNESS_SOURCE=source
let proxy
if(tls){
  const {proxyTest,checkMember}=await import('./https.mjs')
  try{
    proxy=await proxyTest(dir,env)
    await checkMember(dir,env)
  }catch(error){
    proxy?.close()
    server.close()
    throw error
  }
}
if(process.argv.includes('--flash')||process.argv.includes('--selection')){
  env.VERIFY_FLASH=process.argv.includes('--selection')?'selection':'1'
  env.VERIFY_AUTH=join(process.env.DSH_HOME||join(homedir(),'.dsh'),'.credentials.yaml')
  patch.push('--patch',join(root,'tests/flash.patch.yml'))
}
const app=spawn(process.execPath,[bin,'web',...patch,
  '--patch',join(root,chat?'tests/chat.patch.yml':'tests/probe.patch.yml'),'--host','127.0.0.1','--port','4348','--no-open'],{env,cwd,windowsHide:true,stdio:['ignore','pipe','pipe']})
console.log('Isolated test:',dir)
let out='',errors=''
app.stdout.on('data',b=>{out+=b; writeFileSync(join(dir,'web.log'),out)})
app.stderr.on('data',b=>{errors+=b; writeFileSync(join(dir,'web.err.log'),errors)})
const python=spawn(process.env.PYTHON||'python',[chat?'tests/chat.py':'tests/flow.py',dir],{cwd:root,env:{...process.env,PYTHONUTF8:'1'},stdio:'inherit',windowsHide:true})
try {
  const [code]=await once(python,'exit')
  if(errors.includes('did not activate'))throw Error('发现未加载的模块，请查看隔离目录 web.err.log')
  process.exitCode=code??1
} finally {
  app.kill()
  proxy?.close()
  proxy?.closeAllConnections()
  server.close()
  server.closeAllConnections()
}
