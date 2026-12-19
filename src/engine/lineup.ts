import { NON_STARTING, SLOT } from '@shared/espn'

export interface LineupCandidate {
  playerId: number
  eligibleSlots: number[]
  value: number
  /** Kickoff time (ms). Later kickoffs win near-ties, so a late swap stays possible. */
  kickoff: number | null
  /** Game already started: the player can't be moved. */
  locked: boolean
  /** Current slot in the real ESPN lineup. */
  currentSlot: number
}

export interface LineupResult {
  /** slot instance → player. */
  starters: { slotId: number; slot: string; playerId: number | null; value: number }[]
  bench: number[]
  total: number
}

/** Prefer later games only between near-equal options (well under 1 projected point). */
const LATE_GAME_WEIGHT = 0.15

/**
 * Best possible lineup for one league's slot rules. Solved exactly as an assignment problem
 * (Hungarian algorithm) over players × slot instances, so FLEX, OP and other combo slots are handled.
 * Players whose games have started stay where they are.
 */
export function optimalLineup(candidates: LineupCandidate[], starters: Record<number, number>): LineupResult {
  const slots: number[] = []
  for (const [slot, count] of Object.entries(starters)) {
    const id = Number(slot)
    if (NON_STARTING.has(id)) continue
    for (let i = 0; i < count; i++) slots.push(id)
  }
  // Fix locked starters in place first.
  const fixed: { slotId: number; playerId: number; value: number }[] = []
  const openSlots = [...slots]
  for (const c of candidates) {
    if (!c.locked || NON_STARTING.has(c.currentSlot)) continue
    const i = openSlots.indexOf(c.currentSlot)
    if (i >= 0) {
      openSlots.splice(i, 1)
      fixed.push({ slotId: c.currentSlot, playerId: c.playerId, value: c.value })
    }
  }
  const pool = candidates.filter((c) => !c.locked)
  const kicks = pool.map((c) => c.kickoff).filter((k): k is number => k !== null)
  const minK = Math.min(...kicks)
  const span = Math.max(1, Math.max(...kicks) - minK)
  const lateBonus = (c: LineupCandidate): number =>
    c.kickoff === null || !kicks.length ? 0 : (LATE_GAME_WEIGHT * (c.kickoff - minK)) / span

  const NEG = -1e9
  const weights = pool.map((c) =>
    openSlots.map((s) => (c.eligibleSlots.includes(s) ? Math.max(0, c.value) + lateBonus(c) + 1 : NEG))
  )
  const assignment = maxAssignment(weights, openSlots.length)

  const startersOut: LineupResult['starters'] = fixed.map((f) => ({ ...f, slot: SLOT[f.slotId] ?? String(f.slotId) }))
  const used = new Set(fixed.map((f) => f.playerId))
  openSlots.forEach((slotId, j) => {
    const i = assignment.findIndex((col) => col === j)
    const ok = i >= 0 && weights[i][j] > NEG / 2
    const p = ok ? pool[i] : null
    if (p) used.add(p.playerId)
    startersOut.push({ slotId, slot: SLOT[slotId] ?? String(slotId), playerId: p?.playerId ?? null, value: p?.value ?? 0 })
  })
  const order = slots
  startersOut.sort((a, b) => order.indexOf(a.slotId) - order.indexOf(b.slotId))
  return {
    starters: startersOut,
    bench: candidates.filter((c) => !used.has(c.playerId)).map((c) => c.playerId),
    total: startersOut.reduce((s, x) => s + x.value, 0)
  }
}

/**
 * Maximum-weight assignment of rows to columns (each column used at most once).
 * Returns, for each row, the assigned column index or -1. Hungarian algorithm, O(n³).
 */
export function maxAssignment(weights: number[][], cols: number): number[] {
  const rows = weights.length
  const n = Math.max(rows, cols)
  if (n === 0) return []
  let maxW = 0
  for (const r of weights) for (const w of r) maxW = Math.max(maxW, w)
  // Convert to a square cost matrix for minimisation.
  const cost: number[][] = []
  for (let i = 0; i < n; i++) {
    cost.push([])
    for (let j = 0; j < n; j++) cost[i].push(i < rows && j < cols ? maxW - weights[i][j] : maxW)
  }
  const u = new Array(n + 1).fill(0)
  const v = new Array(n + 1).fill(0)
  const p = new Array(n + 1).fill(0)
  const way = new Array(n + 1).fill(0)
  for (let i = 1; i <= n; i++) {
    p[0] = i
    let j0 = 0
    const minv = new Array(n + 1).fill(Infinity)
    const usedCol = new Array(n + 1).fill(false)
    do {
      usedCol[j0] = true
      const i0 = p[j0]
      let delta = Infinity
      let j1 = 0
      for (let j = 1; j <= n; j++) {
        if (usedCol[j]) continue
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j]
        if (cur < minv[j]) {
          minv[j] = cur
          way[j] = j0
        }
        if (minv[j] < delta) {
          delta = minv[j]
          j1 = j
        }
      }
      for (let j = 0; j <= n; j++) {
        if (usedCol[j]) {
          u[p[j]] += delta
          v[j] -= delta
        } else minv[j] -= delta
      }
      j0 = j1
    } while (p[j0] !== 0)
    do {
      const j1 = way[j0]
      p[j0] = p[j1]
      j0 = j1
    } while (j0)
  }
  const result = new Array(rows).fill(-1)
  for (let j = 1; j <= n; j++) {
    const i = p[j] - 1
    if (i >= 0 && i < rows && j - 1 < cols) result[i] = j - 1
  }
  return result
}
