import type { ScoringItem, StatLine } from '@shared/types'

export interface ScoredLine {
  total: number
  parts: { statId: number; value: number; points: number }[]
}

/**
 * Applies one league's scoring items to a stat line. Nothing about scoring is hard-coded:
 * every point comes from the league's own `scoringItems`, including per-slot overrides
 * (for example a tight-end premium on receptions).
 */
export function scoreLine(stats: StatLine | null | undefined, items: ScoringItem[], slotId?: number): ScoredLine {
  const parts: ScoredLine['parts'] = []
  let total = 0
  if (!stats) return { total: 0, parts }
  for (const item of items) {
    const value = stats[String(item.statId)]
    if (value === undefined || value === 0) continue
    const per = slotId !== undefined && item.pointsOverrides?.[slotId] !== undefined ? item.pointsOverrides[slotId] : item.points
    const pts = value * per
    if (pts === 0) continue
    total += pts
    parts.push({ statId: item.statId, value, points: pts })
  }
  parts.sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
  return { total, parts }
}

export function score(stats: StatLine | null | undefined, items: ScoringItem[], slotId?: number): number {
  return scoreLine(stats, items, slotId).total
}
