import { connectionKey, makeItem, normalizedIdentifier, uid, kinds, relations } from './model.js'
import { sha256 } from './archive.js'

const evidenceOptions = ['原文实测','原文仿真','理论','个人推论','自行复现','待核实']
const isDate = value => !value || /^\d{4}(?:-\d\d(?:-\d\d)?)?$/.test(value)

export function reviewImport(workspace, project, incoming) {
  const knownTitles = new Map(workspace.items.filter(item => item.project === project).map(item => [`${item.kind}:${item.title.trim().toLowerCase()}`,item]))
  const ids = new Map(workspace.items.filter(item => item.project === project && item.identifier).map(item => [normalizedIdentifier(item.identifier),item]))
  const translated = new Map()
  const conflicts = []
  const items = []
  for (const source of incoming.items || []) {
    if (!source || typeof source.title !== 'string' || !source.title.trim() || !Object.hasOwn(kinds, source.kind)) continue
    const item = makeItem(project,source.kind)
    for (const key of Object.keys(item)) if (!['id','project','kind','topics'].includes(key) && typeof source[key] === 'string') item[key] = source[key].trim()
    item.date = isDate(item.date) ? item.date : ''
    item.publication = isDate(item.publication) ? item.publication : ''
    if (typeof source.sourceHash === 'string') item.sourceHash = source.sourceHash
    if (source.asset && incoming.assets?.[source.asset]?.id === source.asset) item.asset = source.asset
    const fingerprint = normalizedIdentifier(item.identifier)
    const title = `${item.kind}:${item.title.toLowerCase()}`
    const previous = (fingerprint && ids.get(fingerprint)) || knownTitles.get(title)
    if (previous) {
      if (source.id) translated.set(source.id, previous.id)
      conflicts.push({ title: item.title, existing: previous.title, changed: ['summary','source','identifier','sourceHash'].some(key => Boolean(item[key]) && item[key] !== previous[key]) })
      continue
    }
    if (source.id) translated.set(source.id,item.id)
    if (fingerprint) ids.set(fingerprint,item)
    knownTitles.set(title,item)
    items.push(item)
  }
  const keys = new Set(workspace.relations.map(connectionKey))
  const edges = []
  for (const edge of incoming.relations || []) {
    if (!edge || !Object.hasOwn(relations,edge.kind)) continue
    const from = translated.get(edge.from)
    const to = translated.get(edge.to)
    if (!from || !to || from === to) continue
    const relation = { id: uid(), from, to, kind: edge.kind, note: String(edge.note || ''), source: String(edge.source || ''), basis: String(edge.basis || '待核实') }
    const key = connectionKey(relation)
    if (!keys.has(key)) { keys.add(key); edges.push(relation) }
  }
  const assets = Object.fromEntries(items.filter(item=>item.asset).map(item=>[item.asset,incoming.assets[item.asset]]))
  return { items, conflicts, edges, assets }
}

export async function readImport(files, root = '') {
  const output = { items: [], relations: [], assets: {} }
  for (const file of files) {
    if (file.size > 5 * 1024 * 1024) throw new Error('单个资料文本最多 5 MB')
    const text = await file.text()
    const name = file.webkitRelativePath || file.name
    if (/\.json$/i.test(name)) {
      const data = JSON.parse(text)
      if (!Array.isArray(data.items) || data.relations && !Array.isArray(data.relations)) throw new Error('JSON 应包含 items 数组及可选的 relations 数组')
      output.items.push(...data.items.map(item => {
        if (!item || typeof item !== 'object') return item
        const { asset, ...data } = item
        return data
      }))
      output.relations.push(...(data.relations || []))
      continue
    }
    if (!/\.md$/i.test(name)) continue
    const path = root ? `${root}/${name}` : name
    const hash = await sha256(new TextEncoder().encode(text))
    const mime = 'text/markdown'
    const bytes = new TextEncoder().encode(text)
    let binary = ''
    for (let offset=0; offset<bytes.length; offset+=16384) binary += String.fromCharCode(...bytes.subarray(offset,offset+16384))
    output.assets[hash] = { id: hash, mime, name: file.name, data: `data:${mime};base64,${btoa(binary)}` }
    const bibliography = /(?:^|[\\/])Sources\.md$/i.test(path)
    if (bibliography) {
      for (const line of text.split(/\r?\n/)) {
        if (!line.startsWith('|')) continue
        const cols = line.slice(1,-1).split('|').map(col=>col.trim())
        if (cols.length < 2 || !cols[0] || /^(?:-+|研究|文献|论文|条目|标题|来源|工作|资料|参考)/.test(cols[0])) continue
        const title = cols[0].replace(/\*\*|\x60/g,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
        const urls = line.match(/https?:\/\/[^\s)]+/g) || []
        const id = line.match(/10\.\d{4,9}\/[\w.\-()/]+|arXiv:\s*\d{4}\.\d+(?:v\d+)?/i)?.[0]?.replace(/[).]+$/,'') || ''
        if (!title || (!urls.length && !id)) continue
        output.items.push({ kind:'paper',title, summary:cols.slice(1).join(' · '), identifier:id, source:urls[0]||path, locator:path, sourceHash:hash, evidence:'待核实' })
      }
    } else {
      const title = text.match(/^#\s+(.+)$/m)?.[1] || file.name.replace(/\.md$/i,'')
      const kind = /eval.*protocol|评测协议/i.test(name) ? 'protocol' : /dataset|数据计划/i.test(name) ? 'dataset' :
        /\/experiments\/|实验|experiment/i.test(path) ? 'experiment' : /\/notes\/|决策/i.test(path) ? 'decision' : 'question'
      const evidence = evidenceOptions.find(value => text.includes(value)) || '待核实'
      output.items.push({ kind,title,summary:text.slice(0,5000),source:path,sourceHash:hash,evidence,asset:hash })
    }
  }
  return output
}
