import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const dist = new URL('../apps/hogwarts/dist/', import.meta.url)
const html = await readFile(new URL('index.html', dist), 'utf8')
const dir = new URL('yandex/', dist)
await mkdir(dir, { recursive: true })
// The portal serves the official loader next to the uploaded archive.
await writeFile(new URL('index.html', dir), html.replace('</head>', '  <script src="/sdk.js"></script>\n</head>'))
const archive = fileURLToPath(new URL('hogwarts-yandex.zip', dist))
const zip = execFileSync('zip', ['-Xq', '-', 'index.html'], { cwd: dir, maxBuffer: 8 * 1024 * 1024 })
await writeFile(archive, zip)
console.log(archive)
