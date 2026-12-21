import { join, resolve } from 'node:path'
export const root = import.meta.dirname
export const source = resolve(process.env.HARNESS_SOURCE || join(root,'../deepseekharness/deepseek-harness'))
export const demoDir = join(root,'runtime','demo-dev')
