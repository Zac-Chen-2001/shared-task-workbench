import {join,resolve} from 'node:path'
import {existsSync} from 'node:fs'
import {DatabaseSync,backup} from 'node:sqlite'
import {provision,readJSON} from '../accounts.mjs'

const [action,configFile,target]=process.argv.slice(2)
if(!target || !['init','backup'].includes(action))throw Error('用法: node scripts/admin.mjs init|backup config.json team.json|backup.sqlite')
const {dir,origin}=readJSON(configFile)
const db=join(dir,'tasks.sqlite')
if(action==='init'){
  if(existsSync(db)||new URL(origin).origin!==origin||!(origin.startsWith('https://')||origin.startsWith('http://127.0.0.1:')))throw Error('请检查空数据库目录和 HTTPS 或 SSH 回环地址')
  provision(dir,origin,readJSON(target))
  console.log('成员已建立。个人配置文件请按人单独保管与发放。')
}else{
  const dest=resolve(target)
  if(existsSync(dest))throw Error('拒绝覆盖已有备份')
  process.umask(0o077)
  const source=new DatabaseSync(db,{readOnly:true})
  try{ await backup(source,dest) }finally{source.close()}
  const copy=new DatabaseSync(dest,{readOnly:true})
  const check=copy.prepare('PRAGMA integrity_check').get()
  copy.close()
  if(check.integrity_check!=='ok')throw Error('备份完整性异常')
  console.log('备份已通过 SQLite 完整性检查')
}
