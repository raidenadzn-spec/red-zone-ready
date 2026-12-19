// Renders build/icon.svg (and friends) into every icon file the app, installer and repo use.
// Run with `npm run icons` after changing any SVG in build/.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import sharp from 'sharp'
import pngToIco from 'png-to-ico'

const root = new URL('../', import.meta.url)
const p = (rel) => new URL(rel, root)

const master = await readFile(p('build/icon.svg'))
const small = await readFile(p('build/icon-small.svg'))
const tray = await readFile(p('build/tray.svg'), 'utf8')

const render = (svg, size) => sharp(svg, { density: 384 }).resize(size, size).png().toBuffer()

await mkdir(p('build/icons'), { recursive: true })
await mkdir(p('resources'), { recursive: true })

// 1. App icon PNGs. 16 to 32 px use the simplified mark so they stay crisp.
const sizes = [16, 24, 32, 48, 64, 128, 256, 512]
const pngs = {}
for (const size of sizes) {
  pngs[size] = await render(size <= 32 ? small : master, size)
  await writeFile(p(`build/icons/${size}x${size}.png`), pngs[size])
}
await writeFile(p('build/icon.png'), pngs[512])
await writeFile(p('resources/icon.png'), pngs[256])

// 2. Multi-size Windows .ico
const ico = await pngToIco([16, 24, 32, 48, 64, 128, 256].map((s) => pngs[s]))
await writeFile(p('build/icon.ico'), ico)

// 3. Tray glyphs: "light" is for a light taskbar (dark glyph), "dark" for a dark taskbar.
for (const [name, color] of [['tray-light', '#1a1a1d'], ['tray-dark', '#FFFFFF']]) {
  const svg = Buffer.from(tray.replaceAll('currentColor', color))
  await writeFile(p(`resources/${name}.png`), await render(svg, 16))
  await writeFile(p(`resources/${name}@2x.png`), await render(svg, 32))
  await writeFile(p(`build/${name}.png`), await render(svg, 32))
}

// 4. Taskbar overlay dots
const dot = (fill) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="${fill}" stroke="#FFFFFF" stroke-width="3"/></svg>`)
await writeFile(p('resources/overlay-urgent.png'), await render(dot('#d8323a'), 32))
await writeFile(p('resources/overlay-info.png'), await render(dot('#c4c4ca'), 32))

// 5. Wordmark art: installer sidebar (164x314 BMP) and the GitHub social preview (1280x640)
const markData = `data:image/svg+xml;base64,${master.toString('base64')}`
const font = `font-family="Inter, 'Segoe UI', Arial, sans-serif"`

const sidebarSvg = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="164" height="314">
  <defs><radialGradient id="g" cx="1" cy="0" r="1"><stop offset="0" stop-color="#a3161f" stop-opacity="0.8"/><stop offset="1" stop-color="#a3161f" stop-opacity="0"/></radialGradient></defs>
  <rect width="164" height="314" fill="#0b0b0c"/>
  <rect width="164" height="314" fill="url(#g)"/>
  <image x="32" y="44" width="100" height="100" xlink:href="${markData}"/>
  <text x="82" y="186" text-anchor="middle" ${font} font-size="19" font-weight="600" fill="#f1f1f3">Red Zone</text>
  <text x="82" y="210" text-anchor="middle" ${font} font-size="19" font-weight="600" fill="#f1f1f3">Ready</text>
  <text x="82" y="240" text-anchor="middle" ${font} font-size="10" fill="#85858d">Your fantasy game plan,</text>
  <text x="82" y="254" text-anchor="middle" ${font} font-size="10" fill="#85858d">inside the 20.</text>
</svg>`)
const sidebar = await sharp(sidebarSvg).flatten({ background: '#0b0b0c' }).raw().toBuffer({ resolveWithObject: true })
await writeFile(p('build/installerSidebar.bmp'), toBmp(sidebar.data, sidebar.info.width, sidebar.info.height, sidebar.info.channels))

const socialSvg = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1280" height="640">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="0"><stop offset="0.1" stop-color="#0b0b0c"/><stop offset="0.5" stop-color="#2a080c"/><stop offset="1" stop-color="#8f1820"/></linearGradient></defs>
  <rect width="1280" height="640" fill="#0b0b0c"/>
  <rect width="1280" height="300" fill="url(#bg)"/>
  <image x="130" y="170" width="300" height="300" xlink:href="${markData}"/>
  <text x="490" y="300" ${font} font-size="92" font-weight="600" fill="#f1f1f3">Red Zone Ready</text>
  <text x="494" y="370" ${font} font-size="38" fill="#c4c4ca">Your fantasy game plan, inside the 20.</text>
  <text x="494" y="440" ${font} font-size="26" fill="#ff8a8f">ESPN fantasy football assistant for Windows</text>
</svg>`)
await mkdir(p('docs'), { recursive: true })
await writeFile(p('docs/social-preview.png'), await sharp(socialSvg).png().toBuffer())

await writeFile(p('src/renderer/src/assets/mark.svg'), master)
console.log('Icons written to build/, resources/ and docs/social-preview.png')

/** Minimal 24-bit BMP writer (NSIS needs BMP for installer images). */
function toBmp(raw, width, height, channels) {
  const rowSize = Math.ceil((width * 3) / 4) * 4
  const size = 54 + rowSize * height
  const buf = Buffer.alloc(size)
  buf.write('BM', 0)
  buf.writeUInt32LE(size, 2)
  buf.writeUInt32LE(54, 10)
  buf.writeUInt32LE(40, 14)
  buf.writeInt32LE(width, 18)
  buf.writeInt32LE(height, 22)
  buf.writeUInt16LE(1, 26)
  buf.writeUInt16LE(24, 28)
  buf.writeUInt32LE(rowSize * height, 34)
  for (let y = 0; y < height; y++) {
    const row = 54 + (height - 1 - y) * rowSize // BMP rows are stored bottom-up
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * channels
      buf[row + x * 3] = raw[i + 2]
      buf[row + x * 3 + 1] = raw[i + 1]
      buf[row + x * 3 + 2] = raw[i]
    }
  }
  return buf
}
