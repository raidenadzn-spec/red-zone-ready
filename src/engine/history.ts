/** Weekly nflverse player stats, reduced to what the engine uses. Shared by the app and the calibration. */
export interface WeeklyRow {
  gsis: string
  position: string
  season: number
  week: number
  team: string
  opponent: string
  attempts: number
  carries: number
  targets: number
  targetShare: number | null
  airShare: number | null
  ppr: number
}

const RANKED = ['QB', 'RB', 'WR', 'TE']

/**
 * Defense vs position, adjusted for the offenses faced: for every game, the PPR points a defense
 * allowed to a position minus what that offense scores at that position in its other games.
 * Rank 1 = gives up the most. Needs 3+ games per team. Uses only the rows passed in, so callers
 * pass prior weeks only (no peeking at the future).
 */
export function defenseRanks(rows: WeeklyRow[]): Map<string, Map<string, number>> {
  // points[offense][week][pos] and who they played
  const pts = new Map<string, Map<number, Map<string, number>>>()
  const opp = new Map<string, Map<number, string>>()
  for (const r of rows) {
    if (!RANKED.includes(r.position) || !r.opponent) continue
    const byWeek = pts.get(r.team) ?? new Map<number, Map<string, number>>()
    const byPos = byWeek.get(r.week) ?? new Map<string, number>()
    byPos.set(r.position, (byPos.get(r.position) ?? 0) + r.ppr)
    byWeek.set(r.week, byPos)
    pts.set(r.team, byWeek)
    const o = opp.get(r.team) ?? new Map<number, string>()
    o.set(r.week, r.opponent)
    opp.set(r.team, o)
  }
  const allowed = new Map<string, Map<string, number[]>>() // defense → pos → adjusted values
  for (const [offense, byWeek] of pts) {
    const weeks = [...byWeek.keys()]
    for (const pos of RANKED) {
      const vals = weeks.map((w) => byWeek.get(w)?.get(pos) ?? 0)
      const total = vals.reduce((s, v) => s + v, 0)
      weeks.forEach((w, i) => {
        if (weeks.length < 2) return
        const othersAvg = (total - vals[i]) / (weeks.length - 1)
        const defense = opp.get(offense)?.get(w)
        if (!defense) return
        const d = allowed.get(defense) ?? new Map<string, number[]>()
        const list = d.get(pos) ?? []
        list.push(vals[i] - othersAvg)
        d.set(pos, list)
        allowed.set(defense, d)
      })
    }
  }
  const out = new Map<string, Map<string, number>>()
  for (const pos of RANKED) {
    const scored = [...allowed.entries()]
      .map(([team, m]) => ({ team, list: m.get(pos) ?? [] }))
      .filter((x) => x.list.length >= 3)
      .map((x) => ({ team: x.team, v: x.list.reduce((s, v) => s + v, 0) / x.list.length }))
      .sort((a, b) => b.v - a.v)
    scored.forEach((x, i) => {
      const m = out.get(x.team) ?? new Map<string, number>()
      m.set(pos, i + 1)
      out.set(x.team, m)
    })
  }
  return out
}
