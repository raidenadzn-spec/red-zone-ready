import { IR_SLOT, NON_STARTING, POSITION_SLOT, POSITIONS, SLOT, STAT_NAME, type Position } from '@shared/espn'
import type { Player, RosterEntry } from '@shared/types'
import { optimalLineup, type LineupCandidate } from './lineup'
import { residualFor, type Model } from './model'
import { simulateMatchup, type SimPlayer } from './montecarlo'
import { startersPerPosition, teamNeeds } from './needs'
import { score } from './scoring'
import { round } from './stats'
import { findTrades } from './trades'
import type {
  ClaimTarget,
  CompetitionRow,
  FreeAgent,
  LeagueAnalysis,
  LeagueData,
  LineupChange,
  LineupRow,
  PlayerCard
} from './types'
import { labelStatus, weekValue } from './value'
import { bestClaimOrder, claimChance, faabLadder, pastBidShares, rankWithin, rosterGain, type WaiverSimInput } from './waivers'

/** Weight on fantasy-playoff weeks in rest-of-season value (they decide titles). */
export const PLAYOFF_WEIGHT = 1.5

export function analyzeLeague(data: LeagueData, model: Model, leagueName: string): LeagueAnalysis {
  const { rules, week } = data
  const lastWeek = Math.max(week, ...rules.playoffWeeks, rules.regularSeasonWeeks)
  const isPlayoffs = week > rules.regularSeasonWeeks
  const teamByPro = new Map(data.proTeams.map((t) => [t.id, t]))
  const teamName = (id: number | null | undefined): string => data.teams.find((t) => t.id === id)?.name ?? 'A team'

  // ---------- player cards ----------
  const onTeam = new Map<number, number>()
  const all = new Map<number, { player: Player; fa: FreeAgent | null }>()
  for (const [tid, roster] of Object.entries(data.rosters))
    for (const r of roster) {
      onTeam.set(r.player.id, Number(tid))
      all.set(r.player.id, { player: r.player, fa: null })
    }
  for (const fa of data.freeAgents) if (!all.has(fa.player.id)) all.set(fa.player.id, { player: fa.player, fa })
  const playerOf = (id: number): Player | undefined => all.get(id)?.player

  const cards: Record<number, PlayerCard> = {}
  for (const { player, fa } of all.values()) cards[player.id] = makeCard(player, fa, onTeam.get(player.id) ?? null)
  for (const c of Object.values(cards)) c.reasons = buildReasons(c, data, playerOf(c.id)?.proTeamId ?? -1)

  function makeCard(p: Player, fa: FreeAgent | null, teamId: number | null): PlayerCard {
    const game = data.games[p.proTeamId] ?? null
    const defenseRank = game ? data.defenseRanks[game.opponent]?.[p.position] ?? null : null
    const context = game ? { ...game.context, defenseRank } : null
    const wk = p.weeks[week]
    const wv = weekValue(
      {
        position: p.position,
        projectedStats: wk?.projected ?? null,
        espnApplied: wk?.espnProjectedTotal ?? null,
        injuryStatus: p.injuryStatus,
        hasGame: !!game,
        game: context,
        scoringItems: rules.scoringItems,
        statName: (id) => STAT_NAME[id] ?? `Stat ${id}`,
        fetchedAt: data.fetchedAt
      },
      model
    )
    if (game?.weather)
      wv.sources.push({ source: 'Open-Meteo', label: 'Kickoff forecast', value: game.weather.summary, fetchedAt: game.weather.fetchedAt })
    if (game && game.context.spread !== null)
      wv.sources.push({
        source: 'Vegas',
        label: 'Team spread / implied points',
        value: `${fmtSpread(game.context.spread)} / ${round(game.context.impliedPoints ?? 0)}`,
        fetchedAt: game.spreadFetchedAt
      })
    if (defenseRank)
      wv.sources.push({
        source: 'nflverse',
        label: `${game?.opponent} defense rank vs ${p.position}s, adjusted for opponents (1 = gives up the most)`,
        value: `${defenseRank} of 32`,
        fetchedAt: null
      })
    const usage = data.usage[p.id] ?? null
    if (usage)
      wv.sources.push({
        source: 'nflverse',
        label: `Usage (${usage.metric}): last 3 games vs season`,
        value: `${round(usage.last3)} vs ${round(usage.season)}`,
        fetchedAt: null
      })

    // Rest of season: this week's value, then ESPN's rest-of-season projection per remaining game.
    // (In season, ESPN's season projection covers the games still to play, this week included.)
    const team = teamByPro.get(p.proTeamId)
    const gamesLeft = team
      ? Object.entries(team.games).reduce((s, [w, g]) => s + (Number(w) >= week ? g.length : 0), 0)
      : 0
    const seasonRate = gamesLeft ? score(p.seasonProjected, rules.scoringItems) / gamesLeft : 0
    let ros = 0
    let rosWeeks = 0
    for (let w = week; w <= lastWeek; w++) {
      const hasGame = w === week ? !!game : !!team?.games[w]?.length
      if (!hasGame) continue
      const weight = rules.playoffWeeks.includes(w) ? PLAYOFF_WEIGHT : 1
      ros += weight * (w === week ? wv.median : seasonRate)
      rosWeeks += 1
    }

    return {
      id: p.id,
      name: p.name,
      position: p.position,
      team: p.team,
      opponent: game?.opponent ?? null,
      home: game?.home ?? null,
      kickoff: game?.kickoff ?? null,
      injuryStatus: p.injuryStatus,
      eligibleSlots: p.eligibleSlots,
      onTeamId: teamId,
      faStatus: fa?.status ?? null,
      waiverClears: fa?.waiverClears ?? null,
      week: wv,
      ros,
      rosWeeks,
      reasons: [],
      weatherBadge: game?.weather && game.context.outdoor && notableWeather(game.weather) ? game.weather.summary : null,
      last4: data.recentPoints[p.id] ?? [],
      defenseRank,
      usage,
      percentOwned: p.percentOwned,
      sleeperAdds: data.sleeperAdds[p.id] ?? null,
      live:
        game && game.state !== 'pre'
          ? { state: game.state, points: p.weeks[week]?.actual ? score(p.weeks[week].actual, rules.scoringItems, POSITION_SLOT[p.position]) : null }
          : null
    }
  }

  // ---------- my lineup ----------
  const myRoster = data.rosters[data.myTeamId] ?? []
  const toCandidate = (r: RosterEntry): LineupCandidate => {
    const g = data.games[r.player.proTeamId]
    return {
      playerId: r.player.id,
      eligibleSlots: r.player.eligibleSlots,
      value: cards[r.player.id].week.median,
      kickoff: g?.kickoff ?? null,
      locked: r.player.locked || (g ? g.state !== 'pre' : false),
      currentSlot: r.slotId
    }
  }
  const rec = optimalLineup(myRoster.filter((r) => r.slotId !== IR_SLOT).map(toCandidate), rules.starters)
  const current = currentLineup(myRoster, cards)
  const recommended: LineupRow[] = rec.starters.map((s) => ({ slotId: s.slotId, slot: s.slot, playerId: s.playerId, value: s.value }))
  const changes = lineupChanges(recommended, current, cards)

  // ---------- opponent ----------
  const matchup =
    data.matchups.find((m) => m.scoringPeriods.includes(week) && (m.home.teamId === data.myTeamId || m.away?.teamId === data.myTeamId)) ?? null
  const opponentId = matchup ? (matchup.home.teamId === data.myTeamId ? matchup.away?.teamId ?? null : matchup.home.teamId) : null
  const oppRoster = opponentId !== null ? data.rosters[opponentId] ?? [] : []
  const opponentLineup = currentLineup(oppRoster, cards)
  const opponentProjected = opponentLineup.reduce((s, r) => s + r.value, 0)
  const edges = recommended.map((r, i) => ({ slot: r.slot, mine: r.value, theirs: opponentLineup[i]?.value ?? 0 }))

  // ---------- win probability ----------
  const livePoints = new Map<number, number>()
  if (matchup)
    for (const side of [matchup.home, matchup.away])
      for (const l of side?.lineup ?? []) if (l.points !== null) livePoints.set(l.playerId, l.points)
  // ESPN's matchup scores are the official numbers for rostered players.
  for (const [id, pts] of livePoints) if (cards[id]?.live) cards[id].live!.points = pts
  const toSim = (id: number): SimPlayer => {
    const c = cards[id]
    const g = data.games[playerOf(id)?.proTeamId ?? -1]
    const started = !!g && g.state !== 'pre'
    const ifPlays = c.week.playProbability > 0 ? c.week.median / c.week.playProbability : 0
    return {
      id,
      position: c.position,
      team: c.team,
      opponent: c.opponent,
      expectedIfPlays: ifPlays,
      playProbability: started && livePoints.has(id) ? 1 : c.week.playProbability,
      bucket: residualFor(model, c.position, ifPlays),
      banked: started ? livePoints.get(id) ?? 0 : 0,
      remaining: g ? (g.state === 'pre' ? 1 : g.remaining) : 0
    }
  }
  const mineIds = recommended.map((r) => r.playerId).filter((x): x is number => x !== null)
  const theirIds = opponentLineup.map((r) => r.playerId).filter((x): x is number => x !== null)
  // Without calibrated outcome ranges every simulated game is identical, so the result would be a
  // false 0% or 100%: show "—" instead.
  const hasRanges = Object.values(model.residuals).some((b) => b.length > 0)
  const win = hasRanges && opponentId !== null && mineIds.length ? simulateMatchup(mineIds.map(toSim), theirIds.map(toSim), model) : null
  const strategy = win ? strategyFor(win.winProbability, myRoster, recommended, cards) : null

  // ---------- needs ----------
  const rosterIds: Record<number, number[]> = {}
  for (const [tid, roster] of Object.entries(data.rosters)) rosterIds[Number(tid)] = roster.map((r) => r.player.id)
  const byeSoon = (id: number): boolean => {
    const t = teamByPro.get(playerOf(id)?.proTeamId ?? -1)
    return !!t && [week, week + 1].some((w) => w <= lastWeek && !t.games[w]?.length)
  }
  const needs = teamNeeds(rosterIds, cards, rules, byeSoon)

  // ---------- waivers ----------
  const myIds = rosterIds[data.myTeamId] ?? []
  const rosterSize = Object.values(rules.starters).reduce((s, n) => s + n, 0) + rules.benchCount
  const hasOpenSpot = myRoster.filter((r) => r.slotId !== IR_SLOT).length < rosterSize
  const protectedIds = new Set(
    recommended.map((r) => r.playerId).filter((x): x is number => x !== null && cards[x].week.median > 0)
  )
  const faCards = data.freeAgents.map((f) => cards[f.player.id]).filter(Boolean)
  const gains = new Map<number, ReturnType<typeof rosterGain>>()
  const byPosition = {} as Record<Position, number[]>
  for (const pos of POSITIONS) {
    const pool = faCards
      .filter((c) => c.position === pos)
      .sort((a, b) => b.ros - a.ros)
      .slice(0, 25)
    for (const c of pool) gains.set(c.id, rosterGain(myIds, c, cards, rules, protectedIds, hasOpenSpot))
    byPosition[pos] = pool
      .sort((a, b) => gainScore(gains.get(b.id)) - gainScore(gains.get(a.id)))
      .slice(0, 5)
      .map((c) => c.id)
  }
  const targets = [...gains.entries()]
    .filter(([, g]) => g.gainRos + g.gainWeek > 0.5)
    .sort((a, b) => gainScore(b[1]) - gainScore(a[1]))
    .slice(0, 8)

  const recentAdds = (teamId: number): number =>
    data.transactions.filter(
      (t) => t.teamId === teamId && t.items.some((i) => i.type === 'ADD') && data.fetchedAt - t.proposedDate < 28 * 86400_000
    ).length
  const myTeam = data.teams.find((t) => t.id === data.myTeamId)
  const isFaab = rules.waiver.type === 'FAAB'
  const budget = rules.waiver.budget ?? 100
  const faabLeft = (teamId: number): number | null => {
    const t = data.teams.find((x) => x.id === teamId)
    return isFaab && t && t.faabSpent !== null ? budget - t.faabSpent : null
  }
  const chances: Record<number, Record<number, number>> = {}
  for (const t of data.teams) {
    if (t.id === data.myTeamId) continue
    chances[t.id] = {}
    for (const [pid] of targets) {
      const c = cards[pid]
      chances[t.id][pid] = claimChance(
        needs[t.id]?.find((n) => n.position === c.position),
        recentAdds(t.id),
        rankWithin(faCards, pid, c.position),
        c.sleeperAdds
      )
    }
  }
  const order = data.teams
    .filter((t) => t.waiverRank !== null)
    .sort((a, b) => (a.waiverRank ?? 99) - (b.waiverRank ?? 99))
    .map((t) => t.id)
  const myPick = myTeam?.waiverRank ?? null
  const ahead = isFaab
    ? data.teams.filter((t) => t.id !== data.myTeamId).map((t) => t.id)
    : order.slice(0, Math.max(0, order.indexOf(data.myTeamId)))

  let plan: ClaimTarget[] = []
  const alerts: string[] = []
  const shares = isFaab ? pastBidShares(data.transactions, budget) : []
  if (targets.length) {
    let orderIds = targets.map(([id]) => id)
    let availability: Record<number, number> = {}
    if (!isFaab && order.includes(data.myTeamId)) {
      const input: WaiverSimInput = {
        order,
        myTeamId: data.myTeamId,
        chances,
        targets: targets.map(([id, g]) => ({ playerId: id, value: gainScore(g) })),
        rolling: rules.waiver.orderStyle !== 'reset'
      }
      const best = bestClaimOrder(input)
      orderIds = best.order
      availability = best.availability
      const top = targets[0][0]
      if (orderIds[0] !== top) {
        const threat = ahead.map((t) => ({ t, p: chances[t]?.[top] ?? 0 })).sort((a, b) => b.p - a.p)[0]
        alerts.push(
          `You pick ${ordinal(myPick)}. ${teamName(threat?.t)} picks ahead of you, needs a ${cards[top].position} and will likely claim ${cards[top].name} (about ${pct(threat?.p ?? 0)}). Make ${cards[orderIds[0]].name} your #1 claim: that order gets you the most expected value.`
        )
      }
    }
    plan = orderIds.slice(0, 6).map((id) => {
      const g = gains.get(id)!
      const c = cards[id]
      const threats = ahead
        .map((t) => ({ teamId: t, chance: chances[t]?.[id] ?? 0 }))
        .filter((x) => x.chance >= 0.2)
        .sort((a, b) => b.chance - a.chance)
      let bid: ClaimTarget['bid'] = null
      if (isFaab) {
        const rivals = data.teams
          .filter((t) => t.id !== data.myTeamId)
          .map((t) => ({ chance: chances[t.id]?.[id] ?? 0, budgetLeft: faabLeft(t.id) ?? budget }))
        bid = faabLadder(rivals, shares, budget, rules.waiver.minBid ?? 0, rankWithin(faCards, id, c.position) <= 3, faabLeft(data.myTeamId) ?? budget)
      }
      let blocking: string | null = null
      if (isPlayoffs && opponentId !== null) {
        const oppNeed = needs[opponentId]?.find((n) => n.position === c.position)
        if (oppNeed && oppNeed.score > 0.2) {
          const theirGain = rosterGain(rosterIds[opponentId] ?? [], c, cards, rules, new Set(), true).gainWeek
          if (theirGain > 1)
            blocking = `Also keeps him away from ${teamName(opponentId)}, your opponent, who needs a ${c.position} (+${theirGain.toFixed(1)} for them)`
        }
      }
      return {
        playerId: id,
        dropId: g.dropId,
        gainWeek: g.gainWeek,
        gainRos: g.gainRos,
        availability: isFaab ? null : c.faStatus === 'FREEAGENT' ? 1 : availability[id] ?? null,
        bid,
        threats,
        blocking
      }
    })
    if (!isFaab && plan[0] && alerts.length === 0) {
      const t = plan[0].threats[0]
      if (t && t.chance >= 0.35)
        alerts.push(
          `${teamName(t.teamId)} picks ahead of you and needs a ${cards[plan[0].playerId].position}: about ${pct(t.chance)} chance they claim ${cards[plan[0].playerId].name}. Keep your backups in this order.`
        )
    }
    if (isFaab && (faabLeft(data.myTeamId) ?? budget) <= (rules.waiver.minBid ?? 0) + 1)
      alerts.push('Your FAAB budget is nearly gone. Lean on $0 claims and add free agents right after waivers clear.')
  }

  const competition: CompetitionRow[] = ahead.map((t) => ({
    teamId: t,
    pick: data.teams.find((x) => x.id === t)?.waiverRank ?? null,
    faabLeft: faabLeft(t),
    needs: (needs[t] ?? []).slice(0, 3),
    likelyTargets: targets
      .map(([pid]) => ({ playerId: pid, chance: chances[t]?.[pid] ?? 0 }))
      .filter((x) => x.chance >= 0.25)
      .sort((a, b) => b.chance - a.chance)
      .slice(0, 3)
  }))

  // ---------- trades, handcuffs, streamers, byes ----------
  const trades = findTrades(data.myTeamId, rosterIds, cards, rules, needs)
  const handcuffs = myIds
    .map((id) => cards[id])
    .filter((c) => c.position === 'RB')
    .sort((a, b) => b.ros - a.ros)
    .slice(0, 2)
    .flatMap((starter) => {
      const backup = faCards.filter((c) => c.position === 'RB' && c.team === starter.team).sort((a, b) => b.ros - a.ros)[0]
      return backup
        ? [{ starterId: starter.id, backupId: backup.id, note: `${backup.name} backs up ${starter.name} and is available: insurance for the playoff weeks` }]
        : []
    })
  const streamers = (['D/ST', 'K'] as const).map((pos) => ({
    position: pos,
    rows: faCards
      .filter((c) => c.position === pos)
      .sort((a, b) => b.week.median - a.week.median)
      .slice(0, 5)
      .map((c) => {
        const t = teamByPro.get(playerOf(c.id)?.proTeamId ?? -1)
        const perGame = c.rosWeeks ? c.ros / c.rosWeeks : null
        const weeks = [week, week + 1, week + 2]
          .filter((w) => w <= lastWeek)
          .map((w) => {
            const g = t?.games[w]?.[0]
            const oppId = g ? (g.homeTeamId === t?.id ? g.awayTeamId : g.homeTeamId) : null
            return {
              week: w,
              opponent: oppId ? teamByPro.get(oppId)?.abbrev ?? '—' : 'Bye',
              value: !g ? 0 : w === week ? c.week.median : perGame
            }
          })
        return { playerId: c.id, weeks }
      })
  }))
  const perPos = startersPerPosition(rules)
  const byePlanner: LeagueAnalysis['byePlanner'] = []
  for (let w = week; w <= lastWeek; w++) {
    const gaps = POSITIONS.filter((p) => perPos[p] > 0).flatMap((pos) => {
      const need = dedicatedSlots(rules.starters, pos)
      if (!need) return []
      const have = myRoster.filter((r) => {
        const c = cards[r.player.id]
        const t = teamByPro.get(r.player.proTeamId)
        return c.position === pos && r.slotId !== IR_SLOT && !['OUT', 'INJURY_RESERVE'].includes(c.injuryStatus) && !!t?.games[w]?.length
      }).length
      return have < need ? [{ position: pos, have, need }] : []
    })
    byePlanner.push({ week: w, isPlayoff: rules.playoffWeeks.includes(w), gaps })
  }

  // ---------- standings, scouting, recap, transactions, injuries ----------
  const standings = [...data.teams]
    .sort((a, b) => (a.playoffSeed ?? 99) - (b.playoffSeed ?? 99) || b.wins - a.wins || b.pointsFor - a.pointsFor)
    .map((t) => ({ teamId: t.id, record: recordOf(t), pointsFor: t.pointsFor, seed: t.playoffSeed }))

  const scoutingNotes: string[] = []
  if (opponentId !== null) {
    const oppBest = optimalLineup(oppRoster.filter((r) => r.slotId !== IR_SLOT).map(toCandidate), rules.starters)
    const left = oppBest.total - opponentProjected
    if (left > 3) scoutingNotes.push(`Their current lineup leaves about ${left.toFixed(1)} projected points on the bench. Expect changes before kickoff.`)
    for (const r of opponentLineup) {
      const c = r.playerId ? cards[r.playerId] : null
      if (!c) continue
      if (c.injuryStatus !== 'ACTIVE' && c.injuryStatus !== 'NORMAL')
        scoutingNotes.push(`${c.name} (${c.position}) is ${labelStatus(c.injuryStatus).toLowerCase()}.`)
      if (!c.opponent) scoutingNotes.push(`${c.name} is on bye but still in their lineup.`)
    }
    const empty = opponentLineup.filter((r) => r.playerId === null).length
    if (empty) scoutingNotes.push(`${empty} empty starting slot${empty > 1 ? 's' : ''} in their lineup.`)
  }

  const prev =
    data.matchups.find((m) => m.scoringPeriods.includes(week - 1) && !m.scoringPeriods.includes(week) && (m.home.teamId === data.myTeamId || m.away?.teamId === data.myTeamId)) ?? null
  let recap: LeagueAnalysis['recap'] = null
  if (prev) {
    const mySide = prev.home.teamId === data.myTeamId ? prev.home : prev.away
    const theirSide = prev.home.teamId === data.myTeamId ? prev.away : prev.home
    let optimal: number | null = null
    if (mySide && mySide.lineup.length && mySide.lineup.every((l) => l.points !== null)) {
      optimal = optimalLineup(
        mySide.lineup
          .filter((l) => l.slotId !== IR_SLOT)
          .map((l) => ({
            playerId: l.playerId,
            eligibleSlots: cards[l.playerId]?.eligibleSlots ?? [l.slotId],
            value: l.points ?? 0,
            kickoff: null,
            locked: false,
            currentSlot: l.slotId
          })),
        rules.starters
      ).total
    }
    recap = {
      week: week - 1,
      myPoints: mySide?.points ?? null,
      theirPoints: theirSide?.points ?? null,
      optimalPoints: optimal,
      benchLeft: optimal !== null && mySide && mySide.points !== null ? Math.max(0, optimal - mySide.points) : null,
      final: prev.winner !== 'UNDECIDED'
    }
  }

  const transactions = data.transactions
    .filter((t) => t.status === 'EXECUTED' || t.status.startsWith('FAILED'))
    .sort((a, b) => (b.processDate ?? b.proposedDate) - (a.processDate ?? a.proposedDate))
    .slice(0, 60)
    .map((t) => ({
      id: t.id,
      date: t.processDate ?? t.proposedDate,
      teamId: t.teamId,
      type: t.type,
      adds: t.items.filter((i) => i.type === 'ADD').map((i) => i.playerId),
      drops: t.items.filter((i) => i.type === 'DROP').map((i) => i.playerId),
      bid: t.bidAmount,
      status: t.status
    }))

  const hurt = (id: number): boolean => !!cards[id] && !['ACTIVE', 'NORMAL'].includes(cards[id].injuryStatus)
  const injuries: LeagueAnalysis['injuries'] = [
    ...myIds.filter(hurt).map((id) => ({ playerId: id, status: cards[id].injuryStatus, side: 'mine' as const })),
    ...theirIds.filter(hurt).map((id) => ({ playerId: id, status: cards[id].injuryStatus, side: 'opponent' as const })),
    ...plan
      .map((p) => p.playerId)
      .filter(hurt)
      .map((id) => ({ playerId: id, status: cards[id].injuryStatus, side: 'target' as const }))
  ]

  // Keep only the players the UI can show, so the snapshot stays small.
  const keep = new Set<number>([
    ...Object.values(rosterIds).flat(),
    ...Object.values(byPosition).flat(),
    ...plan.flatMap((p) => [p.playerId, p.dropId ?? -1]),
    ...streamers.flatMap((s) => s.rows.map((r) => r.playerId)),
    ...handcuffs.map((h) => h.backupId)
  ])
  for (const t of data.transactions) for (const i of t.items) keep.add(i.playerId)
  for (const c of faCards) if (c.faStatus === 'WAIVERS' || (c.sleeperAdds ?? 0) > 0) keep.add(c.id)
  const slim: Record<number, PlayerCard> = {}
  for (const id of keep) if (cards[id]) slim[id] = cards[id]

  const teams: LeagueAnalysis['teams'] = {}
  for (const t of data.teams)
    teams[t.id] = {
      id: t.id,
      name: t.name,
      abbrev: t.abbrev,
      record: recordOf(t),
      pointsFor: t.pointsFor,
      seed: t.playoffSeed,
      waiverRank: t.waiverRank,
      faabLeft: faabLeft(t.id),
      logo: t.logo
    }

  return {
    leagueId: data.leagueId,
    leagueName,
    season: data.season,
    week,
    isPlayoffs,
    myTeamId: data.myTeamId,
    opponentId,
    teams,
    players: slim,
    lineup: {
      recommended,
      current,
      changes,
      projectedRecommended: rec.total,
      projectedCurrent: current.reduce((s, r) => s + r.value, 0)
    },
    opponentLineup,
    opponentProjected,
    edges,
    win,
    strategy,
    waivers: {
      byPosition,
      plan,
      competition,
      alerts,
      myPick,
      faabLeft: faabLeft(data.myTeamId),
      rules: rules.waiver,
      bidHistoryCount: shares.length
    },
    needs,
    trades,
    handcuffs,
    streamers,
    byePlanner,
    standings,
    scouting: { notes: scoutingNotes },
    recap,
    transactions,
    injuries,
    fetchedAt: data.fetchedAt,
    simulation: { mine: mineIds, theirs: theirIds }
  }
}

function recordOf(t: { wins: number; losses: number; ties: number }): string {
  return `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ''}`
}

function gainScore(g: { gainWeek: number; gainRos: number } | undefined): number {
  return g ? g.gainRos + g.gainWeek : -Infinity
}

function dedicatedSlots(starters: Record<number, number>, pos: Position): number {
  const id = { QB: 0, RB: 2, WR: 4, TE: 6, K: 17, 'D/ST': 16 }[pos]
  return starters[id] ?? 0
}

function currentLineup(roster: RosterEntry[], cards: Record<number, PlayerCard>): LineupRow[] {
  return roster
    .filter((r) => !NON_STARTING.has(r.slotId))
    .sort((a, b) => a.slotId - b.slotId)
    .map((r) => ({
      slotId: r.slotId,
      slot: SLOT[r.slotId] ?? String(r.slotId),
      playerId: r.player.id,
      value: cards[r.player.id]?.week.median ?? 0
    }))
}

export function lineupChanges(rec: LineupRow[], cur: LineupRow[], cards: Record<number, PlayerCard>): LineupChange[] {
  const recIds = new Set(rec.map((r) => r.playerId))
  const curIds = new Set(cur.map((r) => r.playerId))
  const ins = rec.filter((r) => r.playerId !== null && !curIds.has(r.playerId))
  const outs = cur.filter((r) => r.playerId !== null && !recIds.has(r.playerId))
  return ins
    .map((r) => {
      const c = cards[r.playerId as number]
      const i = outs.findIndex((o) => cards[o.playerId as number]?.eligibleSlots.includes(r.slotId))
      const out = i >= 0 ? outs.splice(i, 1)[0] : outs.shift()
      const sitCard = out?.playerId ? cards[out.playerId] : null
      const gain = c.week.median - (sitCard?.week.median ?? 0)
      return {
        start: c.id,
        sit: sitCard?.id ?? null,
        slot: r.slot,
        gain,
        text: sitCard
          ? `Start ${c.name} over ${sitCard.name}: +${gain.toFixed(1)} projected`
          : `Start ${c.name} at ${r.slot}: +${gain.toFixed(1)} projected`
      }
    })
    .sort((a, b) => b.gain - a.gain)
}

function strategyFor(
  p: number,
  roster: RosterEntry[],
  rec: LineupRow[],
  cards: Record<number, PlayerCard>
): LeagueAnalysis['strategy'] {
  const starters = new Set(rec.map((r) => r.playerId))
  const bench = roster.map((r) => cards[r.player.id]).filter((c) => c && !starters.has(c.id) && c.week.median > 0)
  const starterCards = rec.map((r) => (r.playerId ? cards[r.playerId] : null))
  if (p < 0.4) {
    const swaps = rec.flatMap((r) => {
      const s = r.playerId ? cards[r.playerId] : null
      if (!s || s.week.ceiling === null) return []
      return bench
        .filter(
          (b) =>
            b.eligibleSlots.includes(r.slotId) &&
            b.week.ceiling !== null &&
            b.week.ceiling > (s.week.ceiling as number) + 2 &&
            s.week.median - b.week.median < 2
        )
        .map((b) => `${b.name} over ${s.name} (ceiling ${b.week.ceiling?.toFixed(1)} vs ${s.week.ceiling?.toFixed(1)})`)
    })
    const qb = starterCards.find((c) => c?.position === 'QB')
    const stack = qb ? starterCards.filter((c) => c && c.team === qb.team && c.id !== qb.id) : []
    return {
      mode: 'upside',
      text: `You're the underdog (${Math.round(p * 100)}% to win), so take on upside.${
        stack.length ? ` Your ${qb?.name} + ${stack.map((s) => s?.name).join(', ')} stack helps: they score together.` : ''
      }${swaps.length ? ` Consider ${swaps.slice(0, 2).join('; ')}.` : ''}`
    }
  }
  if (p > 0.65) {
    const swaps = rec.flatMap((r) => {
      const s = r.playerId ? cards[r.playerId] : null
      if (!s || s.week.floor === null) return []
      return bench
        .filter(
          (b) =>
            b.eligibleSlots.includes(r.slotId) &&
            b.week.floor !== null &&
            (b.week.floor as number) > (s.week.floor as number) + 2 &&
            s.week.median - b.week.median < 1.5
        )
        .map((b) => `${b.name} over ${s.name} (floor ${b.week.floor?.toFixed(1)} vs ${s.week.floor?.toFixed(1)})`)
    })
    return {
      mode: 'safe',
      text: `You're favored (${Math.round(p * 100)}% to win), so play it safe and cut risk.${
        swaps.length ? ` Consider ${swaps.slice(0, 2).join('; ')}.` : ' Your lineup already has the steadiest options.'
      }`
    }
  }
  return { mode: 'neutral', text: `It's close (${Math.round(p * 100)}% to win). Start the highest projections.` }
}

function buildReasons(c: PlayerCard, data: LeagueData, proTeamId: number): string[] {
  const out: string[] = []
  const wv = c.week
  for (const a of wv.adjustments) {
    if (a.ratio === 0) out.push(a.label)
    else if (Math.abs(a.ratio - 1) >= 0.02)
      out.push(`${a.label}: ${a.ratio > 1 ? '+' : ''}${Math.round((a.ratio - 1) * 100)}% vs projection historically`)
  }
  const recent = c.last4.filter((x): x is number => x !== null)
  if (recent.length >= 3 && wv.base > 0) {
    const avg = recent.reduce((s, x) => s + x, 0) / recent.length
    if (avg > wv.base * 1.3) out.push(`On a roll: ${avg.toFixed(1)} pts a game over the last ${recent.length} weeks`)
    if (avg < wv.base * 0.6) out.push(`Slumping: ${avg.toFixed(1)} pts a game over the last ${recent.length} weeks`)
  }
  const g = data.games[proTeamId]
  const rank = c.defenseRank
  if (c.usage && c.usage.season > 0) {
    const ch = c.usage.last3 / c.usage.season
    if (ch >= 1.25) out.push(`Bigger role: ${c.usage.metric} up to ${round(c.usage.last3)} over the last 3 games (season ${round(c.usage.season)})`)
    if (ch <= 0.75) out.push(`Smaller role: ${c.usage.metric} down to ${round(c.usage.last3)} over the last 3 games (season ${round(c.usage.season)})`)
  }
  if (rank && rank <= 5) out.push(`Faces the ${ordinal(rank)}-most generous defense to ${c.position}s (adjusted for opponents)`)
  if (rank && rank >= 28) out.push(`Faces a top-5 defense against ${c.position}s (adjusted for opponents)`)
  const w = g?.weather
  if (g?.context.outdoor && w?.windMph && w.windMph >= 15 && !wv.adjustments.some((a) => a.label.startsWith('Wind')))
    out.push(`Wind ${Math.round(w.windMph)} mph at kickoff`)
  if (wv.scoringMismatch) out.push(`Check: our scoring gives ${wv.base.toFixed(1)}, ESPN shows ${wv.espnApplied?.toFixed(1)}`)
  if (!out.length && wv.median > 0) out.push(`Projected ${wv.median.toFixed(1)} in your league's scoring`)
  return out.slice(0, 3)
}

function fmtSpread(s: number): string {
  return s > 0 ? `+${s}` : String(s)
}

function pct(p: number): string {
  return `${Math.round(p * 100)}%`
}

export function ordinal(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—'
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

/** Weather worth a badge: windy, freezing, or wet. Calm, mild games get none. */
export function notableWeather(w: { windMph: number | null; gustMph: number | null; tempF: number | null; precipIn: number | null }): boolean {
  return (w.windMph ?? 0) >= 12 || (w.gustMph ?? 0) >= 25 || (w.tempF !== null && w.tempF <= 32) || (w.precipIn ?? 0) >= 0.05
}
