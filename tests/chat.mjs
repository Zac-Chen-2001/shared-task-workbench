// Offline, deterministic replies for the real Web composer and approval waterfall.
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const {LlmAdapter}=await import(pathToFileURL(createRequire(process.argv[1]).resolve('@deepseek-ai/dsh-llm')))
const dir=process.env.VERIFY_DIR
const provider='offline-workbench'
export const inject=['llm']
class Chat extends LlmAdapter {
  requestCount=0
  async listModels(){return [{provider,id:'board-test',name:'离线审批测试'}]}
  async resolveModel(provider,id){return {provider,id,name:'离线审批测试',context:{contextWindow:128000}}}
  async *stream({messages,tools}) {
    const last=messages.at(-1)
    if(last?.role==='tool'){
      const raw=JSON.stringify(last.content)
      const text=raw.includes('published')?'离线测试已发布':raw.includes('pending')?'离线测试已留稿':'未获得期望结果'
      yield {type:'block-start',index:0,blockType:'text'}
      yield {type:'text-delta',index:0,text}
      yield {type:'block-end',index:0,block:{type:'text',text}}
      yield {type:'finish',reason:{kind:'stop'}}
      return
    }
    const name='workbench_change'
    const names=tools.filter(t=>t.name.startsWith('workbench_')).map(t=>t.name)
    writeFileSync(join(dir,'available.json'),JSON.stringify(names))
    if(!names.includes(name))throw Error('未向当前会话开放工作台工具')
    if(++this.requestCount>2)throw Error('非预期额外请求')
    const first=this.requestCount===1
    const title=first?'知识库引用回归':'接口超时复现'
    const args=JSON.stringify({action:'create',owner:'lin',title})
    const id=first?'test-create-1':'test-create-2'
    yield {type:'block-start',index:0,blockType:'tool-call'}
    yield {type:'tool-call-delta',index:0,id,name,argumentsDelta:args}
    yield {type:'block-end',index:0,block:{type:'tool-call',name,id,arguments:args}}
    yield {type:'finish',reason:{kind:'tool-calls'}}
  }
}
export function apply(ctx){
  if(!dir||process.env.DSH_HOME!==join(dir,'trial-web-lin')||process.env.VERIFY_AUTH)throw Error('仅允许隔离环境')
  ctx.llm.registerAdapter([provider],new Chat())
}
