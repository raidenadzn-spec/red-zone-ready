import { POSITION_SLOT, POSITIONS, type Position } from '@shared/espn'
import type { AppState, LeagueRecord, LineMove, NewsItem, SourceStatus } from '@shared/ipc'
import type { Player, ProTeam } from '@shared/types'
import { analyzeLeague } from '@engine/analyze'
import { impliedPoints } from '@engine/conditions'
import { score } from '@engine/scoring'
import type { FreeAgent, GameInfo, LeagueAnalysis, LeagueData } from '@engine/types'
import { getDb } from './db'
import * as espn from './espn/client'
import {
  matchupPeriodMap,
  mergeStats,
  parseFreeAgents,
  parseMatchups,
  parsePlayerList,
  parseProTeams,
  parseRosters,
  parseRules,
  parseScoreboard,
  parseTeams,
  parseTransactions,
  type ScoreboardGame
} from './espn/parse'
import { AuthError, type Fetched } from './http'
import { currentSeason, listLeagues } from './leagues'
import { log } from './log'
import { getModel } from './model'
import { kickoffWeather, sleeperTrending } from './sources/external'
import { idMaps, teamContext, type IdMaps, type TeamContext } from './sources/nflverse'
import { isOutdoor } from './sources/stadiums'
import { recordRecommendations, resolveHistory } from './history'

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface RefreshResult {
  snapshots: Record<string, LeagueAnalysis>
  status: SourceStatus[]
  season: number
  week: number
  news: NewsItem[]
  authProblem: boolean
  lineMoves: LineMove[]
}

class StatusBook {
  private map = new Map<SourceStatus['source'], SourceStatus>()
  ok<T>(source: SourceStatus['source'], f: Fetched<T>): T {
    const prev = this.map.get(source)
    const stale = f.stale || (prev?.stale ?? false)
    this.map.set(source, {
      source,
      ok: !stale,
      fetchedAt: Math.min(f.fetchedAt, prev?.fetchedAt ?? f.fetchedAt),
      stale,
      message: stale ? `${source} data couldn’t be refreshed. Showing data from ${ago(f.fetchedAt)}.` : null
    })
    return f.data
  }
  fail(source: SourceStatus['source'], err: unknown): void {
    log('error', `${source} failed`, err)
    this.map.set(source, { source, ok: false, fetchedAt: null, stale: false, message: `${source} data couldn’t be loaded. Recommendations leave it out.` })
  }
  list(): SourceStatus[] {
    return [...this.map.values()]
  }
}

function ago(t: number): string {
  const m = Math.round((Date.now() - t) / 60_000)
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`
  const h = Math.round(m / 60)
  return h < 48 ? `${h} hour${h === 1 ? '' : 's'} ago` : `${Math.round(h / 24)} days ago`
}

async function attempt<T>(book: StatusBook, source: SourceStatus['source'], fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof AuthError) throw err
    book.fail(source, err)
    return null
  }
}

/** Refreshes every league: downloads, analysis, snapshots. `live` = game-day quick refresh. */
export async function refreshAll(opts: { live?: boolean } = {}): Promise<RefreshResult> {
  const book = new StatusBook()
  const { season, week: seasonWeek } = await currentSeason()
  const leagues = listLeagues().filter((l) => l.teamId !== null)
  const snapshots: Record<string, LeagueAnalysis> = {}
  let authProblem = false
  let news: NewsItem[] = []
  if (!leagues.length) return { snapshots, status: [], season, week: seasonWeek, news, authProblem, lineMoves: [] }

  // Shared, league-independent data.
  const proTeams = (await attempt(book, 'ESPN', async () => parseProTeams(book.ok('ESPN', await espn.proSchedule(season))))) ?? []
  const board = (await attempt(book, 'Vegas', async () => parseScoreboard(book.ok('Vegas', await espn.scoreboard(opts.live ? 45_000 : 5 * 60_000))))) ?? []
  recordLines(board)
  const ids = opts.live ? null : await attempt(book, 'nflverse', () => idMaps())
  const trending = opts.live ? null : await attempt(book, 'Sleeper', async () => {
    const t = await sleeperTrending()
    book.ok('Sleeper', { data: null, fetchedAt: t.fetchedAt, stale: false })
    return t
  })
  const rawNews = await attempt(book, 'News', async () => book.ok('News', await espn.news()))
  news = parseNews(rawNews)

  for (const l of leagues) {
    try {
      const prev = lastFull.get(l.id)
      const data =
        opts.live && prev
          ? await liveUpdate(prev, l, season, proTeams, board, book)
          : await buildLeagueData(l, season, proTeams, board, ids, trending?.adds ?? null, book, false)
      if (!data) continue
      if (!opts.live || !prev) lastFull.set(l.id, data)
      const snap = analyzeLeague(data, getModel(), l.name)
      snapshots[l.id] = snap
      getDb()
        .prepare('INSERT INTO snapshots (league_id, json, computed_at) VALUES (?, ?, ?) ON CONFLICT(league_id) DO UPDATE SET json = excluded.json, computed_at = excluded.computed_at')
        .run(l.id, JSON.stringify(snap), Date.now())
      if (!opts.live) {
        recordRecommendations(snap)
        resolveHistory(l.id, data)
      }
    } catch (err) {
      if (err instanceof AuthError) {
        authProblem = true
        book.fail('ESPN', err)
        break
      }
      log('error', `Refreshing league ${l.id} failed`, err)
      book.fail('ESPN', err)
    }
  }
  // ESPN's all-players news feed sometimes fails (HTTP 500). Then ask per player, for the players
  // that matter: everyone in each matchup and the top waiver targets.
  if (!news.length && !opts.live && Object.keys(snapshots).length) {
    const ids = new Set<number>()
    for (const s of Object.values(snapshots)) {
      for (const r of [...s.lineup.current, ...s.opponentLineup]) if (r.playerId !== null) ids.add(r.playerId)
      for (const c of s.waivers.plan.slice(0, 5)) ids.add(c.playerId)
    }
    for (const id of [...ids].slice(0, 45)) {
      const res = await attempt(book, 'News', async () => book.ok('News', await espn.playerNews(id)))
      if (res) news.push(...parseNews(res).map((n) => ({ ...n, playerId: n.playerId || id })))
    }
    news = [...new Map(news.map((n) => [n.id, n])).values()].sort((a, b) => b.published - a.published)
  }

  const week = Object.values(snapshots)[0]?.week ?? seasonWeek
  const tuesday = new Date()
  tuesday.setHours(0, 0, 0, 0)
  tuesday.setDate(tuesday.getDate() - ((tuesday.getDay() + 5) % 7))
  return { snapshots, status: book.list(), season, week, news, authProblem, lineMoves: lineMoves(board, tuesday.getTime()) }
}

let teamCtxCache: { key: string; ctx: TeamContext } | null = null
/** The last full download per league; game-day refreshes update scores and lineups on top of it. */
const lastFull = new Map<string, LeagueData>()

async function liveUpdate(prev: LeagueData, l: LeagueRecord, season: number, proTeams: ProTeam[], board: ScoreboardGame[], book: StatusBook): Promise<LeagueData> {
  const main = book.ok('ESPN', await espn.league(l.id, season, ['mRoster', 'mMatchup', 'mMatchupScore'], { maxAgeMs: 45_000 }))
  const abbrev = (id: number): string => proTeams.find((t) => t.id === id)?.abbrev ?? 'FA'
  const known = new Map<number, Player>()
  for (const r of Object.values(prev.rosters)) for (const e of r) known.set(e.player.id, e.player)
  for (const f of prev.freeAgents) known.set(f.player.id, f.player)
  const rosters = parseRosters(main, season, abbrev)
  mergeStats(rosters, known)
  const periods: Record<number, number[]> = {}
  for (const m of prev.matchups) periods[m.period] = m.scoringPeriods
  const fresh = parseMatchups(main, periods)
  const matchups = prev.matchups.map((m) => fresh.find((f) => f.id === m.id) ?? m)
  const games: Record<number, GameInfo> = {}
  for (const [id, g] of Object.entries(prev.games)) {
    const t = proTeams.find((x) => x.id === Number(id))
    const sb = board.find((b) => t && (b.home === t.abbrev || b.away === t.abbrev))
    games[Number(id)] = sb ? { ...g, state: sb.state, remaining: sb.remaining, kickoff: sb.kickoff } : g
  }
  return { ...prev, rosters, matchups, games, fetchedAt: Date.now() }
}

async function buildLeagueData(
  l: LeagueRecord,
  season: number,
  proTeams: ProTeam[],
  board: ScoreboardGame[],
  ids: IdMaps | null,
  sleeperAdds: Map<string, number> | null,
  book: StatusBook,
  live: boolean
): Promise<LeagueData | null> {
  const main = book.ok(
    'ESPN',
    await espn.league(l.id, season, ['mSettings', 'mTeam', 'mRoster', 'mMatchup', 'mMatchupScore', 'mStatus'], { maxAgeMs: live ? 45_000 : 5 * 60_000 })
  )
  const week: number = main.scoringPeriodId ?? main.status?.latestScoringPeriod ?? 1
  const abbrev = (id: number): string => proTeams.find((t) => t.id === id)?.abbrev ?? 'FA'
  const rules = parseRules(main)
  const periods = matchupPeriodMap(main)
  const teams = parseTeams(main)
  const rosters = parseRosters(main, season, abbrev)
  const matchups = parseMatchups(main, periods)

  // Last week's lineups and points, for the Monday recap.
  if (!live && week > 1) {
    const prev = await espn.league(l.id, season, ['mMatchupScore', 'mMatchup'], { scoringPeriodId: week - 1, maxAgeMs: 30 * 60_000 }).catch(() => null)
    if (prev) {
      const prevMatchups = parseMatchups(book.ok('ESPN', prev), periods).filter((m) => m.scoringPeriods.includes(week - 1) && !m.scoringPeriods.includes(week))
      for (const pm of prevMatchups) {
        const i = matchups.findIndex((m) => m.id === pm.id)
        if (i >= 0) matchups[i] = pm
        else matchups.push(pm)
      }
    }
  }

  // Full stats for every rostered player (last 4 weeks, this week's projection, rest of season).
  const rosteredIds = Object.values(rosters).flatMap((r) => r.map((e) => e.player.id))
  const detail = book.ok(
    'ESPN',
    await espn.leaguePlayers(l.id, season, week, { players: { filterIds: { value: rosteredIds }, limit: rosteredIds.length + 10, ...espn.statsFilter(season, week) } }, live ? 60_000 : 10 * 60_000)
  )
  mergeStats(rosters, parsePlayerList(detail, season, abbrev))

  // Free agents and waivers: most-owned and best-projected, merged.
  const freeAgents: FreeAgent[] = []
  let transactions: ReturnType<typeof parseTransactions> = []
  if (!live) {
    const base = {
      filterStatus: { value: ['FREEAGENT', 'WAIVERS'] },
      filterSlotIds: { value: POSITIONS.map((p) => POSITION_SLOT[p]) },
      limit: 200,
      ...espn.statsFilter(season, week)
    }
    const byOwned = book.ok('ESPN', await espn.leaguePlayers(l.id, season, week, { players: { ...base, sortPercOwned: { sortPriority: 1, sortAsc: false } } }))
    const byProj = book.ok(
      'ESPN',
      await espn.leaguePlayers(l.id, season, week, {
        players: { ...base, sortAppliedStatTotal: { sortAsc: false, sortPriority: 1, value: `11${season}${week}` } }
      })
    )
    const seen = new Set<number>()
    for (const fa of [...parseFreeAgents(byOwned, season, abbrev), ...parseFreeAgents(byProj, season, abbrev)]) {
      if (seen.has(fa.player.id)) continue
      seen.add(fa.player.id)
      freeAgents.push(fa)
    }
    for (const w of [week, week - 1].filter((w) => w > 0)) {
      const tx = await espn.league(l.id, season, ['mTransactions2'], { scoringPeriodId: w, maxAgeMs: 10 * 60_000 }).catch(() => null)
      if (tx) transactions.push(...parseTransactions(book.ok('ESPN', tx)))
    }
    transactions = [...new Map(transactions.map((t) => [t.id, t])).values()]
  }

  // nflverse context (defense ranks, usual QBs, usage), shared across leagues for the same week.
  let ctx: TeamContext | null
  if (!live) {
    const key = `${season}:${week}`
    if (teamCtxCache?.key === key) ctx = teamCtxCache.ctx
    else {
      ctx = await attempt(book, 'nflverse', async () => {
        const c = await teamContext(season, week)
        book.ok('nflverse', { data: null, fetchedAt: c.fetchedAt, stale: false })
        return c
      })
      if (ctx) teamCtxCache = { key, ctx }
    }
  } else ctx = teamCtxCache?.ctx ?? null

  const allPlayers = new Map<number, Player>()
  for (const r of Object.values(rosters)) for (const e of r) allPlayers.set(e.player.id, e.player)
  for (const fa of freeAgents) allPlayers.set(fa.player.id, fa.player)

  const games = await gameInfo(proTeams, board, week, ctx, ids, allPlayers, book, live)

  const recentPoints: Record<number, (number | null)[]> = {}
  for (const p of allPlayers.values()) {
    const pts: (number | null)[] = []
    for (let w = week - 4; w < week; w++) {
      if (w < 1) continue
      const a = p.weeks[w]?.actual
      pts.push(a ? score(a, rules.scoringItems, POSITION_SLOT[p.position]) : null)
    }
    recentPoints[p.id] = pts
  }

  const adds: Record<number, number> = {}
  if (sleeperAdds && ids) for (const [sid, count] of sleeperAdds) {
    const e = ids.sleeperToEspn.get(sid)
    if (e !== undefined) adds[e] = count
  }

  const defenseRanks: LeagueData['defenseRanks'] = {}
  const usage: LeagueData['usage'] = {}
  if (ctx) {
    for (const t of proTeams) {
      const r: Partial<Record<Position, number>> = {}
      for (const pos of ['QB', 'RB', 'WR', 'TE'] as const) {
        const v = ctx.defenseRank(t.abbrev, pos)
        if (v !== null) r[pos] = v
      }
      defenseRanks[t.abbrev] = r
    }
    if (ids)
      for (const p of allPlayers.values()) {
        const g = ids.espnToGsis.get(p.id)
        const u = g ? ctx.usage(g) : null
        if (u) usage[p.id] = u
      }
  }

  if (l.teamId === null) return null
  return {
    leagueId: l.id,
    season,
    week,
    myTeamId: l.teamId,
    rules,
    teams,
    rosters,
    freeAgents,
    matchups,
    transactions,
    proTeams,
    games,
    sleeperAdds: adds,
    recentPoints,
    defenseRanks,
    usage,
    fetchedAt: Date.now()
  }
}

/** Kickoff, betting line, weather and defense context for each NFL team's game this week. */
async function gameInfo(
  proTeams: ProTeam[],
  board: ScoreboardGame[],
  week: number,
  ctx: TeamContext | null,
  ids: IdMaps | null,
  players: Map<number, Player>,
  book: StatusBook,
  live: boolean
): Promise<Record<number, GameInfo>> {
  const out: Record<number, GameInfo> = {}
  const lineAt = getDb().prepare('SELECT MAX(fetched_at) AS t FROM lines WHERE game_id = ?')
  for (const t of proTeams) {
    const g = t.games[week]?.[0]
    if (!g) continue
    const home = g.homeTeamId === t.id
    const oppId = home ? g.awayTeamId : g.homeTeamId
    const opp = proTeams.find((x) => x.id === oppId)
    const homeAbbrev = home ? t.abbrev : opp?.abbrev ?? ''
    const sb = board.find((b) => b.home === homeAbbrev && (b.away === (home ? opp?.abbrev : t.abbrev)))
    const spread = sb?.homeSpread !== null && sb?.homeSpread !== undefined ? (home ? sb.homeSpread : -sb.homeSpread) : null
    const total = sb?.total ?? null
    const outdoor = sb ? isOutdoor(homeAbbrev, sb.city) : isOutdoor(homeAbbrev, null)
    let weather = null
    if (outdoor && !live) {
      weather = await kickoffWeather(homeAbbrev, sb?.kickoff ?? g.date).catch((err) => {
        book.fail('Open-Meteo', err)
        return null
      })
      if (weather) book.ok('Open-Meteo', { data: null, fetchedAt: weather.fetchedAt, stale: false })
    }
    // Backup QB: the team's usual starter (most pass attempts) is ruled out.
    let backupQb: boolean | null = null
    if (ctx && ids) {
      const usual = ctx.usualQb.get(nflverse(t.abbrev))
      const espnId = usual ? ids.gsisToEspn.get(usual) : undefined
      const p = espnId !== undefined ? players.get(espnId) : undefined
      if (p) backupQb = ['OUT', 'INJURY_RESERVE', 'SUSPENSION'].includes(p.injuryStatus)
    }
    out[t.id] = {
      proTeamId: t.id,
      opponentId: oppId,
      opponent: opp?.abbrev ?? '—',
      home,
      kickoff: sb?.kickoff ?? g.date,
      state: sb?.state ?? 'pre',
      remaining: sb?.remaining ?? 1,
      context: {
        outdoor,
        windMph: weather?.windMph ?? null,
        tempF: weather?.tempF ?? null,
        spread,
        impliedPoints: impliedPoints(total, spread),
        backupQb,
        // Position-specific: set per player from LeagueData.defenseRanks.
        defenseRank: null
      },
      weather,
      spreadFetchedAt: sb ? (lineAt.get(sb.espnGameId) as { t: number | null } | undefined)?.t ?? null : null
    }
  }
  return out
}

function nflverse(abbrev: string): string {
  return abbrev === 'WSH' ? 'WAS' : abbrev === 'LAR' ? 'LA' : abbrev
}

function recordLines(board: ScoreboardGame[]): void {
  const stmt = getDb().prepare('INSERT OR IGNORE INTO lines (game_id, fetched_at, home_spread, total) VALUES (?, ?, ?, ?)')
  const last = getDb().prepare('SELECT home_spread, total FROM lines WHERE game_id = ? ORDER BY fetched_at DESC LIMIT 1')
  for (const g of board) {
    if (g.homeSpread === null && g.total === null) continue
    const prev = last.get(g.espnGameId) as { home_spread: number | null; total: number | null } | undefined
    if (prev && prev.home_spread === g.homeSpread && prev.total === g.total) continue
    stmt.run(g.espnGameId, Date.now(), g.homeSpread, g.total)
  }
}

/** Line moves since Tuesday for the Saturday tab. */
export function lineMoves(board: ScoreboardGame[], since: number): LineMove[] {
  const first = getDb().prepare('SELECT home_spread, total FROM lines WHERE game_id = ? AND fetched_at >= ? ORDER BY fetched_at ASC LIMIT 1')
  return board.flatMap((g) => {
    const f = first.get(g.espnGameId, since) as { home_spread: number | null; total: number | null } | undefined
    if (!f) return []
    if (f.home_spread === g.homeSpread && f.total === g.total) return []
    return [{ game: `${g.away} @ ${g.home}`, spreadFrom: f.home_spread, spreadTo: g.homeSpread, totalFrom: f.total, totalTo: g.total }]
  })
}

function parseNews(json: any): NewsItem[] {
  const feed: any[] = json?.feed ?? []
  return feed
    .map((f) => ({
      id: String(f.id),
      playerId: Number(f.playerId ?? f.related?.find((r: any) => r.type === 'player')?.id ?? 0),
      headline: f.headline ?? '',
      story: stripHtml(f.story ?? f.description ?? '').slice(0, 600),
      published: Date.parse(f.published ?? f.lastModified ?? '') || 0
    }))
}

export function stripHtml(s: string): string {
  return s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()
}

export function emptyState(): Pick<AppState, 'snapshots' | 'status' | 'news'> {
  return { snapshots: {}, status: [], news: [] }
}

