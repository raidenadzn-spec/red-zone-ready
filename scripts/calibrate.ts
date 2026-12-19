/**
 * Builds resources/model.json from real historical data, and backtests it.
 *
 *   npm run calibrate      fit + backtest, write resources/model.json
 *   npm run backtest       same, but only print the report (writes nothing)
 *
 * Data (all public, downloaded into .cache/calibration and reused):
 *   - ESPN weekly projections and results, standard PPR scoring, for fantasy-relevant players 2019–2025
 *   - nflverse schedules (betting lines, roof, weather, starting QBs, final scores)
 *   - nflverse weekly player stats (defense vs position), injury reports and snap counts (who played)
 *   - the nflverse/dynastyprocess player ID table
 *
 * Every adjustment is a ratio of (actual / ESPN projection) in games with a condition, divided by the
 * same ratio in all other games for that position, with a bootstrap 95% CI. An adjustment ships only if
 * its CI excludes 1 AND applying it lowered error in the rolling-origin backtest (fit on earlier seasons,
 * test on the next one). The backtest compares against ESPN's own projections as the baseline.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Position } from '@shared/espn'
import { CONDITIONS, effectId, impliedPoints, type GameContext } from '@engine/conditions'
import { defenseRanks, type WeeklyRow } from '@engine/history'
import { emptyModel, QUANTILES, type BacktestSummary, type CorrelationFit, type Effect, type Model, type ResidualBucket } from '@engine/model'
import { correlation, correlationCI, makeRng, mean, quantile, type Rng } from '@engine/stats'

const SEASONS = [2019, 2020, 2021, 2022, 2023, 2024, 2025]
const TEST_SEASONS = [2022, 2023, 2024, 2025]
const WEEKS = 17
const MIN_N = 60
const DRY = process.argv.includes('--dry')
const ROOT = process.cwd()
const CACHE = join(ROOT, '.cache', 'calibration')
mkdirSync(CACHE, { recursive: true })

const ESPN = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl'
const REL = 'https://github.com/nflverse/nflverse-data/releases/download'
const POS_SLOTS: [Position, number, number][] = [
  ['QB', 0, 48],
  ['RB', 2, 130],
  ['WR', 4, 170],
  ['TE', 6, 60],
  ['K', 17, 34],
  ['D/ST', 16, 32]
]
const ESPN_TO_NFLVERSE: Record<string, string> = { WSH: 'WAS', LAR: 'LA' }
const OLD_NFLVERSE: Record<string, string> = { OAK: 'LV', SD: 'LAC', STL: 'LA' }
const nv = (t: string): string => OLD_NFLVERSE[t] ?? t

/* ---------------- downloads (cached on disk) ---------------- */

async function get(url: string, file: string, headers: Record<string, string> = {}): Promise<string> {
  const path = join(CACHE, file)
  if (existsSync(path)) return readFileSync(path, 'utf8')
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': 'red-zone-ready-calibration', ...headers } })
    if (res.ok) {
      const text = await res.text()
      writeFileSync(path, text)
      await new Promise((r) => setTimeout(r, 400))
      return text
    }
    if (res.status === 404) throw new Error(`404 ${url}`)
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)))
  }
  throw new Error(`Failed ${url}`)
}

function csv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter(Boolean)
  const head = splitCsv(lines[0])
  return lines.slice(1).map((l) => {
    const cells = splitCsv(l)
    const o: Record<string, string> = {}
    head.forEach((h, i) => (o[h] = cells[i] ?? ''))
    return o
  })
}

function splitCsv(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (c === '"') q = false
      else cur += c
    } else if (c === '"') q = true
    else if (c === ',') {
      out.push(cur)
      cur = ''
    } else cur += c
  }
  out.push(cur)
  return out
}

const num = (s: string | undefined): number | null => (s === undefined || s === '' || s === 'NA' ? null : Number.isFinite(Number(s)) ? Number(s) : null)

/* ---------------- assemble player-weeks ---------------- */

interface Row {
  season: number
  week: number
  espnId: number
  position: Position
  team: string // nflverse abbreviation
  opponent: string
  projected: number
  actual: number
  ctx: GameContext
  gameKey: string
}

interface Game {
  season: number
  week: number
  home: string
  away: string
  homeScore: number | null
  awayScore: number | null
  spread: number | null // home team, ESPN sign (negative = home favored)
  total: number | null
  outdoor: boolean | null
  temp: number | null
  wind: number | null
  homeQb: string
  awayQb: string
}

async function loadGames(): Promise<Game[]> {
  const rows = csv(await get(`${REL}/schedules/games.csv`, 'games.csv'))
  return rows
    .filter((r) => r.game_type === 'REG' && SEASONS.includes(Number(r.season)))
    .map((r) => {
      const roof = r.roof
      const spreadLine = num(r.spread_line) // nflverse: positive = home favored
      return {
        season: Number(r.season),
        week: Number(r.week),
        home: nv(r.home_team),
        away: nv(r.away_team),
        homeScore: num(r.home_score),
        awayScore: num(r.away_score),
        spread: spreadLine === null ? null : -spreadLine,
        total: num(r.total_line),
        outdoor: roof === 'outdoors' || roof === 'open' ? true : roof === 'dome' || roof === 'closed' ? false : null,
        temp: num(r.temp),
        wind: num(r.wind),
        homeQb: r.home_qb_id,
        awayQb: r.away_qb_id
      }
    })
}

async function proTeamAbbrevs(season: number): Promise<Map<number, string>> {
  const json = JSON.parse(await get(`${ESPN}/seasons/${season}?view=proTeamSchedules_wl`, `proteams-${season}.json`))
  const m = new Map<number, string>()
  for (const t of json.settings?.proTeams ?? []) if (t.id > 0) {
    const a = String(t.abbrev).toUpperCase()
    m.set(t.id, nv(ESPN_TO_NFLVERSE[a] ?? a))
  }
  return m
}

interface EspnWeek {
  espnId: number
  position: Position
  season: number
  week: number
  proTeamId: number
  projected: number
  actual: number
}

async function espnSeason(season: number): Promise<EspnWeek[]> {
  const out: EspnWeek[] = []
  for (const [position, slot, limit] of POS_SLOTS) {
    const filter = {
      players: {
        filterSlotIds: { value: [slot] },
        filterStatsForSplitTypeIds: { value: [1] },
        filterStatsForSourceIds: { value: [0, 1] },
        limit,
        sortPercOwned: { sortAsc: false, sortPriority: 1 }
      }
    }
    const json = JSON.parse(
      await get(`${ESPN}/seasons/${season}/segments/0/leaguedefaults/3?view=kona_player_info`, `espn-${season}-${slot}.json`, {
        'x-fantasy-filter': JSON.stringify(filter)
      })
    )
    for (const p of json.players ?? []) {
      const stats = p.player?.stats ?? []
      const proj = new Map<number, { v: number; team: number }>()
      const act = new Map<number, { v: number; team: number }>()
      for (const s of stats) {
        if (s.seasonId !== season || s.statSplitTypeId !== 1) continue
        const target = s.statSourceId === 1 ? proj : s.statSourceId === 0 ? act : null
        target?.set(s.scoringPeriodId, { v: s.appliedTotal ?? 0, team: s.proTeamId ?? p.player.proTeamId })
      }
      for (const [week, pr] of proj) {
        const a = act.get(week)
        if (!a || week > WEEKS) continue
        out.push({ espnId: p.player.id, position, season, week, proTeamId: a.team || pr.team, projected: pr.v, actual: a.v })
      }
    }
  }
  return out
}

async function weeklyNflverse(season: number): Promise<WeeklyRow[]> {
  const rows = csv(await get(`${REL}/stats_player/stats_player_week_${season}.csv`, `stats_player_week_${season}.csv`))
  return rows
    .filter((r) => r.season_type === 'REG')
    .map((r) => ({
      gsis: r.player_id,
      position: r.position,
      season,
      week: Number(r.week),
      team: nv(r.team),
      opponent: nv(r.opponent_team),
      attempts: num(r.attempts) ?? 0,
      carries: num(r.carries) ?? 0,
      targets: num(r.targets) ?? 0,
      targetShare: num(r.target_share),
      airShare: num(r.air_yards_share),
      ppr: num(r.fantasy_points_ppr) ?? 0
    }))
}

async function buildRows(games: Game[]): Promise<Row[]> {
  const rows: Row[] = []
  for (const season of SEASONS) {
    process.stdout.write(`  ${season}: ESPN`)
    const teams = await proTeamAbbrevs(season)
    const espn = await espnSeason(season)
    process.stdout.write(' · nflverse')
    const weekly = await weeklyNflverse(season)
    const seasonGames = games.filter((g) => g.season === season)
    const usualQbBefore = (team: string, week: number): string | null => {
      const counts = new Map<string, number>()
      for (const g of seasonGames) {
        if (g.week >= week) continue
        const qb = g.home === team ? g.homeQb : g.away === team ? g.awayQb : null
        if (qb) counts.set(qb, (counts.get(qb) ?? 0) + 1)
      }
      const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
      return best && best[1] >= 2 ? best[0] : null
    }
    const ranksByWeek = new Map<number, Map<string, Map<string, number>>>()
    for (let w = 1; w <= WEEKS; w++) ranksByWeek.set(w, defenseRanks(weekly.filter((r) => r.week < w)))

    let kept = 0
    for (const e of espn) {
      if (e.projected < 1) continue // ruled out or irrelevant before kickoff
      const team = teams.get(e.proTeamId)
      if (!team) continue
      const g = seasonGames.find((x) => x.week === e.week && (x.home === team || x.away === team))
      if (!g) continue
      const home = g.home === team
      const opponent = home ? g.away : g.home
      const spread = g.spread === null ? null : home ? g.spread : -g.spread
      const usual = usualQbBefore(team, e.week)
      const starter = home ? g.homeQb : g.awayQb
      const posKey = e.position === 'D/ST' || e.position === 'K' ? null : e.position
      rows.push({
        season,
        week: e.week,
        espnId: e.espnId,
        position: e.position,
        team,
        opponent,
        projected: e.projected,
        actual: e.actual,
        gameKey: `${season}-${e.week}-${g.away}-${g.home}`,
        ctx: {
          outdoor: g.outdoor,
          windMph: g.outdoor === false ? 0 : g.wind,
          tempF: g.outdoor === false ? 70 : g.temp,
          spread,
          impliedPoints: impliedPoints(g.total, spread),
          backupQb: usual && starter ? usual !== starter : null,
          defenseRank: posKey ? ranksByWeek.get(e.week)?.get(opponent)?.get(posKey) ?? null : null
        }
      })
      kept++
    }
    console.log(` · ${kept} player-weeks`)
  }
  return rows
}

/* ---------------- fitting ---------------- */

function relativeEffect(inGroup: Row[], outGroup: Row[], rng: Rng, resamples = 300): { ratio: number; lo: number; hi: number } {
  const r = (rs: Row[]): number => rs.reduce((s, x) => s + x.actual, 0) / rs.reduce((s, x) => s + x.projected, 0)
  const ratio = r(inGroup) / r(outGroup)
  const boots: number[] = []
  const pick = (rs: Row[]): [number, number] => {
    let a = 0
    let p = 0
    for (let i = 0; i < rs.length; i++) {
      const x = rs[Math.floor(rng() * rs.length)]
      a += x.actual
      p += x.projected
    }
    return [a, p]
  }
  for (let b = 0; b < resamples; b++) {
    const [a1, p1] = pick(inGroup)
    const [a2, p2] = pick(outGroup)
    if (p1 > 0 && p2 > 0 && a2 !== 0) boots.push(a1 / p1 / (a2 / p2))
  }
  return { ratio, lo: quantile(boots, 0.025), hi: quantile(boots, 0.975) }
}

function fitEffects(rows: Row[], rng: Rng): Effect[] {
  const out: Effect[] = []
  for (const cond of CONDITIONS) {
    for (const position of cond.positions) {
      const posRows = rows.filter((r) => r.position === position)
      const yes: Row[] = []
      const no: Row[] = []
      for (const r of posRows) {
        const t = cond.test(r.ctx)
        if (t === true) yes.push(r)
        else if (t === false) no.push(r)
      }
      if (yes.length < MIN_N || no.length < MIN_N) continue
      const fit = relativeEffect(yes, no, rng)
      if (!Number.isFinite(fit.ratio)) continue
      out.push({
        id: effectId(cond.key, position),
        label: cond.label,
        position,
        ratio: fit.ratio,
        lo: fit.lo,
        hi: fit.hi,
        n: yes.length,
        significant: fit.lo > 1 || fit.hi < 1,
        backtestMaeDelta: null,
        enabled: false
      })
    }
  }
  return out
}

function adjusted(r: Row, effects: Effect[], only?: string): number {
  let ratio = 1
  for (const cond of CONDITIONS) {
    if (cond.test(r.ctx) !== true) continue
    const id = effectId(cond.key, r.position)
    if (only && id !== only) continue
    const e = effects.find((x) => x.id === id)
    if (e && (only || e.enabled)) ratio *= e.ratio
  }
  return r.projected * ratio
}

function residuals(rows: Row[]): Record<Position, ResidualBucket[]> {
  const out = emptyModel().residuals
  for (const pos of Object.keys(out) as Position[]) {
    const list = rows.filter((r) => r.position === pos && r.projected >= 1).sort((a, b) => a.projected - b.projected)
    if (list.length < 200) continue
    const nb = list.length > 4000 ? 5 : list.length > 1500 ? 4 : 3
    for (let b = 0; b < nb; b++) {
      const part = list.slice(Math.floor((b * list.length) / nb), Math.floor(((b + 1) * list.length) / nb))
      const ratios = part.map((r) => r.actual / r.projected)
      out[pos].push({
        min: b === 0 ? 0 : part[0].projected,
        max: b === nb - 1 ? 999 : part.at(-1)!.projected,
        n: part.length,
        q: QUANTILES.map((q) => round3(quantile(ratios, q)))
      })
    }
  }
  return out
}

function correlations(rows: Row[]): Model['correlations'] {
  const byGame = new Map<string, Row[]>()
  for (const r of rows) {
    const k = `${r.season}-${r.week}`
    const list = byGame.get(k) ?? []
    list.push(r)
    byGame.set(k, list)
  }
  const qbX: number[] = []
  const pcY: number[] = []
  const qbD: number[] = []
  const dstY: number[] = []
  for (const list of byGame.values()) {
    for (const qb of list.filter((r) => r.position === 'QB' && r.projected >= 10)) {
      const res = qb.actual / qb.projected - 1
      for (const pc of list.filter((r) => (r.position === 'WR' || r.position === 'TE') && r.team === qb.team && r.projected >= 5)) {
        qbX.push(res)
        pcY.push(pc.actual / pc.projected - 1)
      }
      const dst = list.find((r) => r.position === 'D/ST' && r.team === qb.opponent)
      if (dst) {
        qbD.push(qb.actual - qb.projected)
        dstY.push(dst.actual - dst.projected)
      }
    }
  }
  const fit = (x: number[], y: number[]): CorrelationFit | null => {
    if (x.length < 100) return null
    const r = correlation(x, y)
    const [lo, hi] = correlationCI(r, x.length)
    return { r: round3(r), lo: round3(lo), hi: round3(hi), n: x.length }
  }
  return { qbWithOwnPassCatcher: fit(qbX, pcY), qbWithOpposingDst: fit(qbD, dstY) }
}

async function playProbability(rows: Row[]): Promise<Model['playProbability']> {
  const ids = csv(await get('https://github.com/dynastyprocess/data/raw/master/files/db_playerids.csv', 'db_playerids.csv'))
  const gsisToPfr = new Map<string, string>()
  const gsisToEspn = new Map<string, number>()
  for (const r of ids) {
    if (r.gsis_id && r.gsis_id !== 'NA' && r.pfr_id && r.pfr_id !== 'NA') gsisToPfr.set(r.gsis_id, r.pfr_id)
    if (r.gsis_id && r.gsis_id !== 'NA' && num(r.espn_id) !== null) gsisToEspn.set(r.gsis_id, Number(r.espn_id))
  }
  const relevant = new Set(rows.map((r) => r.espnId))
  const counts: Record<string, { played: number; n: number }> = {}
  for (const season of SEASONS) {
    const inj = csv(await get(`${REL}/injuries/injuries_${season}.csv`, `injuries_${season}.csv`))
    const snaps = csv(await get(`${REL}/snap_counts/snap_counts_${season}.csv`, `snap_counts_${season}.csv`))
    const played = new Set<string>()
    for (const s of snaps) if (s.game_type === 'REG' && (num(s.offense_snaps) ?? 0) > 0) played.add(`${s.pfr_player_id}:${s.week}`)
    for (const i of inj) {
      if (i.game_type !== 'REG' || !['QB', 'RB', 'WR', 'TE'].includes(i.position)) continue
      const status = i.report_status?.toUpperCase()
      if (status !== 'QUESTIONABLE' && status !== 'DOUBTFUL') continue
      const pfr = gsisToPfr.get(i.gsis_id)
      const espn = gsisToEspn.get(i.gsis_id)
      if (!pfr || espn === undefined || !relevant.has(espn)) continue
      const c = (counts[status] ??= { played: 0, n: 0 })
      c.n++
      if (played.has(`${pfr}:${i.week}`)) c.played++
    }
  }
  const out: Model['playProbability'] = {}
  for (const [k, c] of Object.entries(counts)) if (c.n >= 50) out[k] = { p: round3(c.played / c.n), n: c.n }
  return out
}

function teamCeiling(rows: Row[], games: Game[]): Model['teamCeilingRatio'] {
  const pts = new Map<string, number>()
  for (const r of rows) {
    if (!['QB', 'RB', 'WR', 'TE'].includes(r.position)) continue
    const k = `${r.gameKey}:${r.team}`
    pts.set(k, (pts.get(k) ?? 0) + r.actual)
  }
  const ratios: number[] = []
  for (const g of games) {
    for (const [team, score] of [
      [g.home, g.homeScore],
      [g.away, g.awayScore]
    ] as const) {
      if (score === null || score < 10) continue
      const v = pts.get(`${g.season}-${g.week}-${g.away}-${g.home}:${team}`)
      if (v !== undefined) ratios.push(v / score)
    }
  }
  return ratios.length >= 500 ? { p90: round3(quantile(ratios, 0.9)), n: ratios.length } : null
}

/* ---------------- backtest ---------------- */

function startSit(rows: Row[], predict: (r: Row) => number): { correct: number; pairs: number } {
  const groups = new Map<string, Row[]>()
  for (const r of rows) {
    if (r.position === 'K' || r.position === 'D/ST') continue
    const k = `${r.season}-${r.week}-${r.position}`
    const list = groups.get(k) ?? []
    list.push(r)
    groups.set(k, list)
  }
  let correct = 0
  let pairs = 0
  for (const list of groups.values()) {
    list.sort((a, b) => a.projected - b.projected)
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i]
      const b = list[i + 1]
      if (b.projected - a.projected > 3 || a.actual === b.actual) continue
      const pick = predict(a) > predict(b) ? a : b
      const other = pick === a ? b : a
      pairs++
      if (pick.actual > other.actual) correct++
    }
  }
  return { correct, pairs }
}

const mae = (rows: Row[], f: (r: Row) => number): number => mean(rows.map((r) => Math.abs(r.actual - f(r))))

/** MAE change on `rows` when only effect `id` is applied (negative = it helped). */
function effectDelta(rows: Row[], effects: Effect[], id: string): number | null {
  const touched = rows.filter((r) => adjusted(r, effects, id) !== r.projected)
  if (!touched.length) return null
  return touched.reduce((s, r) => s + Math.abs(r.actual - adjusted(r, effects, id)) - Math.abs(r.actual - r.projected), 0)
}

/**
 * Rolling-origin backtest of the exact shipping rule. For each test season T:
 *   1. fit on seasons < T−1, keep significant effects that lowered error on season T−1 (validation);
 *   2. refit on seasons < T, apply the kept effects that are still significant;
 *   3. score season T against ESPN's projections.
 * Nothing from season T is used to decide anything applied to season T.
 */
function backtest(rows: Row[], rng: Rng): { summary: BacktestSummary; perEffect: Map<string, number> } {
  const perEffect = new Map<string, number>()
  const bySeason: BacktestSummary['bySeason'] = []
  const scored: { r: Row; engine: number }[] = []
  for (const season of TEST_SEASONS) {
    const valSeason = season - 1
    const early = fitEffects(rows.filter((r) => r.season < valSeason), rng)
    const val = rows.filter((r) => r.season === valSeason)
    const kept = new Set<string>()
    for (const e of early.filter((x) => x.significant)) {
      const d = effectDelta(val, early, e.id)
      if (d !== null && d < 0) kept.add(e.id)
    }
    const effects = fitEffects(rows.filter((r) => r.season < season), rng).map((e) => ({ ...e, enabled: e.significant && kept.has(e.id) }))
    const test = rows.filter((r) => r.season === season)
    for (const e of effects.filter((x) => x.significant)) {
      const d = effectDelta(test, effects, e.id)
      if (d !== null) perEffect.set(e.id, (perEffect.get(e.id) ?? 0) + d)
    }
    const eng = (r: Row): number => adjusted(r, effects)
    const base = startSit(test, (r) => r.projected)
    const engSS = startSit(test, eng)
    bySeason.push({
      season,
      n: test.length,
      baselineMae: round3(mae(test, (r) => r.projected)),
      engineMae: round3(mae(test, eng)),
      baselineStartSit: round3(base.correct / base.pairs),
      engineStartSit: round3(engSS.correct / engSS.pairs)
    })
    for (const r of test) scored.push({ r, engine: eng(r) })
  }
  const all = scored.map((s) => s.r)
  const engineOf = new Map(scored.map((s) => [s.r, s.engine]))
  const base = startSit(all, (r) => r.projected)
  const eng = startSit(all, (r) => engineOf.get(r) ?? r.projected)
  const positions: Position[] = ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST']
  return {
    perEffect,
    summary: {
      seasons: TEST_SEASONS,
      n: all.length,
      baselineMae: round3(mae(all, (r) => r.projected)),
      engineMae: round3(mae(all, (r) => engineOf.get(r) ?? r.projected)),
      baselineStartSit: round3(base.correct / base.pairs),
      engineStartSit: round3(eng.correct / eng.pairs),
      startSitPairs: base.pairs,
      bySeason,
      byPosition: positions.map((position) => {
        const p = all.filter((r) => r.position === position)
        return { position, n: p.length, baselineMae: round3(mae(p, (r) => r.projected)), engineMae: round3(mae(p, (r) => engineOf.get(r) ?? r.projected)) }
      })
    }
  }
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000
}

/* ---------------- main ---------------- */

async function main(): Promise<void> {
  console.log('Downloading (cached after the first run)…')
  const games = await loadGames()
  const rows = await buildRows(games)
  console.log(`${rows.length} player-weeks with an ESPN projection and result.`)
  const rng = makeRng(20261218)

  console.log('Backtesting (fit on earlier seasons, test on the next)…')
  const { summary, perEffect } = backtest(rows, rng)

  console.log('Fitting on all seasons…')
  const effects = fitEffects(rows, rng).map((e) => {
    const delta = perEffect.get(e.id)
    return {
      ...e,
      ratio: round3(e.ratio),
      lo: round3(e.lo),
      hi: round3(e.hi),
      backtestMaeDelta: delta === undefined ? null : round3(delta / Math.max(1, summary.n)),
      enabled: e.significant && delta !== undefined && delta < 0
    }
  })
  const model: Model = {
    version: 1,
    generatedAt: new Date().toISOString(),
    seasons: SEASONS,
    effects,
    residuals: residuals(rows),
    correlations: correlations(rows),
    playProbability: await playProbability(rows),
    teamCeilingRatio: teamCeiling(rows, games),
    backtest: summary
  }

  const shipped = new Set(effects.filter((e) => e.enabled).map((e) => e.id))
  console.log('\nBacktest vs ESPN projections (rolling origin, test seasons ' + TEST_SEASONS.join(', ') + ')')
  console.log(`  Player-weeks: ${summary.n}`)
  console.log(`  Mean absolute error: ESPN ${summary.baselineMae}  ·  Red Zone Ready ${summary.engineMae}`)
  console.log(`  Start/sit (close calls, ${summary.startSitPairs} pairs): ESPN ${(summary.baselineStartSit * 100).toFixed(1)}%  ·  Red Zone Ready ${(summary.engineStartSit * 100).toFixed(1)}%`)
  for (const s of summary.bySeason) console.log(`    ${s.season}: MAE ${s.baselineMae} → ${s.engineMae}, start/sit ${(s.baselineStartSit * 100).toFixed(1)}% → ${(s.engineStartSit * 100).toFixed(1)}%`)
  console.log(`\nEffects: ${effects.length} fitted, ${effects.filter((e) => e.significant).length} significant, ${shipped.size} enabled`)
  for (const e of effects.filter((x) => x.significant))
    console.log(`  ${e.enabled ? 'ON ' : 'off'} ${e.id.padEnd(20)} ${e.ratio.toFixed(3)} [${e.lo.toFixed(3)}, ${e.hi.toFixed(3)}] n=${e.n} backtest Δ=${e.backtestMaeDelta}`)
  console.log('\nPlay probability:', JSON.stringify(model.playProbability))
  console.log('Correlations:', JSON.stringify(model.correlations))
  console.log('Team ceiling:', JSON.stringify(model.teamCeilingRatio))

  if (!DRY) {
    writeFileSync(join(ROOT, 'resources', 'model.json'), JSON.stringify(model, null, 1) + '\n')
    console.log('\nWrote resources/model.json')
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
