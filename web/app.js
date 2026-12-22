import {focusLabels,inFocus} from './focus.js'
import {dashboard,icon} from './dashboard.js'
const $=s=>document.querySelector(s)
const esc=v=>String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]))
const unencrypted=location.protocol==='http:'&&location.hostname!=='127.0.0.1'
if(unencrypted)$('#loginForm p').textContent='HTTP 明文试用，仅输入模拟身份的试用码，请勿输入正式凭据。'
const embedded=parent!==window && new URLSearchParams(location.search).has('embedded')
const labels={todo:'待开始',doing:'进行中',blocked:'阻塞中',done:'已交付'}
const names={dashboard:'团队总览',mine:'我的工作',team:'团队看板',report:'产出周报'}
const day=t=>new Date(t+28800000).toISOString().slice(0,10)
const stamp=t=>new Date(t+28800000).toISOString().slice(5,16).replace('T',' ')
const date=s=>s?s.slice(5).replace('-','/'):'未排期'
const set=(id,value)=>$(id).innerHTML=value
const tokenKey='board.session'
const modal=$('#drawer')
let state,me,v=embedded?'mine':'team',filter='',q='',start='',end='',urgent=false,focusKey='',token='',tag='',seq=0,timer,selected
const person=id=>state.members.find(m=>m.id===id)
const memberName=id=>esc(person(id)?.name||'待分配')
const people=()=>state.members.filter(m=>m.role!=='viewer')
const tasks=()=>state.tasks
const available=()=>me.role!=='viewer'
const task=id=>tasks().find(t=>t.id===+id)
const currentDraft=id=>state.drafts.find(d=>d.id===id)
const assists=t=>t.helper===me.id && !t.helped && t.status==='blocked'
const pending=t=>t.owner===me.id && t.status!=='done'
const avatar=id=>`<span class="avatar c${state.members.indexOf(person(id))}">${memberName(id).slice(0,1)}</span>`
const identity=id=>`<span class="identity">${avatar(id)}${memberName(id)}</span>`
const tagHtml=(s,c='')=>`<span class="tag ${c}">${esc(s)}</span>`
const empty=s=>`<div class="empty">${esc(s)}</div>`
const button=(key,title,cls='secondary')=>`<button type="button" data-act="${key}" class="${cls}">${title}</button>`
const matchesId=id=>/^#\d+$/.test(q) && Number(q.slice(1))===id
const match=t=>!q || (/^#\d+$/.test(q)?matchesId(t.id):[t.id,t.title,t.source,t.description,t.impact,t.note,t.acceptance,t.release,person(t.owner)?.name,person(t.helper)?.name,
  ...t.history.map(e=>e.note),...t.outputs.flatMap(o=>[person(o.by)?.name,...Object.values(o)])].join(' ').toLowerCase().includes(q.toLowerCase()))
const focusFilters=[['','全部'],...Object.entries(focusLabels)]

const paths={team:'/',dashboard:'/dashboard',mine:'/mine',report:'/report'}
const pathname=()=>location.pathname.replace(/\/$/,'')||'/'
const linkedId=()=>!embedded && /^\/tasks\/[1-9]\d*$/.test(pathname())?Number(pathname().split('/')[2]):0
const urlFor=id=>location.origin+(id?'/tasks/'+id:paths.dashboard)
const remember=location.protocol==='https:'&&!embedded
const viewerSession='@viewer'
let direct=false,metric=''
function heading(){
  document.title=(selected?'#'+selected.id+' '+selected.title:names[v])+' · AI 研发组'
}
function hideSheet(){
  modal.close()
  selected=null
  direct=false
  modal.classList.remove('standalone')
  $('main').hidden=false
  heading()
}
function visit(page,owner=''){
  hideSheet()
  resetFilters()
  filter=owner
  v=page
  if(!embedded && pathname()!==paths[v])history.pushState(null,'',paths[v])
  if(v==='report')setWeek()
  render()
  window.scrollTo(0,0)
}
function openTask(id){
  if(!embedded)history.pushState({from:v},'','/tasks/'+id)
  detail(task(id))
}
function closeSheet(){
  const id=linkedId()
  const wasDirect=direct
  const from=history.state?.from
  hideSheet()
  if(id && from && !wasDirect){history.back();return}
  if(id){history.replaceState(null,'',paths.dashboard);visit('dashboard')}
}
function route(first=false){
  if(!state){if(!embedded)loginHint();return}
  hideSheet()
  const id=linkedId()
  const page=embedded?'mine':id?history.state?.from||'dashboard':Object.keys(paths).find(k=>paths[k]===pathname())||'team'
  if(page!==v)resetFilters()
  v=page==='mine'&&!available()?'team':page
  render()
  if(!id)return
  direct=first||!history.state?.from
  modal.classList.toggle('standalone',direct)
  $('main').hidden=direct
  const t=task(id)
  if(t)detail(t)
  else sheet('任务未找到','<h2>找不到任务 #'+id+'</h2><p>请核对任务编号和工作台地址，或返回团队总览查找。</p>')
}
function loginHint(){
  document.title='登录 · AI 研发组'
  const id=linkedId()
  $('#loginForm h2').textContent=id?'登录查看任务 #'+id:pathname()==='/dashboard'?'登录查看团队总览':'进入工作台'
  $('#remember').hidden=!remember
}
async function copyUrl(b,id){
  const url=urlFor(id)
  try{
    await navigator.clipboard.writeText(url)
    const label=b.innerHTML
    b.textContent='已复制'
    b.disabled=true
    setTimeout(()=>{b.innerHTML=label;b.disabled=false},1800)
  }catch{
    // Plain HTTP and embedded hosts may not expose the clipboard.
    if(!id)sheet('复制总览链接','')
    if(!$('#manual-link'))$('.sheet').insertAdjacentHTML('afterbegin','<label>请手动复制下方链接<input id="manual-link" readonly></label>')
    const input=$('#manual-link')
    input.value=url;input.focus();input.select()
  }
}

function resetFilters(){
  metric=''
  filter=focusKey=q=$('#search').value=''
  urgent=false
}
const statusTag=s=>tagHtml(labels[s],{doing:'blue',blocked:'warm',done:'good'}[s])
const allDrafts=()=>state.drafts.filter(d=>!q||matchesId(d.id)||d.title.toLowerCase().includes(q.toLowerCase()))
const preview=d=>{
  const keys={title:'标题',owner:'负责人',source:'模块',priority:'优先级',description:'目标',due:'计划',impact:'排期影响',status:'状态',note:'内容',link:'链接',helper:'协助人',conditions:'测试条件',before:'改前',after:'改后'}
  return '<div class="box green"><strong>Agent 草稿 · '+esc(d.action)+' · 仅自己可见</strong>'+
    Object.entries(d.change).filter(([k])=>Object.hasOwn(keys,k)).map(([k,v])=>'<p>'+keys[k]+'　'+
      (k==='status'?labels[v]:['owner','helper'].includes(k)?memberName(v):esc(v))+'</p>').join('')+
      '<div class="row">'+(!d.id||task(d.id)?.version===d.version?button('publish','确认并共享','primary'):'版本已变化，请丢弃后重新拟写。')+button('discard','丢弃草稿')+'</div></div>'
}

function toast(message){
  clearTimeout(timer)
  $('#toast').textContent=message; $('#toast').hidden=false
  timer=setTimeout(()=>$('#toast').hidden=true,3000)
}
async function api(path,payload,key=token,etag=''){
  const res=await fetch('/api/'+path,{method:payload?'POST':'GET',headers:{...(key===viewerSession?{'X-Board-Viewer':'1'}:{Authorization:'Bearer '+key}),
    ...(payload?{'Content-Type':'application/json'}:{}),...(etag?{'If-None-Match':etag}:{})},body:payload?JSON.stringify(payload):undefined})
  if(res.status===304)return null
  const data=await res.json()
  if(!res.ok)throw Object.assign(new Error(data.error),{status:res.status})
  return {data,etag:res.headers.get('ETag')}
}
function loginScreen(message=''){
  seq++;token='';tag='';state=null;me=null;selected=null
  resetFilters()
  v=embedded?'mine':'team'
  for(const selector of ['#user','#view','#filters','#drawer'])set(selector,'')
  if(!embedded)sessionStorage.removeItem(tokenKey)
  hideSheet()
  if(!embedded)loginHint()
  $('#login').hidden=false;$('#shell').hidden=true
  if($('#failure'))$('#failure').textContent=message
  if(embedded)$('#loginForm').innerHTML='<h2>需要重新连接</h2><p>请切换到其他面板，再点「团队任务」。</p>'
}
async function refresh(force=false){
  if(!token)return
  const request=++seq
  try {
    const r=await api('board',null,token,force?'':tag)
    if(request!==seq)return
    $('#sync').textContent='已同步';$('#sync').className=''
    if(!r)return
    const first=!state
    const oldDraft=selected&&state?currentDraft(selected.id)?.draft:null
    state=r.data;tag=r.etag;me=person(state.me)
    if(first){
      $('#login').hidden=true;$('#shell').hidden=false;$('#logout').hidden=embedded
      if(!embedded && token!==viewerSession)sessionStorage.setItem(tokenKey,token)
      set('#user',identity(me.id))
      $('#demo').textContent=state.demo?'本机模拟数据':state.pilot?'模拟团队试用':''
      $('[data-nav=mine]').hidden=!available()
      setWeek()
      route(true)
      return
    }
    render()
    if(modal.open && selected && (task(selected.id)?.version!==selected.version||currentDraft(selected.id)?.draft!==oldDraft)){
      if(!available()&&task(selected.id)){
        const scroll=modal.scrollTop
        detail(task(selected.id))
        modal.scrollTop=scroll
      }
      else if($('#edit'))$('#problem').textContent='这项任务刚有更新。请保留你的输入，重新打开并核对后提交。'
      else set('#problem','有新进展。'+button('back','查看最新内容','soft'))
    }
  } catch(e){
    if(request!==seq)return
    if(e.status===401 || !state)loginScreen(token===viewerSession && !state && e.status===401?'':e.message)
    else{$('#sync').className='bad';$('#sync').textContent='离线 · 正在重连'}
  }
}
function setWeek(last=false){
  const today=Date.parse(state.today)
  const from=today-((new Date(today).getUTCDay()+6)%7+(last?7:0))*86400000
  start=day(from);end=day(from+6*86400000)
}
function card(t){
  const delivered=t.status==='done'
  return `<a class="card" href="/tasks/${t.id}" data-open="${t.id}">
   <div class="card-top"><span><span class="num">#${t.id}</span>　${esc(t.source||'组内需求')}${focusKey?' · '+labels[t.status]:''}</span>
   ${t.priority==='urgent'&&!delivered?tagHtml('加急','urgent'):t.priority==='low'?tagHtml('低优先级'):''}</div>
   <h3>${esc(t.title)}</h3><p>${esc(t.note||t.description||'等待补充需求信息')}</p>
   ${t.helper?`<div class="subnote">${tagHtml(t.helped?'已协助 · 可接续':'等待 '+person(t.helper).name+' 协助',t.helped?'good':'warm')}</div>`:''}
   ${t.acceptance==='已退回'?'<div class="subnote">'+tagHtml('验收退回','urgent')+'</div>':''}
   ${delivered?`<div class="subnote">${tagHtml(t.acceptance,t.completed?'good':'warm')}${t.release?tagHtml(t.release):''}${tagHtml(t.outputs.length+' 份产出')}</div>`:''}
   <div class="card-bottom" title="最近更新 ${stamp(t.updated)} · ${memberName(t.history[0].by)} · ${esc(t.history[0].via)}">${identity(t.owner)}
   ${delivered?`<span>${date(day(t.outputs[0].at))} 交付</span>`:`<span class="${t.due===state.today?'today':t.due&&t.due<state.today?'late':''}">${!t.due?'未排期':t.due===state.today?'今天到期':date(t.due)+(t.due<state.today?' 已逾期':' 到期')}</span>`}</div>
  </a>`
}
function filters(){
  if(v==='mine'||v==='dashboard')return ''
  const report=v==='report'
  return `<div class="filters"><small>${report?'贡献人':'负责人'}</small>${[{id:'',name:'全组'},...people(),...(!report?[{id:'none',name:'待分配'}]:[])].map(m=>`<button data-filter="${m.id}" class="person ${filter===m.id?'active':''}">${m.id && m.id!=='none'?avatar(m.id):''}${esc(m.name)}</button>`).join('')}
   ${!report?`<button class="person end ${urgent?'active':''}" data-act="urgent">${urgent?'✓ ':''}只看加急</button>`:''}</div>`
}
function board(){
  const scope=tasks().filter(t=>(!filter || filter===(t.owner||'none')) && (!urgent || t.priority==='urgent') && match(t))
  const list=scope.filter(t=>inFocus(focusKey,t,state.today))
  const switches=focusFilters.map(([key,label])=>`<button data-focus="${key}" aria-pressed="${focusKey===key}">${label}<b>${scope.filter(t=>inFocus(key,t,state.today)).length}</b></button>`).join('')
  const toolbar=`<div class="focus">${switches}${filter||urgent||focusKey||q?button('reset','清除筛选','reset'):''}</div>`
  if(!list.length && tasks().length)return toolbar+empty('没有符合这些条件的需求')
  if(focusKey)return toolbar+'<div class="focused">'+list.map(card).join('')+'</div>'
  return toolbar+`<div class="board">${Object.entries(labels).map(([s,label])=>{
    const group=list.filter(t=>t.status===s).sort((a,b)=>Number(a.completed)-Number(b.completed)||Number(b.priority==='urgent')-Number(a.priority==='urgent'))
    return `<div class="col ${s}"><div class="rail"><i class="state"></i>${label}<span>${group.length}</span>${s==='done'?'<small>已验收 '+group.filter(t=>t.completed).length+'</small>':''}${s==='todo'&&available()?'<button data-act="create" aria-label="新增待办">＋</button>':''}</div>
     ${group.map(card).join('')||empty('暂无'+label+'任务')}</div>`
  }).join('')}</div>`
}
function row(t,subtitle,badge){
  const link=t.id?`a href="/tasks/${t.id}"`:'button'
  return `<${link} class="entry" data-open="${t.id}"><span class="num">#${t.id}</span><span class="body"><strong>${esc(t.title)}</strong><p>${esc(subtitle||t.note||t.description)}</p></span>${badge||statusTag(t.status)}<small>›</small></${t.id?'a':'button'}>`
}
function mine(){
  const list=tasks().filter(match)
  const own=list.filter(pending).sort((a,b)=>Number(b.helped)-Number(a.helped) || Number(b.priority==='urgent')-Number(a.priority==='urgent') || (a.due||'z').localeCompare(b.due||'z'))
  const requests=list.filter(assists)
  const drafts=allDrafts()
  const reviews=list.filter(t=>t.status==='done'&&!t.completed&&(t.owner===me.id||me.role==='lead'))
  const when=t=>t.due===state.today?'今天到期':t.due&&t.due<state.today?date(t.due)+' 已逾期':date(t.due)
  const next=t=>t.helped?'可接续':t.status==='blocked'?'等'+person(t.helper).name:t.acceptance==='已退回'?'待修改':''
  return `<div class="mine-grid"><section class="panel"><div class="spread"><h3>今天先推进</h3><small>负责中 ${own.length} 项</small></div>
  ${own.map(t=>row(t,when(t)+' · '+(t.note||t.description),next(t)?tagHtml(next(t),t.helped?'good':'warm'):null)).join('')||empty('暂无待推进任务')}
  <h3>已验收</h3>${list.filter(t=>t.completed&&t.owner===me.id).slice(0,5).map(t=>row(t,t.note,tagHtml(t.acceptance,'good'))).join('')||empty('暂无已验收需求')}</section>
  <section class="panel"><h3>待我确认 · ${drafts.length}</h3>${drafts.map(d=>row(d,d.action+' · '+(d.change.note||'待核对'),tagHtml('草稿','blue'))).join('')||empty('暂无 Agent 草稿')}
  <br><h3>需要我协助 · ${requests.length}</h3>${requests.map(t=>row(t,person(t.owner).name+' · '+t.note,tagHtml('待协助','warm'))).join('')||empty('暂无协助请求')}
  <br><h3>${me.role==='lead'?'全组待验收':'待我验收'} · ${reviews.length}</h3>${reviews.map(t=>row(t,person(t.owner).name+' · '+t.note,tagHtml('待验收','warm'))).join('')||empty('暂无待验收交付')}
  <br><div class="box">在 Harness 对话中录入需求、认领、请同事评审或提交回归结果。默认逐次确认，可在任务详情委托常规进度。</div></section></div>`
}
function contributions(){
  return tasks().filter(match).flatMap(t=>t.outputs.filter(o=>(!filter||o.by===filter)&&day(o.at)>=start&&day(o.at)<=end)
    .map(o=>({t,o}))).sort((a,b)=>b.o.at-a.o.at)
}
const facts=o=>[o.conditions&&'测试条件　'+o.conditions,o.before&&'改前　'+o.before,o.after&&'改后　'+o.after].filter(Boolean).join('  /  ')
function output(o){
  return `<p>${esc(o.note)}</p>${facts(o)?`<p class="muted">${esc(facts(o))}</p>`:''}${o.link?`<a href="${esc(o.link)}" target="_blank" rel="noopener noreferrer">查看成果 ↗　${esc(new URL(o.link).hostname)}</a>`:''}`
}
function counts(rows){
  const count=list=>new Set(list.map(r=>r.t.id)).size
  const deliveries=rows.filter(r=>r.o.kind==='交付')
  return count(rows)+' 项需求　·　'+rows.length+' 份产出　·　交付 '+count(deliveries)+' 项　·　已验收 '+count(deliveries.filter(r=>r.o.acceptance==='已验收'))+' 项'
}
function reportText(){
  const rows=contributions()
  return [start+' 至 '+end+' 产出周报 · '+counts(rows),
    ...rows.map(({t,o})=>[day(o.at)+'　'+person(o.by).name+' · '+o.kind+' · #'+t.id+' '+t.title+'（'+(o.acceptance||t.acceptance||labels[t.status])+'）',o.note,facts(o),o.link,'任务 '+urlFor(t.id)].filter(Boolean).join('\n'))].join('\n\n')
}
function report(){
  const rows=contributions()
  return `<div class="range"><input type="date" aria-label="开始日期" id="start" value="${start}">至<input type="date" aria-label="结束日期" id="end" value="${end}">${button('week','本周')}${button('last','上周')}</div>
  <section class="panel"><div class="spread"><div><h3>${counts(rows)}</h3><small>按贡献日期筛选，按需求去重。已验收仅计本期交付中人工通过的需求。</small></div>${button('copy','复制周报','primary')}</div>
  ${rows.map(({t,o})=>`<article class="report"><div class="row">${identity(o.by)}<small>${esc(o.via)}</small><small>${day(o.at)}</small>${tagHtml(o.kind,'good')}${tagHtml(o.acceptance||t.acceptance||labels[t.status])}</div><a href="/tasks/${t.id}" data-open="${t.id}">#${t.id}　${esc(t.title)}　›</a>${output(o)}</article>`).join('')||empty('这个周期没有匹配的产出')}</section>`
}
function overview(){
  return dashboard(state,metric,{day,stamp,date,esc,memberName,identity,tagHtml,empty,card,people,labels})
}
function render(){
  heading()
  $('#share').hidden=v!=='dashboard'
  $('.search').hidden=v==='dashboard'
  $('#create').hidden=!available()||v==='report'||v==='dashboard'
  document.querySelectorAll('nav [data-nav]').forEach(b=>b.classList.toggle('active',b.dataset.nav===v))
  $('#title').textContent=names[v]
  $('#date').textContent=state.today.replaceAll('-',' / ')+'　星期'+'日一二三四五六'[new Date(state.today).getUTCDay()]+(unencrypted?'　·　HTTP 明文，仅限模拟数据':state.demo||state.pilot?'　·　模拟团队':'')
  set('#filters',filters())
  set('#view',({dashboard:overview,team:board,mine,report})[v]())
}

function sheet(title,content,t=null){
  selected=t
  heading()
  const share=t?button('copy-task',icon('link')+'复制任务链接','secondary copy-url'):''
  set('#drawer',`<div class="sheet-head spread"><strong>${title}</strong><div class="row">${share}<button class="close" data-act="close" aria-label="${direct?'团队总览':'关闭'}">${direct?'返回总览':'×'}</button></div></div><div class="sheet">${content}<p id="problem" role="alert"></p></div>`)
  if(!modal.open){
    if(direct){
      modal.show()
      document.activeElement?.blur()
      window.scrollTo(0,0)
    }else modal.showModal()
  }
  modal.scrollTop=0
}
function detail(t){
  modal.dataset.draft=currentDraft(t.id)?.draft||''
  const mine=pending(t),active=t.status!=='done',lead=me.role==='lead',draft=currentDraft(t.id)
  sheet('需求详情　#'+t.id,`
  <div class="row">${statusTag(t.status)}${t.priority==='urgent'?tagHtml('加急','urgent'):''}${tagHtml(t.source||'组内需求')}${t.acceptance?tagHtml(t.acceptance,t.completed?'good':'warm'):''}${t.release?tagHtml(t.release):''}</div>
  <h2>${esc(t.title)}</h2><div class="spread">${identity(t.owner)}<small>${t.due?'计划 '+t.due:'未排期'}　·　版本 ${t.version}</small></div>
  <p>${esc(t.description||'未填写详细说明')}</p>
  ${t.impact?`<div class="box yellow"><strong>插单影响</strong><p>${esc(t.impact)}</p></div>`:''}
  ${t.note?`<div class="box ${t.helped?'green':t.helper?'yellow':''}"><strong>${t.helper?t.helped?'协助已提供，请负责人接续':'等待 '+memberName(t.helper)+' 协助':'最新进展'}</strong><p>${esc(t.note)}</p></div>`:''}
  ${draft?preview(draft):''}
  <div class="row">
    ${mine?button('progress','更新进展','primary'):''}
    ${assists(t)?button('help','提交协助','primary'):''}
    ${active&&available()&&!t.owner&&!lead?button('claim','认领任务','primary'):''}
    ${active&&lead?button('assign','分配与排期'):''}
    ${active&&available()?button('output','补充产出'):''}
    ${!active&&(lead||t.owner===me.id)?button('accept',t.completed?'退回修改':'人工验收','primary')+button('release','记录合并或上线'):''}
  </div>
  ${mine?`<div class="box"><div class="spread"><strong>Agent 协作</strong>${button('authorize',t.allowed?'撤销进度直发':'允许进度直发','soft')}</div>
  <p>${t.allowed?'已授权本人的 Agent 直接共享本任务的日常短文本进度。其他操作仍需确认。':'默认逐次确认。开启后，Agent 可直接发布本任务的进行中短文本进度。求助、交付、链接仍需确认。交付后由负责人或组长人工验收。'}</p></div>`:''}
  <h3>共享产出 · ${t.outputs.length}</h3>
  ${t.outputs.map(o=>`<div class="box"><div class="row">${identity(o.by)}<small>${esc(o.via)}</small>${tagHtml(o.kind,'good')}${o.acceptance?tagHtml(o.acceptance):''}<small>${stamp(o.at)}</small></div>${output(o)}</div>`).join('')||'<small>暂时还没有产出</small>'}
  <h3>进展记录</h3><div class="history">${t.history.map(e=>`<div class="event"><div class="spread"><strong>${memberName(e.by)} · ${esc(e.action)}</strong><small>${esc(e.via)} · ${stamp(e.at)}</small></div><p>${esc(e.note)}</p></div>`).join('')}</div>`,t)
}
const input=(key,title,placeholder='',max=300,required=false,value='',type='text')=>`<label>${title}<input name="${key}" type="${type}" placeholder="${esc(placeholder)}" maxlength="${max}" ${required?'required':''} value="${esc(value)}"></label>`
const area=(key,title,placeholder='',max=600,required=false)=>`<label>${title}<textarea name="${key}" maxlength="${max}" placeholder="${esc(placeholder)}" ${required?'required':''}></textarea></label>`
const select=(key,title,opts,value,required=false)=>`<label>${title}<select name="${key}" ${required?'required':''}>${opts.map(([id,name])=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(name)}</option>`).join('')}</select></label>`
function workload(){
  const id=$('[name=owner]').value
  const list=tasks().filter(t=>t.id!==selected?.id && t.status!=='done' && id && (t.owner===id || (t.helper===id&&!t.helped)))
  set('#load',id?`<strong>${memberName(id)}的在手工作 · ${list.length} 项</strong>${list.map(t=>`<div>${date(t.due)}　#${t.id} ${esc(t.title)} · ${t.owner===id?labels[t.status]:'待协助'}</div>`).join('')}<small>请核对原计划。需要顺延时在原任务单独调整并说明原因。</small>`:'未指定负责人，可由成员自行认领。')
}
function edit(action,t){
  const create=action==='create'
  const titles={create:'录入需求',assign:'分配与排期',progress:'更新进展',help:'提交协助',output:'补充产出',accept:'人工验收',release:'记录合并或上线'}
  let fields=''
  if(create||action==='assign'){
    const who=people().filter(p=>me.role==='lead'||me.id===p.id).map(p=>[p.id,p.name+' · '+p.job])
    if(create)who.unshift(['','待分配'])
    fields=(create?input('title','需求标题 *','例如 修复知识库引用错位',88,true)+input('source','需求来源','模块或项目',40)+area('description','目标与验收条件','描述缺陷、目标与回归条件',1000):'')+
      select('owner','负责人',who,t?.owner||(!create?who[0][0]:me.role==='lead'?'':me.id))+'<div class="box" id="load"></div>'+
      '<div class="duo">'+select('priority','优先级',[['urgent','加急'],['normal','常规'],['low','低优先级']],t?.priority||'normal')+
      input('due','计划完成','',10,false,t?.due||'','date')+'</div>'+
      (create?area('impact','插单影响','例如 预计 #7 顺延一天，已与产品同事确认',300):area('note','调整原因（改期必填）','记录插单编号、影响或交接事项',300))
  } else if(action==='accept'){
    const choices=[['','请选择验收结论'],...(!t.completed?[['已验收','验收通过 · 完成任务']]:[]),['已退回','退回修改 · 回到进行中']]
    fields='<div class="box">仅负责人或组长本人可验收。退回时保留此前交付和依据，需重新提交并验收。</div>'+
      select('acceptance','验收结论 *',choices,'',true)+area('note','验收依据或退回原因 *','说明复核结果或还需修改的内容',300,true)
  } else if(action==='release'){
    fields='<div class="box">记录研发节点不会改变验收结论。</div>'+
      select('release','研发节点',[['已合并','已合并'],['已上线','已上线']],t.release)+area('note','变更说明 *','记录合并编号或发布版本',300,true)
  } else {
    if(action==='progress')fields=select('status','更新状态',[['doing','进行中'],['blocked','阻塞中'],['done','已交付 · 待人工验收']],t.status==='blocked'&&!t.helped?'blocked':'doing')+
      '<div id="helper">'+select('helper','请谁协助 *',people().filter(m=>m.id!==me.id).map(m=>[m.id,m.name]),t.helper)+'</div>'
    fields+=area('note',action==='progress'?'进展 / 缺什么 / 交付摘要 *':'产出摘要 *','用几句话写清楚实际结果或需要的帮助',600,true)+
      input('link','成果链接','https://… PR、评测或文档',1500,false,'','url')+
      input('conditions','测试条件','数据集、环境、版本')+'<div class="duo">'+input('before','改前','例如 18 / 200',160)+input('after','改后','例如 5 / 200',160)+'</div>'
  }
  sheet(titles[action],`${!create?`<h2>#${t.id}　${esc(t.title)}</h2>`:''}<form id="edit" data-kind="${action}">${fields}
    <small>确认后全组可见。仅提交必要信息，请勿粘贴个人聊天、密钥或敏感数据。</small>
    <div class="row"><button class="primary">${create?'确认录入':'确认并共享'}</button>${button('back','取消')}</div></form>`,t)
  if($('#load'))workload()
  if($('#helper'))$('#helper').hidden=$('[name=status]').value!=='blocked'
}
let busy=false
async function change(data,stay=false){
  if(busy)return
  busy=true
  try {
    const r=await api('change',{...data,...(selected?{id:selected.id,version:selected.version}:{})})
    const reopen=stay||direct
    if(reopen)modal.close()
    else closeSheet()
    if(data.action==='create'){resetFilters()}
    await refresh(true)
    if(!state)return
    if(reopen && task(r.data.id)){
      if(!embedded && !linkedId())openTask(r.data.id)
      else detail(task(r.data.id))
    }else if(reopen)closeSheet()
    if($('#sync').classList.contains('bad')){toast('已保存，正在重新连接看板');return}
    toast(data.action==='discard'?'草稿已丢弃':data.action==='authorize'?'授权已更新':'已保存，团队看板已更新')
  }catch(e){
    if($('#problem')){
      $('#problem').textContent=e.status?e.message:'连接中断，请先核对看板，避免重复提交。'
      $('#problem').scrollIntoView()
    }
  }
  finally{busy=false}
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('button,a[data-open]')
  if(!b)return
  if(b.matches('a')){
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
    e.preventDefault()
  }
  if(busy)return
  if(b.id==='logout'){try{await api('logout',{})}finally{loginScreen()}return}
  if(b.id==='create'||b.dataset.act==='create'){edit('create',null);return}
  if(b.dataset.nav||b.dataset.jump){visit(b.dataset.nav||b.dataset.jump);return}
  if(b.dataset.owner){visit('team',b.dataset.owner);return}
  if(b.dataset.metric!==undefined){metric=metric===b.dataset.metric?'':b.dataset.metric;render();return}
  if(b.dataset.focus!==undefined){focusKey=b.dataset.focus;render();return}
  if(b.dataset.filter!==undefined){filter=b.dataset.filter;render();return}
  if(b.dataset.open){
    if(b.dataset.open==='0'){const d=currentDraft(0);modal.dataset.draft=d.draft;sheet('录入需求',preview(d));return}
    openTask(b.dataset.open);return
  }
  const a=b.dataset.act
  if(!a)return
  if(a==='reset'){resetFilters();render();return}
  if(a==='urgent'){urgent=!urgent;render();return}
  if(a==='copy-dashboard'||a==='copy-task'){await copyUrl(b,a==='copy-task'?selected.id:0);return}
  if(a==='copy'){
    try{await navigator.clipboard.writeText(reportText());toast('已复制当前筛选范围的周报')}
    catch{sheet('复制周报',`<textarea readonly rows="15">${esc(reportText())}</textarea>`);$('dialog textarea').select()}
    return
  }
  if(a==='week'||a==='last'){setWeek(a==='last');render();return}
  if(a==='close'||(a==='back'&&!selected)){closeSheet();return}
  if(a==='back'){detail(task(selected.id));return}
  if(a==='authorize'){await change({action:a,allowed:!selected.allowed},true);return}
  if(a==='claim'){await change({action:'assign',owner:me.id},true);return}
  if(a==='publish'||a==='discard'){await change({action:a,draft:+modal.dataset.draft},true);return}
  edit(a,selected)
})
document.addEventListener('change',e=>{
  if(['start','end'].includes(e.target.id)){
    start=$('#start').value;end=$('#end').value
    if(!start||!end||start>end){toast('请选择有效的时间范围');return}
    render()
  }
  if(e.target.name==='owner')workload()
  if(e.target.name==='status')$('#helper').hidden=e.target.value!=='blocked'
})
$('#search').oninput=e=>{q=e.target.value.trim();render()}
modal.addEventListener('submit',e=>{
  e.preventDefault()
  change({action:e.target.dataset.kind,...Object.fromEntries(new FormData(e.target))})
})
modal.addEventListener('cancel',e=>{e.preventDefault();if(!busy)closeSheet()})
window.addEventListener('popstate',()=>{if(!embedded)route()})
$('#share').insertAdjacentHTML('afterbegin',icon('link'))
$('#loginForm').onsubmit=async e=>{
  e.preventDefault()
  const code=$('#code').value.trim();$('#code').value=''
  try{token=(await api('session',{rememberViewer:remember&&$('#remember input').checked},code)).data.token;await refresh(true)}catch(e){loginScreen(e.message)}
}
if(embedded){
  window.addEventListener('message',e=>{
    if(e.source===parent && e.data?.type==='team-session' && typeof e.data.token==='string' && !token){token=e.data.token;refresh(true)}
  })
}else{
  if(window.opener && location.hash==='#local-demo' && location.origin==='http://127.0.0.1:4317'){
    history.replaceState(null,'',location.pathname)
    sessionStorage.removeItem(tokenKey)
    window.addEventListener('message',async event=>{
      if(event.source!==window.opener || event.origin!=='null' || event.data?.type!=='local-demo')return
      window.opener=null
      if(typeof event.data.host==='string' && new URL(event.data.host).origin==='http://127.0.0.1:4318'){
        location.replace(event.data.host);return
      }
      try{token=(await api('session',{},event.data.web)).data.token;await refresh(true)}catch(e){loginScreen(e.message)}
    })
    window.opener.postMessage('board-ready','*')
  }
  token=sessionStorage.getItem(tokenKey)||(remember?viewerSession:'')
  if(token)refresh(true)
  else loginScreen()
}
setInterval(()=>{if(!document.hidden)refresh()},3000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
