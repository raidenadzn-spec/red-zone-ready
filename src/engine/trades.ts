import type { LeagueRules } from '@shared/types'
import { rosterStrength } from './waivers'
import type { NeedRow, PlayerCard, TradeIdea } from './types'

/**
 * Trades that help both sides: one-for-one and two-for-one swaps where my starting lineup and
 * theirs both improve in rest-of-season value. Lopsided offers (one side gives up more than 20%
 * more ROS value than it gets) are never suggested. The acceptance chance is a rough estimate
 * from how much their lineup improves and whether it fills one of their top needs.
 */
export function findTrades(
  myTeamId: number,
  rosters: Record<number, number[]>,
  cards: Record<number, PlayerCard>,
  rules: LeagueRules,
  needs: Record<number, NeedRow[]>,
  limit = 6
): TradeIdea[] {
  const mine = rosters[myTeamId] ?? []
  const myBase = rosterStrength(mine, cards, rules, 'ros')
  const ideas: TradeIdea[] = []
  const tradable = (ids: number[]): number[] =>
    ids.filter((id) => cards[id] && cards[id].ros > 5 && !['INJURY_RESERVE', 'OUT'].includes(cards[id].injuryStatus))

  for (const [tid, theirs] of Object.entries(rosters)) {
    const teamId = Number(tid)
    if (teamId === myTeamId) continue
    const theirBase = rosterStrength(theirs, cards, rules, 'ros')
    const myOffers = tradable(mine)
    const theirOffers = tradable(theirs)
    const combos: { give: number[]; get: number[] }[] = []
    for (const g of myOffers) for (const r of theirOffers) combos.push({ give: [g], get: [r] })
    for (let i = 0; i < myOffers.length; i++)
      for (let j = i + 1; j < myOffers.length; j++) for (const r of theirOffers) combos.push({ give: [myOffers[i], myOffers[j]], get: [r] })
    for (const c of combos) {
      const giveVal = c.give.reduce((s, id) => s + cards[id].ros, 0)
      const getVal = c.get.reduce((s, id) => s + cards[id].ros, 0)
      if (Math.max(giveVal, getVal) > 1.2 * Math.min(giveVal, getVal)) continue
      const myAfter = rosterStrength([...mine.filter((id) => !c.give.includes(id)), ...c.get], cards, rules, 'ros')
      const theirAfter = rosterStrength([...theirs.filter((id) => !c.get.includes(id)), ...c.give], cards, rules, 'ros')
      const myGain = myAfter - myBase
      const theirGain = theirAfter - theirBase
      if (myGain <= 1 || theirGain <= 0.5) continue
      const theirTopNeeds = (needs[teamId] ?? []).slice(0, 2).map((n) => n.position)
      const fillsNeed = c.give.some((id) => theirTopNeeds.includes(cards[id].position))
      const x = -1 + 0.08 * theirGain + (fillsNeed ? 0.8 : 0) - 0.04 * Math.max(0, myGain - theirGain)
      const acceptChance = 1 / (1 + Math.exp(-x))
      const why = [
        `Your lineup gains ${myGain.toFixed(1)} rest-of-season points, theirs gains ${theirGain.toFixed(1)}`,
        fillsNeed ? `Fills their top need (${theirTopNeeds.join(', ')})` : `Uses your depth at ${cards[c.give[0]].position}`
      ]
      ideas.push({ teamId, give: c.give, get: c.get, myGain, theirGain, acceptChance, why })
    }
  }
  ideas.sort((a, b) => b.myGain * b.acceptChance - a.myGain * a.acceptChance)
  const seen = new Set<string>()
  return ideas.filter((i) => {
    const key = `${i.teamId}:${i.get.join(',')}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, limit)
}
