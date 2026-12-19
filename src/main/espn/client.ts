import { cookieHeader, loadAuth } from '../secure'
import { fetchCached, type Fetched } from '../http'

/* eslint-disable @typescript-eslint/no-explicit-any */
const READS = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl'

function authHeaders(): Record<string, string> {
  const auth = loadAuth()
  return auth ? { Cookie: cookieHeader(auth) } : {}
}

export function seasons(): Promise<Fetched<any>> {
  return fetchCached(`${READS}/seasons`, { maxAgeMs: 3 * 3600_000 })
}

export function proSchedule(season: number): Promise<Fetched<any>> {
  return fetchCached(`${READS}/seasons/${season}?view=proTeamSchedules_wl`, { maxAgeMs: 12 * 3600_000 })
}

/** One league request with several views. Cookies go with every call. */
export function league(leagueId: string, season: number, views: string[], opts: { scoringPeriodId?: number; maxAgeMs?: number } = {}): Promise<Fetched<any>> {
  const q = views.map((v) => `view=${v}`).join('&') + (opts.scoringPeriodId ? `&scoringPeriodId=${opts.scoringPeriodId}` : '')
  return fetchCached(`${READS}/seasons/${season}/segments/0/leagues/${leagueId}?${q}`, {
    headers: authHeaders(),
    auth: true,
    maxAgeMs: opts.maxAgeMs ?? 5 * 60_000
  })
}

/** Player pool for a league (free agents, or specific players), filtered with ESPN's x-fantasy-filter header. */
export function leaguePlayers(leagueId: string, season: number, week: number, filter: object, maxAgeMs = 10 * 60_000): Promise<Fetched<any>> {
  const f = JSON.stringify(filter)
  return fetchCached(`${READS}/seasons/${season}/segments/0/leagues/${leagueId}?view=kona_player_info&scoringPeriodId=${week}`, {
    headers: { ...authHeaders(), 'x-fantasy-filter': f },
    cacheKey: `players:${leagueId}:${season}:${week}:${f}`,
    auth: true,
    maxAgeMs
  })
}

/** Stats this app needs on each player: last 4 weeks, this week's projection, rest-of-season projection. */
export function statsFilter(season: number, week: number): object {
  return {
    filterStatsForTopScoringPeriodIds: { value: 4, additionalValue: [`00${season}`, `10${season}`, `11${season}${week}`] }
  }
}

export function fan(swid: string): Promise<Fetched<any>> {
  return fetchCached(`https://fan.api.espn.com/apis/v2/fans/${encodeURIComponent(swid)}?displayHiddenPrefs=true&context=fantasy&useCookieAuth=true&source=fantasyapp-ios&featureFlags=challengeEntries`, {
    headers: authHeaders(),
    auth: true,
    maxAgeMs: 10 * 60_000
  })
}

export function scoreboard(maxAgeMs = 5 * 60_000): Promise<Fetched<any>> {
  return fetchCached('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard', { maxAgeMs })
}

/** Latest fantasy news across all players (one request), filtered to the players we care about. */
export function news(maxAgeMs = 20 * 60_000): Promise<Fetched<any>> {
  return fetchCached('https://site.api.espn.com/apis/fantasy/v2/games/ffl/news/players?limit=200', { maxAgeMs })
}

export function playerNews(playerId: number): Promise<Fetched<any>> {
  return fetchCached(`https://site.api.espn.com/apis/fantasy/v2/games/ffl/news/players?playerId=${playerId}&limit=6`, { maxAgeMs: 20 * 60_000 })
}
