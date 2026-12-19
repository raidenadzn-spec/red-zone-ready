// Renders the app's screens to docs/screenshots/ for the README. Run `npm run build` first.
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import electron from 'electron'

const routes = process.argv.slice(2).length ? process.argv.slice(2) : ['day:thu', 'day:tue', 'settings', 'kit']
mkdirSync('docs/screenshots', { recursive: true })
for (const route of routes) {
  const file = resolve('docs/screenshots', `${route.replace(':', '-')}.png`)
  spawnSync(electron, ['.'], { env: { ...process.env, RZR_SCREENSHOT: file, RZR_ROUTE: route }, stdio: 'inherit' })
  console.log('wrote', file)
}
