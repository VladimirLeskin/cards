import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'

// Inline the artwork, styles and engine so the same file also works offline.
const [page, bundle] = await Promise.all([
  readFile('index.html', 'utf8'),
  build({
    entryPoints: ['src/main.ts', 'src/styles.css'], outdir: 'dist', write: false,
    bundle: true, minify: true, platform: 'browser', target: 'es2022', format: 'iife',
  }),
])
const content = suffix => bundle.outputFiles.find(file => file.path.endsWith(suffix)).text
const html = page.replace('<!-- styles -->', () => '<style>' + content('.css') + '</style>')
  .replace('<!-- game -->', () => '<script>' + content('.js') + '</script>')
await mkdir('dist', { recursive: true })
await writeFile('dist/index.html', html)
