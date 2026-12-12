import { element, graphCard, makeDeck, makeItem, type Item, type Relation, type Workspace } from './model.ts'

export function demoWorkspace(): Workspace {
  const project = 'early'
  const topicNames = ['冷启动', '前缀因果性', '会话级误报', '质量与跨域', '数据覆盖', '端到端时延']
  const topics = topicNames.map((name, index) => ({ id: `topic-${index}`, project, name, color: ['blue','violet','amber','green','blue','violet'][index] }))
  const rows: [string, string, Item['kind'], number[], string, string][] = [
    ['visual', '单帧外观基线', 'paper', [0, 3], '2026-09', '合成论文条目。比较开场单帧的视觉证据与跨域稳定性。'],
    ['short', '短窗时序证据', 'paper', [0, 1], '2026-10', '合成论文条目。比较尾随短窗中的局部时间变化与冷启动等待。'],
    ['quality', '质量感知风险校准', 'paper', [2, 3], '2026-11', '合成论文条目。用质量标识记录冻结、模糊和低运动条件下的风险变化。'],
    ['prefix', '前缀一致性检查', 'protocol', [1, 5], '2026-11-09', '以同一已到达前缀接入不同后缀，核对截止前分数与告警。'],
    ['threshold', '预算下的首次告警', 'question', [2, 5], '2026-11-14', '在预设的会话误报预算下，比较累计首报时间。'],
    ['coverage', '视觉伪造区间样本', 'dataset', [4], '2026-11-18', '合成样本清单。登记开始即伪造、后发生伪造以及真实会话。'],
    ['network', '压缩与丢帧回放', 'experiment', [3, 5], '2026-11-22', '共享扰动条件并分别记录帧等待、计算耗时及首报。'],
    ['decision', '确定主任务与对照', 'decision', [2, 4], '2026-12-01', '优先评估首帧起持续伪造。另登记真实前导、短时伪造及离线分类。'],
  ]
  const items = rows.map(([id, title, kind, indices, date, summary]): Item => ({
    ...makeItem(project, kind), id, title, summary, date,
    publication: kind === 'paper' ? date.replace('2026','2025') : '',
    topics: indices.map(i => topics[i].id), status: kind === 'experiment' ? '待验证' : '已记录',
    evidence: kind === 'paper' ? '演示示例' : '', split: kind === 'paper' ? '示例划分' : '',
    domain: kind === 'paper' ? '示例视频域' : '', locator: kind === 'paper' ? '示例 §3' : '',
  }))
  const edges: [string, string, Relation['kind'], string][] = [
    ['visual','short','comparison','对照单帧与短窗的观察预算。'],
    ['short','prefix','baseline','短窗作为前缀一致性检查的样例。'],
    ['quality','threshold','inspiration','质量条件可纳入统一阈值的分层检查。'],
    ['network','prefix','validation','以受扰轨迹检查截止前的因果一致性。'],
    ['decision','coverage','data','用视觉区间核查可用的 F0 与 F1 样本。'],
    ['network','threshold','validation','持续投递时测量真正发出首报的时间。'],
    ['quality','network','comparison','对比质量变化和回放扰动的适用范围。'],
    ['threshold','decision','inspiration','根据会话误报和时限确定主任务指标。'],
  ]
  const relations = edges.map(([from,to,kind,note], index) => ({ id: `relation-${index}`, from,to,kind,note,source:'',basis:'个人梳理' }))
  const deck = makeDeck(project, '被动视觉直播早期伪造检测', true)
  deck.id = 'demo-deck'
  const map = deck.slides[3].elements[1]
  map.map = graphCard(items, relations)
  map.focus = ['short', 'prefix', 'network', 'threshold']
  deck.slides[1].transition = 'depth'
  deck.slides[1].elements[1].step = 1
  deck.slides[1].elements[1].effect = 'wipe'
  deck.slides[1].elements[1].duration = 550
  deck.slides[3].transition = 'depth'
  deck.slides[1].elements[1].text = '第一帧可能已经伪造。\n在固定会话误报预算下比较首次告警时间。\n优先跑通单帧与短窗基线。'
  deck.slides[1].notes = '示例汇报。说明任务、观察时限和误报分母。'
  deck.slides[4].elements.push(element('text', { text: '演示曲线 · 合成数据', size: 17, x: 84, y: 480, w: 470, h: 30 }))
  deck.slides[4].transition = 'depth'
  const curve = deck.slides[4].elements.find(object => object.kind === 'chart')!
  Object.assign(curve, { step: 1, effect: 'draw', duration: 900 })
  deck.slides[5].elements[1].step = 1
  return { version: 1, projects: [{ id: project, name: '被动视觉直播早期伪造检测', description: '会话首报 · 流式评测', demo: true }],
    topics, items, relations, assets: {}, drafts: [deck], sessions: [] }
}
