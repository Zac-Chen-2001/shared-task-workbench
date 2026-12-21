window.__ModuleLoader__.load({
  id: '@local/dsh-team-board',
  factory(require) {
    const { createElement: h, useEffect, useState } = require('react')
    const panel = 'team-board'
    function BoardIcon({ size = 20 }) {
      return h('svg', {width:size, height:size, viewBox:'0 0 24 24', fill:'none', stroke:'currentColor',
        strokeWidth:1.8, strokeLinecap:'round', strokeLinejoin:'round', 'aria-hidden':true},
        h('rect', {x:3,y:4,width:18,height:16,rx:3}),
        h('path', {d:'M8 9v6m4-6v3m4-3v5'}))
    }
    function Board() {
      const [session, set] = useState(null)
      const [retry, restart] = useState(0)
      useEffect(() => {
        const abort = new AbortController()
        fetch('./team-board/session', {method:'POST', headers:{'X-Board':'1'}, signal:abort.signal})
          .then(r => r.json())
          .then(set).catch(() => { if (!abort.signal.aborted) set(false) })
        return () => abort.abort()
      }, [retry])
      if (session === false || (session && !session.token)) return h('div',{style:{padding:36}},
        (session?.error || '无法连接团队任务，请检查当前登录身份。')+' 当前 Web 地址 '+location.origin+'　',
        h('button',{onClick:()=>{set(null);restart(retry+1)}},'重新连接'))
      if (!session) return h('div',{style:{padding:36}},'正在同步团队任务…')
      return h('iframe', {
        title: '团队任务', src: session.origin+'/?embedded=1', referrerPolicy: 'no-referrer',
        onLoad: e => e.currentTarget.contentWindow.postMessage({type:'team-session', token:session.token},session.origin),
        sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox',
        style: {display:'block', width:'100%', height:'100%', flex:'1 1 auto', border:'none', minHeight:0}
      })
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('main', () => ctx.slots.register({ name:'main', key:panel }, Board))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name:'sidebar.panellist', id:panel, order:12, label:'团队任务'
        }, BoardIcon))
      }
    }
  }
})
