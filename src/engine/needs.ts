import { POSITIONS, SLOT, type Position } from '@shared/espn'
import type { LeagueRules } from '@shared/types'
import type { NeedRow, PlayerCard } from './types'

/** How many starters a league uses at each position, counting combo slots fractionally. */
export function startersPerPosition(rules: LeagueRules): Record<Position, number> {
  const out: Record<Position, number> = { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, 'D/ST': 0 }
  for (const [slotStr, count] of Object.entries(rules.starters)) {
    const name = SLOT[Number(slotStr)] ?? ''
    const parts = name === 'FLEX' ? ['RB', 'WR', 'TE'] : name === 'OP' ? ['QB', 'RB', 'WR', 'TE'] : name.split('/')
    const valid = parts.filter((p): p is Position => (POSITIONS as string[]).includes(p))
    for (const p of valid) out[p] += count / valid.length
  }
  return out
}

/**
 * Each team's needs: starter strength at each position vs the league average, starters who are
 * out or on bye soon, and thin depth. Higher score = bigger need.
 */
export function teamNeeds(
  rosterIds: Record<number, number[]>,
  cards: Record<number, PlayerCard>,
  rules: LeagueRules,
  byeSoon: (playerId: number) => boolean
): Record<number, NeedRow[]> {
  const slots = startersPerPosition(rules)
  const strength: Record<number, Record<Position, number>> = {}
  for (const [teamId, ids] of Object.entries(rosterIds)) {
    strength[Number(teamId)] = {} as Record<Position, number>
    for (const pos of POSITIONS) {
      const k = Math.ceil(slots[pos])
      const vals = ids
        .map((id) => cards[id])
        .filter((c) => c && c.position === pos)
        .map((c) => c.ros)
        .sort((a, b) => b - a)
      strength[Number(teamId)][pos] = vals.slice(0, k).reduce((s, v) => s + v, 0)
    }
  }
  const teamIds = Object.keys(strength).map(Number)
  const avg = (pos: Position): number => teamIds.reduce((s, t) => s + strength[t][pos], 0) / Math.max(1, teamIds.length)

  const out: Record<number, NeedRow[]> = {}
  for (const teamId of teamIds) {
    const rows: NeedRow[] = []
    for (const pos of POSITIONS) {
      if (slots[pos] <= 0) continue
      const why: string[] = []
      const a = avg(pos)
      let score = a > 0 ? (a - strength[teamId][pos]) / a : 0
      if (score > 0.1) why.push(`Starters ${Math.round(score * 100)}% below league average`)
      const mine = rosterIds[teamId].map((id) => cards[id]).filter((c) => c && c.position === pos)
      const out_ = mine.filter((c) => ['OUT', 'INJURY_RESERVE', 'DOUBTFUL'].includes(c.injuryStatus)).length
      if (out_) {
        score += 0.25 * out_
        why.push(`${out_} ${pos}${out_ > 1 ? 's' : ''} hurt`)
      }
      const bye = mine.filter((c) => byeSoon(c.id)).length
      if (bye && bye >= Math.ceil(slots[pos])) {
        score += 0.15
        why.push(`${pos}s on bye soon`)
      }
      const depth = mine.length - Math.ceil(slots[pos])
      if (depth <= 0 && pos !== 'K' && pos !== 'D/ST') {
        score += 0.1
        why.push('No bench depth')
      }
      rows.push({ position: pos, score, why })
    }
    out[teamId] = rows.sort((x, y) => y.score - x.score)
  }
  return out
}
