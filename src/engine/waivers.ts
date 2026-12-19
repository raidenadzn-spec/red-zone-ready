import type { Position } from '@shared/espn'
import type { LeagueRules, Transaction } from '@shared/types'
import { optimalLineup } from './lineup'
import { clamp, makeRng } from './stats'
import type { ClaimTarget, NeedRow, PlayerCard } from './types'

type ValueKey = 'week' | 'ros'

function val(c: PlayerCard, key: ValueKey): number {
  return key === 'week' ? c.week.median : c.ros
}

/** Lineup strength of a roster: best starting lineup plus a little credit for bench depth. */
export function rosterStrength(ids: number[], cards: Record<number, PlayerCard>, rules: LeagueRules, key: ValueKey): number {
  const list = ids.map((id) => cards[id]).filter(Boolean)
  const res = optimalLineup(
    list.map((c) => ({ playerId: c.id, eligibleSlots: c.eligibleSlots, value: val(c, key), kickoff: null, locked: false, currentSlot: 20 })),
    rules.starters
  )
  const benchValue = res.bench.reduce((s, id) => s + Math.max(0, val(cards[id], key)), 0)
  return res.total + 0.1 * benchValue
}

/** What adding a player does for my roster, and who to drop for him. */
export function rosterGain(
  myIds: number[],
  candidate: PlayerCard,
  cards: Record<number, PlayerCard>,
  rules: LeagueRules,
  protectedIds: Set<number>,
  hasOpenSpot: boolean
): { gainWeek: number; gainRos: number; dropId: number | null } {
  const baseRos = rosterStrength(myIds, cards, rules, 'ros')
  const baseWeek = rosterStrength(myIds, cards, rules, 'week')
  const options: (number | null)[] = hasOpenSpot ? [null] : myIds.filter((id) => !protectedIds.has(id))
  let best = { gainWeek: -Infinity, gainRos: -Infinity, dropId: null as number | null, score: -Infinity }
  for (const drop of options) {
    const ids = [...myIds.filter((id) => id !== drop), candidate.id]
    const gainRos = rosterStrength(ids, cards, rules, 'ros') - baseRos
    const gainWeek = rosterStrength(ids, cards, rules, 'week') - baseWeek
    const score = gainRos + gainWeek
    if (score > best.score) best = { gainWeek, gainRos, dropId: drop, score }
  }
  return { gainWeek: best.gainWeek, gainRos: best.gainRos, dropId: best.dropId }
}

/**
 * Rough chance a team puts in a claim for a player. This is a behavioural estimate, not a fitted
 * model: it rises with the team's need at his position, how active the team has been on waivers,
 * how highly he ranks among available players, and how many Sleeper users are adding him.
 */
export function claimChance(need: NeedRow | undefined, recentAdds: number, rankAtPosition: number, sleeperAdds: number | null): number {
  const n = need ? clamp(need.score, -0.5, 1.5) : 0
  const trend = sleeperAdds ? clamp(Math.log10(Math.max(1, sleeperAdds)) - 3, 0, 2.5) : 0
  const x = -2.4 + 2.2 * n + 0.3 * Math.min(recentAdds, 6) + (rankAtPosition <= 1 ? 1.2 : rankAtPosition <= 3 ? 0.6 : 0) + 0.6 * trend
  return 1 / (1 + Math.exp(-x))
}

export interface WaiverSimInput {
  /** Team ids in waiver priority order (index 0 picks first). */
  order: number[]
  myTeamId: number
  /** Other teams' chance of claiming each of my targets. */
  chances: Record<number, Record<number, number>>
  targets: { playerId: number; value: number }[]
  /** Rolling (true) or reset-by-standings (false). Only affects next week, so not the simulation. */
  rolling: boolean
}

/**
 * Plays out waiver processing many times. Other teams claim my targets at random with the chances
 * above; I claim in the order given; a successful claim sends a team to the back of the line.
 * Returns each target's chance of being there at my turn and the expected value of my order.
 */
export function simulateWaivers(input: WaiverSimInput, myOrder: number[], runs = 3000, seed = 11): {
  availability: Record<number, number>
  expectedValue: number
} {
  const rng = makeRng(seed)
  const value = new Map(input.targets.map((t) => [t.playerId, t.value]))
  const avail: Record<number, number> = {}
  for (const t of input.targets) avail[t.playerId] = 0
  let ev = 0
  for (let r = 0; r < runs; r++) {
    // Each other team picks at most one of my targets this run.
    const wants = new Map<number, number[]>()
    for (const team of input.order) {
      if (team === input.myTeamId) continue
      const picks: number[] = []
      for (const t of input.targets) if (rng() < (input.chances[team]?.[t.playerId] ?? 0)) picks.push(t.playerId)
      picks.sort((a, b) => (value.get(b) ?? 0) - (value.get(a) ?? 0))
      wants.set(team, picks.slice(0, 1))
    }
    wants.set(input.myTeamId, [...myOrder])
    const taken = new Set<number>()
    const queue = [...input.order]
    const seenAtMyTurn = new Set<number>()
    let firstMyTurn = true
    let guard = 0
    while (queue.length && guard++ < 200) {
      const team = queue.shift()!
      const list = wants.get(team) ?? []
      if (team === input.myTeamId && firstMyTurn) {
        for (const t of input.targets) if (!taken.has(t.playerId)) seenAtMyTurn.add(t.playerId)
        firstMyTurn = false
      }
      const i = list.findIndex((p) => !taken.has(p))
      if (i < 0) continue
      const p = list[i]
      list.splice(0, i + 1)
      taken.add(p)
      if (team === input.myTeamId) ev += value.get(p) ?? 0
      // During a waiver run a successful claim sends the team to the back of the line,
      // in rolling and reset-by-standings leagues alike.
      if (list.length) queue.push(team)
    }
    for (const p of seenAtMyTurn) avail[p] += 1
  }
  for (const k of Object.keys(avail)) avail[Number(k)] /= runs
  return { availability: avail, expectedValue: ev / runs }
}

/** Best claim order among the permutations of the top targets (by expected value from the simulation). */
export function bestClaimOrder(input: WaiverSimInput, maxTargets = 5): { order: number[]; availability: Record<number, number>; expectedValue: number } {
  const ids = input.targets.slice(0, maxTargets).map((t) => t.playerId)
  let best = { order: ids, availability: {} as Record<number, number>, expectedValue: -Infinity }
  for (const perm of permutations(ids)) {
    const res = simulateWaivers(input, perm, 600)
    if (res.expectedValue > best.expectedValue + 1e-9) best = { order: perm, ...res }
  }
  const final = simulateWaivers(input, best.order)
  return { order: [...best.order, ...input.targets.slice(maxTargets).map((t) => t.playerId)], ...final }
}

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs]
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]))
}

/** Past winning FAAB bids in this league, as a share of the budget. */
export function pastBidShares(transactions: Transaction[], budget: number): number[] {
  return transactions
    .filter((t) => t.type === 'WAIVER' && t.status === 'EXECUTED' && t.bidAmount !== null && t.bidAmount > 0)
    .map((t) => (t.bidAmount as number) / budget)
}

/**
 * FAAB bid ladder. Each rival who might claim him bids an amount drawn from this league's own past
 * winning bids (higher for top targets), capped by their remaining budget. Needs at least 4 past bids.
 */
export function faabLadder(
  rivals: { chance: number; budgetLeft: number }[],
  bidShares: number[],
  budget: number,
  minBid: number,
  topTarget: boolean,
  myBudgetLeft: number
): { amount: number; winChance: number | null; ladder: { amount: number; winChance: number }[] } {
  if (bidShares.length < 4) return { amount: Math.min(minBid, myBudgetLeft), winChance: null, ladder: [] }
  const sorted = [...bidShares].sort((a, b) => a - b)
  const pool = topTarget ? sorted.slice(Math.floor(sorted.length / 2)) : sorted
  const pBidAtLeast = (amount: number, cap: number): number => {
    const share = amount / budget
    const eligible = pool.map((s) => Math.min(s * budget, cap))
    return eligible.filter((b) => b >= amount).length / eligible.length || (share <= 0 ? 1 : 0)
  }
  const winAt = (amount: number): number =>
    rivals.reduce((p, r) => p * (1 - r.chance * pBidAtLeast(amount, r.budgetLeft)), 1)
  const steps = [...new Set([minBid, 1, 2, 3, 5, 8, 10, 15, 20, 25, 30, 40, 50, 75, 100].map((x) => Math.round((x * budget) / 100)))]
    .filter((a) => a >= minBid && a <= myBudgetLeft)
    .sort((a, b) => a - b)
  const ladder = steps.map((amount) => ({ amount, winChance: winAt(amount + 1) }))
  const pick = ladder.find((l) => l.winChance >= 0.6) ?? ladder.at(-1) ?? { amount: minBid, winChance: winAt(minBid) }
  return { amount: pick.amount, winChance: pick.winChance, ladder }
}

export function rankWithin(cards: PlayerCard[], id: number, pos: Position): number {
  const list = cards.filter((c) => c.position === pos).sort((a, b) => b.ros - a.ros)
  return list.findIndex((c) => c.id === id) + 1 || 99
}

export type { ClaimTarget }
