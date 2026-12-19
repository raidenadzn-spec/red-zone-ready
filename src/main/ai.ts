import { spawn } from 'node:child_process'
import type { LeagueAnalysis } from '@engine/types'
import { getDb } from './db'
import { log } from './log'

/**
 * Optional plain-English write-ups through the user's own Claude Code sign-in (Pro/Max plan).
 * The CLI runs as a child process with API-key variables removed, so it can never bill an API
 * account. The prompt contains only numbers this app computed, and asks Claude to add nothing.
 */
const MAX_RUNS_PER_DAY = 6

function cleanEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env }
  delete env.ANTHROPIC_API_KEY
  delete env.ANTHROPIC_AUTH_TOKEN
  return env
}

function run(args: string[], input: string | null, timeoutMs: number): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve) => {
    const child = spawn('claude', args, { env: cleanEnv(), shell: process.platform === 'win32', windowsHide: true })
    let out = ''
    let err = ''
    const timer = setTimeout(() => child.kill(), timeoutMs)
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('error', () => resolve({ code: -1, out, err: 'not found' }))
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code: code ?? -1, out, err })
    })
    if (input !== null) child.stdin.end(input)
  })
}

let availability: { available: boolean; reason: string | null; checkedAt: number } | null = null

export async function aiAvailable(): Promise<{ available: boolean; reason: string | null }> {
  if (availability && Date.now() - availability.checkedAt < 3600_000) return availability
  const r = await run(['--version'], null, 15_000)
  availability =
    r.code === 0
      ? { available: true, reason: null, checkedAt: Date.now() }
      : { available: false, reason: 'Claude Code isn’t installed on this computer.', checkedAt: Date.now() }
  return availability
}

function runsToday(): number {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  return (getDb().prepare('SELECT COUNT(*) AS n FROM ai_cache WHERE at >= ?').get(start.getTime()) as { n: number }).n
}

export async function summarize(snap: LeagueAnalysis, tab: string, data: unknown): Promise<{ text: string | null; error: string | null }> {
  const key = `${snap.leagueId}:${snap.season}:${snap.week}:${tab}:${new Date().toDateString()}`
  const cached = getDb().prepare('SELECT text FROM ai_cache WHERE key = ?').get(key) as { text: string } | undefined
  if (cached) return { text: cached.text, error: null }
  const av = await aiAvailable()
  if (!av.available) return { text: null, error: av.reason }
  if (runsToday() >= MAX_RUNS_PER_DAY) return { text: null, error: 'Today’s AI summaries are used up. They come back tomorrow.' }

  const prompt = [
    'You are writing a short fantasy football game plan for a non-technical reader.',
    `Tab: ${tab}. League: ${snap.leagueName}, NFL week ${snap.week}.`,
    'Use ONLY the facts in the JSON below. Do not add players, injuries, news, stats or opinions that are not in it.',
    'If something is missing, leave it out. Write 4 to 6 short bullet points in plain English, most important first.',
    'Use the player names and numbers exactly as given.',
    '',
    JSON.stringify(data)
  ].join('\n')
  const r = await run(['-p', '--output-format', 'json'], prompt, 180_000)
  if (r.code !== 0) {
    log('warn', 'Claude CLI failed', r.err.slice(0, 300))
    const signedOut = /log ?in|auth|sign/i.test(r.err + r.out)
    const limit = /limit|usage/i.test(r.err + r.out)
    return { text: null, error: signedOut ? 'Claude Code is signed out. Open it once and sign in.' : limit ? 'Your Claude plan’s usage limit is reached for now.' : 'The AI summary couldn’t be made right now.' }
  }
  try {
    const parsed = JSON.parse(r.out)
    const text = String(parsed.result ?? '').trim()
    if (!text || parsed.is_error) return { text: null, error: 'The AI summary couldn’t be made right now.' }
    getDb().prepare('INSERT OR REPLACE INTO ai_cache (key, text, at) VALUES (?, ?, ?)').run(key, text, Date.now())
    return { text, error: null }
  } catch (err) {
    log('warn', 'Claude CLI output was not JSON', err)
    return { text: null, error: 'The AI summary couldn’t be read.' }
  }
}
