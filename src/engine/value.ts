import { POSITION_SLOT, type Position } from '@shared/espn'
import type { ScoringItem, SourceRef, StatLine } from '@shared/types'
import { CONDITIONS, effectId, type GameContext } from './conditions'
import { ratioAt, residualFor, type Model } from './model'
import { scoreLine } from './scoring'
import { round } from './stats'

export interface Adjustment {
  label: string
  /** Multiplier applied to the projection (1 = none). */
  ratio: number
  detail: string
  source: SourceRef['source']
}

export interface WeekValue {
  /** League-scored ESPN projection before any adjustment. */
  base: number
  /** ESPN's own appliedTotal for this league, for the cross-check. */
  espnApplied: number | null
  /** True when our scoring differs from ESPN's by more than 1 point and 10%. */
  scoringMismatch: boolean
  median: number
  floor: number | null
  ceiling: number | null
  playProbability: number
  adjustments: Adjustment[]
  /** Effects that matched but are not used because they did not hold up in calibration or the backtest. */
  notApplied: string[]
  scoring: { label: string; points: number }[]
  sources: SourceRef[]
}

export interface ValueInput {
  position: Position
  projectedStats: StatLine | null
  espnApplied: number | null
  injuryStatus: string
  hasGame: boolean
  game: GameContext | null
  scoringItems: ScoringItem[]
  statName: (id: number) => string
  fetchedAt: number | null
}

const RULED_OUT = new Set(['OUT', 'INJURY_RESERVE', 'SUSPENSION'])

/** One player's value for one week in one league, with every step shown. */
export function weekValue(input: ValueInput, model: Model): WeekValue {
  const slot = POSITION_SLOT[input.position]
  const scored = scoreLine(input.projectedStats, input.scoringItems, slot)
  const base = scored.total
  const sources: SourceRef[] = [
    { source: 'ESPN', label: 'ESPN projected stats, scored with this league’s rules', value: `${round(base)} pts`, fetchedAt: input.fetchedAt }
  ]
  const adjustments: Adjustment[] = []
  const notApplied: string[] = []

  let pPlay = 1
  if (!input.hasGame) {
    pPlay = 0
    adjustments.push({ label: 'No game this week (bye)', ratio: 0, detail: 'Bye week', source: 'ESPN' })
  } else if (RULED_OUT.has(input.injuryStatus)) {
    pPlay = 0
    adjustments.push({ label: `Ruled ${labelStatus(input.injuryStatus)}`, ratio: 0, detail: 'ESPN injury status', source: 'ESPN' })
  } else if (input.injuryStatus !== 'ACTIVE' && input.injuryStatus !== 'NORMAL') {
    const fit = model.playProbability[input.injuryStatus]
    if (fit) {
      pPlay = fit.p
      adjustments.push({
        label: `${labelStatus(input.injuryStatus)}: plays ${Math.round(fit.p * 100)}% of the time`,
        ratio: fit.p,
        detail: `Historically, players listed ${labelStatus(input.injuryStatus).toLowerCase()} played in ${Math.round(fit.p * 100)}% of games (n=${fit.n})`,
        source: 'nflverse'
      })
    } else {
      notApplied.push(`${labelStatus(input.injuryStatus)}: no calibrated play rate available`)
    }
  }

  let ratio = 1
  if (input.game && pPlay > 0) {
    for (const cond of CONDITIONS) {
      if (!cond.positions.includes(input.position)) continue
      if (cond.test(input.game) !== true) continue
      const eff = model.effects.find((e) => e.id === effectId(cond.key, input.position))
      if (!eff) continue
      const pct = Math.round((eff.ratio - 1) * 100)
      const text = `${cond.label}: ${input.position}s scored ${pct >= 0 ? '+' : ''}${pct}% vs projection historically (n=${eff.n}, 95% CI ${round((eff.lo - 1) * 100, 0)}% to ${round((eff.hi - 1) * 100, 0)}%)`
      if (eff.enabled) {
        ratio *= eff.ratio
        adjustments.push({ label: cond.label, ratio: eff.ratio, detail: text, source: conditionSource(cond.key) })
      } else {
        notApplied.push(`${text}. Not applied: ${eff.significant ? 'did not improve the backtest' : 'not statistically meaningful'}`)
      }
    }
  }

  const median = base * ratio * pPlay
  const bucket = residualFor(model, input.position, base * ratio)
  let floor: number | null = null
  let ceiling: number | null = null
  if (bucket && pPlay > 0) {
    // A real chance of not playing pulls the floor to zero.
    floor = 1 - pPlay >= 0.1 ? 0 : base * ratio * Math.max(0, ratioAt(bucket, 0.1))
    ceiling = base * ratio * ratioAt(bucket, 0.9)
  } else if (pPlay === 0) {
    floor = 0
    ceiling = 0
  }

  return {
    base,
    espnApplied: input.espnApplied,
    scoringMismatch:
      input.espnApplied !== null && Math.abs(input.espnApplied - base) > 1 && Math.abs(input.espnApplied - base) > 0.1 * Math.abs(base),
    median,
    floor,
    ceiling,
    playProbability: pPlay,
    adjustments,
    notApplied,
    scoring: scored.parts.slice(0, 8).map((p) => ({ label: `${input.statName(p.statId)} × ${round(p.value, 1)}`, points: round(p.points, 2) })),
    sources
  }
}

function conditionSource(key: string): SourceRef['source'] {
  if (key === 'wind15' || key === 'cold25') return 'Open-Meteo'
  if (key === 'bigFavorite' || key === 'bigUnderdog' || key === 'lowTotal' || key === 'highTotal') return 'Vegas'
  return 'nflverse'
}

export function labelStatus(s: string): string {
  const map: Record<string, string> = {
    QUESTIONABLE: 'Questionable', DOUBTFUL: 'Doubtful', OUT: 'Out', INJURY_RESERVE: 'on IR', SUSPENSION: 'Suspended',
    PROBABLE: 'Probable', DAY_TO_DAY: 'Day-to-day', ACTIVE: 'Active', NORMAL: 'Active'
  }
  return map[s] ?? s.charAt(0) + s.slice(1).toLowerCase().replaceAll('_', ' ')
}
