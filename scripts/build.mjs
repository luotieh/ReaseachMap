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

// Resolve the app's static module imports to local, in-memory URLs so Chrome
// can open the portable build directly from disk without an HTTP server.
const portableModules = Object.fromEntries([...emitted]
  .filter(([path]) => path.endsWith('.js'))
  .map(([path, content]) => [path.slice('/src/'.length), content.toString('utf8')]))
const portableSource = JSON.stringify(portableModules).replace(/</g, '\\u003c')
const portableCss = emitted.get('/src/style.css').toString('utf8')
const portableBootstrap = `<script type="module">
const sources = ${portableSource};
const urls = new Map();
function moduleUrl(name) {
  if (urls.has(name)) return urls.get(name);
  if (!Object.hasOwn(sources, name)) throw new Error('缺少模块：' + name);
  const source = sources[name].replace(/(from\\s+['"])\\.\\/([a-z.]+\\.js)(['"])/g,
    (_, before, dependency, after) => before + moduleUrl(dependency) + after);
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  urls.set(name, url);
  return url;
}
try {
  await import(moduleUrl('app.js'));
} catch (error) {
  document.getElementById('root').textContent = 'ResearchMap 加载失败：' + error.message;
}
</script>`
const portable = emitted.get('/index.html').toString('utf8')
  .replace('<link rel="stylesheet" href="./src/style.css">', () => '<style>' + portableCss + '</style>')
  .replace('<script type="module" src="./src/app.js"></script>', () => portableBootstrap)
await emit('ResearchMap.html', portable)

const { demoWorkspace } = await import('../dist/src/demo.js')
const { freeze, publicPlayback, themes } = await import('../dist/src/model.js')
const { standaloneHtml } = await import('../dist/src/player.js')
const sample = demoWorkspace()
await emit('ResearchMap-Motion.html', standaloneHtml(publicPlayback(freeze(sample.drafts[0],sample.assets)),themes))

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
