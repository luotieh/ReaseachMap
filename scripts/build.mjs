import { createServer } from 'node:http'
import { stripTypeScriptTypes } from 'node:module'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const files = await readdir(join(root, 'src'))
const emitted = new Map()
await mkdir(join(root, 'dist', 'src'), { recursive: true })

async function emit(path, content) {
  await writeFile(join(root, 'dist', path), content)
  emitted.set('/' + path, Buffer.from(content))
}

await emit('index.html', await readFile(join(root, 'index.html'), 'utf8'))
for (const file of files) {
  if (!/\.(ts|js|css)$/.test(file)) continue
  const content = await readFile(join(root, 'src', file), 'utf8')
  const js = file.endsWith('.ts') ? stripTypeScriptTypes(content, { mode: 'strip' }) : content
  await emit('src/' + file.replace(/\.ts$/, '.js'), js.replace(/(from\s+['"]\.\/[^'"]+)\.ts(['"])/g, '$1.js$2'))
}

if (process.argv.includes('--serve')) {
  const port = Number(process.env.RESEARCHMAP_PORT || 4173)
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css' }
  createServer((request, response) => {
    const path = (request.url || '/').split('?')[0]
    const filename = path === '/' ? '/index.html' : path
    const content = emitted.get(filename)
    if (!content) {
      response.writeHead(404).end('Not found')
      return
    }
    response.writeHead(200, {
      'Content-Type': types[filename.split('.').at(-1)] + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    }).end(content)
  }).listen(port, '127.0.0.1', () => console.log(`ResearchMap · http://127.0.0.1:${port}`))
}
