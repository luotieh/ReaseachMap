import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'

// This is an isolated Office compatibility probe, outside the web app build.
const require = createRequire(import.meta.url)
const bundle = process.env.PPTXGENJS_BUNDLE
let PptxGenJS
if (bundle) {
  const browserGlobals = { console, setTimeout, clearTimeout, Uint8Array, ArrayBuffer, TextEncoder, TextDecoder, Blob, btoa, atob }
  // The upstream UMD browser bundle expects JSZip on the global object.
  runInNewContext(await readFile(resolve(bundle),'utf8'),browserGlobals,{filename:'pptxgen.bundle.js',timeout:2000})
  PptxGenJS = browserGlobals.PptxGenJS
} else {
  PptxGenJS = require('pptxgenjs')
}
const report = new PptxGenJS()
report.layout = 'LAYOUT_WIDE'
report.title = '原生对象技术验证'
report.subject = 'ResearchMap PPTX 导出验证'
report.lang = 'zh-CN'
const slide = report.addSlide()
slide.addText('科研汇报 · 可编辑对象验证', {
  x: 0.55, y: 0.4, w: 12.15, h: 0.67, fontFace: 'Microsoft YaHei', fontSize: 27, color: '1A2A44',
})
slide.addShape(report.ShapeType.rect, {
  x: 0.6, y: 1.23, w: 12.1, h: 0.05, line: { color: '2B60EF', transparency: 100 }, fill: { color: '2B60EF' },
})
slide.addChart(report.ChartType.line, [
  { name: '示例 A', labels: ['0.5 秒', '1 秒', '2 秒'], values: [0.18, 0.34, 0.62] },
  { name: '示例 B', labels: ['0.5 秒', '1 秒', '2 秒'], values: [0.22, 0.45, 0.71] },
], {
  x: 0.55, y: 1.55, w: 7.05, h: 4.5, showLegend: true, legendPos: 'b', chartColors: ['285FEB','47A087'],
  catAxisLabelFontFace: 'Microsoft YaHei', valAxisLabelFontFace: 'Microsoft YaHei',
})
slide.addTable([['对象','验证动作'],['中文标题','修改文字'],['折线图','编辑数据'],['对照表','修改单元格']], {
  x: 7.85, y: 1.82, w: 4.62, h: 3.2, fontFace: 'Microsoft YaHei', fontSize: 15,
  color: '243851', fill: { color: 'EEF3FF' }, border: { color: 'CEDAF2', pt: 1 },
})
slide.addImage({
  data: 'image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
  x: 7.85, y: 5.45, w: 0.32, h: 0.32,
})
slide.addText('技术验证使用合成数据', {
  x: 8.28, y: 5.38, w: 4.0, h: 0.5, fontFace: 'Microsoft YaHei', fontSize: 13, color: '60718E',
})
const output = await report.write({ outputType:'uint8array' })
await writeFile(resolve(process.argv[2] || 'pptx-probe.pptx'),output)
