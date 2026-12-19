/**
 * Pure parsers for ESPN fantasy API responses. No Electron imports, so the calibration script
 * and the tests can use them too. Every field is read defensively: ESPN's private API has no
 * published schema, and a missing field becomes null/"unknown", never an invented value.
 */
import { BENCH_SLOT, IR_SLOT, NON_STARTING, POSITION } from '@shared/espn'
import type {
  LeagueRules,
  Matchup,
  MatchupSide,
  Player,
  PlayerWeek,
  ProGame,
  ProTeam,
  RosterEntry,
  ScoringItem,
  StatLine,
  TeamInfo,
  Transaction,
  WaiverRules
} from '@shared/types'

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any

const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null)
const DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']

export function parseSeasons(json: J): { season: number; currentWeek: number } | null {
  const list: J[] = Array.isArray(json) ? json : []
  const active = list.filter((s) => s?.active).sort((a, b) => b.id - a.id)
  const s = active[0] ?? list.sort((a, b) => b.id - a.id)[0]
  if (!s) return null
  return { season: s.id, currentWeek: s.currentScoringPeriod?.id ?? 1 }
}

export function parseProTeams(json: J): ProTeam[] {
  const teams: J[] = json?.settings?.proTeams ?? []
  return teams
    .filter((t) => t.id !== 0)
    .map((t) => {
      const games: Record<number, ProGame[]> = {}
      for (const [week, list] of Object.entries<J[]>(t.proGamesByScoringPeriod ?? {})) {
        games[Number(week)] = (list ?? []).map((g) => ({
          id: g.id,
          week: Number(week),
          date: g.date,
          homeTeamId: g.homeProTeamId,
          awayTeamId: g.awayProTeamId
        }))
      }
      return { id: t.id, abbrev: String(t.abbrev ?? '').toUpperCase(), name: `${t.location ?? ''} ${t.name ?? ''}`.trim(), byeWeek: t.byeWeek ?? 0, games }
    })
}

export function parseRules(json: J): LeagueRules {
  const st = json?.settings ?? {}
  const scoringItems: ScoringItem[] = (st.scoringSettings?.scoringItems ?? []).map((i: J) => {
    const overrides: Record<number, number> = {}
    for (const [k, v] of Object.entries<J>(i.pointsOverrides ?? {})) if (num(v) !== null) overrides[Number(k)] = v
    return {
      statId: i.statId,
      points: i.points ?? 0,
      ...(Object.keys(overrides).length ? { pointsOverrides: overrides } : {}),
      ...(i.isReverseItem ? { isReverseItem: true } : {})
    }
  })
  const slotCounts: Record<number, number> = {}
  let benchCount = 0
  let irCount = 0
  for (const [k, v] of Object.entries<J>(st.rosterSettings?.lineupSlotCounts ?? {})) {
    const id = Number(k)
    if (!v) continue
    if (id === BENCH_SLOT) benchCount = v
    else if (id === IR_SLOT) irCount = v
    else if (!NON_STARTING.has(id)) slotCounts[id] = v
  }

  const acq = st.acquisitionSettings ?? {}
  const usesBudget = !!acq.isUsingAcquisitionBudget
  // Look at setting values only: the key name "waiverOrderReset" itself contains "RESET".
  const resetHint = JSON.stringify(Object.values(acq)).toUpperCase()
  const waiver: WaiverRules = {
    type: usesBudget ? 'FAAB' : 'ORDER',
    orderStyle: usesBudget
      ? undefined
      : acq.waiverOrderReset === true
        ? 'reset'
        : acq.waiverOrderReset === false
          ? 'rolling'
          : resetHint.includes('INVERSE') || resetHint.includes('RESET')
            ? 'reset'
            : 'unknown',
    budget: usesBudget ? acq.acquisitionBudget ?? null : undefined,
    minBid: usesBudget ? acq.minimumBid ?? 0 : undefined,
    processDays: (acq.waiverProcessDays ?? []).map((d: string) => DAYS.indexOf(String(d).toUpperCase())).filter((d: number) => d >= 0),
    processHour: num(acq.waiverProcessHour),
    waiverHours: num(acq.waiverHours)
  }

  const sched = st.scheduleSettings ?? {}
  const regularSeasonWeeks: number = sched.matchupPeriodCount ?? 14
  const periods: Record<string, number[]> = sched.matchupPeriods ?? {}
  const playoffWeeks = Object.entries(periods)
    .filter(([mp]) => Number(mp) > regularSeasonWeeks)
    .flatMap(([, weeks]) => weeks)
    .filter((w) => w <= (json?.status?.finalScoringPeriod ?? 99))
    .sort((a, b) => a - b)

  return {
    name: st.name ?? 'League',
    size: st.size ?? (json?.teams?.length ?? 0),
    scoringItems,
    starters: slotCounts,
    benchCount,
    irCount,
    waiver,
    playoffTeamCount: sched.playoffTeamCount ?? 0,
    regularSeasonWeeks: lastScoringPeriodOf(periods, regularSeasonWeeks) ?? regularSeasonWeeks,
    playoffWeeks,
    matchupPeriodLength: sched.playoffMatchupPeriodLength ?? 1
  }
}

function lastScoringPeriodOf(periods: Record<string, number[]>, matchupPeriod: number): number | null {
  const list = periods[String(matchupPeriod)]
  return list?.length ? Math.max(...list) : null
}

/** matchup period → scoring periods, from mSettings (falls back to 1:1). */
export function matchupPeriodMap(json: J): Record<number, number[]> {
  const out: Record<number, number[]> = {}
  for (const [k, v] of Object.entries<J>(json?.settings?.scheduleSettings?.matchupPeriods ?? {})) out[Number(k)] = v
  return out
}

export function parseTeams(json: J): TeamInfo[] {
  return (json?.teams ?? []).map((t: J) => {
    const rec = t.record?.overall ?? {}
    const name = t.name ?? (`${t.location ?? ''} ${t.nickname ?? ''}`.trim() || `Team ${t.id}`)
    return {
      id: t.id,
      name,
      abbrev: t.abbrev ?? '',
      ownerIds: t.owners ?? (t.primaryOwner ? [t.primaryOwner] : []),
      wins: rec.wins ?? 0,
      losses: rec.losses ?? 0,
      ties: rec.ties ?? 0,
      pointsFor: rec.pointsFor ?? t.points ?? 0,
      pointsAgainst: rec.pointsAgainst ?? 0,
      playoffSeed: num(t.playoffSeed),
      waiverRank: num(t.waiverRank),
      faabSpent: num(t.transactionCounter?.acquisitionBudgetSpent),
      logo: typeof t.logo === 'string' ? t.logo : null
    }
  })
}

/** League members, for "Connected as" and owner names. */
export function parseMembers(json: J): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of json?.members ?? []) {
    const n = [m.firstName, m.lastName].filter(Boolean).join(' ') || m.displayName
    if (m.id && n) out[m.id] = n
  }
  return out
}

export function parsePlayer(entry: J, season: number, proAbbrev: (id: number) => string): Player | null {
  const p = entry?.player ?? entry
  if (!p || typeof p.id !== 'number') return null
  const position = POSITION[p.defaultPositionId]
  if (!position) return null // IDP and other positions are not supported
  const weeks: Record<number, PlayerWeek> = {}
  let seasonProjected: StatLine | null = null
  let seasonActual: StatLine | null = null
  for (const s of p.stats ?? []) {
    if (s.seasonId !== season) continue
    const week = s.scoringPeriodId
    if (week === 0) {
      if (s.statSourceId === 1) seasonProjected = s.stats ?? null
      if (s.statSourceId === 0) seasonActual = s.stats ?? null
      continue
    }
    if (s.statSplitTypeId !== 1) continue
    const w = (weeks[week] ??= { week, projected: null, actual: null, espnProjectedTotal: null, espnActualTotal: null })
    if (s.statSourceId === 1) {
      w.projected = s.stats ?? null
      w.espnProjectedTotal = num(s.appliedTotal)
    } else if (s.statSourceId === 0) {
      w.actual = s.stats ?? null
      w.espnActualTotal = num(s.appliedTotal)
    }
  }
  return {
    id: p.id,
    name: p.fullName ?? `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim(),
    position,
    proTeamId: p.proTeamId ?? 0,
    team: proAbbrev(p.proTeamId ?? 0),
    eligibleSlots: p.eligibleSlots ?? [],
    injuryStatus: entry?.injuryStatus ?? p.injuryStatus ?? (p.injured ? 'QUESTIONABLE' : 'ACTIVE'),
    percentOwned: num(p.ownership?.percentOwned),
    percentChange: num(p.ownership?.percentChange),
    weeks,
    seasonProjected,
    seasonActual,
    locked: !!(entry?.lineupLocked ?? entry?.playerPoolEntry?.lineupLocked)
  }
}

/** Rosters from mRoster. Player stats are filled in separately (see mergeStats). */
export function parseRosters(json: J, season: number, proAbbrev: (id: number) => string): Record<number, RosterEntry[]> {
  const out: Record<number, RosterEntry[]> = {}
  for (const t of json?.teams ?? []) {
    const list: RosterEntry[] = []
    for (const e of t.roster?.entries ?? []) {
      const pe = e.playerPoolEntry ?? {}
      const player = parsePlayer({ ...pe, injuryStatus: e.injuryStatus ?? pe.player?.injuryStatus }, season, proAbbrev)
      if (!player) continue
      list.push({ player, slotId: e.lineupSlotId, acquisitionType: e.acquisitionType ?? null })
    }
    out[t.id] = list
  }
  return out
}

/** Replaces each roster player's stats with the fuller set from a kona_player_info request. */
export function mergeStats(rosters: Record<number, RosterEntry[]>, detailed: Map<number, Player>): void {
  for (const list of Object.values(rosters))
    for (const r of list) {
      const d = detailed.get(r.player.id)
      if (!d) continue
      r.player.weeks = { ...r.player.weeks, ...d.weeks }
      r.player.seasonProjected = d.seasonProjected ?? r.player.seasonProjected
      r.player.seasonActual = d.seasonActual ?? r.player.seasonActual
      r.player.percentOwned = d.percentOwned ?? r.player.percentOwned
      r.player.percentChange = d.percentChange ?? r.player.percentChange
    }
}

export function parseMatchups(json: J, periods: Record<number, number[]>): Matchup[] {
  const side = (s: J): MatchupSide | null => {
    if (!s) return null
    const roster = s.rosterForCurrentScoringPeriod ?? s.rosterForMatchupPeriod
    return {
      teamId: s.teamId,
      points: num(s.totalPointsLive) ?? num(s.totalPoints),
      projected: num(s.totalProjectedPointsLive),
      lineup: (roster?.entries ?? []).map((e: J) => ({
        playerId: e.playerId,
        slotId: e.lineupSlotId,
        points: num(e.playerPoolEntry?.appliedStatTotal)
      }))
    }
  }
  return (json?.schedule ?? [])
    .map((m: J) => {
      const home = side(m.home)
      if (!home) return null
      return {
        id: m.id,
        period: m.matchupPeriodId,
        scoringPeriods: periods[m.matchupPeriodId] ?? [m.matchupPeriodId],
        home,
        away: side(m.away),
        winner: (m.winner ?? 'UNDECIDED') as Matchup['winner'],
        playoffTier: m.playoffTierType ?? null
      }
    })
    .filter((m: Matchup | null): m is Matchup => m !== null)
}

export function parseTransactions(json: J): Transaction[] {
  return (json?.transactions ?? []).map((t: J) => ({
    id: String(t.id),
    type: t.type ?? '',
    status: t.status ?? '',
    teamId: t.teamId,
    proposedDate: t.proposedDate ?? 0,
    processDate: num(t.processDate),
    bidAmount: num(t.bidAmount),
    items: (t.items ?? []).map((i: J) => ({ type: i.type, playerId: i.playerId, fromTeamId: i.fromTeamId, toTeamId: i.toTeamId }))
  }))
}

export function parseFreeAgents(json: J, season: number, proAbbrev: (id: number) => string) {
  const out: { player: Player; status: 'FREEAGENT' | 'WAIVERS'; waiverClears: number | null }[] = []
  for (const e of json?.players ?? []) {
    const player = parsePlayer(e, season, proAbbrev)
    if (!player) continue
    const status = e.status === 'WAIVERS' ? 'WAIVERS' : 'FREEAGENT'
    out.push({ player, status, waiverClears: num(e.waiverProcessDate) })
  }
  return out
}

/** Players from a kona_player_info response, keyed by id. */
export function parsePlayerList(json: J, season: number, proAbbrev: (id: number) => string): Map<number, Player> {
  const out = new Map<number, Player>()
  for (const e of json?.players ?? []) {
    const p = parsePlayer(e, season, proAbbrev)
    if (p) out.set(p.id, p)
  }
  return out
}

/** Fantasy football leagues and teams found in an ESPN fan profile. */
export function parseFanLeagues(json: J): { leagueId: string; teamId: number; season: number; leagueName: string; teamName: string }[] {
  const found = new Map<string, { leagueId: string; teamId: number; season: number; leagueName: string; teamName: string }>()
  const visit = (node: J): void => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach(visit)
    const entry = node.entry ?? (node.entryId !== undefined ? node : null)
    if (entry && Array.isArray(entry.groups) && entry.entryId !== undefined) {
      const isFootball =
        entry.gameId === 1 || /ffl|football/i.test(String(entry.abbrev ?? '')) || /football/i.test(String(entry.entryURL ?? ''))
      if (isFootball)
        for (const g of entry.groups) {
          const leagueId = String(g.groupId ?? '')
          if (!leagueId) continue
          const key = `${leagueId}:${entry.seasonId}`
          found.set(key, {
            leagueId,
            teamId: Number(entry.entryId),
            season: Number(entry.seasonId),
            leagueName: g.groupName ?? `League ${leagueId}`,
            teamName: [entry.entryLocation, entry.entryNickname].filter(Boolean).join(' ') || entry.entryAbbrev || `Team ${entry.entryId}`
          })
        }
    }
    for (const v of Object.values(node)) if (v && typeof v === 'object') visit(v)
  }
  visit(json)
  return [...found.values()]
}

export function parseFanName(json: J): string | null {
  const p = json?.profile ?? json
  const n = [p?.firstName, p?.lastName].filter(Boolean).join(' ')
  return n || p?.displayName || p?.username || null
}

/** Pulls leagueId (and teamId if present) out of any ESPN fantasy football link. */
export function parseLeagueLink(text: string): { leagueId: string; teamId: number | null } | null {
  const league = /[?&#]leagueId=(\d+)/i.exec(text) ?? /\/leagues\/(\d+)/i.exec(text)
  if (!league) return /^\s*\d{3,}\s*$/.test(text) ? { leagueId: text.trim(), teamId: null } : null
  const team = /[?&#]teamId=(\d+)/i.exec(text)
  return { leagueId: league[1], teamId: team ? Number(team[1]) : null }
}

export interface ScoreboardGame {
  espnGameId: string
  kickoff: number
  state: 'pre' | 'in' | 'post'
  remaining: number
  home: string
  away: string
  indoor: boolean | null
  city: string | null
  /** Home team's spread (negative = home favored). */
  homeSpread: number | null
  total: number | null
  details: string | null
}

/** NFL scoreboard with betting lines. */
export function parseScoreboard(json: J): ScoreboardGame[] {
  return (json?.events ?? []).map((e: J) => {
    const c = e.competitions?.[0] ?? {}
    const home = c.competitors?.find((x: J) => x.homeAway === 'home')?.team?.abbreviation ?? ''
    const away = c.competitors?.find((x: J) => x.homeAway === 'away')?.team?.abbreviation ?? ''
    const st = c.status ?? e.status ?? {}
    const state = (st.type?.state ?? 'pre') as 'pre' | 'in' | 'post'
    const period = num(st.period) ?? 0
    const clock = num(st.clock) ?? 0 // seconds left in the quarter
    const elapsed = state === 'post' ? 3600 : state === 'pre' ? 0 : Math.min(3600, Math.max(0, (period - 1) * 900 + (900 - clock)))
    const odds = c.odds?.[0]
    return {
      espnGameId: String(e.id),
      kickoff: Date.parse(e.date),
      state,
      remaining: state === 'post' ? 0 : 1 - elapsed / 3600,
      home,
      away,
      indoor: typeof c.venue?.indoor === 'boolean' ? c.venue.indoor : null,
      city: c.venue?.address?.city ?? null,
      homeSpread: num(odds?.spread),
      total: num(odds?.overUnder),
      details: odds?.details ?? null
    }
  })
}
