import { esc, safeUrl, slideMarkup } from './player.js'
import { kinds, layouts, relations, themes } from './model.js'

const paths = {
  logo: 'M4 5h8v8H4z M12 11h8v8h-8z M8 13v4h4 M16 11V7h-4',
  map: 'M6 6l12 3M6 6l4 12m8-9l-8 9 M3 3h6v6H3z M15 6h6v6h-6z M7 15h6v6H7z',
  library: 'M4 4h6v16H4z M12 4h4v16h-4z M17 5l3-1 3 14-3 1z',
  screen: 'M3 4h18v13H3z M12 17v4m-5 0h10 M10 8l5 3-5 3z',
  history: 'M3 12a9 9 0 1 1 3 7 M3 5v7h7 M12 7v5l3 2',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14m5 12l5 5',
  nodes: 'M7 6h10 M6 7v10m12-10v10 M4 4h4v4H4z M16 4h4v4h-4z M4 16h4v4H4z M16 16h4v4h-4z',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18m0 5v5l3 2',
  chevron: 'm9 6 6 6-6 6',
  chevrondown: 'm6 9 6 6 6-6',
  expand: 'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4',
  link: 'M10 13l4-4m-6 6-2 2a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0m4 0 2-2a3 3 0 0 1 4 4l-4 4a3 3 0 0 1-4 0',
  download: 'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
  menu: 'M4 6h16M4 12h16M4 18h16',
  play: 'm7 4 14 8-14 8z',
  edit: 'm4 15 12-12 5 5L9 20H4z M14 5l5 5',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  file: 'M5 3h9l5 5v13H5z M14 3v5h5 M8 12h8m-8 4h8',
  check: 'm4 12 5 5L20 6',
  filter: 'M4 7h16M7 12h10m-7 5h4',
  layers: 'm12 3 9 5-9 5-9-5z M3 12l9 5 9-5M3 16l9 5 9-5',
  close: 'm6 6 12 12M18 6 6 18',
  more: 'M5 12h1m5 0h1m5 0h1',
}

export function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] || paths.file}"/></svg>`
}

export const action = (label, id, symbol, tone = '', value = '') =>
  `<button type="button" class="button ${tone}" data-action="${id}" data-value="${esc(value)}">${symbol ? icon(symbol) : ''}${esc(label)}</button>`
const navNames = { map: ['研究地图','map'], library: ['资料库','library'], decks: ['组会汇报','screen'], history: ['汇报历史','history'] }
export const elementNames = { text:'文字', rect:'形状', arrow:'箭头', image:'图片', video:'视频', table:'表格', chart:'图表', record:'资料卡片', map:'研究地图' }
export const typeColors = { paper:'blue', question:'violet', dataset:'amber', protocol:'green', experiment:'green', decision:'violet' }
const status = item => `<span class="pill ${typeColors[item.kind]}"><i></i>${kinds[item.kind]}</span>`
const option = (value, label, selected) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`
export const picker = (name, options, selected, attrs = '') => `<select name="${name}" ${attrs}>${options.map(([v,label]) => option(v,label,selected)).join('')}</select>`
export const field = (label, content) => `<label class="field"><span>${esc(label)}</span>${content}</label>`
const typelist = Object.entries(kinds)

export function shell(workspace, state, saved) {
  const project = workspace.projects.find(project => project.id === state.project) || workspace.projects[0]
  return `<aside class="sidebar">
    <a href="#map" class="brand"><span class="brand-mark">${icon('logo',24)}</span><span>ResearchMap<small>研究工作台</small></span></a>
    <div class="project-pick"><span class="project-icon">${icon('layers',17)}</span><div><small>${state.project !== 'all' && project.demo ? '当前项目 · 合成示例' : '当前项目'}</small>${picker('project', [['all','全部项目'],...workspace.projects.map(p => [p.id,p.name])],state.project,'data-change="project" aria-label="切换研究项目"')}</div></div>
    <div class="side-label">工作区</div>
    <nav>${Object.entries(navNames).map(([id,[title,img]]) => `<a class="nav-link ${state.page === id || state.page === 'edit' && id === 'decks' ? 'active' : ''}" href="#${id}">${icon(img,19)}<span>${title}</span></a>`).join('')}</nav>
    <div class="side-label tools-label">数据管理</div>
    <button class="nav-link" data-action="new-project">${icon('plus',19)}<span>新建项目</span></button>
    <button class="nav-link" data-action="storage">${icon('download',19)}<span>导入与备份</span></button>
    <div class="sidebar-foot"><i></i><span>本机工作区<small>桌面浏览器</small></span></div>
  </aside><main class="main"><header class="topbar"><div class="crumb">${icon('layers',17)}<span>工作区</span>${icon('chevron',14)}<strong>${esc(state.project === 'all' ? '全部项目' : project.name)}</strong></div><div class="top-tools"><span id="save-status" class="save-status">${icon('check',15)}<span>${esc(saved)}</span></span>${action('新建条目','new-item','plus','primary')}</div></header><div id="content"></div></main>`
}

export function heading(title, description, side = '') {
  return `<div class="page-heading"><div><h1>${esc(title)}</h1><p>${esc(description)}</p></div>${side}</div>`
}

export function itemFilter(workspace, state, timeline = false) {
  const needle = state.query.trim().toLocaleLowerCase()
  return workspace.items.filter(item =>
    (state.project === 'all' || item.project === state.project) &&
    (!state.topic || item.topics.includes(state.topic)) &&
    (!timeline || state.dateMode !== 'publication' || item.kind === 'paper') &&
    (!state.kind || state.kind === item.kind) &&
    (!state.status || state.status === item.status) &&
    (!state.venue || state.venue === item.venue) &&
    (!state.evidence || state.evidence === item.evidence) &&
    (!state.year || (state.dateMode === 'publication' ? item.publication : item.date).startsWith(state.year)) &&
    (!needle || [item.title,item.summary,item.identifier,item.venue].join(' ').toLocaleLowerCase().includes(needle)))
}

function search(state) {
  return `<label class="search">${icon('search',18)}<input type="search" id="query" data-input="query" placeholder="搜索标题、关键词…" value="${esc(state.query)}" aria-label="搜索研究条目"><kbd>/</kbd></label>`
}

function listFilters(workspace,state) {
  const list = workspace.items.filter(item => state.project === 'all' || item.project === state.project)
  const unique = (map) => Array.from(new Set(list.map(map).filter(Boolean))).sort().map(value => [value,value])
  const specs = [
    ['kind', '类型', typelist], ['status','状态',unique(item => item.status)],
    ['venue','场所',unique(item => item.venue)], ['evidence','证据',unique(item => item.evidence)],
    ['year','年份',unique(item => (state.dateMode === 'publication' ? item.publication : item.date).slice(0,4)).reverse()],
  ]
  return specs.map(([name,label,choices]) => picker(name, [['',`全部${label}`],...choices], state[name], `data-change="${name}" aria-label="按${label}筛选"`)).join('')
}

function graph(items, edges, state) {
  const total = items.length
  const shown = items.slice(0,150)
  const endpoints = new Map()
  const selected = shown.find(item => item.id === state.item)?.id
  const neighbors = new Set(edges.filter(edge => edge.from === selected || edge.to === selected).flatMap(edge => [edge.from,edge.to]))
  const group = [shown.filter(item => item.kind === 'paper'), shown.filter(item => ['protocol','question'].includes(item.kind)), shown.filter(item => !['paper','protocol','question'].includes(item.kind))]
  const graphHeight = Math.max(468, ...group.map(row => row.length * 94 + 94))
  const nodeHtml = group.map((itemsInGroup,index) => itemsInGroup.map((item, i) => {
    const x = [139,370,603][index]
    const y = 125 + i * 104 + (index === 1 ? 36 : index === 2 ? 12 : 0)
    endpoints.set(item.id, { x, y, index })
    const topic = item.kind === 'paper' ? (item.publication || item.date) : item.date
    return `<button class="graph-node ${typeColors[item.kind]} ${item.id === selected ? 'node-selected' : ''} ${neighbors.has(item.id) ? 'neighbor' : ''}" style="left:${x}px;top:${y}px" data-action="select-item" data-value="${esc(item.id)}" aria-pressed="${item.id === selected}" title="${esc(item.title)}">
      <div class="node-meta"><span><i></i>${kinds[item.kind]}</span>${topic ? `<time>${esc(topic.slice(0,7))}</time>` : ''}</div><strong>${esc(item.title)}</strong></button>`
  }).join('')).join('')
  const visibleEdges = edges.filter(edge => endpoints.has(edge.from) && endpoints.has(edge.to)).slice(0,300)
  const curves = visibleEdges.map(edge => {
    const a = endpoints.get(edge.from)
    const b = endpoints.get(edge.to)
    const active = edge.from === selected || edge.to === selected
    const sign = a.x <= b.x ? 1 : -1
    const sx = a.x + sign * 87
    const ex = b.x - sign * 94
    const cx = (sx + ex) / 2
    const same = a.index === b.index
    const d = same ? `M${a.x+86},${a.y} C${a.x+123},${a.y} ${b.x+123},${b.y} ${b.x+92},${b.y}` : `M${sx},${a.y} C${cx},${a.y} ${cx},${b.y} ${ex},${b.y}`
    return `<path class="${active?'edge-active':''} ${edge.kind === 'comparison'?'edge-compare':''}" d="${d}" ${edge.kind === 'comparison' ? '' : `marker-end="url(#${active?'arrow-active':'arrow-edge'})"`}><title>${esc(relations[edge.kind] + ' · ' + edge.note)}</title></path>`
  }).join('')
  return `<div class="graph-scroll" tabindex="0" aria-label="研究关系图，可滚动查看"><div class="graph-plane" style="width:${740*state.zoom}px;height:${graphHeight*state.zoom}px"><div class="graph-inner" style="width:740px;height:${graphHeight}px;transform:scale(${state.zoom})">
    <div class="graph-label" style="left:139px">论文与方法</div><div class="graph-label" style="left:370px">问题与协议</div><div class="graph-label" style="left:603px">数据与研究进展</div>
    <svg width="740" height="${graphHeight}" class="edges" aria-label="关系连接线"><defs><marker id="arrow-edge" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 1L7 4L0 7Z" fill="#b1bdd0" stroke="none"/></marker><marker id="arrow-active" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 1L7 4L0 7Z" fill="#3872ef" stroke="none"/></marker></defs>${curves}</svg>${nodeHtml}</div></div></div>
    <div class="graph-footer"><div class="legend"><span><i class="legend-line"></i>有向关系</span><span><i class="legend-line dotted"></i>同题对照</span></div><span>${shown.length} / ${total} 个节点 · ${visibleEdges.length} 条关系</span><div class="zoom"><button data-action="zoom-out" aria-label="缩小">−</button><button data-action="zoom-reset" title="重置缩放">${Math.round(state.zoom*100)}%</button><button data-action="zoom-in" aria-label="放大">+</button></div></div>`
}

function timeline(items, state, workspace) {
  const date = item => state.dateMode === 'publication' ? item.publication : item.date
  const ordered = items.filter(date).toSorted((a,b) => date(b).localeCompare(date(a)))
  const sessions = state.dateMode === 'publication' ? [] : workspace.sessions.filter(session => session.status === 'archived'
    && (state.project === 'all' || session.playback.deck.project === state.project)
    && (!state.year || session.date.startsWith(state.year)) && (!state.query || session.playback.deck.title.includes(state.query))
    && !state.kind && !state.topic && !state.status && !state.venue && !state.evidence)
  const orderedEntries = [
    ...ordered.map(item => ({ date: date(item), html: `<button data-action="select-item" data-value="${esc(item.id)}" class="event-card ${state.item === item.id?'event-selected':''}">${status(item)}<strong>${esc(item.title)}</strong></button>` })),
    ...sessions.map(session => ({ date: session.date, html: `<button data-action="open-session" data-value="${esc(session.id)}" class="event-card"><span class="pill blue"><i></i>组会</span><strong>${esc(session.playback.deck.title)}</strong></button>` })),
  ].sort((a,b) => b.date.localeCompare(a.date))
  const undated = items.filter(item => !date(item))
  return `<div class="timeline-head">${picker('dateMode', [['research','个人研究时间'],['publication','论文发表时间']],state.dateMode,'data-change="dateMode" aria-label="时间线类型"')}</div>
  <div class="timeline">${orderedEntries.map(entry => `<div class="timeline-entry"><time>${esc(entry.date)}</time><i></i>${entry.html}</div>`).join('') || '<p class="empty">还没有带日期的条目。</p>'}
  ${undated.length ? `<section class="undated"><h3>待补日期</h3>${undated.map(item => action(item.title,'select-item','file','quiet',item.id)).join('')}</section>` : ''}</div>`
}

export function detail(workspace, item) {
  if (!item) return `<aside class="detail card"><div class="panel-head"><h2>条目详情</h2></div><div class="empty">选择研究条目查看来源与关系。</div></aside>`
  const byId = new Map(workspace.items.map(row => [row.id,row]))
  const neighbors = workspace.relations.filter(edge => edge.from === item.id || edge.to === item.id)
  const link = safeUrl(item.source)
  return `<aside class="detail card"><div class="panel-head"><h2>条目详情</h2>${action('编辑','edit-item','edit','small quiet',item.id)}</div>
    <div class="detail-main"><span class="detail-symbol ${typeColors[item.kind]}">${icon('file',23)}</span><div class="detail-tag">${status(item)}<span>${esc(item.status)}</span></div><h3>${esc(item.title)}</h3><p>${esc(item.summary || '暂无笔记')}</p>
      <dl>${[['原文定位',item.locator],['证据性质',item.evidence],['数据域',item.domain],['分割',item.split],['指标分母',item.denominator],['发表场所',item.venue],['来源路径',link ? '' : item.source]].filter(([,value])=>value).map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
      ${link ? `<a class="source-link" href="${esc(link)}" target="_blank" rel="noopener">${icon('link',15)} 原文来源</a>` : ''}
      ${item.asset ? action('下载附件','download-asset','download','small',item.asset) : ''}
      <div class="detail-actions">${action('加入汇报','use-item','plus','quiet',item.id)}</div>
    </div><div class="detail-relations"><div class="panel-head"><h2>关联条目 <span>${neighbors.length}</span></h2>${action('添加关系','new-relation',null,'small quiet',item.id)}</div>
      ${neighbors.map(edge => { const other = byId.get(edge.from === item.id ? edge.to : edge.from); return other ? `<div class="relation"><button data-action="follow-item" data-value="${esc(other.id)}"><span>${icon('link',15)}</span><div><strong>${esc(other.title)}</strong><small>${edge.kind === 'comparison' ? '↔' : edge.from === item.id ? '→' : '←'} ${relations[edge.kind]} · ${esc(edge.basis || '待核实')}</small></div></button><p>${esc(edge.note)}${edge.source ? `<small> · ${esc(edge.source)}</small>` : ''}</p>${action('编辑关系','edit-relation',null,'small quiet',edge.id)}</div>` : '' }).join('') || '<p class="empty compact">暂无关联条目。</p>'}
    </div></aside>`
}

export function mapView(workspace, state) {
  const items = itemFilter(workspace,state,state.mapMode === 'timeline')
  const projectItems = workspace.items.filter(item => state.project === 'all' || item.project === state.project)
  const ids = new Set(projectItems.map(item => item.id))
  const edges = workspace.relations.filter(edge => ids.has(edge.from) && ids.has(edge.to))
  const projects = workspace.topics.filter(topic => state.project === 'all' || topic.project === state.project)
  const selected = items.find(item => item.id === state.item)
  return `<div class="page map-page">
    ${heading('研究地图','按研究问题查阅证据，沿时间回看每次研究决策。',action('对照论文','compare','layers','secondary'))}
    <div class="stats">${[[projectItems.filter(item=>item.kind==='paper').length,'论文','file'],[projects.length,'研究主题','layers'],[edges.length,'条目关系','link'],[workspace.sessions.filter(session=>session.status==='archived'&&(state.project==='all'||session.playback.deck.project===state.project)).length,'已归档组会','history']].map(([count,label,symbol]) => `<div class="stat"><span>${icon(symbol,20)}</span><div><strong>${count}</strong><small>${label}</small></div></div>`).join('')}</div>
    <section aria-label="研究主题" class="topics"><span class="topic-label">研究主题</span><button class="topic ${!state.topic?'active':''}" data-action="topic" data-value="">全部</button>${projects.map(topic => `<button class="topic ${state.topic===topic.id?'active':''}" data-action="topic" data-value="${esc(topic.id)}">${esc(topic.name)}</button>`).join('')}${action('','new-topic','plus','small icon-only')}</section>
    <div class="map-workspace"><section class="map-panel card"><div class="panel-head map-head"><div class="segmented"><button class="${state.mapMode==='graph'?'active':''}" data-action="map-mode" data-value="graph">${icon('nodes',16)} 主题关系</button><button class="${state.mapMode==='timeline'?'active':''}" data-action="map-mode" data-value="timeline">${icon('clock',16)} 研究时间线</button></div>${search(state)}</div>
    <div class="filters">${listFilters(workspace,state)}${action('插入地图','use-map',null,'small quiet')}</div>
    ${state.mapMode === 'timeline' ? timeline(items,state,workspace) : items.length ? graph(items,edges,state) : '<div class="empty map-empty">没有匹配的研究条目。</div>'}</section>${detail(workspace,selected)}</div></div>`
}

export function libraryView(workspace, state) {
  const found = itemFilter(workspace,state)
  return `<div class="page">${heading('资料库','查看论文、研究问题、实验与原文证据。',action('导入资料','import','download','secondary'))}
    <div class="library-grid"><section class="card"><div class="panel-head">${search(state)}<small>${found.length} 条资料</small></div><div class="filters">${listFilters(workspace,state)}</div>
      <div class="records">${found.map(item => `<button class="record-row ${state.item===item.id?'current':''}" data-action="select-item" data-value="${esc(item.id)}">${status(item)}<span><strong>${esc(item.title)}</strong><small>${esc(item.summary)}</small></span>${icon('chevron',16)}</button>`).join('') || '<div class="empty">没有符合筛选条件的资料。</div>'}</div>
    </section>${detail(workspace, found.find(item=>item.id===state.item))}</div></div>`
}

export function decksView(workspace, state) {
  const decks = workspace.drafts.filter(deck => state.project === 'all' || deck.project === state.project)
  return `<div class="page">${heading('组会汇报','从研究内容出发，编辑、排练并放映。',action('新建汇报','new-deck','plus','primary'))}
    <div class="deck-grid">${decks.map(deck => `<article class="card deck-card"><button class="deck-preview ${deck.theme}" data-action="open-deck" data-value="${esc(deck.id)}"><span>${icon('screen',29)}</span><strong>${esc(deck.title)}</strong></button><div><h3>${esc(deck.title)}</h3><p>${deck.slides.length} 页 · ${themes[deck.theme].name}</p>${action('编辑','open-deck','edit','secondary',deck.id)} ${action('复制','copy-deck',null,'quiet',deck.id)}</div></article>`).join('') || '<div class="card empty">新建一份汇报，或从历史档案复制。</div>'}</div></div>`
}

export function historyView(workspace,state) {
  const sessions = workspace.sessions.filter(session => (state.project === 'all' || session.playback.deck.project === state.project)
    && (!state.query || [session.date,session.playback.deck.title,session.conclusions,session.actions].join(' ').includes(state.query))).toSorted((a,b)=>b.date.localeCompare(a.date))
  return `<div class="page">${heading('汇报历史','查找当时使用的汇报版本、会议结论与行动项。',action('补录旧汇报','legacy-session','plus','secondary'))}
    <section class="card"><div class="panel-head">${search(state)}<small>${sessions.length} 场</small></div><div class="session-list">
    ${sessions.map(session=>`<article class="session-row"><time>${esc(session.date)}</time><div><strong>${esc(session.playback.deck.title)}</strong><small>${session.status==='archived'?'已归档':'待确认'} · ${session.attachment?'补录原件':`${session.playback.deck.slides.length} 页`}</small></div>${action(session.status==='pending'?'继续或归档':'查看','open-session','history','secondary',session.id)}</article>`).join('') || '<div class="empty">正式汇报结束后，场次会出现在这里。</div>'}</div></section></div>`
}

export function editorView(workspace, state, deck) {
  if (!deck) return decksView(workspace,state)
  const slide = deck.slides[Math.min(state.slide,deck.slides.length-1)]
  const element = slide.elements.find(el => state.elements.includes(el.id))
  const box = (label, name, value, type = 'text', extra = '') => field(label, `<input type="${type}" name="${name}" value="${esc(value??'')}" ${extra}>`)
  const area = (label,name,value,attrs='') => field(label,`<textarea name="${name}" ${attrs}>${esc(value??'')}</textarea>`)
  return `<div class="page edit-page"><div class="editor-heading"><div><a href="#decks">← 组会汇报</a><input aria-label="汇报标题" data-change="deck-title" value="${esc(deck.title)}"></div><div class="editor-actions">${action('导出','export-deck','download','secondary')}${action('排练','rehearse','screen','secondary')}${action('开始汇报','present','play','primary')}</div></div>
  <div class="editor-toolbar card">${action('撤销','undo',null,'quiet')}${action('重做','redo',null,'quiet')}<i></i>${Object.entries(elementNames).map(([key,label])=>action(label,'add-element',null,'small quiet',key)).join('')}</div>
  <div class="editor-grid">
    <aside class="card thumbnails"><div class="panel-head"><h2>幻灯片</h2>${action('添加','new-slide','plus','small quiet')}</div>${deck.slides.map((item,i)=>`<button draggable="true" data-slide-drag="${i}" class="thumbnail ${item.id===slide.id?'active':''}" data-action="pick-slide" data-value="${i}"><small>${i+1}</small><span>${esc(item.name)}</span></button>`).join('')}<div class="thumb-controls">${action('上移','move-slide',null,'small quiet','-1')}${action('下移','move-slide',null,'small quiet','1')}${action('复制','duplicate-slide',null,'small quiet')}${action('移除','remove-slide',null,'small quiet')}</div></aside>
    <section class="card canvas-card"><div class="canvas-head"><span>${state.slide+1} / ${deck.slides.length} 页</span><span>16∶9 画布</span></div><div id="canvas-viewport"><div id="canvas-fit">${slideMarkup(slide,workspace.assets,themes[deck.theme],true,state.elements)}</div></div><div class="canvas-controls">${action('左对齐','align',null,'small quiet','left')}${action('水平居中','align',null,'small quiet','center')}${action('顶端对齐','align',null,'small quiet','top')}${action('上移层级','layer',null,'small quiet','1')}${action('下移层级','layer',null,'small quiet','-1')}${action('组合','group',null,'small quiet')}${action('取消组合','ungroup',null,'small quiet')}${action('删除对象','remove-element',null,'small quiet')}</div>
    <label class="field notes"><span>演讲备注</span><textarea data-change="slide-notes" placeholder="本页讲述要点…">${esc(slide.notes)}</textarea></label></section>
    <aside class="card inspector"><div class="panel-head"><h2>${element ? elementNames[element.kind] : '页面设置'}</h2>${element ? action('取消选中','select-element',null,'small quiet') : ''}</div>
    ${element ? `<form class="inspector-form" data-form="element" data-id="${esc(element.id)}">
      ${['text','rect','record','map'].includes(element.kind)?area('文字','text',element.text):''}
      ${element.kind==='record'?area('摘录','subtitle',element.subtitle)+box('来源链接','source',element.source)+action('从资料刷新','refresh-card',null,'small secondary'):''}
      ${element.kind==='table'?area('表格（每行制表符分隔）','rows',element.rows?.map(row=>row.join('\t')).join('\n')):''}
      ${element.kind==='chart'?field('图表类型',picker('chart',[['line','折线'],['bar','柱状']],element.chart))+area('数据（标签和数值以逗号分隔）','values',element.values?.map(row=>`${row.label},${row.value}`).join('\n')):''}
      ${element.kind==='map'?field('聚焦顺序（每行一个节点 ID）',`<textarea name="focus">${esc((element.focus||[]).join('\n'))}</textarea><small>${esc((element.map?.nodes||[]).map(node=>`${node.id} · ${node.title}`).join(' / '))}</small>`):''}
      <div class="form-grid">${box('横坐标','x',element.x,'number')}${box('纵坐标','y',element.y,'number')}${box('宽度','w',element.w,'number','min="20"')}${box('高度','h',element.h,'number','min="12"')}${box('字号','size',element.size,'number','min="8" max="144"')}${box('文字颜色','color',element.color,'text','placeholder="#23324a"')}${box('背景色','fill',element.fill,'text','placeholder="#ffffff"')}${field('文字对齐',picker('align',[['left','左'],['center','中'],['right','右']],element.align))}</div>
      <div class="inline-check"><label><input name="bold" type="checkbox" ${element.bold?'checked':''}> 粗体</label><label><input name="italic" type="checkbox" ${element.italic?'checked':''}> 斜体</label></div>
      <h3>出现动画</h3><div class="form-grid">${box('顺序（0 表示始终显示）','step',element.step,'number','min="0"')}${field('动效',picker('effect',[['fade','淡入'],['slide','平移'],['scale','缩放'],['wipe','遮罩揭示'],['draw','描绘图表']],element.effect))}${field('触发',picker('trigger',[['click','点击'],['with','同时'],['after','上一项后']],element.trigger))}${box('时长 ms','duration',element.duration,'number','min="0"')}${box('延迟 ms','delay',element.delay,'number','min="0"')}</div>
      <button class="button primary">应用修改</button>
    </form>` : `<form class="inspector-form" data-form="slide">${box('页名','name',slide.name)}${field('换页动效',picker('transition',[['fade','淡入'],['morph','共享元素过渡'],['depth','景深推进'],['none','即时']],slide.transition))}${box('计划时长（秒）','seconds',slide.seconds,'number','min="0"')}${field('汇报主题',picker('theme',Object.entries(themes).map(([id,theme])=>[id,theme.name]),deck.theme))}${field('页面布局',picker('layout',[['','当前布局'],...layouts.map(name=>[name,name])],''))}${action('对照主题','preview-themes',null,'secondary')}<button class="button primary">应用修改</button></form>`}
    </aside></div></div>`
}

export function itemForm(workspace,item,editing) {
  const states = ['待读','在读','已记录','待验证','已验证']
  const evidence = ['','原文实测','原文仿真','理论','个人推论','自行复现','演示示例']
  const input = (label,name, attrs='') => field(label,`<input name="${name}" value="${esc(item[name])}" ${attrs}>`)
  return `<form data-form="item" data-id="${editing ? esc(item.id) : ''}">
    ${input('标题','title','required maxlength="160"')}
    <div class="form-grid">${field('项目',picker('project',workspace.projects.map(project=>[project.id,project.name]),item.project,'data-change="item-project"'))}${field('类型',picker('kind',typelist,item.kind))}${field('状态',picker('status',states.map(value=>[value,value]),item.status))}${field('证据性质',picker('evidence',evidence.map(value=>[value,value||'未填写']),item.evidence))}</div>
    ${field('研究笔记',`<textarea name="summary" rows="4">${esc(item.summary)}</textarea>`)}
    <fieldset><legend>关联主题</legend><div class="inline-check" id="item-topics">${topicOptions(workspace,item.project,item.topics)}</div></fieldset>
    <div class="form-grid">${input('阅读或事件日期','date','placeholder="YYYY-MM-DD / YYYY-MM"')}${input('发表日期','publication','placeholder="YYYY / YYYY-MM-DD"')}${input('发表场所','venue')}${input('DOI 或 arXiv ID','identifier')}${input('来源链接或文件路径','source')}${input('章节或表号','locator')}${input('数据域','domain')}${input('数据分割','split')}${input('指标分母','denominator')}${field('补充附件', '<input type="file" name="asset" accept=".pdf,.md,.png,.jpg,.jpeg,.webp">')}</div><div class="dialog-actions">${editing?action('删除条目','remove-item',null,'danger',item.id):''}<button class="button primary">保存条目</button></div></form>`
}

export function topicOptions(workspace, project, selected) {
  return workspace.topics.filter(topic=>topic.project===project).map(topic=>`<label><input type="checkbox" name="topics" value="${esc(topic.id)}" ${selected.includes(topic.id)?'checked':''}> ${esc(topic.name)}</label>`).join('') || '<small>此项目暂无主题</small>'
}
