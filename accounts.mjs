import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes, createHash } from 'node:crypto'

export const secret = () => randomBytes(32).toString('base64url')
export const digest = value => createHash('sha256').update(value).digest('hex')
export const demoTeam = [
  ['zhou','周岚','lead','项目统筹'],['lin','林川','member','检索算法'],
  ['chen','陈宁','member','模型评测'],['xu','许嘉','member','应用开发'],['viewer','管理视角','viewer','只读']
]
export const readJSON = file => JSON.parse(readFileSync(file,'utf8'))
export function provision(dir, origin, people, allowPrivateHttp=false) {
  if (existsSync(join(dir,'identities.json')) || existsSync(join(dir,'members'))) throw Error('已存在账号目录，拒绝覆盖')
  const unique = new Set()
  for (const [id,name,role,job] of people) {
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(id) || unique.has(id) || !name || !job || !['lead','member','viewer'].includes(role)) throw Error('请检查成员列表')
    unique.add(id)
  }
  if (!people.some(p=>p[2]==='lead')) throw Error('需要负责人')
  mkdirSync(join(dir,'members'),{recursive:true,mode:0o700})
  const write = (file, obj) => writeFileSync(join(dir,file), JSON.stringify(obj,null,2),{mode:0o600,flag:'wx'})
  const identities = people.map(([id,name,role,job])=>{
    const web=secret(), agent=role==='viewer'?null:secret()
    write('members/'+id+'.local.json',{origin,id,name,web,agent,...(allowPrivateHttp===true?{allowPrivateHttp:true}:{})})
    return {id,name,role,job,web:digest(web),agent:agent && digest(agent)}
  })
  write('identities.json',identities)
}
