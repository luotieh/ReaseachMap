import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { backupWorkspace, makeAsset, restoreWorkspace, validateWorkspace } from '../src/archive.ts'
import { demoWorkspace } from '../src/demo.ts'
import { makeDeck, element, freeze, publicPlayback, themes } from '../src/model.ts'
import { schedule, standaloneHtml } from '../src/player.js'

test('archived playback keeps old notes, data and media bytes', async () => {
  const workspace=demoWorkspace()
  const draft=workspace.drafts[0]
  const asset=await makeAsset(new File(['example'],'paper.md',{type:'text/markdown'}))
  workspace.assets[asset.id]=asset
  workspace.items[0].asset=asset.id
  draft.slides[0].elements.push(element('image',{asset:asset.id}))
  const snapshot=freeze(draft,workspace.assets)
  workspace.sessions.push({id:'session',date:'2026-12-11',status:'archived',playback:snapshot,conclusions:'',actions:''})
  draft.slides[1].notes='更新后的备注'
  draft.slides[4].elements.find(item=>item.kind==='chart').values[0].value=999
  assert.notEqual(snapshot.deck.slides[1].notes,draft.slides[1].notes)
  assert.notEqual(snapshot.deck.slides[4].elements.find(item=>item.kind==='chart').values[0].value,999)
  const restored=await restoreWorkspace(backupWorkspace(workspace))
  assert.deepEqual(restored,workspace)
})

test('backup enforces integrity before restore', async () => {
  const workspace=demoWorkspace()
  const zip=backupWorkspace(workspace)
  const bytes=new Uint8Array(await zip.arrayBuffer())
  bytes[60]^=1
  await assert.rejects(restoreWorkspace(new Blob([bytes])),/校验/)
  workspace.relations[0].to='unknown'
  assert.throws(()=>validateWorkspace(workspace),/引用/)
})

test('animation steps preserve click, simultaneous and after grouping', () => {
  const page=makeDeck('early').slides[0]
  const [click, withCue, after, second]=[
    element('text',{step:1,trigger:'click',duration:100,delay:10}),
    element('text',{step:2,trigger:'with',duration:60,delay:20}),
    element('text',{step:3,trigger:'after',duration:200,delay:5}),
    element('map',{step:4,trigger:'click',focus:['nodeA','nodeB']}),
  ]
  page.elements.push(click,withCue,after,second)
  const result=schedule(page)
  assert.equal(result.count,4)
  assert.deepEqual(result.cues[click.id],{stage:1,delay:10})
  assert.deepEqual(result.cues[withCue.id],{stage:1,delay:20})
  assert.deepEqual(result.cues[after.id],{stage:1,delay:115})
  assert.equal(result.cues[second.id].stage,2)
})

test('audience export removes private notes and leaves valid self-contained script', () => {
  const draft=makeDeck('early','中文 </script><script>attack()</script>')
  draft.slides[0].notes='private-research-memo'
  draft.slides[0].elements[0].source='https://example.org/private-path'
  const publicDeck=publicPlayback(freeze(draft,{}))
  const html=standaloneHtml(publicDeck,themes)
  assert.doesNotMatch(html,/private-research-memo|example\.org\/private-path/)
  assert.equal((html.match(/<\/script>/gi)||[]).length,1)
  assert.doesNotThrow(()=>new vm.Script(html.slice(html.indexOf('<script>')+8,html.lastIndexOf('</script>'))))
  assert.notEqual(draft.slides[0].notes,'')
})
