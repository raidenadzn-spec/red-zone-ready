import type { Position } from '@shared/espn'

/**
 * Game conditions the calibrated effects are keyed on. The same functions decide the condition
 * during calibration, in the backtest and in the live app, so the three always agree.
 */
export interface GameContext {
  /** Outdoor (open-air) game. null = unknown (e.g. retractable roof not yet announced). */
  outdoor: boolean | null
  windMph: number | null
  tempF: number | null
  /** The player's team's point spread (negative = favored), from the betting line. */
  spread: number | null
  /** The player's team implied points = total/2 − spread/2. */
  impliedPoints: number | null
  /** The team's usual QB is not starting. */
  backupQb: boolean | null
  /** Opponent's defense rank vs this position, 1 = allows the most, adjusted for opponents faced. */
  defenseRank: number | null
}

export interface ConditionDef {
  key: string
  label: string
  positions: Position[]
  test: (g: GameContext) => boolean | null
}

const ALL: Position[] = ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST']

export const CONDITIONS: ConditionDef[] = [
  { key: 'wind15', label: 'Wind 15+ mph (outdoor)', positions: ALL, test: (g) => (g.outdoor === null || g.windMph === null ? null : g.outdoor && g.windMph >= 15) },
  { key: 'cold25', label: 'Temperature 25°F or below (outdoor)', positions: ALL, test: (g) => (g.outdoor === null || g.tempF === null ? null : g.outdoor && g.tempF <= 25) },
  { key: 'bigFavorite', label: 'Team favored by 7+', positions: ALL, test: (g) => (g.spread === null ? null : g.spread <= -7) },
  { key: 'bigUnderdog', label: 'Team an underdog by 7+', positions: ALL, test: (g) => (g.spread === null ? null : g.spread >= 7) },
  { key: 'lowTotal', label: 'Team implied total under 18', positions: ALL, test: (g) => (g.impliedPoints === null ? null : g.impliedPoints < 18) },
  { key: 'highTotal', label: 'Team implied total 27+', positions: ALL, test: (g) => (g.impliedPoints === null ? null : g.impliedPoints >= 27) },
  { key: 'backupQb', label: 'Backup QB starting', positions: ['QB', 'WR', 'TE', 'RB'], test: (g) => g.backupQb },
  { key: 'softDefense', label: 'Faces a bottom-8 defense vs the position', positions: ALL, test: (g) => (g.defenseRank === null ? null : g.defenseRank <= 8) },
  { key: 'toughDefense', label: 'Faces a top-8 defense vs the position', positions: ALL, test: (g) => (g.defenseRank === null ? null : g.defenseRank >= 25) }
]

export function effectId(key: string, position: Position): string {
  return `${key}:${position}`
}

export function impliedPoints(total: number | null, spread: number | null): number | null {
  if (total === null || spread === null) return null
  return total / 2 - spread / 2
}
