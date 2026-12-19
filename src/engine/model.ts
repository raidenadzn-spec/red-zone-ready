import type { Position } from '@shared/espn'

/**
 * The calibrated model. Produced by `npm run calibrate` / `npm run backtest` from real
 * historical data (ESPN weekly projections and results, nflverse schedules and injuries)
 * and shipped as resources/model.json. Nothing in here is typed in by hand.
 */
export interface Effect {
  id: string
  /** Plain-English condition, e.g. "Wind 15+ mph (outdoor)". */
  label: string
  position: Position
  /** Mean actual / ESPN projection in these games, relative to the same ratio in all other games. */
  ratio: number
  lo: number
  hi: number
  n: number
  /** 95% CI excludes "no effect". */
  significant: boolean
  /** Backtest: change in mean absolute error when this effect is applied (negative = better). */
  backtestMaeDelta: number | null
  /** Used by the engine only if significant AND it did not make the backtest worse. */
  enabled: boolean
}

export interface ResidualBucket {
  /** ESPN projected points range this bucket covers. */
  min: number
  max: number
  n: number
  /** Ratios actual / projected at quantiles 0.05, 0.10, … 0.95 (19 values). */
  q: number[]
}

export interface CorrelationFit {
  r: number
  lo: number
  hi: number
  n: number
}

export interface BacktestSummary {
  seasons: number[]
  /** Player-weeks scored. */
  n: number
  baselineMae: number
  engineMae: number
  baselineStartSit: number
  engineStartSit: number
  startSitPairs: number
  bySeason: { season: number; n: number; baselineMae: number; engineMae: number; baselineStartSit: number; engineStartSit: number }[]
  byPosition: { position: Position; n: number; baselineMae: number; engineMae: number }[]
}

export interface Model {
  version: number
  generatedAt: string
  /** Seasons the fits were made from. */
  seasons: number[]
  effects: Effect[]
  residuals: Record<Position, ResidualBucket[]>
  correlations: {
    qbWithOwnPassCatcher: CorrelationFit | null
    qbWithOpposingDst: CorrelationFit | null
  }
  /** P(plays) by ESPN injury status, from players who carried that status into a game week. */
  playProbability: Record<string, { p: number; n: number }>
  /**
   * Team ceiling: fantasy points of a team's QB/RB/WR/TE (ESPN standard PPR) per real point scored,
   * at the 90th percentile. Caps combined projections for low-scoring offenses.
   */
  teamCeilingRatio: { p90: number; n: number } | null
  backtest: BacktestSummary | null
}

export const QUANTILES = Array.from({ length: 19 }, (_, i) => (i + 1) * 0.05)

export function emptyModel(): Model {
  return {
    version: 1,
    generatedAt: '',
    seasons: [],
    effects: [],
    residuals: { QB: [], RB: [], WR: [], TE: [], K: [], 'D/ST': [] },
    correlations: { qbWithOwnPassCatcher: null, qbWithOpposingDst: null },
    playProbability: {},
    teamCeilingRatio: null,
    backtest: null
  }
}

/** Ratio quantiles for a player's position and projection, or null if the model has none. */
export function residualFor(model: Model, position: Position, projected: number): ResidualBucket | null {
  const buckets = model.residuals[position] ?? []
  return buckets.find((b) => projected >= b.min && projected < b.max) ?? buckets.at(-1) ?? null
}

/** Inverse CDF from the 19 stored quantiles, linear between them and flat beyond the ends. */
export function ratioAt(bucket: ResidualBucket, u: number): number {
  const pos = u / 0.05 - 1
  if (pos <= 0) return bucket.q[0]
  if (pos >= 18) return bucket.q[18]
  const lo = Math.floor(pos)
  return bucket.q[lo] + (bucket.q[lo + 1] - bucket.q[lo]) * (pos - lo)
}
