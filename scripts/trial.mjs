import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { demoDir,root } from '../paths.mjs'
import { demoTeam,readJSON } from '../accounts.mjs'
import { service } from '../server.mjs'
import { prepareWeb } from './web.mjs'

const boardOnly=process.argv.includes('--board-only')
const {server,origin,port}=service()
const openEntry=()=>{
  if(process.argv.includes('--open') && process.platform==='win32')
    spawn('explorer.exe',[join(root,'runtime','试用入口.html')],{windowsHide:true,detached:true,stdio:'ignore'}).unref()
}
server.on('error',e=>{
  if(e.code==='EADDRINUSE'){
    console.error('4317 已占用。如果试用已启动，请打开 runtime 下的试用入口。如需切换模式请先停止试用。')
  }else console.error('看板未能启动，请检查本机权限和端口。')
  process.exit(1)
})
server.listen(port,'127.0.0.1')
await once(server,'listening')
const login=join(root,'runtime','试用入口.html')
function page(url,standalone=false){
  let dashboard
  const buttons=demoTeam.map(([id,name,role,job])=>{
    const member=readJSON(join(demoDir,'members',id+'.local.json'))
    if(!/^[\w-]+$/.test(member.web))throw Error('无效试用身份')
    if(role==='viewer')dashboard='<button data-page="dashboard" data-code="'+member.web+'"><b>老板总览</b>　只读 · 查看进展与交付　↗</button>'
    return '<button data-code="'+member.web+'"><b>'+name+'</b>　'+job+(role==='lead'?' · 可分派':'')+'　↗</button>'
  })
  const link=url?'<a href="#" data-host="'+url.replaceAll('&','&amp;').replaceAll('"','&quot;')+'">打开 Harness Web · 林川　↗</a>':standalone?'':'正在准备 Harness Web，几秒后请刷新'
  writeFileSync(login,'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>工作台 · 本机试用</title>'+
    '<style>body{margin:6vh auto;max-width:600px;font:15px/1.6 system-ui;color:#16323c;background:#f4f7f9}button,a{display:block;text-decoration:none;font:inherit;text-align:left;width:100%;box-sizing:border-box;padding:15px 20px;margin:9px 0;border:1px solid #dbe4e5;border-radius:10px;cursor:pointer;background:white;color:#16323c}button:hover{border-color:#088276}a{background:#08766a;color:white}small{color:#526674}</style>'+
    '<h1>AI 研发组 · 本机试用</h1><p>'+(standalone?'当前为独立看板模式。':'先进入 Harness，点左栏「团队任务」。')+'下方可同时打开不同成员的独立网页，观察协作过程。</p>'+
    link+'<h3>独立看板</h3>'+dashboard+buttons.join('')+'<small>仅限本机模拟，含登录权限，切勿转发此文件或 Harness 地址。<br>试用 Host 关闭模型调用，重启后请重新打开本页。</small>'+
    '<script>for(const b of document.querySelectorAll("button,a"))b.onclick=click=>{click.preventDefault();const w=open("'+origin+'/"+(b.dataset.page||"")+"#local-demo","_blank");const send=e=>{if(e.source===w&&e.origin==="'+origin+'"&&e.data==="board-ready"){w.postMessage({type:"local-demo",web:b.dataset.code,host:b.dataset.host},e.origin);removeEventListener("message",send)}};addEventListener("message",send);setTimeout(()=>removeEventListener("message",send),15000)}</script></html>',{mode:0o600})
}
console.log('本机模拟看板',origin,'\n入口文件',login)
let prepared
if(!boardOnly){
  page()
  try{prepared=prepareWeb(join(demoDir,'members/lin.local.json'),4318,true)}
  catch{console.warn('Harness 试用准备失败，请运行 node scripts/check.mjs 检查环境或核对 pnpm 安装。')}
}
if(!prepared){
  page(null,true)
  console.log('独立看板模式已就绪。仅本机模拟，按 Ctrl+C 停止。')
  openEntry()
}else launch(prepared)

function launch({env,bin,cwd,patch}){
  const child=spawn(process.execPath,[bin,'web',...patch,'--host','127.0.0.1','--port','4318','--no-open'],{
    env,cwd,windowsHide:true,stdio:['ignore','pipe','inherit']
  })
  let buffer='',ready=false
  child.stdout.on('data',b=>{
    if(ready)return
    buffer=(buffer+b).slice(-16384)
    const address=buffer.match(/dsh web: (http:\/\/127\.0\.0\.1:4318\/\S+)\s/)
    if(address){ready=true;page(address[1]);openEntry();console.log('试用已就绪，请打开入口文件。保持此窗口运行，按 Ctrl+C 结束。');buffer=''}
  })
  child.on('exit',code=>{
    if(!ready && code){
      console.warn('Web 未启动，请检查 4318 端口与构建。独立看板仍可用，按 Ctrl+C 停止。')
      page(null,true);openEntry()
      return
    }
    console.log('试用 Web 已退出。');server.close();process.exitCode=code||0
  })
  for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{child.kill();server.close()})
}
