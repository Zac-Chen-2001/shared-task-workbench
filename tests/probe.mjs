// Only loaded by verify.mjs in a disposable, empty, isolated profile.
// No text from a task is interpreted or used to decide what to run.
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { writeFileSync, existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { source } from '../paths.mjs'
export const inject=['tools','llm']
export function apply(ctx) {
  const dir=process.env.VERIFY_DIR
  if(!dir || !process.env.DSH_HOME.startsWith(dir))throw Error('禁止在工作配置中加载测试')
  const {executeToolFixture}=createRequire(join(source,'packages/mcp/mcp-client/package.json'))('@deepseek-ai/dsh-tool-testkit')
  const invoke=async(name,args)=>{
    const r=await executeToolFixture(ctx,{signal:AbortSignal.timeout(8000),callId:'case-'+name,name,arguments:args})
    if(r.isError)throw Error(name+': '+r.content[0].text)
    return JSON.parse(r.content[0].text)
  }
  let decision='approve'
  let seen=0
  ctx.on('user-questions/request',async (request,next)=>{
    const q=request.questions[0]
    if(!q.id.startsWith('workbench-')||request.agent)return next()
    assert.equal(q.intent.kind,'approval')
    seen++
    return {answers:[{id:q.id,selected:[q.intent[decision]]}]}
  })
  const run=async()=>{
    const names=ctx.tools.getAll().map(t=>t.name).filter(n=>n.startsWith('workbench_'))
    assert.equal(names.length,5)
    const call=d=>invoke('workbench_change',d)
    const detail=async()=> (await invoke('workbench_detail',{id:1})).task
    const report=()=>invoke('workbench_report',{})
    const first=await detail()
    const claim=await call({id:1,version:first.version,action:'claim'})
    assert.ok(claim.published)
    const origin=JSON.parse(readFileSync(join(dir,'members/lin.local.json'),'utf8')).origin
    assert.equal(first.taskUrl,origin+'/tasks/1')
    assert.equal(claim.taskUrl,first.taskUrl)
    const mine=await invoke('workbench_mine',{})
    assert.equal(mine.me,'lin')
    assert.equal(mine.dashboardUrl,origin+'/dashboard')
    assert.equal(mine.tasks[0].taskUrl,first.taskUrl)
    assert.ok(mine.tasks.some(t=>t.id===1))
    assert.equal((await invoke('workbench_search',{q:'知识库'})).total,1)
    const version=(await detail()).version
    decision='reject'
    if(process.env.VERIFY_FLASH==='selection'){
      const {flash}=await import('./flash.mjs')
      await flash(ctx,dir,invoke,version,true)
    }
    if(process.env.VERIFY_FLASH==='1'){
      const {flash}=await import('./flash.mjs')
      await flash(ctx,dir,invoke,version)
    } else {
      const draft=await call({id:1,action:'progress',version,status:'blocked',note:'等待代码评审',helper:'chen'})
      assert.equal(draft.pending,true)
    }
    assert.equal(seen,2)
    assert.equal((await detail()).status,'todo')
    writeFileSync(join(dir,'probe-result.json'),JSON.stringify({ok:true,names}))
    for(let i=0;i<150&&!existsSync(join(dir,'submit-pr'));i++)await new Promise(r=>setTimeout(r,500))
    assert.ok(existsSync(join(dir,'submit-pr')))
    decision='approve'
    const done=await call({id:1,version:(await detail()).version,action:'progress',status:'done',note:'提交 PR 与回归结果',
      conditions:'同一组 200 条问答',before:'18 / 200',after:'5 / 200',link:'https://example.org/pull/7'})
    assert.ok(done.published)
    assert.equal(done.completed,false)
    assert.equal(done.acceptance,'待验收')
    assert.equal((await invoke('workbench_mine',{})).total,1)
    await assert.rejects(call({id:1,version:done.version,action:'accept',acceptance:'已验收'}))
    assert.equal(seen,3)
    const totals=await report()
    assert.equal(totals.uniqueTasks,1)
    assert.equal(totals.total,2)
    assert.ok(totals.outputs.every(o=>o.taskUrl===first.taskUrl))
    assert.equal(totals.delivered,1)
    assert.equal(totals.accepted,0)
    writeFileSync(join(dir,'report-result.json'),JSON.stringify({ok:true}))
  }
  ctx.effect(()=>{
    const interval=setInterval(()=>{
      if(!existsSync(join(dir,'run-probe')))return
      clearInterval(interval)
      run().catch(e=>writeFileSync(join(dir,'probe-result.json'),JSON.stringify({ok:false,error:process.env.VERIFY_FLASH?(e.code||e.name):e.message.slice(0,320),at:e.stack?.match(/(?:probe|flash)\.mjs:\d+/)?.[0]})))
    },150)
    return ()=>clearInterval(interval)
  },'native integration probe')
}
