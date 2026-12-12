import { clone, connectionKey, kinds, relations, schema, themes, type Asset, type Item, type Workspace } from './model.ts'

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })
const database = 'research-map'
const maxArchiveSize = 200 * 1024 * 1024
const mimeTypes = /^(?:image\/(?:png|jpeg|gif|webp|avif)|video\/(?:mp4|webm|ogg)|application\/(?:pdf|vnd\.openxmlformats-officedocument\.presentationml\.presentation)|text\/(?:plain|markdown))$/
const checksumTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit++) value = (value & 1) ? 0xedb88320 ^ (value >>> 1) : value >>> 1
  return value >>> 0
})

function crc32(bytes: Uint8Array) {
  let value = 0xffffffff
  for (const byte of bytes) value = checksumTable[(value ^ byte) & 255] ^ (value >>> 8)
  return (value ^ 0xffffffff) >>> 0
}

export function zipFiles(entries: [string, Uint8Array][]) {
  if (entries.length > 65535) throw new Error('ZIP 文件数超出限制')
  const chunks: BlobPart[] = []
  const directory: Uint8Array[] = []
  let offset = 0
  let directorySize = 0
  for (const [name, data] of entries) {
    const filename = encoder.encode(name)
    const crc = crc32(data)
    const header = new Uint8Array(30 + filename.length)
    const h = new DataView(header.buffer)
    h.setUint32(0, 0x04034b50, true)
    h.setUint16(4, 20, true)
    h.setUint16(6, 0x800, true)
    h.setUint32(14, crc, true)
    h.setUint32(18, data.length, true)
    h.setUint32(22, data.length, true)
    h.setUint16(26, filename.length, true)
    header.set(filename, 30)
    chunks.push(header, data)
    const entry = new Uint8Array(46 + filename.length)
    const e = new DataView(entry.buffer)
    e.setUint32(0, 0x02014b50, true)
    e.setUint16(4, 20, true)
    e.setUint16(6, 20, true)
    e.setUint16(8, 0x800, true)
    e.setUint32(16, crc, true)
    e.setUint32(20, data.length, true)
    e.setUint32(24, data.length, true)
    e.setUint16(28, filename.length, true)
    e.setUint32(42, offset, true)
    entry.set(filename, 46)
    directory.push(entry)
    directorySize += entry.length
    offset += header.length + data.length
  }
  const end = new Uint8Array(22)
  const view = new DataView(end.buffer)
  view.setUint32(0, 0x06054b50, true)
  view.setUint16(8, entries.length, true)
  view.setUint16(10, entries.length, true)
  view.setUint32(12, directorySize, true)
  view.setUint32(16, offset, true)
  return new Blob([...chunks, ...directory, end], { type: 'application/zip' })
}

function unzipOwnFormat(buffer: ArrayBuffer) {
  if (buffer.byteLength > maxArchiveSize || buffer.byteLength < 22) throw new Error('备份大小超出范围')
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  const end = bytes.length - 22
  if (view.getUint32(end, true) !== 0x06054b50) throw new Error('ZIP 目录缺失')
  const count = view.getUint16(end + 10, true)
  const start = view.getUint32(end + 16, true)
  if (start + view.getUint32(end + 12, true) !== end) throw new Error('ZIP 目录长度不一致')
  const records = new Map<string, Uint8Array>()
  let cursor = start
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || view.getUint32(cursor, true) !== 0x02014b50 || view.getUint16(cursor + 10, true) !== 0) throw new Error('备份目录无效')
    const length = view.getUint16(cursor + 28, true)
    const next = cursor + 46 + length
    if (next > end || view.getUint16(cursor + 30, true) || view.getUint16(cursor + 32, true)) throw new Error('备份目录无效')
    const name = decoder.decode(bytes.subarray(cursor + 46, next))
    const offset = view.getUint32(cursor + 42, true)
    if (offset + 30 + length > start || view.getUint32(offset, true) !== 0x04034b50 ||
        view.getUint16(offset + 8, true) || view.getUint16(offset + 26, true) !== length ||
        view.getUint16(offset + 28, true) || decoder.decode(bytes.subarray(offset + 30, offset + 30 + length)) !== name) throw new Error('备份条目无效')
    const size = view.getUint32(cursor + 20, true)
    const dataStart = offset + 30 + length
    if (records.has(name) || dataStart + size > start) throw new Error('备份条目超出范围或重复')
    const data = bytes.subarray(dataStart, dataStart + size)
    if (crc32(data) !== view.getUint32(cursor + 16, true)) throw new Error('备份校验失败')
    records.set(name, data)
    cursor = next
  }
  if (cursor !== end) throw new Error('备份目录末尾无效')
  return records
}

export async function sha256(bytes: ArrayBuffer | Uint8Array) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function makeAsset(file: File): Promise<Asset> {
  const extension = file.name.toLowerCase().split('.').at(-1)
  const mime = file.type || ({ md: 'text/markdown', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' } as Record<string,string>)[extension || '']
  if (!mime || !mimeTypes.test(mime)) throw new Error('请选择 PNG、JPEG、GIF、WebP、AVIF、MP4、WebM、PDF、PPTX 或 Markdown')
  if (file.size > 40 * 1024 * 1024) throw new Error('单个文件最多 40 MB')
  const bytes = await file.arrayBuffer()
  const id = await sha256(bytes)
  const data = dataUrl(mime, new Uint8Array(bytes))
  return { id, name: file.name, mime, data }
}

function dataUrl(mime: string, bytes: Uint8Array) {
  const chunks: string[] = []
  for (let i = 0; i < bytes.length; i += 16384) chunks.push(String.fromCharCode(...bytes.subarray(i, i + 16384)))
  return `data:${mime};base64,${btoa(chunks.join(''))}`
}

function bytesOf(asset: Asset) {
  const prefix = `data:${asset.mime};base64,`
  if (!mimeTypes.test(asset.mime) || !asset.data.startsWith(prefix)) throw new Error('附件类型无效')
  return Uint8Array.from(atob(asset.data.slice(prefix.length)), char => char.charCodeAt(0))
}

let dbRequest: Promise<IDBDatabase> | undefined
function openDb() {
  dbRequest ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('workspaces')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return dbRequest
}

export async function readWorkspace(): Promise<{ revision: number; payload: Workspace } | undefined> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const request = db.transaction('workspaces').objectStore('workspaces').get('primary')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function writeWorkspace(payload: Workspace, expected: number) {
  const db = await openDb()
  return new Promise<number>((resolve, reject) => {
    const transaction = db.transaction('workspaces', 'readwrite')
    const store = transaction.objectStore('workspaces')
    const request = store.get('primary')
    let conflict = false
    request.onsuccess = () => {
      if ((request.result?.revision ?? 0) !== expected) {
        conflict = true
        transaction.abort()
        return
      }
      store.put({ revision: expected + 1, payload }, 'primary')
    }
    transaction.oncomplete = () => resolve(expected + 1)
    transaction.onabort = () => reject(conflict ? new Error('此工作区已在另一个标签页修改。请先备份当前内容，再重新载入。') : transaction.error)
    transaction.onerror = () => reject(transaction.error)
  })
}

export function backupWorkspace(source: Workspace) {
  const workspace = clone(source)
  const media = new Map<string, Asset>()
  // Keep the actual bytes in the top-level ZIP only once.
  function extract(assets: Record<string, Asset>) {
    for (const [id, asset] of Object.entries(assets)) {
      media.set(id, { ...asset })
      asset.data = ''
    }
  }
  extract(workspace.assets)
  for (const session of workspace.sessions) extract(session.playback.assets)
  return zipFiles([
    ['manifest.json', encoder.encode(JSON.stringify({ format: 'ResearchMap', version: schema, workspace }))],
    ...Array.from(media, ([id, asset]): [string, Uint8Array] => [`assets/${id}`, bytesOf(asset)]),
  ])
}

const nodeKinds = ['text','rect','arrow','image','video','table','chart','record','map']
const validObject = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const own = (object: object, key: unknown) => typeof key === 'string' && Object.hasOwn(object, key)
const keyOf = (item: { id?: unknown }) => typeof item?.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(item.id)

export function validateWorkspace(workspace: Workspace) {
  if (workspace?.version !== schema || !validObject(workspace.assets)) throw new Error('无法识别工作区版本')
  const collections = [workspace.projects, workspace.topics, workspace.items, workspace.relations, workspace.drafts, workspace.sessions]
  for (const collection of collections) {
    if (!Array.isArray(collection) || collection.some(item => !keyOf(item)) ||
        new Set(collection.map(item => item.id)).size !== collection.length) throw new Error('工作区条目无效或重复')
  }
  const projects = new Set(workspace.projects.map(project => project.id))
  const topics = new Map(workspace.topics.map(topic => [topic.id, topic.project]))
  const items = new Set(workspace.items.map(item => item.id))
  const strings = (record: object, fields: string[]) => fields.every(field => typeof (record as Record<string, unknown>)[field] === 'string')
  const hasAsset = (assets: Record<string, Asset>, id: unknown) => id === undefined || own(assets, id)
  const deckOk = (deck: Workspace['drafts'][number], assets: Record<string, Asset>) =>
    keyOf(deck) && strings(deck, ['title']) && projects.has(deck.project) && own(themes, deck.theme)
    && Array.isArray(deck.slides) && deck.slides.length > 0 && deck.slides.every(slide =>
      keyOf(slide) && strings(slide, ['name', 'notes', 'transition']) && Number.isFinite(slide.seconds)
      && Array.isArray(slide.elements) && slide.elements.every(el =>
        keyOf(el) && nodeKinds.includes(el.kind) && strings(el, ['text','color','fill','align','effect','trigger'])
        && [el.x, el.y, el.w, el.h, el.size, el.step, el.duration, el.delay].every(Number.isFinite)
        && hasAsset(assets, el.asset)
        && (el.rows === undefined || Array.isArray(el.rows) && el.rows.every(row => Array.isArray(row) && row.every(cell => typeof cell === 'string')))
        && (el.values === undefined || Array.isArray(el.values) && el.values.every(row => typeof row?.label === 'string' && Number.isFinite(row.value)))
        && (el.map === undefined || Array.isArray(el.map?.nodes) && Array.isArray(el.map?.edges)
          && el.map.nodes.every(node => keyOf(node) && typeof node.title === 'string' && Number.isFinite(node.x) && Number.isFinite(node.y))
          && el.map.edges.every(edge => strings(edge, ['from','to'])))
      ))
  if (!workspace.projects.length || workspace.projects.some(project => !strings(project, ['name','description'])) ||
      workspace.topics.some(topic => !projects.has(topic.project) || !strings(topic, ['name','color'])) ||
      workspace.items.some(item => !projects.has(item.project) || !own(kinds, item.kind) || !Array.isArray(item.topics) ||
        item.topics.some(topic => topics.get(topic) !== item.project) || !hasAsset(workspace.assets, item.asset) ||
        !strings(item, ['title','summary','date','publication','venue','status','source','locator','evidence','domain','split','denominator','identifier'])) ||
      workspace.relations.some(edge => !own(relations, edge.kind) || !items.has(edge.from) || !items.has(edge.to) ||
        edge.from === edge.to || !strings(edge, ['note','source','basis'])) ||
      new Set(workspace.relations.map(connectionKey)).size !== workspace.relations.length ||
      workspace.drafts.some(deck => !deckOk(deck, workspace.assets)) ||
      workspace.sessions.some(session => !['pending','archived'].includes(session.status) ||
        !strings(session, ['date','conclusions','actions']) || !hasAsset(workspace.assets, session.attachment) ||
        !validObject(session.playback?.assets) || !deckOk(session.playback.deck, session.playback.assets))) throw new Error('工作区存在无效对象或缺失的引用')
  return workspace
}

export async function restoreWorkspace(file: Blob): Promise<Workspace> {
  if (file.size > maxArchiveSize) throw new Error('备份文件最多 200 MB')
  const records = unzipOwnFormat(await file.arrayBuffer())
  const manifest = records.get('manifest.json')
  if (!manifest) throw new Error('备份缺少清单')
  const data = JSON.parse(decoder.decode(manifest))
  if (data.format !== 'ResearchMap' || data.version !== schema) throw new Error('备份版本不兼容')
  const workspace = validateWorkspace(data.workspace)
  const verified = new Map<string, Uint8Array>()
  const tables = [workspace.assets, ...workspace.sessions.map(session => session.playback.assets)]
  for (const assets of tables) for (const [id, asset] of Object.entries(assets)) {
    if (!/^[\da-f]{64}$/.test(id) || asset?.id !== id || typeof asset.name !== 'string' ||
        typeof asset.mime !== 'string' || !mimeTypes.test(asset.mime)) throw new Error('附件清单无效')
    const bytes = records.get(`assets/${id}`)
    if (!bytes || (!verified.has(id) && await sha256(bytes) !== id)) throw new Error(`附件校验失败：${asset.name}`)
    verified.set(id, bytes)
    asset.data = dataUrl(asset.mime, bytes)
  }
  return workspace
}

export function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name.replace(/[\\/:*?"<>|]/g, '-')
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export function toMarkdown(item: Item) {
  return `# ${item.title}\n\n${item.summary}\n`
}
