import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { demoDir, root, source } from '../paths.mjs'

const input = process.argv[2] || 'lin'
const port = Number(process.argv[3] || 4318)
const trial = /^[a-z]+$/.test(input)
const file = trial ? join(demoDir,'members',input+'.local.json') : resolve(input)
const member = JSON.parse(readFileSync(file,'utf8'))
if (!member.agent || !/^[a-z0-9_-]+$/.test(member.id) || !Number.isInteger(port) || port<1024 || port>65535)
  throw Error('请指定有 Agent 的成员配置和有效端口')
const home = join(root, 'runtime', (trial?'web-':'member-')+member.id)
const profile = join(home,'profiles/web')
const cwd = join(home,'workspace')
const plugin = join(root,'harness-plugin')
const installed = join(profile,'node_modules/@local/dsh-team-board')
const bin = join(source,'apps/cli/lib/bin.js')
if (!existsSync(bin) || !existsSync(join(source,'apps/web/dist/index.html'))) throw Error('需要已构建的 Web 源码目录，请设置 HARNESS_SOURCE')
for (const dir of [installed,cwd]) mkdirSync(dir,{recursive:true})
for (const name of ['package.json','cordis.patch.yml','index.js','client.js']) copyFileSync(join(plugin,name),join(installed,name))
const manifest = { name:'dsh-profile-web',private:true,dependencies:{'@local/dsh-team-board':'file:../../../../harness-plugin'},
  dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app','@local/dsh-team-board']}}}
writeFileSync(join(profile,'package.json'), JSON.stringify(manifest,null,2))
const env = { DSH_HOME:home, TEAM_BOARD_CONFIG:file, TEMP:cwd, TMP:cwd }
for (const k of ['Path','PATH','HOME','USERPROFILE','SystemRoot','APPDATA','LOCALAPPDATA','ProgramFiles','ProgramFiles(x86)','ProgramData','ComSpec','PATHEXT','WINDIR','OS','SystemDrive','PROCESSOR_ARCHITECTURE','LANG']) {
  if (process.env[k]) env[k] = process.env[k]
}
if (trial) { env.HOME=home; env.USERPROFILE=home }
const patch = trial ? ['--patch',join(root,'scripts/trial.patch.yml')] : []
console.log('独立 Web · '+member.name+' · 仅限本人使用，勿分享 Harness 登录地址')
const child = spawn(process.execPath, [bin,'web',...patch,'--host','127.0.0.1','--port',String(port),'--no-open'],
  {env, cwd, stdio:'inherit', windowsHide:true})
child.on('exit',code=>{process.exitCode = code ?? 1})
for (const sig of ['SIGINT','SIGTERM']) process.on(sig,()=>{child.kill(sig)})
