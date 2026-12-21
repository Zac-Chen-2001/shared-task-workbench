import { readFileSync, mkdirSync, existsSync } from 'node:fs'
import { join, resolve, delimiter } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { demoDir, root, source } from '../paths.mjs'

export function prepareWeb(file,port,trial,base=join(root,'runtime')){
  const member = JSON.parse(readFileSync(file,'utf8'))
  if (!member.agent || !/^[a-z0-9_-]+$/.test(member.id) || !Number.isInteger(port) || port<1024 || port>65535)
    throw Error('请指定有 Agent 的成员配置和有效端口')
  const home = join(base, (trial?'trial-web-':'member-')+member.id)
  const profile = join(home,'profiles/web')
  const cwd = join(home,'workspace')
  const plugin = join(root,'harness-plugin')
  const installed = join(profile,'node_modules/@local/dsh-team-board')
  const bin = join(source,'apps/cli/lib/bin.js')
  if (!existsSync(bin) || !existsSync(join(source,'apps/web/dist/index.html'))) throw Error('需要已构建的 Web 源码目录，请设置 HARNESS_SOURCE')
  mkdirSync(cwd,{recursive:true})
  if(!existsSync(join(installed,'index.js'))){
    const install=spawnSync(process.execPath,[bin,'plugin','--profile','web','add','link:'+plugin,'--offline'],{
      env:{...process.env,DSH_HOME:home},cwd,stdio:'inherit',windowsHide:true
    })
    if(install.status!==0)throw Error('Harness 原生组合包安装失败，请检查 pnpm 和源码构建')
  }
  const env = { DSH_HOME:home, TEAM_BOARD_CONFIG:file, TEMP:cwd, TMP:cwd }
  for (const k of ['Path','PATH','HOME','USERPROFILE','SystemRoot','APPDATA','LOCALAPPDATA','ProgramFiles','ProgramFiles(x86)','ProgramData','ComSpec','PATHEXT','WINDIR','OS','SystemDrive','PROCESSOR_ARCHITECTURE','LANG']) {
    if (process.env[k]) env[k] = process.env[k]
  }
  if (trial) {
    env.HOME=home; env.USERPROFILE=home
    env.APPDATA=join(home,'AppData/Roaming'); env.LOCALAPPDATA=join(home,'AppData/Local')
    for(const dir of [env.APPDATA,env.LOCALAPPDATA])mkdirSync(dir,{recursive:true})
  }
  const dotnet=process.env.BOARD_DOTNET_ROOT||resolve(source,'../../dotnet10')
  if (process.platform==='win32' && existsSync(join(dotnet,'dotnet.exe'))) {
    env.DOTNET_ROOT=dotnet
    env.DOTNET_CLI_HOME=join(dotnet,'home')
    env.DOTNET_CLI_TELEMETRY_OPTOUT='1'
    env.NUGET_PACKAGES=join(dotnet,'nuget')
    env.PATH=dotnet+delimiter+process.env.PATH
    delete env.Path
  }
  if(!trial && process.env.NODE_EXTRA_CA_CERTS)env.NODE_EXTRA_CA_CERTS=process.env.NODE_EXTRA_CA_CERTS
  const patch = trial ? ['--patch',join(root,'scripts/trial.patch.yml')] : []
  const picker=join(source,'apps/web/tests/pin-browse-picker.overlay.yml')
  if(trial && existsSync(picker))patch.push('--patch',picker)
  return {env,cwd,bin,patch,member}
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const input = process.argv[2] || 'lin'
  const port = Number(process.argv[3] || 4318)
  const demo = /^[a-z]+$/.test(input)
  const preview = process.argv[4]==='--preview'
  const file = demo ? join(demoDir,'members',input+'.local.json') : resolve(input)
  const {env,cwd,bin,patch,member}=prepareWeb(file,port,demo||preview,preview?join(root,'runtime','preview'):undefined)
  console.log('独立 Web · '+member.name+' · 仅限本人使用，勿分享 Harness 登录地址')
  const child = spawn(process.execPath, [bin,'web',...patch,'--host','127.0.0.1','--port',String(port),'--no-open'],
    {env, cwd, stdio:'inherit', windowsHide:true})
  child.on('exit',code=>{process.exitCode = code ?? 1})
  for (const sig of ['SIGINT','SIGTERM']) process.on(sig,()=>{child.kill(sig)})
}
