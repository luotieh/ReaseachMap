export const width = 960
export const height = 540
export const schema = 1

export const kinds = {
  paper: '论文', question: '研究问题', dataset: '数据集',
  protocol: '评测协议', experiment: '实验', decision: '研究决策',
} as const
export const relations = {
  citation: '引用', extension: '改进或延续', baseline: '用作基线',
  data: '使用数据集', comparison: '同题对照', inspiration: '启发研究决策', validation: '验证研究假设',
} as const
export const themes = {
  cool: { name: '冷白蓝', background: '#ffffff', color: '#172238', accent: '#235ef5' },
  warm: { name: '暖灰', background: '#faf6ee', color: '#352b22', accent: '#8b603b' },
  compact: { name: '蓝灰', background: '#edf2fb', color: '#152e50', accent: '#325b9c' },
}
export type Kind = keyof typeof kinds
export type RelationKind = keyof typeof relations
export type Theme = keyof typeof themes
export type Project = { id: string; name: string; description: string; demo?: boolean }
export type Topic = { id: string; project: string; name: string; color: string }
export type Item = {
  id: string; project: string; kind: Kind; title: string; summary: string; topics: string[]
  date: string; publication: string; venue: string; status: string; source: string
  locator: string; evidence: string; domain: string; split: string; denominator: string
  identifier: string; asset?: string; sourceHash?: string
}
export type Relation = { id: string; from: string; to: string; kind: RelationKind; note: string; source: string; basis: string }
export type Asset = { id: string; name: string; mime: string; data: string }
export type ChartRow = { label: string; value: number }
export type MapCard = { nodes: { id: string; title: string; x: number; y: number }[]; edges: { from: string; to: string }[] }
export type ElementKind = 'text' | 'rect' | 'arrow' | 'image' | 'video' | 'table' | 'chart' | 'record' | 'map'
export type Element = {
  id: string; kind: ElementKind; text: string; x: number; y: number; w: number; h: number
  size: number; color: string; fill: string; bold: boolean; italic: boolean; align: 'left' | 'center' | 'right'
  asset?: string; rows?: string[][]; values?: ChartRow[]; chart?: 'line' | 'bar'
  item?: string; subtitle?: string; source?: string; map?: MapCard; focus?: string[]; group?: string; role?: 'title' | 'subtitle' | 'body'
  step: number; effect: 'fade' | 'slide' | 'scale' | 'wipe' | 'draw'; duration: number; delay: number
  trigger: 'click' | 'with' | 'after'
}
export type Slide = { id: string; name: string; notes: string; seconds: number; elements: Element[]; transition: 'fade' | 'morph' | 'depth' | 'none' }
export type Deck = { id: string; project: string; title: string; theme: Theme; slides: Slide[] }
export type Playback = { deck: Deck; assets: Record<string, Asset>; created: string; renderer: number }
export type Session = {
  id: string; date: string; status: 'pending' | 'archived'; playback: Playback; conclusions: string; actions: string; actionItem?: string
  times?: Record<string, number>; last?: { page: number; step: number }; attachment?: string; recorded?: string
}
export type Workspace = { version: number; projects: Project[]; topics: Topic[]; items: Item[]; relations: Relation[]; assets: Record<string, Asset>; drafts: Deck[]; sessions: Session[] }

export const uid = () => crypto.randomUUID()
export const clone = <T,>(value: T): T => structuredClone(value)
export const today = () => new Date().toLocaleDateString('sv-SE')

export function makeItem(project: string, kind: Kind = 'paper'): Item {
  return { id: uid(), project, kind, title: '', summary: '', topics: [], date: '', publication: '', venue: '',
    status: '待读', source: '', locator: '', evidence: '', domain: '', split: '', denominator: '', identifier: '' }
}

export function element(kind: ElementKind, fields: Partial<Element> = {}): Element {
  const defaults: Record<ElementKind, string> = {
    text: '双击编辑文字', rect: '', arrow: '', image: '', video: '',
    table: '', chart: '', record: '', map: '',
  }
  return { id: uid(), kind, text: defaults[kind], x: 92, y: 160, w: 370, h: 110, size: 28, color: '',
    fill: '', bold: false, italic: false, align: 'left', step: 0, effect: 'fade', duration: 320,
    delay: 0, trigger: 'click', ...fields }
}

export const layouts = ['封面', '问题与进展', '论文对照', '研究地图', '实验曲线', '结论与下一步', '空白'] as const
export type Layout = typeof layouts[number]

export function makeSlide(layout: Layout = '空白', title: string = layout): Slide {
  const cover = layout === '封面'
  const elements: Element[] = layout === '空白' ? [] : [
    element('text', { text: title, role: 'title', x: 70, y: cover ? 150 : 45, w: 810, h: cover ? 155 : 65, size: cover ? 62 : 42, bold: true }),
  ]
  if (cover) elements.push(element('text', { text: '研究进展与下一步', role: 'subtitle', x: 74, y: 312, w: 730, h: 55, size: 28, color: '#64718b' }))
  if (layout === '论文对照') elements.push(element('table', { x: 70, y: 136, w: 820, h: 300, size: 22, rows: [['论文','方法','待验证'],['研究 A','视觉表征','评测边界'],['研究 B','时序证据','会话误报']] }))
  if (layout === '实验曲线') elements.push(element('chart', { x: 85, y: 130, w: 790, h: 335, chart: 'line', values: [{ label: '0.5 s', value: 0.18 }, { label: '1 s', value: 0.34 }, { label: '2 s', value: 0.62 }] }))
  if (layout === '研究地图') elements.push(element('map', { x: 70, y: 126, w: 820, h: 342, text: '从研究地图插入节点', map: { nodes: [], edges: [] } }))
  if (layout === '问题与进展' || layout === '结论与下一步') elements.push(element('text', { role: 'body', x: 75, y: 145, w: 790, h: 240, text: layout === '问题与进展' ? '当前问题\n已有证据\n仍待验证' : '本期结论\n下一项实验\n组会反馈', size: 34 }))
  return { id: uid(), name: title, notes: '', seconds: 0, elements, transition: 'fade' }
}

export function makeDeck(project: string, title = '未命名汇报', template = false): Deck {
  return { id: uid(), project, title, theme: 'cool',
    slides: template ? layouts.slice(0, 6).map((layout, index) => makeSlide(layout, index ? layout : title)) : [makeSlide('封面', title)] }
}

export function forkDeck(deck: Deck): Deck {
  return { ...clone(deck), id: uid(), title: `${deck.title} · 副本` }
}

export function freeze(deck: Deck, assets: Workspace['assets']): Playback {
  const included: Record<string, Asset> = {}
  for (const slide of deck.slides) for (const el of slide.elements) {
    if (!el.asset) continue
    if (!assets[el.asset]) throw new Error(`素材缺失：${el.text || el.kind}`)
    included[el.asset] = assets[el.asset]
  }
  return { deck: clone(deck), assets: clone(included), created: new Date().toISOString(), renderer: 1 }
}

export function publicPlayback(playback: Playback): Playback {
  const result = clone(playback)
  for (const slide of result.deck.slides) {
    slide.notes = ''
    slide.seconds = 0
    for (const el of slide.elements) delete el.source
  }
  return result
}

export function normalizedIdentifier(input: string) {
  const value = input.trim().toLowerCase().replace(/^doi:\s*|^https?:\/\/(?:dx\.)?doi\.org\//, '')
  return value.replace(/^https?:\/\/arxiv\.org\/(?:abs|pdf|html)\/|^arxiv:\s*/, '').replace(/\.pdf$/, '')
}

export function connectionKey(relation: Relation) {
  return [relation.kind, ...(relation.kind === 'comparison' ? [relation.from, relation.to].sort() : [relation.from, relation.to])].join(':')
}

export function graphCard(items: Item[], edges: Relation[]): MapCard {
  const shown = items.slice(0, 12)
  const nodes = shown.map((item, i) => ({ id: item.id, title: item.title, x: 13 + (i % 3) * 31, y: 15 + Math.floor(i / 3) * 23 }))
  const keys = new Set(nodes.map(node => node.id))
  return { nodes, edges: edges.filter(edge => keys.has(edge.from) && keys.has(edge.to)).map(({ from, to }) => ({ from, to })) }
}
