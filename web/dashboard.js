import {inFocus} from './focus.js'

const paths={
  doing:'M12 3a9 9 0 1 0 9 9M12 3v9h9a9 9 0 0 0-9-9Z',
  blocked:'M8 4h8l5 5v6l-5 5H8l-5-5V9l5-5ZM10 9v6m4-6v6',
  review:'M6 5H4v16h16V5h-2M8 3h8v4H8zM8 14l3 3 5-6',
  delivered:'m4 8 8-5 8 5v9l-8 5-8-5ZM4 8l8 5 8-5m-8 5v9M8 5.5l8 5',
  link:'M10 13a5 5 0 0 0 7.5.6l3-3A5 5 0 0 0 13.4 3.5L11.7 5.2M14 11a5 5 0 0 0-7.5-.6l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7'
}
export const icon=key=>`<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`
export function dashboard(state,scope,helpers){
  const {day,stamp,date,esc,memberName,identity,tagHtml,empty,card,people,labels}=helpers
  const {tasks,today}=state
  const now=Date.parse(today)
  const monday=day(now-((new Date(now).getUTCDay()+6)%7)*86400000)
  const focus=key=>tasks.filter(t=>inFocus(key,t,today))
  const doing=tasks.filter(t=>t.status==='doing')
  const blocked=tasks.filter(t=>t.status==='blocked')
  const review=focus('review')
  const weekly=tasks.flatMap(t=>t.outputs.filter(o=>day(o.at)>=monday && day(o.at)<=today)
    .map(o=>({t,o}))).sort((a,b)=>b.o.at-a.o.at)
  const unique=rows=>[...new Set(rows.map(r=>r.t))]
  const delivered=weekly.filter(r=>r.o.kind==='交付')
  const accepted=unique(delivered.filter(r=>r.o.acceptance==='已验收'))
  const metrics=[
    ['doing','进行中',doing,'今天到期 '+doing.filter(t=>t.due===today).length+' 项'],
    ['blocked','阻塞中',blocked,'等协助 '+focus('waiting').length+' · 可接续 '+focus('resume').length],
    ['review','待验收',review,'已交付，等人工确认'],
    ['delivered','本周交付',unique(delivered),'其中已验收 '+accepted.length+' 项']
  ]
  const cards=metrics.map(([key,title,list,hint])=>`<button class="metric" data-metric="${key}" aria-pressed="${scope===key}">
    <span class="metric-label"><i>${icon(key)}</i>${title}<span>›</span></span>
    <strong>${list.length}</strong><small>${hint}</small></button>`).join('')
  const selected=metrics.find(([key])=>key===scope)
  const stats=`<div class="metrics">${cards}</div>`
  if(selected)return stats+`<section class="panel"><div class="spread"><h3>${selected[1]} · ${selected[2].length}</h3>
    <button class="text-link" data-metric="">返回总览 ↑</button></div>
    <div class="focused drill">${selected[2].map(card).join('')||empty('暂无对应任务')}</div></section>`
  const open=(t,body,cls='')=>`<a class="dash-line ${cls}" data-open="${t.id}" href="/tasks/${t.id}">${body}</a>`
  const title=t=>`<span class="task-name"><span class="num">#${t.id}</span>${esc(t.title)}</span>`
  const head=(label,count,nav,text)=>`<div class="dash-head"><h2>${label}${count!=null?'<b>'+count+'</b>':''}</h2>
    ${nav?`<button class="text-link" data-jump="${nav}">${text}　›</button>`:''}</div>`
  const active=tasks.filter(t=>t.status!=='done')
  const hot=active.filter(t=>t.priority==='urgent')
  const critical=[...new Set([...blocked,...focus('late'),...hot,...review])]
  const attention=critical.slice(0,5).map(t=>{
    const wait=t.helper&&!t.helped
    const late=inFocus('late',t)
    const badge=t.status==='blocked'?t.helped?tagHtml('可接续','good'):tagHtml('等协助','warm'):
      t.status==='done'?tagHtml('待验收','blue'):late?tagHtml('已逾期','urgent'):tagHtml('加急','urgent')
    return open(t,`<div class="cue-body">
        <div class="cue-title">${badge}${title(t)}</div>
        <p>${esc(t.note||t.description||'待补充需求信息')}</p></div>
        <div class="cue-meta">${memberName(t.owner)}${wait?' → '+memberName(t.helper):''}
        <small class="${late?'late':''}">${t.status==='done'?'已交付':!t.due?'未排期':t.due===today?'今天到期':date(t.due)+(late?' 已逾期':' 到期')}</small></div>`,'cue')
  }).join('')
  const waiting=focus('waiting')
  const team=people().map(p=>{
    const work=active.filter(t=>t.owner===p.id)
    const requests=waiting.filter(t=>t.helper===p.id).length
    const highlights=work.filter(t=>t.status!=='todo')
    const preview=highlights.length?highlights.slice(0,3):work.slice(0,1)
    return `<div class="member-line"><div class="spread"><button class="owner-link" data-owner="${p.id}">${identity(p.id)}<small>›</small></button>
      <small>在手 ${work.length}${requests?'　待协助 '+requests:''}</small></div>
      ${preview.map(t=>open(t,`<i class="bullet ${t.status}"></i><span class="clip">${esc(t.title)}</span>
        <small>${t.helped?'可接续':labels[t.status]}</small>`,'member-task')).join('')||'<small>暂无在手任务</small>'}
      ${highlights.length>preview.length?`<button class="text-link" data-owner="${p.id}">另有 ${highlights.length-preview.length} 项推进中 ›</button>`:''}</div>`
  }).join('')
  const results=weekly.slice(0,5).map(({t,o})=>open(t,`<div class="cue-body">${title(t)}
    <p>${esc(o.note)}</p></div><div class="cue-meta">${memberName(o.by)}
    ${tagHtml(o.acceptance||o.kind,o.acceptance==='已验收'?'good':o.acceptance==='已退回'?'urgent':'')}</div>`,'cue')).join('')
  const recent=tasks.slice(0,5).map(t=>{
    const event=t.history[0]
    return open(t,`<div class="spread"><strong>${memberName(event.by)} <span>${esc(event.action)}</span></strong><small>${stamp(event.at)}</small></div>${title(t)}`,'activity')
  }).join('')
  return stats+`<div class="dash-grid">
    <section>${head('需要关注',critical.length,'team','全部任务')}
      ${attention||empty('暂无阻塞、逾期、加急或待验收事项')}
      ${critical.length>5?'<button class="text-link" data-jump="team">到看板查看其他任务 ›</button>':''}</section>
    <section>${head('成员进展',null,'team','按人查看')}${team}</section>
    <section>${head('本周产出',weekly.length,'report','查看周报')}${results||empty('本周暂无共享产出')}</section>
    <section>${head('最近更新')}${recent||empty('暂无进展记录')}</section>
  </div>`
}
