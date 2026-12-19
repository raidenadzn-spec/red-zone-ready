import { appendFileSync, existsSync, readFileSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { dataDir } from './db'

/** Local error log, attachable to bug reports from Settings. Never receives cookies or tokens. */
const MAX_BYTES = 1_000_000

function file(): string {
  return join(dataDir(), 'red-zone-ready.log')
}

const SECRET = /(espn_s2|swid|cookie|authorization|token)[^,\s]*[=:]\s*[^\s,;]+/gi

export function log(level: 'info' | 'warn' | 'error', message: string, err?: unknown): void {
  try {
    const f = file()
    if (existsSync(f) && statSync(f).size > MAX_BYTES) renameSync(f, `${f}.old`)
    const detail = err instanceof Error ? ` | ${err.message}` : err !== undefined ? ` | ${String(err)}` : ''
    const line = `${new Date().toISOString()} ${level.toUpperCase()} ${message}${detail}`.replace(SECRET, '$1=[hidden]')
    appendFileSync(f, line + '\n')
    if (level === 'error') console.error(line)
  } catch {
    // logging must never crash the app
  }
}

export function readLog(): string {
  const f = file()
  const old = `${f}.old`
  const parts = [existsSync(old) ? readFileSync(old, 'utf8') : '', existsSync(f) ? readFileSync(f, 'utf8') : '']
  return parts.join('').split('\n').slice(-400).join('\n')
}
