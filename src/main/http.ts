import { getDb } from './db'
import { log } from './log'

export class AuthError extends Error {
  constructor(public status: number) {
    super(`ESPN sign-in rejected (${status})`)
  }
}

export interface Fetched<T> {
  data: T
  fetchedAt: number
  /** True when the network failed and this is an older cached copy. */
  stale: boolean
}

/**
 * A few requests per second per host at most, with backoff on errors. Polite to free services
 * and well under anything ESPN would notice.
 */
const MIN_GAP_MS = 350
const lastByHost = new Map<string, number>()

async function throttle(url: string): Promise<void> {
  const host = new URL(url).host
  const now = Date.now()
  const next = Math.max(now, (lastByHost.get(host) ?? 0) + MIN_GAP_MS)
  lastByHost.set(host, next)
  if (next > now) await new Promise((r) => setTimeout(r, next - now))
}

export interface FetchOptions {
  headers?: Record<string, string>
  /** Cache key (defaults to the URL). Pass null to skip caching. */
  cacheKey?: string | null
  /** Reuse a cached copy younger than this. */
  maxAgeMs?: number
  /** Treat 401/403 as a sign-in problem (ESPN). */
  auth?: boolean
  text?: boolean
  timeoutMs?: number
}

export async function fetchCached<T>(url: string, opts: FetchOptions = {}): Promise<Fetched<T>> {
  const key = opts.cacheKey === undefined ? url : opts.cacheKey
  const cached = key ? (getDb().prepare('SELECT body, fetched_at FROM cache WHERE key = ?').get(key) as { body: string; fetched_at: number } | undefined) : undefined
  if (cached && opts.maxAgeMs && Date.now() - cached.fetched_at < opts.maxAgeMs) {
    return { data: (opts.text ? cached.body : JSON.parse(cached.body)) as T, fetchedAt: cached.fetched_at, stale: false }
  }
  try {
    const body = await fetchWithRetry(url, opts)
    const fetchedAt = Date.now()
    if (key)
      getDb()
        .prepare('INSERT INTO cache (key, body, fetched_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at')
        .run(key, body, fetchedAt)
    return { data: (opts.text ? body : JSON.parse(body)) as T, fetchedAt, stale: false }
  } catch (err) {
    if (err instanceof AuthError) throw err
    if (cached) {
      log('warn', `Using cached copy of ${redact(url)}`, err)
      return { data: (opts.text ? cached.body : JSON.parse(cached.body)) as T, fetchedAt: cached.fetched_at, stale: true }
    }
    throw err
  }
}

async function fetchWithRetry(url: string, opts: FetchOptions): Promise<string> {
  let delay = 800
  for (let attempt = 0; ; attempt++) {
    await throttle(url)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 30_000)
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'RedZoneReady (desktop app)', Accept: 'application/json, text/csv, */*', ...opts.headers },
        signal: ctrl.signal,
        redirect: 'follow'
      })
      if (opts.auth && (res.status === 401 || res.status === 403)) throw new AuthError(res.status)
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`)
      if (!res.ok) throw new PermanentError(`HTTP ${res.status} for ${redact(url)}`)
      return await res.text()
    } catch (err) {
      if (err instanceof AuthError || err instanceof PermanentError || attempt >= 3) throw err
      await new Promise((r) => setTimeout(r, delay))
      delay *= 2
    } finally {
      clearTimeout(timer)
    }
  }
}

class PermanentError extends Error {}

function redact(url: string): string {
  return url.replace(/(fans\/)[^/?]+/, '$1[you]')
}
