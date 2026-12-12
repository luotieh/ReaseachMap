export function esc(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
}

export function safeUrl(value = '') {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
}

export function schedule(slide) {
  let stage = 0
  let start = 0
  let end = 0
  const cues = {}
  const elements = slide.elements.filter(object => object.step > 0).sort((a, b) => a.step - b.step)
  for (const object of elements) {
    if (!stage || object.trigger === 'click') {
      stage++
      start = 0
      end = 0
    } else if (object.trigger === 'after') {
      start = end
    }
    const delay = start + Math.max(0, object.delay)
    end = Math.max(end, delay + Math.max(0, object.duration))
    cues[object.id] = { stage, delay }
  }
  const focusStages = Math.max(0, ...slide.elements.map(object => Array.isArray(object.focus) ? object.focus.length : 0))
  return { cues, count: stage + focusStages, focusStart: stage }
}

export function slideMarkup(slide, assets, theme, editing = false, selected = []) {
  const { cues, focusStart } = schedule(slide)
  const color = value => /^#[0-9a-f]{3,8}$/i.test(value || '') ? value : ''
  const number = (value, fallback) => Number.isFinite(value) ? value : fallback
  const palette = theme || { background: '#fff', color: '#192338', accent: '#235ef5' }
  const surface = `--slide-bg:${palette.background};--slide-ink:${palette.color};--slide-accent:${palette.accent}`
  return `<div class="slide" style="${surface}">${slide.elements.map(object => {
    const cue = cues[object.id] || { stage: 0, delay: 0 }
    const style = [
      `left:${number(object.x,0)}px`, `top:${number(object.y,0)}px`,
      `width:${number(object.w,100)}px`, `height:${number(object.h,100)}px`,
      `font-size:${number(object.size,24)}px`, `color:${color(object.color)||'var(--slide-ink)'}`,
      `background:${color(object.fill)||'transparent'}`,
      `text-align:${['center','right'].includes(object.align)?object.align:'left'}`,
      `font-weight:${object.bold?700:400}`, `font-style:${object.italic?'italic':'normal'}`,
      `--cue-delay:${cue.delay}ms`, `--cue-duration:${Math.max(0,number(object.duration,320))}ms`,
    ].join(';')
    let content = esc(object.text)
    if (object.kind === 'rect') content = `<div class="shape-rect">${content}</div>`
    if (object.kind === 'arrow') content = '<span class="shape-arrow">⟶</span>'
    if (object.kind === 'table') content = `<table>${(object.rows || []).map((row,index) => `<tr>${row.map(cell => index === 0 ? `<th>${esc(cell)}</th>` : `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</table>`
    if (object.kind === 'record') {
      const source = safeUrl(object.source)
      content = `<div class="slide-record"><strong>${content}</strong><small>${esc(object.subtitle)}</small>${source && !editing ? `<a href="${esc(source)}" target="_blank" rel="noopener">查看来源</a>` : ''}</div>`
    }
    if (object.kind === 'image' || object.kind === 'video') {
      const asset = Object.hasOwn(assets, object.asset || '') ? assets[object.asset] : undefined
      const allowed = object.kind === 'image' ? /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/=]+$/ : /^data:video\/(?:mp4|webm|ogg);base64,[A-Za-z0-9+/=]+$/
      if (asset && allowed.test(asset.data)) content = object.kind === 'image'
        ? `<img draggable="false" src="${esc(asset.data)}" alt="${esc(asset.name)}">`
        : `<video ${editing ? 'muted' : 'controls'} preload="metadata" src="${esc(asset.data)}"></video>`
      else content = `<div class="media-placeholder">${content || (object.kind === 'image' ? '添加图片' : '添加视频')}</div>`
    }
    if (object.kind === 'chart') {
      const rows = object.values || []
      const values = rows.map(row => Number(row.value)).filter(Number.isFinite)
      const low = Math.min(0, ...values)
      const high = Math.max(0, ...values)
      const span = high - low || 1
      const baseline = 254 - (0 - low) / span * 220
      const points = rows.map((row, index) => ({ x: 62 + (index + .5) * (500 / rows.length),
        y: 254 - (Number(row.value) - low) / span * 220, ...row }))
      const guides = [0, .25, .5, .75, 1].map(ratio => {
        const y = 254 - 220 * ratio
        const label = Number((low + span * ratio).toPrecision(3))
        return `<path d="M62 ${y}H568" stroke="#e4e9f3"/><text x="52" y="${y+5}" text-anchor="end">${label}</text>`
      }).join('')
      const marks = object.chart === 'bar'
        ? points.map(point => `<rect x="${point.x - Math.min(25,160/rows.length)}" y="${Math.min(point.y,baseline)}" width="${Math.min(50,320/rows.length)}" height="${Math.abs(point.y-baseline)}" rx="4" fill="currentColor"/>`).join('')
        : `<polyline pathLength="1" points="${points.map(point => `${point.x},${point.y}`).join(' ')}" stroke="currentColor" stroke-width="4" fill="none"/>${points.map(point => `<circle cx="${point.x}" cy="${point.y}" r="5" fill="currentColor"/>`).join('')}`
      content = `<svg class="slide-chart" viewBox="0 0 600 290" aria-label="数据图">${guides}<g class="chart-marks">${marks}</g>${points.map(point => `<text x="${point.x}" y="281" text-anchor="middle">${esc(point.label.slice(0,22))}</text>`).join('')}</svg>`
    }
    if (object.kind === 'map') {
      const map = object.map || { nodes: [], edges: [] }
      const stages = Array.isArray(object.focus) ? object.focus : []
      const nodes = new Map(map.nodes.map(node => [node.id, node]))
      const coordinates = node => [100 + Number(node.x) * 6.1, 24 + Number(node.y) * 2.9]
      const path = map.edges.map(edge => {
        if (!nodes.has(edge.from) || !nodes.has(edge.to)) return ''
        const [x1,y1] = coordinates(nodes.get(edge.from))
        const [x2,y2] = coordinates(nodes.get(edge.to))
        const from = stages.indexOf(edge.from)
        const to = stages.indexOf(edge.to)
        const stage = from >= 0 && to >= 0 ? focusStart + Math.max(from,to) + 1 : 0
        return `<line pathLength="1" data-focus="${stage}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`
      }).join('')
      content = map.nodes.length ? `<svg class="slide-map" viewBox="0 0 810 340" aria-label="研究地图"><g class="map-camera">${path}${map.nodes.map(node => {
        const [x,y] = coordinates(node)
        const index = stages.indexOf(node.id)
        return `<g data-focus="${index >= 0 ? focusStart+index+1 : 0}" data-camera-x="${x}" data-camera-y="${y}" transform="translate(${x},${y})"><rect x="-84" y="-20" width="168" height="40" rx="10"/><text text-anchor="middle" dy=".35em">${esc(node.title.length > 10 ? node.title.slice(0,10)+'…' : node.title)}</text></g>`
      }).join('')}</g></svg>` : `<div class="media-placeholder">${content}</div>`
    }
    const effect = ['slide','scale','wipe'].includes(object.effect) || object.effect === 'draw' && object.kind === 'chart' ? object.effect : 'fade'
    return `<div class="slide-object object-${esc(object.kind)}${selected.includes(object.id) ? ' selected' : ''}" data-obj="${esc(object.id)}" data-step="${cue.stage}" data-effect="${effect}" style="${style}">${content}${editing && selected.includes(object.id) ? '<span class="resize-handle" aria-hidden="true"></span>' : ''}</div>`
  }).join('')}</div>`
}

export function mountPlayer(root, playback, options = {}) {
  const deck = playback.deck
  let page = Math.max(0, Math.min(deck.slides.length - 1, options.page || 0))
  let step = Math.min(schedule(deck.slides[page]).count, Math.max(0, options.step || 0))
  let black = false
  let reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let presenter = false
  let audience
  let lastChange = Date.now()
  let rendered = -1
  let previousStep = 0
  const started = Date.now()
  const times = {}
  const theme = options.themes[deck.theme]
  root.innerHTML = `<div class="player">
    <div class="play-stage"><div class="play-frame"></div></div>
    <aside class="presenter" hidden><strong>演讲者视图</strong><div class="play-next"></div><div class="play-notes"></div><div class="play-clock"></div></aside>
    <nav class="play-controls" aria-label="放映控制">
      <button data-play="prev" title="上一步（←）">←</button><span class="play-count"></span>
      <button data-play="next" title="下一步（→）">→</button>
      <label>跳页 <input class="play-jump" type="number" min="1" max="${deck.slides.length}" aria-label="跳至页码"></label>
      <button data-play="black">黑屏</button><button data-play="reduce">低性能</button>
      <button data-play="presenter">演讲者</button><button data-play="audience">观众窗</button><button data-play="print">打印讲义</button>
      <button data-play="fullscreen">全屏</button><button data-play="exit">${options.finish ? '结束放映' : '退出全屏'}</button>
    </nav></div>`
  const frame = root.querySelector('.play-frame')
  const stage = root.querySelector('.play-stage')
  const player = root.querySelector('.player')
  const notify = () => {
    if (audience && !audience.closed) audience.postMessage({ type: 'researchmap-position', page, step, black, reduced }, '*')
    options.position?.({ page, step })
  }
  function resize() {
    frame.style.transform = `scale(${Math.min(stage.clientWidth / 960, stage.clientHeight / 540)})`
  }
  function show(update = true) {
    const changedPage = rendered !== page
    if (changedPage) {
      const direction = page >= rendered ? 1 : -1
      const previous = rendered >= 0 ? frame.querySelectorAll('.slide-object') : []
      const rects = new Map(Array.from(previous, node => [node.dataset.obj, {
        x: node.offsetLeft, y: node.offsetTop, w: node.offsetWidth, h: node.offsetHeight,
      }]))
      rendered = page
      frame.innerHTML = slideMarkup(deck.slides[page], playback.assets, theme)
      const transition = deck.slides[page].transition
      if (!reduced && transition === 'fade') frame.firstElementChild.animate([{ opacity: .35 }, { opacity: 1 }], { duration: 220 })
      if (!reduced && transition === 'depth') frame.firstElementChild.animate([
        { transform: `perspective(1400px) translateX(${direction * 105}px) rotateY(${direction * 8}deg) scale(.91)`, opacity: .12 },
        { transform: 'none', opacity: 1 },
      ], { duration: 640, easing: 'cubic-bezier(.16,1,.3,1)' })
      if (!reduced && transition === 'morph') for (const node of frame.querySelectorAll('.slide-object')) {
        const before = rects.get(node.dataset.obj)
        if (before && node.offsetWidth && node.offsetHeight) node.animate([
          { transformOrigin: 'top left', transform: `translate(${before.x-node.offsetLeft}px,${before.y-node.offsetTop}px) scale(${before.w/node.offsetWidth},${before.h/node.offsetHeight})` },
          { transformOrigin: 'top left', transform: 'none' },
        ], { duration: 420, easing: 'ease-out' })
      }
    }
    player.classList.toggle('blackout', black)
    player.classList.toggle('reduced', reduced)
    player.classList.toggle('presenting', presenter)
    root.querySelector('.presenter').hidden = !presenter
    root.querySelector('[data-play=reduce]').setAttribute('aria-pressed', String(reduced))
    root.querySelector('[data-play=black]').setAttribute('aria-pressed', String(black))
    for (const object of frame.querySelectorAll('[data-step]')) {
      const visible = Number(object.dataset.step) <= step
      const needsAnimation = visible && Number(object.dataset.step) === step && step > 0 && object.classList.contains('unrevealed')
      object.classList.toggle('unrevealed', !visible)
      object.classList.toggle('cue-now', !reduced && (needsAnimation || visible && !changedPage && step === previousStep && object.classList.contains('cue-now')))
      if (!visible) object.querySelector('video')?.pause()
    }
    for (const mark of frame.querySelectorAll('[data-focus]')) {
      const at = Number(mark.dataset.focus)
      mark.classList.toggle('map-muted', at > step)
      mark.classList.toggle('map-focused', at > 0 && at <= step)
      mark.classList.toggle('map-current', at > 0 && at === step)
    }
    for (const camera of frame.querySelectorAll('.map-camera')) {
      const target = Array.from(camera.querySelectorAll('[data-camera-x].map-focused')).sort((a,b) => Number(b.dataset.focus)-Number(a.dataset.focus))[0]
      const zoom = 1.38
      const x = target && Math.max(810 * (1 - zoom), Math.min(0, 405 - Number(target.dataset.cameraX) * zoom))
      const y = target && Math.max(340 * (1 - zoom), Math.min(0, 170 - Number(target.dataset.cameraY) * zoom))
      camera.style.transform = target && !reduced ? `translate(${x}px,${y}px) scale(${zoom})` : 'none'
    }
    previousStep = step
    root.querySelector('.play-count').textContent = `${page + 1} / ${deck.slides.length} · ${step} / ${schedule(deck.slides[page]).count}`
    root.querySelector('.play-jump').value = String(page + 1)
    if (presenter && changedPage || presenter && !root.querySelector('.play-notes').dataset.ready) {
      const notes = root.querySelector('.play-notes')
      notes.textContent = deck.slides[page].notes || '本页没有演讲备注'
      notes.dataset.ready = 'true'
      const next = deck.slides[page + 1]
      root.querySelector('.play-next').textContent = next ? `下一页 · ${next.name}` : '最后一页'
    }
    resize()
    if (update) notify()
  }
  function visit(next, advance = 0) {
    if (next < 0 || next >= deck.slides.length) return
    if (page !== next) {
      times[deck.slides[page].id] = (times[deck.slides[page].id] || 0) + Date.now() - lastChange
      lastChange = Date.now()
    }
    page = next
    step = Math.max(0, Math.min(advance, schedule(deck.slides[page]).count))
    show()
  }
  function jump(direction) {
    if (direction > 0) {
      if (step < schedule(deck.slides[page]).count) visit(page, step + 1)
      else visit(page + 1)
    } else if (step > 0) visit(page, step - 1)
    else if (page) visit(page - 1, schedule(deck.slides[page - 1]).count)
  }
  const onMessage = event => {
    if (event.source !== window.opener || event.data?.type !== 'researchmap-position') return
    const data = event.data
    if (!Number.isInteger(data.page) || !Number.isInteger(data.step) || !deck.slides[data.page]) return
    page = data.page
    step = data.step
    black = Boolean(data.black)
    reduced = Boolean(data.reduced)
    show(false)
  }
  const keyboard = event => {
    if (event.target instanceof HTMLInputElement || event.altKey || event.ctrlKey || event.metaKey) return
    if (['ArrowRight','ArrowDown',' ','PageDown'].includes(event.key)) {
      event.preventDefault()
      jump(1)
    } else if (['ArrowLeft','ArrowUp','PageUp'].includes(event.key)) {
      event.preventDefault()
      jump(-1)
    } else if (event.key.toLowerCase() === 'b') {
      black = !black
      show()
    }
  }
  root.querySelector('.play-jump').addEventListener('change', event => visit(Number(event.target.value) - 1))
  root.querySelector('.play-controls').addEventListener('click', event => {
    const action = event.target.closest('[data-play]')?.dataset.play
    if (action === 'prev') jump(-1)
    if (action === 'next') jump(1)
    if (action === 'black') { black = !black; show() }
    if (action === 'reduce') { reduced = !reduced; show() }
    if (action === 'presenter') { presenter = !presenter; show() }
    if (action === 'fullscreen') root.requestFullscreen?.().catch(() => {})
    if (action === 'print') {
      const handout = document.createElement('section')
      handout.className = 'handout'
      const slides = deck.slides.map(slide => `<div class="handout-page">${slideMarkup(slide, playback.assets, theme)}</div>`)
      handout.innerHTML = slides.join('')
      document.body.append(handout)
      document.body.classList.add('printing')
      window.addEventListener('afterprint',()=>{
        document.body.classList.remove('printing')
        handout.remove()
      },{once:true})
      window.print()
    }
    if (action === 'exit') {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
      if (options.finish) {
        times[deck.slides[page].id] = (times[deck.slides[page].id] || 0) + Date.now() - lastChange
        options.finish(times)
      }
    }
    if (action === 'audience') {
      if (audience && !audience.closed) { audience.focus(); return }
      audience = window.open('', 'researchmap-audience', 'popup,width=960,height=600')
      if (!audience) { root.querySelector('.play-clock').textContent = '请允许打开观众窗口'; presenter = true; show(); return }
      audience.document.open()
      audience.document.write(standaloneHtml(playback, { ...options.themes }, true, { page, step }))
      audience.document.close()
    }
  })
  const observer = new ResizeObserver(resize)
  observer.observe(stage)
  const clock = setInterval(() => {
    if (presenter) {
      const elapsed = Math.floor((Date.now() - started) / 1000)
      const expected = deck.slides[page].seconds
      root.querySelector('.play-clock').textContent = `已用时 ${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2,'0')}${expected ? ` · 本页计划 ${expected} 秒` : ''}`
    }
  }, 500)
  if (options.audience) {
    player.classList.add('audience-only')
    window.addEventListener('message', onMessage)
  } else document.addEventListener('keydown', keyboard)
  show()
  return () => {
    clearInterval(clock)
    observer.disconnect()
    document.removeEventListener('keydown', keyboard)
    window.removeEventListener('message', onMessage)
    if (audience && !audience.closed) audience.close()
  }
}

export function standaloneHtml(playback, themes, audience = false, position = {}) {
  const packed = JSON.stringify({ playback, themes, audience, position }).replace(/</g, '\\u003c')
  const sources = [esc, safeUrl, schedule, slideMarkup, mountPlayer, standaloneHtml].map(fn => fn.toString()).join('\n')
    .replace(/<\/script/gi, '<' + String.fromCharCode(92) + '/script')
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(playback.deck.title)}</title><style>${playerCss}</style><div id="screen"></div><script>const playerCss=${JSON.stringify(playerCss)};\n${sources}\nconst data=${packed};mountPlayer(document.getElementById('screen'), data.playback,{themes:data.themes,audience:data.audience,...data.position});</script></html>`
}

export const playerCss = `
.player,.slide{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;color:#152036}
.player{background:#101624;width:100%;height:100%;position:relative;overflow:hidden;display:grid;grid-template-rows:minmax(0,1fr) auto;color:#edf2fc}
#screen{position:fixed;inset:0}.play-stage{display:grid;place-items:center;min-width:0;min-height:0;overflow:hidden;position:relative}
.play-frame{width:960px;height:540px;position:absolute;top:calc(50% - 270px);left:calc(50% - 480px);transform-origin:center}
.slide{width:960px;height:540px;position:relative;overflow:hidden;background:var(--slide-bg,#fff);color:var(--slide-ink,#172238)}
.slide-object{position:absolute;box-sizing:border-box;line-height:1.36;white-space:pre-wrap;overflow:hidden}
.slide-object img,.slide-object video{display:block;width:100%;height:100%;object-fit:contain}.slide-object table{width:100%;height:100%;border-collapse:collapse;table-layout:fixed;white-space:normal}
.slide-object th,.slide-object td{padding:10px 12px;border:1px solid #dce4ef;overflow-wrap:anywhere}.slide-object th{background:#eaf0fc;font-weight:650}
.shape-rect{width:100%;height:100%;background:#e2eaff;border:2px solid var(--slide-accent);border-radius:12px;display:grid;place-items:center;box-sizing:border-box}
.shape-arrow{display:grid;place-items:center;height:100%;color:var(--slide-accent);font-size:2em}.slide-record,.media-placeholder{box-sizing:border-box;width:100%;height:100%;padding:15px 18px;border:1px solid #dbe4f5;border-radius:12px;background:#f4f7fd}
.slide-record strong,.slide-record small,.slide-record a{display:block}.slide-record small,.slide-record a{margin-top:.35em;font-size:.65em}.slide-record a{color:var(--slide-accent)}
.slide-chart,.slide-map{width:100%;height:100%;color:var(--slide-accent);display:block}.slide-chart text,.slide-map text{fill:#43516c;font:15px system-ui,sans-serif}.slide-map line{stroke:#8ca2cf;stroke-width:2}
.slide-map rect{fill:#f1f5fc;stroke:#b5c6e6}.slide-map .map-muted{opacity:.25}.slide-map .map-focused rect{fill:#dce7ff;stroke:var(--slide-accent);stroke-width:2}.slide-map line.map-focused{stroke:var(--slide-accent);stroke-width:4}
.play-controls{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;justify-content:center;padding:.7rem;background:#171f32}.play-controls button,.play-controls input{font:inherit;background:#27334b;color:#f4f7ff;border:1px solid #526380;border-radius:6px;padding:.35rem .6rem}.play-controls button{cursor:pointer}.play-controls button[aria-pressed=true]{background:#375cad}
.play-controls input{width:3.4rem}.play-controls label{display:flex;gap:.4rem;align-items:center}.play-count{min-width:7rem;text-align:center}.blackout .play-frame{visibility:hidden}
.presenting{grid-template-columns:minmax(0,1fr) minmax(220px,26%)}.presenting .play-controls{grid-column:1/-1}.presenter{padding:1.4rem;background:#172137;border-left:1px solid #43516b;overflow:auto}.play-next,.play-notes,.play-clock{white-space:pre-wrap;padding:1rem 0;border-bottom:1px solid #3a4862}
.audience-only{grid-template-rows:minmax(0,1fr)}.audience-only .play-controls{display:none}.unrevealed{visibility:hidden}
.cue-now{animation:cue-fade var(--cue-duration) var(--cue-delay) both}.cue-now[data-effect=slide]{animation-name:cue-slide}.cue-now[data-effect=scale]{animation-name:cue-scale}
.reduced .cue-now{animation:none}@keyframes cue-fade{from{opacity:0}to{opacity:1}}@keyframes cue-slide{from{opacity:0;transform:translateY(25px)}to{opacity:1;transform:none}}@keyframes cue-scale{from{opacity:0;transform:scale(.93)}to{opacity:1;transform:none}}
.cue-now[data-effect=wipe]{animation-name:cue-wipe;animation-timing-function:cubic-bezier(.18,1,.3,1)}@keyframes cue-wipe{from{clip-path:inset(0 0 100% 0);transform:translateY(16px)}to{clip-path:inset(0);transform:none}}
.cue-now[data-effect=draw]{animation-name:chart-ready}.cue-now[data-effect=draw] .chart-marks{animation:chart-wipe var(--cue-duration) var(--cue-delay) both linear}.cue-now[data-effect=draw] polyline{stroke-dasharray:1;animation:chart-draw var(--cue-duration) var(--cue-delay) both linear}
@keyframes chart-ready{0%,100%{opacity:1}}@keyframes chart-wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0)}}@keyframes chart-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
.map-camera{transform-origin:0 0;transition:transform .68s cubic-bezier(.2,.8,.2,1)}.slide-map [data-focus]{transition:opacity .35s ease}.slide-map g.map-current rect{stroke-width:3;fill:#d2e2ff}.slide-map line.map-current{stroke-dasharray:1;animation:chart-draw .58s ease-out both}.reduced .map-camera,.reduced .slide-map [data-focus]{transition:none}.reduced .slide-map line.map-current{animation:none}
@media(max-width:680px){.presenting{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto auto}.presenter{max-height:24vh}}
.handout{display:none}
@page rm-handout{size:10in 5.625in;margin:0}
@media print{body.printing{margin:0;padding:0;background:white}body.printing>:not(.handout){display:none!important}.handout{display:block}.handout-page{page:rm-handout;break-inside:avoid;break-after:page;width:960px;height:540px;overflow:hidden;print-color-adjust:exact}.handout-page:last-child{break-after:auto}.handout-page .slide-object video{visibility:hidden}}
`
