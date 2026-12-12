import { archiveWorkspace, empty } from './state.js'
import { backupWorkspace, download, makeAsset, restoreWorkspace } from './archive.js'
import { demoWorkspace } from './demo.js'
import { readImport, reviewImport } from './import.js'
import { clone, connectionKey, element, forkDeck, freeze, graphCard, kinds, layouts, makeDeck, makeItem,
  makeSlide, normalizedIdentifier, publicPlayback, relations, themes, today, uid } from './model.js'
import { esc, mountPlayer, playerCss, standaloneHtml } from './player.js'
import { action, decksView, editorView, elementNames, field, historyView, icon,
  itemFilter, itemForm, libraryView, mapView, picker, shell, topicOptions } from './views.js'

const root = document.querySelector('#root')
const state = { page:'map', mapMode:'graph', dateMode:'research', project:'early', topic:'', kind:'', status:'',
  venue:'', evidence:'', year:'', query:'', item:'short', zoom:1, deck:null, slide:0, elements:[] }
let workspace
let persistence
let resizeObserver
let stopPlayer
let modal
let clipboard = []
let pendingImport
let pendingRestore
let placement
let toastTimeout
const undo = []
const redo = []

const currentProject = () => state.project === 'all' ? workspace.projects[0].id : state.project
const deck = () => workspace.drafts.find(draft => draft.id === state.deck)
const slide = () => deck()?.slides[state.slide]
const selected = () => slide()?.elements.filter(object => state.elements.includes(object.id)) || []
const byItem = id => workspace.items.find(item => item.id === id)
const currentAsset = id => Object.hasOwn(workspace.assets,id || '') ? workspace.assets[id] : undefined
const attr = (name, value = '', type = 'text', extra = '') => `<input type="${type}" name="${name}" value="${esc(value)}" ${extra}>`
const textarea = (name, value = '', rows = 3) => `<textarea name="${name}" rows="${rows}">${esc(value)}</textarea>`
const optionPairs = values => values.map(value=>[value,value])
const titleField = (name, label, value = '') => field(label,attr(name,value,'text','required maxlength="160"'))
const formatFile = (title, extension) => `${title || 'ResearchMap'}.${extension}`
const recordedDate = (value='') => !value || /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value)

const style = document.createElement('style')
style.textContent = playerCss
document.head.append(style)

function readRoute() {
  const [name, id] = location.hash.slice(1).split('/')
  const route = ['map','library','decks','history','edit'].includes(name) ? name : 'map'
  if (route !== state.page) {
    state.query = ''
    if (route !== 'map') state.topic = ''
  }
  state.page = route
  if (route === 'edit' && id && state.deck !== id) {
    state.deck = id
    state.slide = 0
    state.elements = []
    undo.length = redo.length = 0
  }
  render()
}

function ensureSelection() {
  if (state.page !== 'map' && state.page !== 'library') return
  const found = itemFilter(workspace,state,state.page === 'map' && state.mapMode === 'timeline')
  if (!found.some(item=>item.id===state.item)) state.item = found[0]?.id || null
}

function showSave(message, error = false) {
  const node = document.querySelector('#save-status')
  if (!node) return
  node.classList.toggle('error',error)
  node.innerHTML = `${icon(error?'file':'check',15)}<span>${esc(message)}</span>`
}

function render(full = true) {
  if (!workspace) return
  const search = document.activeElement?.id === 'query'
  const scroller = root.querySelector('.graph-scroll')
  const scroll = scroller ? [scroller.scrollLeft,scroller.scrollTop] : null
  ensureSelection()
  if (full || !root.querySelector('#content')) {
    root.innerHTML = `${shell(workspace,state,persistence.status)}<div id="dialog-holder"></div><div id="player-holder"></div><div id="toast" role="status" hidden></div>`
    modal = null
  }
  const content = root.querySelector('#content')
  if (state.page === 'map') content.innerHTML = mapView(workspace,state)
  if (state.page === 'library') content.innerHTML = libraryView(workspace,state)
  if (state.page === 'decks') content.innerHTML = decksView(workspace,state)
  if (state.page === 'history') content.innerHTML = historyView(workspace,state)
  if (state.page === 'edit') content.innerHTML = editorView(workspace,state,deck())
  const nextScroller = root.querySelector('.graph-scroll')
  if (scroll && nextScroller) nextScroller.scrollTo(...scroll)
  if (search) {
    const input = root.querySelector('#query')
    input?.focus()
    try { input?.setSelectionRange(input.value.length,input.value.length) } catch {}
  }
  resizeObserver?.disconnect()
  const viewport = root.querySelector('#canvas-viewport')
  const canvas = root.querySelector('#canvas-fit')
  if (viewport && canvas) {
    const resize = () => { canvas.style.setProperty('--scale', String(Math.min(viewport.clientWidth/960,viewport.clientHeight/540))) }
    resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(viewport)
    resize()
  }
}

function notify(message, error = false) {
  const toast = root.querySelector('#toast')
  if (!toast) return
  clearTimeout(toastTimeout)
  toast.textContent = message
  toast.hidden = false
  toast.classList.toggle('error', error)
  toastTimeout = setTimeout(()=>{ toast.hidden = true },5000)
}

function dialog(title, body, wide = false) {
  const node = root.querySelector('#dialog-holder')
  modal?.close()
  node.innerHTML = `<dialog class="${wide?'wide':''}" aria-label="${esc(title)}"><div class="dialog-head"><h2>${esc(title)}</h2><button type="button" class="icon-button" aria-label="关闭" data-action="close-dialog">${icon('close',20)}</button></div><div class="dialog-body">${body}</div></dialog>`
  modal = node.firstElementChild
  modal.showModal()
}

function closeDialog() { modal?.close(); modal = null }
function update(message, draw = true) {
  persistence.save(workspace)
  if (draw) render(false)
  if (message) notify(message)
}

function editDeck(change, message, draw = true) {
  const current = deck()
  if (!current) return
  undo.push({ deck:clone(current), slide:state.slide })
  if (undo.length > 60) undo.shift()
  redo.length = 0
  change(current)
  state.slide = Math.min(state.slide,current.slides.length-1)
  state.elements = state.elements.filter(id=>slide()?.elements.some(object=>object.id===id))
  update(message, draw)
}

function replayEdit(from,to) {
  if (!deck() || !from.length) return
  to.push({ deck:clone(deck()), slide:state.slide })
  const version = from.pop()
  workspace.drafts[workspace.drafts.findIndex(draft=>draft.id===state.deck)] = version.deck
  state.slide = version.slide
  state.elements = []
  update()
}

function openDeck(id) {
  if (state.deck === id && state.page === 'edit') return
  location.hash = `edit/${id}`
}

function createDialog() {
  dialog('新建汇报',`<form data-form="deck">${titleField('title','汇报标题')}
    ${field('项目',picker('project',workspace.projects.map(project=>[project.id,project.name]),currentProject()))}
    ${field('开始方式',picker('template',[['yes','使用六页科研汇报模板'],['no','从封面开始']],'yes'))}<div class="dialog-actions"><button class="button primary">创建汇报</button></div></form>`)
}

function openItem(id) {
  const item = byItem(id)
  dialog(item ? '编辑条目' : '新建研究条目',itemForm(workspace,item || makeItem(currentProject()),Boolean(item)),true)
}

function relationDialog(from, existing) {
  const edge = workspace.relations.find(item=>item.id===existing)
  const paired = byItem(edge?.from || from)
  if (!paired) return
  const options = workspace.items.filter(item=>item.id!==paired.id).map(item=>[item.id,item.title])
  if (!options.length) { notify('先添加另一条研究资料。',true); return }
  dialog(edge?'编辑关系':'添加关系',`<form data-form="relation" data-id="${esc(edge?.id||'')}" data-from="${esc(paired.id)}">
    ${field('起点',attr('fromTitle',paired.title,'text','disabled'))}
    ${field('终点',picker('to',options,edge?.to))}
    <div class="form-grid">${field('关系类型',picker('kind',Object.entries(relations),edge?.kind))}${field('核验状态',picker('basis',optionPairs(['待核实','原文明示','个人梳理']),edge?.basis))}</div>
    ${field('关系说明',textarea('note',edge?.note))}${field('原文或记录定位',attr('source',edge?.source))}
    <div class="dialog-actions">${edge?action('删除关系','remove-relation',null,'danger',edge.id):''}<button class="button primary">保存关系</button></div></form>`)
}

function compare() {
  const papers = itemFilter(workspace,state).filter(item=>item.kind==='paper')
  dialog('论文对照',papers.length ? `<div class="comparison"><table><thead><tr><th>论文</th><th>研究笔记</th><th>数据域 / 分割</th><th>证据与定位</th></tr></thead><tbody>${papers.map(item=>`<tr><th>${esc(item.title)}</th><td>${esc(item.summary)}</td><td>${esc([item.domain,item.split].filter(Boolean).join(' / '))}</td><td>${esc([item.evidence,item.locator,item.denominator].filter(Boolean).join(' · '))}</td></tr>`).join('')}</tbody></table></div>`:'<p class="empty">当前筛选下没有论文。</p>',true)
}

function importDialog() {
  dialog('预览资料导入', `<form data-form="import-preview">
    <p>可选一个或多个 Markdown 文件，或导入含 items、relations 的 JSON 清单。现有研究工程可分别选择 papers/Sources.md、research、notes 与 experiments 中所需的文件。</p>
    ${field('导入项目',picker('project',workspace.projects.map(project=>[project.id,project.name]),currentProject()))}
    ${field('资料文件','<input type="file" name="files" accept=".md,.json" multiple>')}
    ${field('研究工程文件夹','<input type="file" name="directory" webkitdirectory multiple>')}
    <div class="dialog-actions"><button class="button primary">生成预览</button></div></form>`)
}

function sessionDialog(id) {
  const session = workspace.sessions.find(session=>session.id===id)
  if (!session) return
  const asset = currentAsset(session.attachment)
  const candidates = workspace.items.filter(item=>item.project===session.playback.deck.project && ['experiment','decision','question'].includes(item.kind))
  const times = Object.entries(session.times || {}).map(([slideId,ms])=>`${session.playback.deck.slides.find(item=>item.id===slideId)?.name || '页面'} ${Math.round(ms/1000)} 秒`).join(' · ')
  dialog(session.playback.deck.title,`<form data-form="session" data-id="${esc(id)}">
    <div class="session-meta">${esc(session.date)} · ${session.status==='pending'?'待确认':'已归档'}${session.recorded ? ' · 补录于 '+esc(session.recorded) : ''}</div>
    <div class="dialog-actions left">${session.attachment ? action('下载原件','download-asset','download','secondary',session.attachment) : action(session.status==='pending'?'继续放映':'回放快照','replay-session','play','secondary',id)}
    ${!session.attachment ? action('复制为草稿','fork-session','plus','secondary',id)+action('导出放映版','export-session','download','secondary',id) : ''}
    ${asset?.mime === 'application/pdf' ? action('浏览 PDF','open-pdf',null,'secondary',asset.id) : ''}</div>
    ${times ? `<p class="session-meta">${esc(times)}</p>` : ''}
    ${field('会后结论',textarea('conclusions',session.conclusions,4))}
    ${field('行动项',textarea('actions',session.actions,3))}
    ${field('关联后续研究条目',picker('actionItem',[['','暂不关联'],...candidates.map(item=>[item.id,item.title])],session.actionItem||''))}
    <div class="dialog-actions"><button class="button primary">${session.status==='pending'?'确认归档':'保存纪要'}</button></div></form>`)
}

function showPlayer(playback, sessionId, resume = false) {
  closeDialog()
  const holder = root.querySelector('#player-holder')
  holder.classList.add('playing')
  const session = workspace.sessions.find(item=>item.id===sessionId)
  let lastWrite = 0
  stopPlayer?.()
  stopPlayer = mountPlayer(holder,playback,{ themes, ...(resume ? session?.last : {}),
    position: position => {
      if (session?.status !== 'pending') return
      session.last = position
      if (Date.now()-lastWrite > 1000) { lastWrite = Date.now(); persistence.save(workspace) }
    },
    finish: times => {
      stopPlayer?.()
      stopPlayer = null
      holder.classList.remove('playing')
      holder.innerHTML = ''
      if (session?.status === 'pending') {
        session.times ||= {}
        for (const [key,ms] of Object.entries(times)) session.times[key] = (session.times[key] || 0) + ms
        update(undefined,false)
        sessionDialog(session.id)
      } else if (!session) {
        const labels = playback.deck.slides.filter(item=>times[item.id]).map(item=>`${item.name} ${Math.round(times[item.id]/1000)} 秒`)
        notify(labels.length ? labels.join(' · ') : '排练结束')
      }
    },
  })
}

function exportDialog(playback) {
  dialog('导出单文件 HTML',`<form data-form="export"><p>组员版包含页面、动画和素材。自用版也包含演讲备注与来源链接。</p>${field('版本',picker('audience',[['team','组员放映版'],['self','自用演讲者版']],'team'))}<div class="dialog-actions"><button class="button primary">下载 HTML</button></div></form>`)
  modal.querySelector('form').playback = playback
}

function attachPicker(kind, callback) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = kind
  input.addEventListener('change', () => { if (input.files[0]) Promise.resolve(callback(input.files[0])).catch(fail) }, { once:true })
  input.click()
}

function assetDownload(id, open = false) {
  const asset = currentAsset(id)
  if (!asset) return
  const prefix = `data:${asset.mime};base64,`
  if (!asset.data.startsWith(prefix)) throw new Error('附件数据无效')
  const bytes = Uint8Array.from(atob(asset.data.slice(prefix.length)),char=>char.charCodeAt(0))
  const blob = new Blob([bytes],{type:asset.mime})
  if (open) {
    const url = URL.createObjectURL(blob)
    window.open(url,'_blank','noopener')
    setTimeout(()=>URL.revokeObjectURL(url),60000)
  } else download(blob,asset.name)
}

function addElement(object, target = deck(), index = state.slide) {
  if (!target) return
  if (deck()?.id === target.id && index === state.slide) {
    editDeck(() => { slide().elements.push(object); state.elements=[object.id] })
  } else {
    target.slides[index].elements.push(object)
    update()
    openDeck(target.id)
  }
}

function insertionDialog(object) {
  const drafts = workspace.drafts.filter(item=>item.project===currentProject() || state.project==='all')
  if (!drafts.length) { notify('请先创建一份汇报。',true); return }
  placement = object
  dialog('加入汇报',`<form data-form="place">${field('目标汇报',picker('draft',drafts.map(item=>[item.id,item.title]),drafts[0].id,'data-change="place-deck"'))}${field('目标页面',picker('target',drafts[0].slides.map((item,i)=>[String(i),`${i+1}. ${item.name}`]),'0'))}<div class="dialog-actions"><button class="button primary">插入</button></div></form>`)
}

function recordObject(item) {
  return element('record',{text:item.title,subtitle:item.locator ? `${item.summary}\n${item.locator}` : item.summary,
    source:item.source,item:item.id,x:75,y:155,w:460,h:200,size:26})
}

function mapObject(items) {
  const map = graphCard(items,workspace.relations)
  return element('map',{x:70,y:125,w:820,h:350,map,text:'研究地图',focus:[]})
}

function insertKind(kind) {
  if (!slide()) return
  if (kind==='image' || kind==='video') {
    attachPicker(kind==='image'?'image/png,image/jpeg,image/webp,image/gif,image/avif':'video/mp4,video/webm,video/ogg',async file=>{
      const asset=await makeAsset(file)
      workspace.assets[asset.id]=asset
      addElement(element(kind,{asset:asset.id,w:420,h:240}))
    })
  } else if (kind==='record') {
    const items = workspace.items.filter(item=>item.project===deck().project)
    if (!items.length) { notify('当前项目没有资料条目。',true); return }
    dialog('插入资料卡片',`<form data-form="place-item">${field('条目',picker('item',items.map(item=>[item.id,item.title]),items[0].id))}<div class="dialog-actions"><button class="button primary">插入</button></div></form>`)
  } else if (kind==='map') addElement(mapObject(workspace.items.filter(item=>item.project===deck().project)))
  else {
    const values = [{label:'A',value:2},{label:'B',value:4},{label:'C',value:6}]
    const options = kind==='chart' ? {w:560,h:300,chart:'line',values} : kind==='table' ? {w:540,h:180,size:20,rows:[['项目','结果'],['示例','待填写']]} : {}
    addElement(element(kind,options))
  }
}

async function handleAction(id,value) {
  if (id==='close-dialog') closeDialog()
  if (id==='new-item' || id==='edit-item') openItem(value)
  if (id==='new-relation' || id==='edit-relation') relationDialog(value,id==='edit-relation'?value:undefined)
  if (id==='compare') compare()
  if (id==='select-item') { state.item=value; if (state.topic && !byItem(value)?.topics.includes(state.topic)) state.topic=''; render(false) }
  if (id==='follow-item') {
    const related=byItem(value)
    if(related) {
      state.item=related.id
      if(state.project!=='all') state.project=related.project
      for(const filter of ['topic','kind','status','venue','evidence','year','query']) state[filter]=''
      if(state.dateMode==='publication'&&related.kind!=='paper') state.dateMode='research'
      render()
    }
  }
  if (id==='topic') { state.topic=value; render(false) }
  if (id==='map-mode') { state.mapMode=value; if(value==='graph') state.dateMode='research'; render(false) }
  if (id.startsWith('zoom-')) { state.zoom = id==='zoom-reset' ? 1 : Math.min(1.7,Math.max(.65,state.zoom+(id==='zoom-in'?.15:-.15))); render(false) }
  if (id==='new-project') dialog('新建研究项目',`<form data-form="project">${titleField('name','项目名称')}${field('简介',textarea('description'))}<div class="dialog-actions"><button class="button primary">创建</button></div></form>`)
  if (id==='new-topic') dialog('添加研究主题',`<form data-form="topic">${titleField('name','主题名称')}${field('项目',picker('project',workspace.projects.map(project=>[project.id,project.name]),currentProject()))}<div class="dialog-actions"><button class="button primary">添加</button></div></form>`)
  if (id==='storage') dialog('导入与备份',`<div class="settings-actions">${action('导入研究资料','import','file','secondary')}${action('导出完整备份','backup','download','secondary')}${action('恢复 ZIP 备份','restore','history','secondary')}${action('下载当前草稿 JSON','draft-json','download','secondary')}</div><p>备份包含项目、资料、附件、草稿及组会快照。恢复前会校验清单与附件散列。</p>`)
  if (id==='backup') download(backupWorkspace(workspace),`ResearchMap-${today()}.zip`)
  if (id==='draft-json') {
    const current = deck() || workspace.drafts[0]
    if (!current) throw new Error('当前没有汇报草稿')
    download(new Blob([JSON.stringify(freeze(current,workspace.assets),null,2)],{type:'application/json'}),formatFile(current.title,'json'))
  }
  if (id==='import') importDialog()
  if (id==='import-apply' && pendingImport) {
    workspace.items.push(...pendingImport.items); workspace.relations.push(...pendingImport.edges)
    Object.assign(workspace.assets,pendingImport.assets)
    const count=pendingImport.items.length
    pendingImport=null; closeDialog(); update(`已导入 ${count} 个条目`)
  }
  if (id==='restore') attachPicker('.zip',async file=>{
    const restored=await restoreWorkspace(file)
    pendingRestore=restored
    dialog('确认恢复工作区',`<p>备份中有 ${restored.projects.length} 个项目、${restored.items.length} 条资料和 ${restored.sessions.length} 场组会。恢复会整体替换当前工作区。</p><div class="dialog-actions">${action('先导出当前备份','backup','download','secondary')}${action('替换工作区','restore-apply',null,'primary')}</div>`)
  })
  if (id==='restore-apply' && pendingRestore) {
    await persistence.replace(pendingRestore)
    workspace=pendingRestore; pendingRestore=null; closeDialog()
    state.project=workspace.projects[0].id; state.item=null; state.topic=''; state.query=''; state.deck=null
    location.hash='map'; state.page='map'; render(); notify('备份已恢复')
  }
  if (id==='remove-item') dialog('确认删除条目',`<p>同时移除与此条目相连的关系。已归档的放映内容可继续回放。</p><div class="dialog-actions">${action('删除','remove-item-confirm',null,'danger',value)}</div>`)
  if (id==='remove-item-confirm') {
    workspace.items=workspace.items.filter(item=>item.id!==value)
    workspace.relations=workspace.relations.filter(edge=>edge.from!==value&&edge.to!==value)
    for (const session of workspace.sessions) if (session.actionItem===value) delete session.actionItem
    closeDialog(); update('条目已删除')
  }
  if (id==='remove-relation') {
    workspace.relations=workspace.relations.filter(edge=>edge.id!==value); closeDialog(); update('关系已删除')
  }
  if (id==='download-asset') assetDownload(value)
  if (id==='open-pdf') assetDownload(value,true)
  if (id==='use-item' && byItem(value)) insertionDialog(recordObject(byItem(value)))
  if (id==='use-map') insertionDialog(mapObject(itemFilter(workspace,state,state.mapMode==='timeline')))
  if (id==='new-deck') createDialog()
  if (id==='open-deck') openDeck(value)
  if (id==='copy-deck' || id==='fork-session') {
    const source=id==='copy-deck'?workspace.drafts.find(draft=>draft.id===value):workspace.sessions.find(session=>session.id===value)?.playback.deck
    if (source) {
      const copy=forkDeck(source)
      if (id==='fork-session') Object.assign(workspace.assets,workspace.sessions.find(session=>session.id===value).playback.assets)
      workspace.drafts.push(copy);closeDialog(); update();openDeck(copy.id)
    }
  }
  if (id==='open-session') sessionDialog(value)
  if (id==='replay-session') {
    const session=workspace.sessions.find(item=>item.id===value)
    if(session) showPlayer(session.playback,value,session.status==='pending')
  }
  if (id==='export-session') {
    const session=workspace.sessions.find(item=>item.id===value)
    if(session) exportDialog(session.playback)
  }
  if (id==='legacy-session') dialog('补录旧汇报',`<form data-form="legacy">${titleField('title','汇报主题')}${field('汇报日期',attr('date',today(),'date','required'))}${field('项目',picker('project',workspace.projects.map(project=>[project.id,project.name]),currentProject()))}${field('原始附件','<input type="file" name="asset" accept=".pdf,.pptx" required>')}${field('会后纪要',textarea('conclusions'))}<div class="dialog-actions"><button class="button primary">补录</button></div></form>`)
  if (!deck() || state.page!=='edit') return
  if (id==='undo') replayEdit(undo,redo)
  if (id==='redo') replayEdit(redo,undo)
  if (id==='add-element') insertKind(value)
  if (id==='pick-slide') { state.slide=Number(value);state.elements=[];render(false) }
  if (id==='select-element') { state.elements=value?[value]:[];render(false) }
  if (id==='new-slide') dialog('添加幻灯片',`<form data-form="new-slide">${field('布局',picker('layout',optionPairs(layouts),'空白'))}${field('页名',attr('name'))}<div class="dialog-actions"><button class="button primary">添加</button></div></form>`)
  if (id==='duplicate-slide') editDeck(current=>{ const copy=clone(slide()); copy.id=uid(); copy.name+=' · 副本';current.slides.splice(++state.slide,0,copy);state.elements=[] })
  if (id==='remove-slide' && deck().slides.length>1) editDeck(current=>{ current.slides.splice(state.slide,1);state.elements=[] })
  if (id==='move-slide') moveSlide(state.slide,state.slide+Number(value))
  if (id==='remove-element' && selected().length) editDeck(()=>{ slide().elements=slide().elements.filter(el=>!state.elements.includes(el.id));state.elements=[] })
  if (id==='group' && selected().length>1) editDeck(()=>{ const key=uid();for(const object of selected()) object.group=key })
  if (id==='ungroup') editDeck(()=>{ for(const object of selected()) delete object.group })
  if (id==='align' && selected().length) editDeck(()=>{
    const objects=selected()
    const x=Math.min(...objects.map(el=>el.x)), y=Math.min(...objects.map(el=>el.y))
    for(const object of objects) {
      if(value==='left') object.x=objects.length>1?x:0
      if(value==='center') object.x=Math.round((960-object.w)/2)
      if(value==='top') object.y=objects.length>1?y:0
    }
  })
  if (id==='layer' && selected().length) editDeck(()=>{
    const objects=slide().elements
    const index=objects.findIndex(object=>object.id===state.elements[0])
    const dest=index+Number(value)
    if(dest>=0 && dest<objects.length) [objects[index],objects[dest]]=[objects[dest],objects[index]]
  })
  if (id==='refresh-card') {
    const object=selected()[0], record=byItem(object?.item)
    if (!record) throw new Error('原条目已移除，该卡片可继续编辑')
    editDeck(()=>{ const replacement=recordObject(record);Object.assign(object,{text:replacement.text,subtitle:replacement.subtitle,source:replacement.source}) })
  }
  if (id==='preview-themes') dialog('对照主题',`<div class="theme-grid">${Object.entries(themes).map(([key,theme])=>`<button class="theme-preview ${key}" data-action="apply-theme" data-value="${key}"><strong>${esc(theme.name)}</strong><span>${esc(deck().title)}</span><small>0.5 s ｜ 1 s ｜ 2 s</small></button>`).join('')}</div>`,true)
  if (id==='apply-theme') { closeDialog();editDeck(current=>{ current.theme=value }) }
  if (id==='export-deck') exportDialog(freeze(deck(),workspace.assets))
  if (id==='rehearse') showPlayer(freeze(deck(),workspace.assets))
  if (id==='present') {
    const playback=freeze(deck(),workspace.assets)
    const session={id:uid(),date:today(),status:'pending',playback,conclusions:'',actions:''}
    workspace.sessions.push(session)
    await persistence.save(workspace)
    showPlayer(playback,session.id)
  }
}

function moveSlide(from,to) {
  if (from===to || from<0 || to<0 || to>=deck().slides.length) return
  editDeck(current=>{ const [item]=current.slides.splice(from,1);current.slides.splice(to,0,item);state.slide=to;state.elements=[] })
}

async function handleForm(form) {
  const id=form.dataset.id
  const kind=form.dataset.form
  const values=new FormData(form)
  const get=key=>String(values.get(key)||'').trim()
  const number=(key, fallback=0)=>Number.isFinite(Number(get(key)))?Number(get(key)):fallback
  if (kind==='project') {
    const project={id:uid(),name:get('name'),description:get('description')}
    if(!project.name) return
    workspace.projects.push(project);state.project=project.id;state.topic='';closeDialog();render();update('项目已创建');return
  }
  if (kind==='topic') {
    const name=get('name'), project=get('project')
    if(!name || workspace.topics.some(item=>item.project===project&&item.name===name)) throw new Error('主题名称为空或已存在')
    workspace.topics.push({id:uid(),project,name,color:'blue'});closeDialog();update('主题已添加');return
  }
  if (kind==='item') {
    const existing=byItem(id)
    const item=existing?clone(existing):makeItem(get('project'))
    for(const key of ['project','title','kind','status','evidence','summary','date','publication','venue','identifier','source','locator','domain','split','denominator']) item[key]=get(key)
    if (!item.title || !recordedDate(item.date) || !recordedDate(item.publication)) throw new Error('请输入标题，日期采用 YYYY、YYYY-MM 或 YYYY-MM-DD')
    if (item.identifier && workspace.items.some(other=>other.id!==item.id&&other.project===item.project&&normalizedIdentifier(other.identifier)===normalizedIdentifier(item.identifier))) throw new Error('当前项目中已存在这个文献标识')
    item.topics=values.getAll('topics').map(String)
    const file=values.get('asset')
    if(file?.size) { const asset=await makeAsset(file);workspace.assets[asset.id]=asset;item.asset=asset.id }
    if(existing) workspace.items[workspace.items.indexOf(existing)]=item
    else workspace.items.push(item)
    state.item=item.id;closeDialog();update('条目已保存');return
  }
  if (kind==='relation') {
    const relation={id:id||uid(),from:form.dataset.from,to:get('to'),kind:get('kind'),note:get('note'),source:get('source'),basis:get('basis')}
    if (workspace.relations.some(item=>item.id!==id&&connectionKey(item)===connectionKey(relation))) throw new Error('已存在相同关系')
    if(id) workspace.relations[workspace.relations.findIndex(item=>item.id===id)]=relation
    else workspace.relations.push(relation)
    closeDialog();update('关系已保存');return
  }
  if (kind==='import-preview') {
    const individual=values.getAll('files').filter(file=>file.size)
    const directory=Array.from(form.elements.directory.files).filter(file=>file.size && /(?:^|\/)(?:research|notes|experiments)\/.*\.md$|(?:^|\/)papers\/Sources\.md$/i.test(file.webkitRelativePath))
    if(!individual.length&&!directory.length) throw new Error('请选择 Markdown、JSON 或包含研究资料的工程文件夹')
    const source=await readImport([...individual,...directory])
    pendingImport=reviewImport(workspace,get('project'),source)
    const result=pendingImport
    dialog('核对导入内容',`<p>将新增 ${result.items.length} 个条目、${result.edges.length} 条关系。${result.conflicts.length} 个匹配条目保留当前版本。</p>
      <ul class="preview-list">${result.items.map(item=>`<li>${esc(kinds[item.kind])} · ${esc(item.title)}</li>`).join('')}${result.conflicts.map(item=>`<li>${item.changed?'内容差异':'已存在'} · ${esc(item.title)} → ${esc(item.existing)}</li>`).join('')}</ul>
      <div class="dialog-actions">${action('返回','import',null,'secondary')}${action('确认导入','import-apply',null,'primary')}</div>`,true);return
  }
  if (kind==='deck') {
    const draft=makeDeck(get('project'),get('title'),get('template')==='yes')
    workspace.drafts.push(draft);closeDialog();update();openDeck(draft.id);return
  }
  if (kind==='place') {
    const draft=workspace.drafts.find(item=>item.id===get('draft'))
    const object=placement;placement=null;closeDialog()
    if(draft?.slides[number('target')] && object) addElement(object,draft,number('target'))
    return
  }
  if (kind==='place-item') { const item=byItem(get('item'));closeDialog();if(item) addElement(recordObject(item));return }
  if (kind==='new-slide') {
    closeDialog();editDeck(current=>{current.slides.splice(++state.slide,0,makeSlide(get('layout'),get('name')||get('layout')));state.elements=[]});return
  }
  if (kind==='slide') {
    editDeck(current=>{
      const item=slide()
      item.name=get('name')||item.name;item.seconds=Math.max(0,number('seconds'));item.transition=get('transition');current.theme=get('theme')
      if(get('layout')) {
        const template=makeSlide(get('layout'))
        const missing=[]
        for(const sample of template.elements) {
          const match=item.elements.find(object=>sample.role && object.role===sample.role || !sample.role && object.kind===sample.kind)
          if(match) Object.assign(match,{x:sample.x,y:sample.y,w:sample.w,h:sample.h})
          else missing.push(sample)
        }
        item.elements.push(...missing)
      }
    },'页面设置已应用');return
  }
  if (kind==='element') {
    const object=slide()?.elements.find(item=>item.id===id)
    if(!object) return
    const patch={}
    for(const key of ['text','subtitle','source','chart','color','fill','align','effect','trigger']) if(values.has(key)) patch[key]=get(key)
    for(const key of ['x','y','w','h','size','step','duration','delay']) patch[key]=number(key,object[key])
    patch.bold=values.has('bold');patch.italic=values.has('italic')
    if(values.has('rows')) patch.rows=get('rows').split(/\r?\n/).map(row=>row.split('\t'))
    if(values.has('values')) {
      const lines=get('values').split(/\r?\n/).filter(Boolean)
      patch.values=lines.map(line=>{
        const split=line.lastIndexOf(',')
        const label=line.slice(0,split).trim(), value=Number(line.slice(split+1))
        if(split<1||!label||!line.slice(split+1).trim()||!Number.isFinite(value)) throw new Error('每行数据需要一个标签和一个数值')
        return {label,value}
      })
    }
    if(values.has('focus')) {
      const keys=new Set(object.map?.nodes.map(item=>item.id))
      patch.focus=Array.from(new Set(get('focus').split(/\s+/).filter(Boolean)))
      if(patch.focus.some(key=>!keys.has(key))) throw new Error('聚焦路径中有未知的节点 ID')
    }
    editDeck(()=>Object.assign(object,patch),'对象已更新');return
  }
  if (kind==='session') {
    const session=workspace.sessions.find(item=>item.id===id)
    if(!session) return
    session.conclusions=get('conclusions');session.actions=get('actions');session.actionItem=get('actionItem')||undefined
    session.status='archived';closeDialog();update('场次已归档');return
  }
  if (kind==='legacy') {
    const asset=await makeAsset(values.get('asset'))
    workspace.assets[asset.id]=asset
    const playback=freeze(makeDeck(get('project'),get('title')),workspace.assets)
    workspace.sessions.push({id:uid(),date:get('date'),recorded:today(),status:'archived',playback,attachment:asset.id,conclusions:get('conclusions'),actions:''})
    closeDialog();update('旧汇报已补录');return
  }
  if (kind==='export') {
    const source=get('audience')==='self'?form.playback:publicPlayback(form.playback)
    const html=standaloneHtml(source,themes)
    download(new Blob([html],{type:'text/html;charset=utf-8'}),formatFile(source.deck.title,'html'))
    closeDialog()
  }
}

function fail(error) {
  const message=error instanceof Error?error.message:String(error||'操作失败')
  if (modal?.open) {
    const body=modal.querySelector('.dialog-body')
    body.querySelector('.form-error')?.remove()
    const paragraph=document.createElement('p');paragraph.className='form-error';paragraph.setAttribute('role','alert');paragraph.textContent=message;body.prepend(paragraph)
  } else notify(message,true)
}

root.addEventListener('click',event=>{
  const button=event.target.closest('[data-action]')
  if(button) Promise.resolve(handleAction(button.dataset.action,button.dataset.value||'')).catch(fail)
})
root.addEventListener('submit',event=>{
  if(!event.target.matches('form[data-form]')) return
  event.preventDefault()
  const button=event.submitter
  if(button) button.disabled=true
  Promise.resolve(handleForm(event.target)).catch(fail).finally(()=>{ if(button) button.disabled=false })
})
root.addEventListener('input',event=>{
  if(event.target.dataset.input==='query') {state.query=event.target.value;render(false)}
})
root.addEventListener('change',event=>{
  const { value,dataset }=event.target
  if(dataset.change==='project') {
    state.project=value;state.topic='';state.kind='';state.status='';state.venue='';state.evidence='';state.year='';state.item=null;render()
  }
  if(['kind','status','venue','evidence','year','dateMode'].includes(dataset.change)) {state[dataset.change]=value;render(false)}
  if(dataset.change==='item-project') event.target.form.querySelector('#item-topics').innerHTML=topicOptions(workspace,value,[])
  if(dataset.change==='place-deck') {
    const target=workspace.drafts.find(item=>item.id===value)
    event.target.form.elements.target.innerHTML=target.slides.map((item,index)=>`<option value="${index}">${index+1}. ${esc(item.name)}</option>`).join('')
  }
  if(dataset.change==='deck-title' && value.trim() && deck()?.title!==value.trim()) editDeck(current=>{current.title=value.trim()},undefined,false)
  if(dataset.change==='slide-notes' && slide() && slide().notes!==value) editDeck(()=>{slide().notes=value},undefined,false)
})

root.addEventListener('dragstart',event=>{
  const thumb=event.target.closest('[data-slide-drag]')
  if(thumb) event.dataTransfer.setData('text/researchmap-slide',thumb.dataset.slideDrag)
})
root.addEventListener('dragover',event=>{
  if(event.target.closest('[data-slide-drag]')&&event.dataTransfer.types.includes('text/researchmap-slide')) event.preventDefault()
})
root.addEventListener('drop',event=>{
  const thumb=event.target.closest('[data-slide-drag]')
  const data=event.dataTransfer.getData('text/researchmap-slide')
  if(thumb&&data!=='') {event.preventDefault();moveSlide(Number(data),Number(thumb.dataset.slideDrag))}
})

root.addEventListener('pointerdown',event=>{
  const graph=event.target.closest('.graph-scroll')
  if(graph && event.button===0 && !event.target.closest('button')) {
    const origin={x:event.clientX,y:event.clientY,left:graph.scrollLeft,top:graph.scrollTop}
    graph.setPointerCapture(event.pointerId)
    graph.classList.add('panning')
    const move=motion=>{ graph.scrollTo(origin.left+origin.x-motion.clientX,origin.top+origin.y-motion.clientY) }
    const finish=()=>{
      graph.removeEventListener('pointermove',move)
      graph.removeEventListener('pointerup',finish)
      graph.removeEventListener('pointercancel',finish)
      graph.classList.remove('panning')
    }
    graph.addEventListener('pointermove',move)
    graph.addEventListener('pointerup',finish)
    graph.addEventListener('pointercancel',finish)
    return
  }
  if (event.button!==0 || state.page!=='edit' || stopPlayer || modal?.open) return
  const canvas=event.target.closest('#canvas-fit')
  const node=event.target.closest('[data-obj]')
  if(!canvas) return
  if(!node) {state.elements=[];render(false);return}
  const object=slide().elements.find(item=>item.id===node.dataset.obj)
  if(!object) return
  const resizing=event.target.classList.contains('resize-handle')
  const members=object.group?slide().elements.filter(item=>item.group===object.group).map(item=>item.id):[object.id]
  if(event.shiftKey) {
    state.elements=state.elements.includes(object.id)?state.elements.filter(id=>!members.includes(id)):[...new Set([...state.elements,...members])]
    render(false);return
  }
  if(!state.elements.includes(object.id)) state.elements=members
  const arranged=selected()
  const scale=canvas.getBoundingClientRect().width/960||1
  const initalX=event.clientX,initalY=event.clientY
  const snapshots=arranged.map(item=>({id:item.id, x:item.x,y:item.y,w:item.w,h:item.h,
    node:Array.from(canvas.querySelectorAll('[data-obj]')).find(el=>el.dataset.obj===item.id)}))
  let dx=0,dy=0
  function move(moveEvent) {
    dx=(moveEvent.clientX-initalX)/scale;dy=(moveEvent.clientY-initalY)/scale
    for(const item of snapshots) if(item.node) {
      if(resizing && item.id===object.id) { item.node.style.width=`${Math.max(20,item.w+dx)}px`;item.node.style.height=`${Math.max(12,item.h+dy)}px` }
      else if(!resizing) item.node.style.transform=`translate(${dx}px,${dy}px)`
    }
  }
  function finish(upEvent) {
    document.removeEventListener('pointermove',move)
    document.removeEventListener('pointerup',finish)
    document.removeEventListener('pointercancel',finish)
    if(upEvent.type==='pointercancel'||Math.abs(dx)+Math.abs(dy)<3) { render(false);return }
    const snap=value=>Math.round(value/4)*4
    editDeck(()=>{
      for(const item of arranged) {
        if(resizing && item.id===object.id) {item.w=Math.max(20,snap(item.w+dx));item.h=Math.max(12,snap(item.h+dy))}
        else if(!resizing) {item.x=Math.max(-item.w+12,Math.min(948,snap(item.x+dx)));item.y=Math.max(-item.h+12,Math.min(528,snap(item.y+dy)))}
      }
    })
  }
  document.addEventListener('pointermove',move)
  document.addEventListener('pointerup',finish)
  document.addEventListener('pointercancel',finish)
})

root.addEventListener('dblclick',event=>{
  const object=event.target.closest('#canvas-fit [data-obj]')
  if(!object) return
  state.elements=[object.dataset.obj];render(false)
  root.querySelector('.inspector-form textarea[name=text]')?.focus()
})

document.addEventListener('keydown',event=>{
  if(stopPlayer||modal?.open||event.target.closest?.('input,textarea,select,[contenteditable]')) return
  if(event.key==='/') { const query=root.querySelector('#query');if(query){event.preventDefault();query.focus()} }
  if (state.page!=='edit'||!deck()) return
  if(event.key==='Delete'&&selected().length) {event.preventDefault();handleAction('remove-element','')}
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z') {event.preventDefault();event.shiftKey?replayEdit(redo,undo):replayEdit(undo,redo)}
})
document.addEventListener('copy',event=>{
  if(state.page!=='edit'||!selected().length||event.target.closest?.('input,textarea,select,[contenteditable]')) return
  clipboard=clone(selected())
  event.clipboardData?.setData('application/x-researchmap',JSON.stringify(clipboard))
  event.clipboardData?.setData('text/plain',clipboard.map(item=>item.text).filter(Boolean).join('\n'))
  event.preventDefault()
})
document.addEventListener('paste',event=>{
  if(state.page!=='edit'||stopPlayer||modal?.open||event.target.closest?.('input,textarea,select,[contenteditable]')) return
  const file=Array.from(event.clipboardData?.files||[]).find(file=>file.type.startsWith('image/'))
  if(file) {
    event.preventDefault()
    makeAsset(file).then(asset=>{workspace.assets[asset.id]=asset;addElement(element('image',{asset:asset.id,w:420,h:240}))}).catch(fail)
    return
  }
  const carried=event.clipboardData?.getData('application/x-researchmap')
  if(carried && carried===JSON.stringify(clipboard) && clipboard.length) {
    event.preventDefault()
    editDeck(()=>{
      const group=uid()
      const copies=clone(clipboard).map(item=>({...item,id:uid(),x:item.x+12,y:item.y+12,group:item.group?group:undefined}))
      slide().elements.push(...copies);state.elements=copies.map(item=>item.id)
    })
    return
  }
  const text=event.clipboardData?.getData('text/plain')
  if(text){event.preventDefault();addElement(element('text',{text}))}
})

window.addEventListener('hashchange',()=>{
  if (stopPlayer) {
    stopPlayer();stopPlayer=null
  }
  readRoute()
})

root.innerHTML='<div class="initial">正在打开 ResearchMap…</div>'
try {
  persistence=await archiveWorkspace(showSave)
  workspace=persistence.workspace || demoWorkspace()
  if(!persistence.workspace) persistence.save(workspace)
  state.project=workspace.projects[0].id
  readRoute()
} catch(error) {
  persistence=empty(showSave)
  workspace=demoWorkspace()
  readRoute()
  notify('浏览器存储暂不可用。请在关闭网页前导出备份。',true)
}
