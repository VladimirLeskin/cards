import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'

// Keep the downloadable game identical to the one served by Pages.
const [page, css, bundle] = await Promise.all([
  readFile('index.html', 'utf8'),
  readFile('src/table.css', 'utf8'),
  build({
    entryPoints: ['src/main.ts'], bundle: true, write: false, minify: true,
    platform: 'browser', target: 'es2022', format: 'iife',
  }),
])
const html = page
  .replace('<!-- styles -->', () => '<style>' + css + '</style>')
  .replace('<!-- game -->', () => '<script>' + bundle.outputFiles[0].text + '</script>')
await mkdir('dist', { recursive: true })
await writeFile('dist/index.html', html)
