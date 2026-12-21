// Used by both the board filters and the Agent query API. Dates are supplied by the service.
export const focusLabels={today:'今天到期',late:'已逾期',waiting:'等待协助',resume:'可接续',review:'待验收'}
export function inFocus(key,t,today){
  switch(key){
    case 'today':return t.status!=='done' && t.due===today
    case 'late':return t.status!=='done' && !!t.due && t.due<today
    case 'waiting':return t.status==='blocked' && !t.helped
    case 'resume':return t.status==='blocked' && t.helped
    case 'review':return t.status==='done' && !t.completed
    default:return !key
  }
}
