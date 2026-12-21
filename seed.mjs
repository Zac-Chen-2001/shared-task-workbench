import { day } from './store.mjs'
export function seed(board) {
  const now=Date.now(), date=n=>day(now+86400000*n)
  const me=id=>board.people.find(p=>p.id===id)
  const rows=[
    ['补齐多轮问答评测集','模型评测','chen','done','新增 420 条脱敏问答，已同步标注规范。',0],
    ['修复会话切换白屏','应用开发','xu','done','修复路由竞态，新增 6 个回归用例。',0],
    ['向量检索参数对比','知识库','lin','done','完成召回阈值对比实验，提交结论。',-8],
    ['评测集版本追踪','模型评测','chen','todo','补齐数据集变更记录，关联每轮实验。',4,'low'],
    ['接入流式推理接口','推理服务','xu','doing','完成流式解析，正在联调取消与重试。',2],
    ['对话历史分页加载','应用开发','xu','blocked','等待后端确认游标接口和兼容策略。',1,'normal','zhou'],
    ['长文档分段策略实验','知识库','lin','todo','对比两种分段方法的准确率和时延。',2],
    ['模型升级回归评测','模型评测','chen','doing','已完成问答与摘要测试，正在复核异常样例。',1],
    ['整理 v1.8 发布说明','版本发布','zhou','todo','确认接口变更和灰度回退步骤。',1],
    ['重排模型离线对比','模型评测','lin','blocked','缺少多轮问答评测集，等同事补齐。',0,'urgent','chen'],
    ['修复知识库引用错位','知识库','lin','doing','已复现跨文档引用偏移，正在补回归测试。',0,'urgent']
  ]
  board.transact(()=>{
    rows.forEach(([title,source,owner,status,note,n,priority,helper],i)=>{
      const at=now-(rows.length-i)*300000 + (n<0?n*86400000:0)
      const t=board.create(me('zhou'),{title,source,owner,description:status==='todo'?note:'提交可复核的变更和回归结果。',due:date(n),priority},at-3600000)
      if(status!=='todo')board.update(me(owner),{id:t.id,version:t.version,action:'progress',status,note,helper,
        ...(status==='done'?{link:'https://example.org/reports/'+t.id,conditions:'模拟回归集',before:'原版本',after:'通过回归'}:{})},at)
      if(i===0)board.update(me('zhou'),{id:t.id,version:2,action:'accept',acceptance:'已验收',note:'抽查样本和标注规范通过。'},at+60000)
      if(i===1)board.update(me('xu'),{id:t.id,version:2,action:'release',release:'已合并',note:'修复已合入，等待复核回归。'},at+60000)
    })
  })
}
