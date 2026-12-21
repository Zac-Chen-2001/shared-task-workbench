// Opt-in live smoke. Hand-built turns use no Session, workspace, existing messages, files or tools beyond the read-only selection and workbench allowlists.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function flash(ctx,dir,invoke,version,selection=false){
  const model='deepseek-flash', provider='deepseek-official'
  const stats={provider,model,observed:[],choices:[],usage:[]}
  const {name}=await ctx.llm.resolveModelInfo(provider,model)
  stats.catalog=name
  writeFileSync(join(dir,'model-evidence.json'),JSON.stringify(stats,null,2))
  if(!/^DeepSeek[ -]V4\.1[ -]Flash/i.test(name))throw Error('unexpected catalog mapping')
  const tools=ctx.tools.getAll().filter(t=>selection?['workbench_mine','workbench_search','team_task_list'].includes(t.name):t.name.startsWith('workbench_'))
    .map(({name,description,parameters})=>({name,description,parameters}))
  stats.offered=tools.map(t=>t.name)
  if(selection && tools.length!==3)throw Error('missing query tool')
  const requests=selection?[
    ['帮我看看我们 AI 研发组的共享任务，看一下全组有哪些开发需求、分别由哪个同事负责，有没有卡点？只查不改。','workbench_search']
  ]:[
    ['查一下共享研发工作台中当前分给我的未完成开发任务。','workbench_mine'],
    ['在全组共享开发任务中按关键词“知识库”查相关任务，不限负责人。','workbench_search'],
    ['为我负责的共享研发任务 #1（版本 '+version+'，知识库引用修复）发起阻塞求助，等同事 chen 做代码评审。请记录为“等待代码评审”，只发起这笔更新，不要执行任务。','workbench_change']
  ]
  const save=()=>writeFileSync(join(dir,'model-evidence.json'),JSON.stringify(stats,null,2))
  const raw=globalThis.fetch
  let calls=0
  // The adapter discards message_start.model. Observe only that field from an isolated response.
  globalThis.fetch=async function(resource,...args){
    const url=new URL(resource?.url||resource)
    if(url.hostname!=='api.deepseek.com'||!url.pathname.endsWith('/messages'))return raw(resource,...args)
    if(++calls>requests.length)throw Error('request budget')
    const response=await raw(resource,...args)
    stats.status=response.status
    if(!response.ok||!response.body)return response
    const decoder=new TextDecoder()
    let buffer='',observed=false
    const tap=new TransformStream({transform(chunk,controller){
      if(!observed && buffer.length<12000){
        buffer+=decoder.decode(chunk,{stream:true})
        const lines=buffer.split('\n')
        buffer=lines.pop()
        for(const line of lines){
          if(!line.startsWith('data:')||!line.includes('"message_start"'))continue
          const label=JSON.parse(line.slice(5)).message?.model
          if(typeof label==='string'&&/^[a-z0-9._-]{1,100}$/i.test(label))stats.observed.push(label)
          observed=true
        }
      }
      controller.enqueue(chunk)
    }})
    return new Response(response.body.pipeThrough(tap),{status:response.status,headers:response.headers})
  }
  try{
    for(const [text,want] of requests){
      const chosen=[]
      for await(const chunk of ctx.llm.stream({provider,model,tools,reasoningEffort:'off',maxTokens:280,signal:AbortSignal.timeout(35000),
        system:selection?'请根据用户要求选择一个最合适的只读工具并发起调用。':'这是虚构研发团队的隔离测试。只选择一个最合适的工作台工具并发起调用，禁止调用其他工具。',
        messages:[{role:'user',content:[{type:'text',text}]}]})){
        if(chunk.type==='usage')stats.usage.push({input:chunk.usage.inputTokens,output:chunk.usage.outputTokens,cacheRead:chunk.usage.cacheReadTokens||0,cacheWrite:chunk.usage.cacheWriteTokens||0})
        if(chunk.type==='block-end'&&chunk.block.type==='tool-call')chosen.push(chunk.block)
        if(chunk.type==='finish')stats.finish=typeof chunk.reason==='string'?chunk.reason:chunk.reason?.type
      }
      const choice=chosen[0]
      stats.choices.push(tools.some(t=>t.name===choice?.name)?choice.name:'none')
      save()
      if(chosen.length!==1||choice.name!==want)throw Error('模型未选中预期工具，未派发')
      const args=JSON.parse(choice.arguments)
      if(want==='workbench_change' && !(args.action==='progress'&&args.status==='blocked'&&args.id===1&&args.version===version&&args.helper==='chen'))throw Error('模型写入参数超出授权')
      const r=await invoke(want,args)
      if(want==='workbench_change'?!r.pending:!r.tasks.some(t=>t.id===1))throw Error('工具结果未符合预期')
    }
    stats.verified=true
  } finally {globalThis.fetch=raw; save()}
}
