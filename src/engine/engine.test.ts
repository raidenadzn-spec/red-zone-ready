import { describe, expect, it } from 'vitest'
import type { ScoringItem } from '@shared/types'
import { optimalLineup, maxAssignment } from './lineup'
import { emptyModel, ratioAt, type Model } from './model'
import { simulateMatchup, type SimPlayer } from './montecarlo'
import { startersPerPosition } from './needs'
import { score, scoreLine } from './scoring'
import { makeRng, quantile, ratioOfSums } from './stats'
import { weekValue } from './value'
import { faabLadder, simulateWaivers } from './waivers'

// Two leagues that differ only in points per reception (stat 53).
const base: ScoringItem[] = [
  { statId: 3, points: 0.04 }, // passing yards
  { statId: 4, points: 4 }, // passing TD
  { statId: 20, points: -2 }, // interception
  { statId: 24, points: 0.1 }, // rushing yards
  { statId: 25, points: 6 },
  { statId: 42, points: 0.1 }, // receiving yards
  { statId: 43, points: 6 }
]
const onePpr = [...base, { statId: 53, points: 1 }]
const twoPpr = [...base, { statId: 53, points: 2 }]
const tePremium = [...base, { statId: 53, points: 1, pointsOverrides: { 6: 1.5 } }]

const slotWr = { '42': 70, '43': 0.5, '53': 6 }
const rbLine = { '24': 110, '25': 0.8, '53': 1, '42': 8 } // 17.6 in 1-PPR, 18.6 in 2-PPR

describe('league scoring', () => {
  it('scores the same stat line differently in a 1-PPR and a 2-PPR league', () => {
    expect(score(slotWr, onePpr)).toBeCloseTo(7 + 3 + 6, 5)
    expect(score(slotWr, twoPpr)).toBeCloseTo(7 + 3 + 12, 5)
  })

  it('changes who is more valuable when the scoring changes', () => {
    // In 1-PPR the RB is worth more; in 2-PPR the slot receiver passes him.
    expect(score(rbLine, onePpr)).toBeGreaterThan(score(slotWr, onePpr))
    expect(score(slotWr, twoPpr)).toBeGreaterThan(score(rbLine, twoPpr))
  })

  it('applies per-slot overrides such as a TE premium', () => {
    expect(score(slotWr, tePremium, 6)).toBeCloseTo(7 + 3 + 9, 5)
    expect(score(slotWr, tePremium, 4)).toBeCloseTo(7 + 3 + 6, 5)
  })

  it('lists the scoring parts, biggest first', () => {
    const parts = scoreLine(slotWr, twoPpr).parts
    expect(parts[0]).toMatchObject({ statId: 53, points: 12 })
  })

  it('treats a missing stat line as zero', () => {
    expect(score(null, onePpr)).toBe(0)
  })
})

describe('optimal lineup', () => {
  const starters = { 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 20: 6 }
  const players = [
    { playerId: 1, eligibleSlots: [0, 7, 20], value: 20 },
    { playerId: 2, eligibleSlots: [2, 3, 23, 20], value: 15 },
    { playerId: 3, eligibleSlots: [2, 3, 23, 20], value: 12 },
    { playerId: 4, eligibleSlots: [2, 3, 23, 20], value: 11 },
    { playerId: 5, eligibleSlots: [4, 3, 5, 23, 20], value: 14 },
    { playerId: 6, eligibleSlots: [4, 3, 5, 23, 20], value: 9 },
    { playerId: 7, eligibleSlots: [4, 3, 5, 23, 20], value: 10 },
    { playerId: 8, eligibleSlots: [6, 5, 23, 20], value: 8 },
    { playerId: 9, eligibleSlots: [6, 5, 23, 20], value: 3 }
  ].map((p) => ({ ...p, kickoff: null, locked: false, currentSlot: 20 }))

  it('fills every slot with the best eligible players, including FLEX', () => {
    const res = optimalLineup(players, starters)
    const ids = res.starters.map((s) => s.playerId)
    expect(new Set(ids)).toEqual(new Set([1, 2, 3, 4, 5, 7, 8]))
    expect(res.total).toBeCloseTo(20 + 15 + 12 + 14 + 10 + 8 + 11, 5)
    expect(res.bench.sort()).toEqual([6, 9])
  })

  it('keeps players whose games have started in their current slot', () => {
    const locked = players.map((p) => (p.playerId === 6 ? { ...p, locked: true, currentSlot: 4 } : p))
    const res = optimalLineup(locked, starters)
    expect(res.starters.find((s) => s.playerId === 6)?.slotId).toBe(4)
  })

  it('prefers the later game between near-equal options', () => {
    const tie = [
      { playerId: 1, eligibleSlots: [17], value: 8.0, kickoff: 1000, locked: false, currentSlot: 20 },
      { playerId: 2, eligibleSlots: [17], value: 8.05, kickoff: 1, locked: false, currentSlot: 20 }
    ]
    expect(optimalLineup(tie, { 17: 1 }).starters[0].playerId).toBe(1)
    // …but never over a clearly better player.
    tie[1].value = 9
    expect(optimalLineup(tie, { 17: 1 }).starters[0].playerId).toBe(2)
  })

  it('solves the assignment problem exactly', () => {
    const w = [
      [7, 5, 0],
      [6, 0, 4],
      [0, 3, 5]
    ]
    const a = maxAssignment(w, 3)
    const total = a.reduce((s, j, i) => s + w[i][j], 0)
    expect(total).toBe(5 + 6 + 5)
  })
})

describe('starters per position', () => {
  it('splits FLEX across RB, WR and TE', () => {
    const r = startersPerPosition({ starters: { 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 16: 1, 17: 1 } } as never)
    expect(r.RB).toBeCloseTo(2 + 1 / 3)
    expect(r.QB).toBe(1)
  })
})

function modelWith(partial: Partial<Model>): Model {
  return { ...emptyModel(), ...partial }
}

describe('week value', () => {
  const input = {
    position: 'QB' as const,
    projectedStats: { '3': 250, '4': 2 },
    espnApplied: 18,
    injuryStatus: 'ACTIVE',
    hasGame: true,
    game: { outdoor: true, windMph: 22, tempF: 40, spread: -3, impliedPoints: 24, backupQb: false, defenseRank: 15 },
    scoringItems: onePpr,
    statName: (id: number) => String(id),
    fetchedAt: 0
  }

  it('applies only enabled (calibrated and backtested) effects', () => {
    const on = modelWith({
      effects: [{ id: 'wind15:QB', label: 'Wind', position: 'QB', ratio: 0.9, lo: 0.85, hi: 0.95, n: 400, significant: true, backtestMaeDelta: -0.02, enabled: true }]
    })
    const off = modelWith({ effects: [{ ...on.effects[0], enabled: false, significant: false }] })
    expect(weekValue(input, on).median).toBeCloseTo(18 * 0.9, 5)
    expect(weekValue(input, off).median).toBeCloseTo(18, 5)
    expect(weekValue(input, off).notApplied[0]).toMatch(/Not applied/)
  })

  it('weights a questionable player by his calibrated play rate, never a silent zero', () => {
    const m = modelWith({ playProbability: { QUESTIONABLE: { p: 0.8, n: 1000 } } })
    const v = weekValue({ ...input, injuryStatus: 'QUESTIONABLE' }, m)
    expect(v.median).toBeCloseTo(18 * 0.8, 5)
    expect(v.adjustments[0].label).toMatch(/Questionable/)
  })

  it('zeroes players who are ruled out or on bye, and says why', () => {
    expect(weekValue({ ...input, injuryStatus: 'OUT' }, emptyModel()).median).toBe(0)
    const bye = weekValue({ ...input, hasGame: false }, emptyModel())
    expect(bye.median).toBe(0)
    expect(bye.adjustments[0].label).toMatch(/bye/)
  })

  it('leaves floor and ceiling unknown without a calibrated distribution', () => {
    const v = weekValue(input, emptyModel())
    expect(v.floor).toBeNull()
    expect(v.ceiling).toBeNull()
  })

  it('flags when our scoring and ESPN disagree', () => {
    expect(weekValue({ ...input, espnApplied: 30 }, emptyModel()).scoringMismatch).toBe(true)
    expect(weekValue(input, emptyModel()).scoringMismatch).toBe(false)
  })
})

describe('distributions and simulation', () => {
  const bucket = { min: 0, max: 100, n: 1000, q: Array.from({ length: 19 }, (_, i) => 0.2 + i * 0.1) }

  it('reads quantiles from the stored table', () => {
    expect(ratioAt(bucket, 0.05)).toBeCloseTo(0.2)
    expect(ratioAt(bucket, 0.5)).toBeCloseTo(1.1)
    expect(ratioAt(bucket, 0.95)).toBeCloseTo(2.0)
  })

  const player = (id: number, pts: number): SimPlayer => ({
    id,
    position: 'WR',
    team: `T${id}`,
    opponent: null,
    expectedIfPlays: pts,
    playProbability: 1,
    bucket,
    banked: 0,
    remaining: 1
  })

  it('gives even odds for identical lineups and favours the stronger one', () => {
    const m = emptyModel()
    const even = simulateMatchup([player(1, 10)], [player(2, 10)], m, 4000)
    expect(even.winProbability).toBeGreaterThan(0.45)
    expect(even.winProbability).toBeLessThan(0.55)
    const strong = simulateMatchup([player(1, 20)], [player(2, 10)], m, 4000)
    expect(strong.winProbability).toBeGreaterThan(0.7)
  })

  it('counts banked points from finished games', () => {
    const done = { ...player(1, 10), banked: 30, remaining: 0 }
    const r = simulateMatchup([done], [player(2, 10)], emptyModel(), 2000)
    expect(r.winProbability).toBeGreaterThan(0.95)
  })
})

describe('waivers', () => {
  it('a target the team ahead will surely take is never available to me', () => {
    const res = simulateWaivers(
      {
        order: [1, 2],
        myTeamId: 2,
        chances: { 1: { 100: 1, 200: 0 } },
        targets: [
          { playerId: 100, value: 10 },
          { playerId: 200, value: 6 }
        ],
        rolling: true
      },
      [100, 200],
      500
    )
    expect(res.availability[100]).toBe(0)
    expect(res.availability[200]).toBe(1)
    expect(res.expectedValue).toBeCloseTo(6)
  })

  it('builds a FAAB ladder from league bid history, or admits it has none', () => {
    const none = faabLadder([{ chance: 0.9, budgetLeft: 100 }], [0.1], 100, 0, true, 100)
    expect(none.winChance).toBeNull()
    const shares = [0.02, 0.05, 0.08, 0.1, 0.15, 0.2, 0.3]
    const ladder = faabLadder([{ chance: 0.8, budgetLeft: 100 }], shares, 100, 0, false, 100)
    expect(ladder.ladder.length).toBeGreaterThan(3)
    // Bidding more never lowers the chance of winning.
    for (let i = 1; i < ladder.ladder.length; i++) expect(ladder.ladder[i].winChance).toBeGreaterThanOrEqual(ladder.ladder[i - 1].winChance)
  })
})

describe('stats', () => {
  it('computes quantiles and a bootstrap ratio CI that contains the ratio', () => {
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3)
    const rng = makeRng(1)
    const proj = Array.from({ length: 200 }, () => 10)
    const act = proj.map(() => 8 + 4 * rng())
    const r = ratioOfSums(act, proj, makeRng(2))
    expect(r.lo).toBeLessThan(r.ratio)
    expect(r.hi).toBeGreaterThan(r.ratio)
    expect(r.ratio).toBeCloseTo(1, 1)
  })
})
