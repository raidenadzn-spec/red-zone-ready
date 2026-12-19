/**
 * Builds a SAMPLE league for screenshots and an end-to-end check of the engine:
 *   npm run demo   →  .cache/demo-league.json  (not committed)
 *
 * The NFL side is all real and current: ESPN players, projections, results, injuries, the NFL
 * schedule, betting lines, Open-Meteo weather, nflverse defense stats and Sleeper adds. The league
 * side is made up: 10 generic teams drafted by ESPN ownership, standings from the players' real
 * weekly scores. The app labels it as a sample whenever it is shown.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { nflverseTeam, POSITION_SLOT, type Position } from '@shared/espn'
import type { LeagueRules, Matchup, Player, RosterEntry, TeamInfo } from '@shared/types'
import { analyzeLeague } from '@engine/analyze'
import { impliedPoints } from '@engine/conditions'
import { defenseRanks, type WeeklyRow } from '@engine/history'
import type { Model } from '@engine/model'
import { scoreLine } from '@engine/scoring'
import type { GameInfo, LeagueData } from '@engine/types'
import { parsePlayerList, parseProTeams, parseRules, parseScoreboard, parseSeasons } from '../src/main/espn/parse'
import { isOutdoor } from '../src/main/sources/stadiums'
import { forecastUrl, weatherAtKickoff } from '../src/main/sources/weather'

/* eslint-disable @typescript-eslint/no-explicit-any */

const ROOT = process.cwd()
const CACHE = join(ROOT, '.cache')
mkdirSync(join(CACHE, 'demo'), { recursive: true })
const ESPN = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl'
const UA = { 'User-Agent': 'red-zone-ready-demo' }

async function json(url: string, headers: Record<string, string> = {}): Promise<any> {
  const res = await fetch(url, { headers: { ...UA, ...headers } })
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return res.json()
}

async function text(url: string, cacheFile: string): Promise<string> {
  const path = join(CACHE, cacheFile)
  if (existsSync(path) && Date.now() - (JSON.parse(readFileSync(path + '.t', 'utf8') || '0') as number) < 12 * 3600_000) return readFileSync(path, 'utf8')
  const res = await fetch(url, { headers: UA })
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  const t = await res.text()
  writeFileSync(path, t)
  writeFileSync(path + '.t', String(Date.now()))
  return t
}

function csv(t: string): Record<string, string>[] {
  const lines = t.split(/\r?\n/).filter(Boolean)
  const head = lines[0].split(',').map((h) => h.replace(/"/g, ''))
  return lines.slice(1).map((l) => {
    const cells = l.split(',').map((c) => c.replace(/"/g, ''))
    return Object.fromEntries(head.map((h, i) => [h, cells[i] ?? '']))
  })
}

const STARTERS: Record<number, number> = { 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 16: 1, 17: 1 }
const CAPS: Record<Position, number> = { QB: 2, RB: 5, WR: 5, TE: 2, 'D/ST': 1, K: 1 }
const NAMES = ['Red Zone Rollers', 'Sunday Scaries', 'Gridiron Gang', 'Fourth and Long', 'Hail Mary Heroes', 'Blitz Brigade', 'Pigskin Pros', 'End Zone Elite', 'Two-Point Tries', 'Monday Night Lights']

async function main(): Promise<void> {
  const { season, currentWeek: week } = parseSeasons(await json(`${ESPN}/seasons`))!
  console.log(`Season ${season}, week ${week}`)
  const proTeams = parseProTeams(await json(`${ESPN}/seasons/${season}?view=proTeamSchedules_wl`))
  const abbrev = (id: number): string => proTeams.find((t) => t.id === id)?.abbrev ?? 'FA'
  // ESPN's own default PPR league settings, read with the same parser the app uses for real leagues.
  const PPR = parseRules(await json(`${ESPN}/seasons/${season}/segments/0/leaguedefaults/3?view=mSettings`)).scoringItems

  // Real players: the season's weekly projections and results, plus this week's and rest-of-season projections.
  const players = new Map<number, Player>()
  for (const slot of [0, 2, 4, 6, 16, 17]) {
    const limit = slot === 0 ? 40 : slot === 6 ? 40 : slot === 16 || slot === 17 ? 32 : 110
    const base = { filterSlotIds: { value: [slot] }, limit, sortPercOwned: { sortAsc: false, sortPriority: 1 } }
    const url = `${ESPN}/seasons/${season}/segments/0/leaguedefaults/3?view=kona_player_info&scoringPeriodId=${week}`
    const full = await json(url, { 'x-fantasy-filter': JSON.stringify({ players: { ...base, filterStatsForSplitTypeIds: { value: [1] }, filterStatsForSourceIds: { value: [0, 1] } } }) })
    const now = await json(url, {
      'x-fantasy-filter': JSON.stringify({ players: { ...base, filterStatsForTopScoringPeriodIds: { value: 4, additionalValue: [`00${season}`, `10${season}`, `11${season}${week}`] } } })
    })
    const a = parsePlayerList(full, season, abbrev)
    const b = parsePlayerList(now, season, abbrev)
    for (const [id, p] of a) {
      const q = b.get(id)
      players.set(id, { ...p, weeks: { ...p.weeks, ...(q?.weeks ?? {}) }, seasonProjected: q?.seasonProjected ?? p.seasonProjected, seasonActual: q?.seasonActual ?? p.seasonActual, injuryStatus: q?.injuryStatus ?? p.injuryStatus })
    }
  }
  console.log(`${players.size} real players`)

  // Scoring check against ESPN's own totals.
  let checked = 0
  let off = 0
  for (const p of players.values()) {
    const w = p.weeks[week]
    if (!w?.projected || w.espnProjectedTotal === null) continue
    checked++
    const mine = scoreLine(w.projected, PPR, POSITION_SLOT[p.position]).total
    if (Math.abs(mine - w.espnProjectedTotal) > 0.6) off++
  }
  console.log(`Scoring matches ESPN on ${checked - off}/${checked} projections`)

  // Draft: snake by ESPN ownership, with position caps.
  const pool = [...players.values()].sort((a, b) => (b.percentOwned ?? 0) - (a.percentOwned ?? 0))
  const rosters: Record<number, RosterEntry[]> = {}
  for (let t = 1; t <= 10; t++) rosters[t] = []
  const taken = new Set<number>()
  for (let round = 0; round < 16; round++) {
    const order = round % 2 === 0 ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
    for (const t of order) {
      const count = (pos: Position): number => rosters[t].filter((e) => e.player.position === pos).length
      const pick = pool.find((p) => !taken.has(p.id) && count(p.position) < CAPS[p.position])
      if (!pick) continue
      taken.add(pick.id)
      rosters[t].push({ player: pick, slotId: 20, acquisitionType: 'DRAFT' })
    }
  }

  const pts = (p: Player, w: number, kind: 'actual' | 'projected'): number => {
    const line = p.weeks[w]?.[kind]
    return line ? scoreLine(line, PPR, POSITION_SLOT[p.position]).total : 0
  }
  /** Greedy lineup by a value function. */
  const lineup = (list: RosterEntry[], value: (p: Player) => number): { playerId: number; slotId: number }[] => {
    const out: { playerId: number; slotId: number }[] = []
    const used = new Set<number>()
    const fill = (slot: number, n: number, ok: (p: Player) => boolean): void => {
      for (let i = 0; i < n; i++) {
        const best = list.filter((e) => !used.has(e.player.id) && ok(e.player)).sort((a, b) => value(b.player) - value(a.player))[0]
        if (!best) return
        used.add(best.player.id)
        out.push({ playerId: best.player.id, slotId: slot })
      }
    }
    fill(0, 1, (p) => p.position === 'QB')
    fill(2, 2, (p) => p.position === 'RB')
    fill(4, 2, (p) => p.position === 'WR')
    fill(6, 1, (p) => p.position === 'TE')
    fill(23, 1, (p) => ['RB', 'WR', 'TE'].includes(p.position))
    fill(16, 1, (p) => p.position === 'D/ST')
    fill(17, 1, (p) => p.position === 'K')
    return out
  }

  // Regular season (weeks 1–14) from the players' real weekly scores, round-robin schedule.
  const regular = Math.min(14, week - 1)
  const rec: Record<number, { w: number; l: number; pf: number; pa: number }> = {}
  for (let t = 1; t <= 10; t++) rec[t] = { w: 0, l: 0, pf: 0, pa: 0 }
  const pairings = (w: number): [number, number][] => {
    const teams = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    const rot = [teams[0], ...teams.slice(1).map((_, i) => teams[1 + ((i + w) % 9)])]
    return Array.from({ length: 5 }, (_, i) => [rot[i], rot[9 - i]] as [number, number])
  }
  const matchups: Matchup[] = []
  let mid = 1
  for (let w = 1; w <= regular; w++) {
    for (const [h, a] of pairings(w)) {
      const side = (t: number) => {
        const lu = lineup(rosters[t], (p) => pts(p, w, 'projected'))
        const lineupPts = lu.map((x) => ({ ...x, points: pts(players.get(x.playerId)!, w, 'actual') }))
        const bench = rosters[t].filter((e) => !lu.some((x) => x.playerId === e.player.id)).map((e) => ({ playerId: e.player.id, slotId: 20, points: pts(e.player, w, 'actual') }))
        return { teamId: t, points: lineupPts.reduce((s, x) => s + x.points, 0), projected: null, lineup: [...lineupPts, ...bench] }
      }
      const H = side(h)
      const A = side(a)
      rec[h].pf += H.points
      rec[h].pa += A.points
      rec[a].pf += A.points
      rec[a].pa += H.points
      if (H.points >= A.points) {
        rec[h].w++
        rec[a].l++
      } else {
        rec[a].w++
        rec[h].l++
      }
      matchups.push({ id: mid++, period: w, scoringPeriods: [w], home: H, away: A, winner: H.points >= A.points ? 'HOME' : 'AWAY', playoffTier: null })
    }
  }
  const seeds = Object.keys(rec)
    .map(Number)
    .sort((a, b) => rec[b].w - rec[a].w || rec[b].pf - rec[a].pf)
  const myTeamId = seeds[1] // the #2 seed, so the sample is in a playoff semifinal
  const opponentId = seeds[2]

  // This week: the semifinal. Current ESPN lineup = a "set it and forget it" lineup by ownership.
  for (const t of [myTeamId, opponentId]) {
    const lu = lineup(rosters[t], (p) => p.percentOwned ?? 0)
    for (const e of rosters[t]) e.slotId = lu.find((x) => x.playerId === e.player.id)?.slotId ?? 20
  }
  for (let t = 1; t <= 10; t++) if (t !== myTeamId && t !== opponentId) {
    const lu = lineup(rosters[t], (p) => pts(p, week, 'projected'))
    for (const e of rosters[t]) e.slotId = lu.find((x) => x.playerId === e.player.id)?.slotId ?? 20
  }
  const live = (t: number) => ({
    teamId: t,
    points: rosters[t].filter((e) => e.slotId !== 20).reduce((s, e) => s + (e.player.weeks[week]?.actual ? pts(e.player, week, 'actual') : 0), 0),
    projected: null,
    lineup: rosters[t].map((e) => ({ playerId: e.player.id, slotId: e.slotId, points: e.player.weeks[week]?.actual ? pts(e.player, week, 'actual') : null }))
  })
  matchups.push({ id: mid++, period: week, scoringPeriods: [week], home: live(seeds[0]), away: live(seeds[3]), winner: 'UNDECIDED', playoffTier: 'WINNERS_BRACKET' })
  matchups.push({ id: mid, period: week, scoringPeriods: [week], home: live(myTeamId), away: live(opponentId), winner: 'UNDECIDED', playoffTier: 'WINNERS_BRACKET' })

  const teams: TeamInfo[] = Object.keys(rec).map(Number).map((t) => ({
    id: t,
    name: NAMES[t - 1],
    abbrev: NAMES[t - 1].split(' ').map((w) => w[0]).join('').slice(0, 4).toUpperCase(),
    ownerIds: [],
    wins: rec[t].w,
    losses: rec[t].l,
    ties: 0,
    pointsFor: Math.round(rec[t].pf * 10) / 10,
    pointsAgainst: Math.round(rec[t].pa * 10) / 10,
    playoffSeed: seeds.indexOf(t) + 1,
    waiverRank: 11 - (seeds.indexOf(t) + 1),
    faabSpent: null,
    logo: null
  }))

  const rules: LeagueRules = {
    name: 'Sample League',
    size: 10,
    scoringItems: PPR,
    starters: STARTERS,
    benchCount: 7,
    irCount: 1,
    waiver: { type: 'ORDER', orderStyle: 'rolling', processDays: [3], processHour: 3, waiverHours: 48 },
    playoffTeamCount: 4,
    regularSeasonWeeks: 14,
    playoffWeeks: [15, 16],
    matchupPeriodLength: 1
  }

  // NFL games this week: kickoff, lines, roof, weather.
  const board = parseScoreboard(await json('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard'))
  const games: Record<number, GameInfo> = {}
  for (const t of proTeams) {
    const g = t.games[week]?.[0]
    if (!g) continue
    const home = g.homeTeamId === t.id
    const oppId = home ? g.awayTeamId : g.homeTeamId
    const opp = proTeams.find((x) => x.id === oppId)
    const homeAbbrev = home ? t.abbrev : opp?.abbrev ?? ''
    const sb = board.find((b) => b.home === homeAbbrev)
    const spread = sb?.homeSpread != null ? (home ? sb.homeSpread : -sb.homeSpread) : null
    const outdoor = isOutdoor(homeAbbrev, sb?.city ?? null)
    const kickoff = sb?.kickoff ?? g.date
    let weather = null
    const url = outdoor ? forecastUrl(homeAbbrev, kickoff) : null
    if (url) weather = weatherAtKickoff(await json(url), kickoff, Date.now())
    games[t.id] = {
      proTeamId: t.id,
      opponentId: oppId,
      opponent: opp?.abbrev ?? '—',
      home,
      kickoff,
      state: sb?.state ?? 'pre',
      remaining: sb?.remaining ?? 1,
      context: { outdoor, windMph: weather?.windMph ?? null, tempF: weather?.tempF ?? null, spread, impliedPoints: impliedPoints(sb?.total ?? null, spread), backupQb: null, defenseRank: null },
      weather,
      spreadFetchedAt: sb ? Date.now() : null
    }
  }

  // nflverse: opponent-adjusted defense vs position, from this season's games so far.
  const weekly = csv(await text(`https://github.com/nflverse/nflverse-data/releases/download/stats_player/stats_player_week_${season}.csv`, `demo/stats_player_week_${season}.csv`))
  const rows: WeeklyRow[] = weekly
    .filter((r) => r.season_type === 'REG' && Number(r.week) < week)
    .map((r) => ({ gsis: r.player_id, position: r.position, season, week: Number(r.week), team: r.team, opponent: r.opponent_team, attempts: 0, carries: 0, targets: 0, targetShare: null, airShare: null, ppr: Number(r.fantasy_points_ppr) || 0 }))
  const ranks = defenseRanks(rows)
  const dRanks: LeagueData['defenseRanks'] = {}
  for (const t of proTeams) {
    const m = ranks.get(nflverseTeam(t.abbrev))
    if (m) dRanks[t.abbrev] = Object.fromEntries(m) as Partial<Record<Position, number>>
  }

  // Sleeper adds, mapped to ESPN ids.
  const ids = csv(await text('https://github.com/dynastyprocess/data/raw/master/files/db_playerids.csv', 'demo/db_playerids.csv'))
  const sleeperToEspn = new Map(ids.filter((r) => r.sleeper_id && r.espn_id && r.espn_id !== 'NA').map((r) => [r.sleeper_id, Number(r.espn_id)]))
  const trending: { player_id: string; count: number }[] = await json('https://api.sleeper.app/v1/players/nfl/trending/add?lookback_hours=24&limit=300')
  const sleeperAdds: Record<number, number> = {}
  for (const t of trending) {
    const e = sleeperToEspn.get(String(t.player_id))
    if (e !== undefined) sleeperAdds[e] = t.count
  }

  const recentPoints: Record<number, (number | null)[]> = {}
  for (const p of players.values()) recentPoints[p.id] = [week - 4, week - 3, week - 2, week - 1].filter((w) => w > 0).map((w) => (p.weeks[w]?.actual ? pts(p, w, 'actual') : null))

  const data: LeagueData = {
    leagueId: 'sample',
    season,
    week,
    myTeamId,
    rules,
    teams,
    rosters,
    freeAgents: pool.filter((p) => !taken.has(p.id)).map((player) => ({ player, status: 'FREEAGENT' as const, waiverClears: null })),
    matchups,
    transactions: [],
    proTeams,
    games,
    sleeperAdds,
    recentPoints,
    defenseRanks: dRanks,
    usage: {},
    fetchedAt: Date.now()
  }
  const model = JSON.parse(readFileSync(join(ROOT, 'resources', 'model.json'), 'utf8')) as Model
  const snap = analyzeLeague(data, model, 'Sample League')
  writeFileSync(join(CACHE, 'demo-league.json'), JSON.stringify(snap))
  console.log(`Analysis: ${snap.lineup.changes.length} lineup changes, ${snap.waivers.plan.length} claims, ${snap.trades.length} trades, win ${(snap.win?.winProbability ?? NaN) * 100}%`)
  for (const c of snap.lineup.changes) console.log('  ', c.text)
  console.log('Wrote .cache/demo-league.json')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
