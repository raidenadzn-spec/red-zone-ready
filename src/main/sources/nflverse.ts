import { nflverseTeam } from '@shared/espn'
import { defenseRanks, type WeeklyRow } from '@engine/history'
import { fetchCached } from '../http'
import { n, parseCsv } from './csv'

const REL = 'https://github.com/nflverse/nflverse-data/releases/download'
const IDS = 'https://github.com/dynastyprocess/data/raw/master/files/db_playerids.csv'

export interface IdMaps {
  espnToGsis: Map<number, string>
  gsisToEspn: Map<string, number>
  sleeperToEspn: Map<string, number>
}

/** ESPN ↔ nflverse (GSIS) ↔ Sleeper player IDs, from the nflverse-maintained ID table. Refreshed weekly. */
export async function idMaps(): Promise<IdMaps> {
  const res = await fetchCached<string>(IDS, { text: true, maxAgeMs: 7 * 86400_000, timeoutMs: 120_000 })
  const espnToGsis = new Map<number, string>()
  const gsisToEspn = new Map<string, number>()
  const sleeperToEspn = new Map<string, number>()
  for (const r of parseCsv(res.data, ['espn_id', 'gsis_id', 'sleeper_id'])) {
    const espn = n(r.espn_id)
    if (espn === null) continue
    if (r.gsis_id && r.gsis_id !== 'NA') {
      espnToGsis.set(espn, r.gsis_id)
      gsisToEspn.set(r.gsis_id, espn)
    }
    if (r.sleeper_id && r.sleeper_id !== 'NA') sleeperToEspn.set(r.sleeper_id, espn)
  }
  return { espnToGsis, gsisToEspn, sleeperToEspn }
}

const WEEKLY_COLS = [
  'player_id', 'position', 'season', 'week', 'season_type', 'team', 'opponent_team', 'attempts', 'carries', 'targets',
  'target_share', 'air_yards_share', 'fantasy_points_ppr'
]

/** This season's weekly player stats (refreshed nightly during the season). */
export async function weeklyStats(season: number): Promise<{ rows: WeeklyRow[]; fetchedAt: number }> {
  const res = await fetchCached<string>(`${REL}/stats_player/stats_player_week_${season}.csv`, {
    text: true,
    maxAgeMs: 20 * 3600_000,
    timeoutMs: 180_000,
    cacheKey: `nflverse:weekly:${season}`
  })
  const rows = parseCsv(res.data, WEEKLY_COLS)
    .filter((r) => r.season_type === 'REG' || r.season_type === 'POST')
    .map(toWeekly)
  return { rows, fetchedAt: res.fetchedAt }
}

function toWeekly(r: Record<string, string>): WeeklyRow {
  return {
    gsis: r.player_id,
    position: r.position,
    season: Number(r.season),
    week: Number(r.week),
    team: r.team,
    opponent: r.opponent_team,
    attempts: n(r.attempts) ?? 0,
    carries: n(r.carries) ?? 0,
    targets: n(r.targets) ?? 0,
    targetShare: n(r.target_share),
    airShare: n(r.air_yards_share),
    ppr: n(r.fantasy_points_ppr) ?? 0
  }
}

export interface TeamContext {
  /** nflverse team → position → defense rank (1 = gives up the most, adjusted for opponents). */
  defenseRank: (team: string, position: string) => number | null
  /** nflverse team → GSIS id of the QB with the most pass attempts this season. */
  usualQb: Map<string, string>
  /** Usage trend for a player (by GSIS): last 3 games vs season. */
  usage: (gsis: string) => { last3: number; season: number; metric: string } | null
  fetchedAt: number
}

export async function teamContext(season: number, beforeWeek: number): Promise<TeamContext> {
  const { rows, fetchedAt } = await weeklyStats(season)
  const prior = rows.filter((r) => r.week < beforeWeek)
  const ranks = defenseRanks(prior)
  const attempts = new Map<string, Map<string, number>>()
  for (const r of prior) {
    if (r.position !== 'QB') continue
    const m = attempts.get(r.team) ?? new Map<string, number>()
    m.set(r.gsis, (m.get(r.gsis) ?? 0) + r.attempts)
    attempts.set(r.team, m)
  }
  const usualQb = new Map<string, string>()
  for (const [team, m] of attempts) usualQb.set(team, [...m.entries()].sort((a, b) => b[1] - a[1])[0][0])

  const byPlayer = new Map<string, WeeklyRow[]>()
  for (const r of prior) {
    const list = byPlayer.get(r.gsis) ?? []
    list.push(r)
    byPlayer.set(r.gsis, list)
  }
  return {
    defenseRank: (team, position) => ranks.get(nflverseTeam(team))?.get(position) ?? null,
    usualQb,
    usage: (gsis) => {
      const list = (byPlayer.get(gsis) ?? []).sort((a, b) => a.week - b.week)
      if (list.length < 4) return null
      const pos = list[0].position
      const metric = pos === 'RB' ? 'carries + targets' : pos === 'QB' ? 'pass attempts' : 'target share'
      const v = (r: WeeklyRow): number => (pos === 'RB' ? r.carries + r.targets : pos === 'QB' ? r.attempts : (r.targetShare ?? 0) * 100)
      const season_ = list.reduce((s, r) => s + v(r), 0) / list.length
      const last = list.slice(-3)
      return { last3: last.reduce((s, r) => s + v(r), 0) / last.length, season: season_, metric }
    },
    fetchedAt
  }
}
