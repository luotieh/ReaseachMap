import { readWorkspace, writeWorkspace } from './archive.js'
import { clone } from './model.js'

export async function archiveWorkspace(status) {
  const existing=await readWorkspace()
  let revision=existing?.revision||0
  let pending=Promise.resolve()
  const result={
    workspace:existing?.payload,
    status:'本机已保存',
    save(payload) {
      const snapshot=clone(payload)
      result.status='正在保存…'
      status(result.status)
      const commit=pending.then(async()=>{
        revision=await writeWorkspace(snapshot,revision)
        result.status='本机已保存'
        status(result.status)
      })
      pending=commit.catch(error=>{
        result.status='未保存 · 可导出备份'
        status(result.status,true)
        console.warn(error)
      })
      return pending
    },
    async replace(payload) {
      await pending
      revision=await writeWorkspace(clone(payload),revision)
      result.status='本机已保存'
      status(result.status)
    },
  }
  return result
}

export function empty(status) {
  return {workspace:undefined,status:'未保存 · 可导出备份',
    async save(){status('未保存 · 可导出备份',true)},
    async replace(){throw new Error('当前浏览器无法持久保存工作区')},
  }
}
