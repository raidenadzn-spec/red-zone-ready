// Renders the app's screens to docs/screenshots/ for the README. Run `npm run build` first.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import electron from 'electron'

const args = process.argv.slice(2).map((r) => r.replace(/^day-/, 'day:'))
const routes = args.length ? args : ['day:thu', 'day:tue', 'day:fri', 'day:sat', 'settings', 'accuracy']
// The sample league from `npm run demo` (real NFL data, made-up league), if it has been built.
const demo = resolve('.cache/demo-league.json')
mkdirSync('docs/screenshots', { recursive: true })
for (const route of routes) {
  const file = resolve('docs/screenshots', `${route.replace(':', '-')}.png`)
  spawnSync(electron, ['.'], { env: { ...process.env, RZR_SCREENSHOT: file, RZR_ROUTE: route, ...(existsSync(demo) ? { RZR_DEMO: demo } : {}) }, stdio: 'inherit' })
  console.log('wrote', file)
}
