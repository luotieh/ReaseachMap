import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { access, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'

async function firstAccessible(paths) {
  for (const path of paths.filter(Boolean)) {
    try { await access(path); return path } catch {}
  }
  throw new Error('Set CHROMIUM_PATH to a Chrome, Edge, or Headless Shell executable.')
}

const browserPath=await firstAccessible([
  process.env.CHROMIUM_PATH,
  join(process.env.LOCALAPPDATA || '', 'ms-playwright','chromium_headless_shell-1181','chrome-win','headless_shell.exe'),
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome',
])
const work=await mkdtemp(join(tmpdir(),'researchmap-browser-'))
execFileSync(process.execPath,['--disable-warning=ExperimentalWarning','scripts/build.mjs'])
const chrome=spawn(browserPath,['--headless','--no-sandbox','--disable-gpu','--remote-debugging-pipe','--enable-logging=stderr',
  `--user-data-dir=${work}`,'--window-size=1440,1050','about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe','pipe','pipe']})
chrome.stderr.on('data',chunk=>{if(process.env.RESEARCHMAP_BROWSER_LOG) process.stderr.write(chunk)})
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))

async function until(callback,description) {
  let last
  for(let retry=0;retry<120;retry++) {
    try { const value=await callback(); if(value) return value } catch(error) { last=error }
    await wait(100)
  }
  throw new Error(`Timed out: ${description}`,{cause:last})
}

try {
  await once(chrome,'spawn')
  const messages=new Map()
  let id=0
  let sessionId
  let pending=''
  chrome.stdio[4].setEncoding('utf8')
  chrome.stdio[4].on('data',chunk=>{
    const records=(pending+chunk).split('\0')
    pending=records.pop()
    for(const record of records) onMessage(JSON.parse(record))
  })
  chrome.on('exit',()=>{
    for(const message of messages.values()) message.reject(new Error('Chromium exited during testing'))
    messages.clear()
  })
  function onMessage(data) {
    if(messages.has(data.id)) {
      const {resolve,reject,timer}=messages.get(data.id)
      clearTimeout(timer)
      messages.delete(data.id)
      if(data.error) reject(new Error(JSON.stringify(data.error)))
      else resolve(data.result)
    }
    if(data.method==='Fetch.requestPaused') serve(data.params).catch(error=>console.error(error))
  }
  function send(method,params={},target=sessionId) {
    return new Promise((resolve,reject)=>{
      const request=++id
      const timer=setTimeout(()=>{messages.delete(request);reject(new Error('CDP response timed out: '+method))},8000)
      messages.set(request,{resolve,reject,timer})
      chrome.stdio[3].write(JSON.stringify({id:request,method,params,sessionId:target})+'\0')
    })
  }
  async function serve({request,requestId}) {
    const path=new URL(request.url).pathname
    const relative=path==='/'?'index.html':path.slice(1)
    if(!/^(index\.html|src\/[a-z.]+\.(?:js|css))$/.test(relative)) return send('Fetch.fulfillRequest',{requestId,responseCode:404})
    const content=await readFile(join('dist',relative))
    const type=relative.endsWith('.js')?'text/javascript':relative.endsWith('.css')?'text/css':'text/html'
    await send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:type+'; charset=utf-8'}],body:content.toString('base64')})
  }
  async function evaluate(expression) {
    const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
    if(result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
    return result.result.value
  }
  const query=selector=>`document.querySelector(${JSON.stringify(selector)})`
  const visible=selector=>until(()=>evaluate(`Boolean(${query(selector)})`),selector)
  const click=async selector=>{await visible(selector);await evaluate(`${query(selector)}.click()`)}
  const set=async(selector,value,change=false)=>evaluate(`(()=>{ const el=${query(selector)};el.value=${JSON.stringify(value)}; ${change ? "el.dispatchEvent(new Event('change',{bubbles:true}));" : ''} })()`)
  const submit=name=>click(`[data-form=${name}] button[type=submit], [data-form=${name}] button.primary:not([type])`)

  const {browserContextId}=await send('Target.createBrowserContext')
  const {targetId}=await send('Target.createTarget',{browserContextId,url:'about:blank'})
  sessionId=(await send('Target.attachToTarget',{targetId,flatten:true})).sessionId
  await send('Fetch.enable',{patterns:[{urlPattern:'http://localhost/*'}]})
  await send('Page.navigate',{url:'http://localhost/'})
  await visible('.graph-node')
  assert.equal(await evaluate('document.querySelectorAll(".graph-node").length'),8)
  if(process.env.RESEARCHMAP_CAPTURE) {
    const screenshot=await send('Page.captureScreenshot',{format:'png'})
    await writeFile(process.env.RESEARCHMAP_CAPTURE,Buffer.from(screenshot.data,'base64'))
  }
  await click('[data-action=map-mode][data-value=timeline]')
  assert.equal(await evaluate('document.querySelectorAll(".timeline-entry").length'),8)
  await click('[data-action=map-mode][data-value=graph]')
  const importResult=await evaluate(`(async()=>{
    const {readWorkspace}=await import('./src/archive.js')
    const {readImport,reviewImport}=await import('./src/import.js')
    const saved=await readWorkspace()
    const fixture=new File(['{"items":[{"id":"a","title":"导入论文","kind":"paper","identifier":"10.1/demo"},{"id":"b","title":"导入问题","kind":"question"}],"relations":[{"from":"a","to":"b","kind":"inspiration"}]}'],'fixture.json',{type:'application/json'})
    const parsed=await readImport([fixture])
    const first=reviewImport(saved.payload,'early',parsed)
    saved.payload.items.push(...first.items)
    saved.payload.relations.push(...first.edges)
    const again=reviewImport(saved.payload,'early',parsed)
    return [first.items.length,first.edges.length,again.items.length,again.edges.length,again.conflicts.length]
  })()`)
  assert.deepEqual(importResult,[2,1,0,0,2])
  await click('[data-action=new-item]')
  await set('[data-form=item] input[name=title]','验收资料')
  await set('[data-form=item] textarea[name=summary]','保留在本地')
  await submit('item')
  await visible('.graph-node[aria-pressed=true]')
  assert.match(await evaluate('document.querySelector(".detail h3").textContent'),/验收资料/)
  await click('[data-action=use-item]')
  await submit('place')
  await visible('#canvas-fit .object-record')
  await click('[data-action=pick-slide][data-value="1"]')
  await visible('.notes textarea')
  await set('.notes textarea','验收用私人备注',true)
  await click('[data-action=present]')
  await visible('.play-count')
  assert.match(await evaluate('document.querySelector(".play-count").textContent'),/^1 \/ 6/)
  await click('[data-play=next]')
  assert.match(await evaluate('document.querySelector(".play-count").textContent'),/^2 \/ 6/)
  await click('[data-play=exit]')
  await set('[data-form=session] textarea[name=conclusions]','本次组会结论')
  await submit('session')
  await click('a[href="#history"]')
  await visible('.session-row')
  assert.match(await evaluate('document.querySelector(".session-row").textContent'),/已归档/)
  await until(()=>evaluate(`(async()=>{
    const {readWorkspace}=await import('./src/archive.js')
    return (await readWorkspace())?.payload.sessions[0]?.status==='archived'
  })()`),'archive committed')
  await send('Page.reload')
  await visible('.session-row')

  const exported=await evaluate(`(async()=>{
    const {readWorkspace}=await import('./src/archive.js')
    const {standaloneHtml}=await import('./src/player.js')
    const {themes,publicPlayback}=await import('./src/model.js')
    const saved=await readWorkspace()
    const session=saved.payload.sessions[0]
    if(session.conclusions!=='本次组会结论') throw Error('Meeting did not persist')
    return {html:standaloneHtml(publicPlayback(session.playback),themes), notes:session.playback.deck.slides[1].notes, draft:saved.payload.drafts[0].slides[0].elements.some(el=>el.text==='验收资料')}
  })()`)
  assert.equal(exported.notes,'验收用私人备注')
  assert.equal(exported.draft,true)
  assert.doesNotMatch(exported.html,/验收用私人备注/)
  const htmlPath=join(work,'standalone.html')
  await writeFile(htmlPath,exported.html)
  await send('Fetch.disable')
  await send('Page.navigate',{url:pathToFileURL(htmlPath).href})
  await visible('.play-count')
  await click('[data-play=next]')
  assert.match(await evaluate('document.querySelector(".play-count").textContent'),/^2 \/ 6/)
  await set('.play-jump','6',true)
  assert.match(await evaluate('document.querySelector(".play-count").textContent'),/^6 \/ 6 · 0 \/ 1/)
  assert.equal(await evaluate('document.querySelectorAll(".unrevealed").length'),1)
  await click('[data-play=next]')
  assert.equal(await evaluate('document.querySelectorAll(".unrevealed").length'),0)
  await click('[data-play=prev]')
  assert.equal(await evaluate('document.querySelectorAll(".unrevealed").length'),1)
  await evaluate('window.print=()=>{}')
  await click('[data-play=print]')
  assert.equal(await evaluate('document.querySelectorAll(".handout-page").length'),6)
  const pdf=await send('Page.printToPDF',{preferCSSPageSize:true,printBackground:true})
  const pdfBytes=Buffer.from(pdf.data,'base64').toString('latin1')
  assert.match(pdfBytes,/^%PDF/)
  assert.equal((pdfBytes.match(/\/Type \/Page\b/g)||[]).length,6)
  await send('Page.navigate',{url:pathToFileURL(resolve('dist/ResearchMap.html')).href})
  await visible('.graph-node')
  assert.equal(await evaluate('document.querySelectorAll(".graph-node").length'),8)
  await click('[data-action=new-item]')
  await set('[data-form=item] input[name=title]','便携版保存验证')
  await submit('item')
  await until(()=>evaluate('document.querySelector("#save-status")?.textContent.includes("本机已保存")'),'portable save')
  await send('Page.reload')
  await visible('.graph-node')
  assert.equal(await evaluate('document.querySelectorAll(".graph-node").length'),9)
  assert.equal(await evaluate('Array.from(document.querySelectorAll(".graph-node")).some(el=>el.textContent.includes("便携版保存验证"))'),true)
  await send('Page.navigate',{url:pathToFileURL(resolve('dist/ResearchMap-Motion.html')).href})
  await visible('.play-count')
  await set('.play-jump','2',true)
  assert.equal(await evaluate('document.querySelector(".slide").getAnimations().length'),1)
  await click('[data-play=next]')
  assert.equal(await evaluate('getComputedStyle(document.querySelector("[data-effect=wipe]")).animationName'),'cue-wipe')
  await set('.play-jump','4',true)
  await click('[data-play=next]')
  assert.match(await evaluate('document.querySelector(".map-camera").style.transform'),/scale\(1\.38\)/)
  await click('[data-play=next]')
  assert.equal(await evaluate('document.querySelectorAll("line.map-current").length'),1)
  await click('[data-play=prev]')
  assert.match(await evaluate('document.querySelector("[data-camera-x].map-current").textContent'),/短窗/)
  await set('.play-jump','5',true)
  await click('[data-play=next]')
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".chart-marks polyline")).animationName'),'chart-draw')
  await click('[data-play=reduce]')
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".chart-marks polyline")).animationName'),'none')
  console.log('Chromium smoke test passed: app, history, offline playback, PDF, portable persistence, depth transition, map camera, and chart animation.')
} finally {
  chrome.kill()
}
