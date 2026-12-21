import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { prepareWeb } from '../scripts/web.mjs'
import { source,root } from '../paths.mjs'
import { service } from '../server.mjs'
import { provision, demoTeam } from '../accounts.mjs'
import { once } from 'node:events'

mkdirSync(join(root,'runtime'),{recursive:true})
const dir=mkdtempSync(join(root,'runtime','verify-'))
provision(dir,'http://127.0.0.1:4347',demoTeam)
const {server,board}=service({dir,port:4347,parents:['http://127.0.0.1:4348']})
board.db.exec('DELETE FROM tasks')
server.listen(4347,'127.0.0.1')
await once(server,'listening')
const {env,bin,cwd,patch}=prepareWeb(join(dir,'members/lin.local.json'),4348,true,dir)
env.VERIFY_DIR=dir
env.HARNESS_SOURCE=source
if(process.argv.includes('--flash')||process.argv.includes('--selection')){
  env.VERIFY_FLASH=process.argv.includes('--selection')?'selection':'1'
  env.VERIFY_AUTH=join(process.env.DSH_HOME||join(homedir(),'.dsh'),'.credentials.yaml')
  patch.push('--patch',join(root,'tests/flash.patch.yml'))
}
const app=spawn(process.execPath,[bin,'web',...patch,
  '--patch',join(root,'tests/probe.patch.yml'),'--host','127.0.0.1','--port','4348','--no-open'],{env,cwd,windowsHide:true,stdio:['ignore','pipe','pipe']})
console.log('Isolated test:',dir)
let out='',errors=''
app.stdout.on('data',b=>{out+=b; writeFileSync(join(dir,'web.log'),out)})
app.stderr.on('data',b=>{errors+=b; writeFileSync(join(dir,'web.err.log'),errors)})
const python=spawn(process.env.PYTHON||'python',['tests/flow.py',dir],{cwd:root,env:{...process.env,PYTHONUTF8:'1'},stdio:'inherit',windowsHide:true})
try {
  const [code]=await once(python,'exit')
  if(errors.includes('did not activate'))throw Error('发现未加载的模块，请查看隔离目录 web.err.log')
  process.exitCode=code??1
} finally {
  app.kill()
  server.close()
  server.closeAllConnections()
}
