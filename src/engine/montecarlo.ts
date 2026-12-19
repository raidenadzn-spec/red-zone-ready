import type { Position } from '@shared/espn'
import { ratioAt, type Model, type ResidualBucket } from './model'
import { makeRng, normal, normCdf, type Rng } from './stats'

export interface SimPlayer {
  id: number
  position: Position
  /** NFL team and opponent abbreviations, for correlations. */
  team: string
  opponent: string | null
  /** Expected points if he plays, after adjustments (not multiplied by play probability). */
  expectedIfPlays: number
  playProbability: number
  bucket: ResidualBucket | null
  /** Points already scored (live games). */
  banked: number
  /** Share of his game still to play (1 before kickoff, 0 when final). */
  remaining: number
}

export interface SimResult {
  winProbability: number
  mine: { p10: number; median: number; p90: number }
  theirs: { p10: number; median: number; p90: number }
  runs: number
}

/**
 * Simulates both lineups many times. Each player's outcome is drawn from the calibrated
 * distribution of actual/projected ratios for similar players. A QB and his own pass catchers
 * share a team passing factor, and a D/ST moves against the opposing QB, using the correlations
 * fitted from history (skipped when the model has none).
 */
export function simulateMatchup(mine: SimPlayer[], theirs: SimPlayer[], model: Model, runs = 10_000, seed = 7): SimResult {
  const rng = makeRng(seed)
  const rQb = model.correlations.qbWithOwnPassCatcher?.r ?? 0
  const rDst = model.correlations.qbWithOpposingDst?.r ?? 0
  const loadPass = Math.sqrt(Math.max(0, rQb))
  const loadDst = Math.sqrt(Math.min(1, Math.abs(Math.min(0, rDst))))
  const teams = [...new Set([...mine, ...theirs].flatMap((p) => [p.team, p.opponent ?? '']))].filter(Boolean)

  const a: number[] = []
  const b: number[] = []
  let wins = 0
  for (let i = 0; i < runs; i++) {
    const factor = new Map<string, number>()
    for (const t of teams) factor.set(t, normal(rng))
    const x = total(mine, factor, loadPass, loadDst, rng)
    const y = total(theirs, factor, loadPass, loadDst, rng)
    a.push(x)
    b.push(y)
    if (x > y) wins += 1
    else if (x === y) wins += 0.5
  }
  return { winProbability: wins / runs, mine: summary(a), theirs: summary(b), runs }
}

function total(players: SimPlayer[], factor: Map<string, number>, loadPass: number, loadDst: number, rng: Rng): number {
  let t = 0
  for (const p of players) {
    t += p.banked
    if (p.remaining <= 0 || p.expectedIfPlays <= 0) continue
    if (rng() > p.playProbability) continue
    let z: number
    if (p.position === 'QB' || p.position === 'WR' || p.position === 'TE') {
      const f = factor.get(p.team) ?? 0
      z = loadPass * f + Math.sqrt(1 - loadPass * loadPass) * normal(rng)
    } else if (p.position === 'D/ST' && p.opponent) {
      const f = factor.get(p.opponent) ?? 0
      z = -loadDst * f + Math.sqrt(1 - loadDst * loadDst) * normal(rng)
    } else z = normal(rng)
    const ratio = p.bucket ? ratioAt(p.bucket, normCdf(z)) : 1
    t += p.expectedIfPlays * p.remaining * ratio
  }
  return t
}

function summary(xs: number[]): { p10: number; median: number; p90: number } {
  const s = [...xs].sort((m, n) => m - n)
  const at = (q: number): number => s[Math.min(s.length - 1, Math.floor(q * s.length))]
  return { p10: at(0.1), median: at(0.5), p90: at(0.9) }
}
