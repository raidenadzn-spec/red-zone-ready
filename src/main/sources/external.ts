import type { WeatherInfo } from '@engine/types'
import { fetchCached } from '../http'
import { forecastUrl, weatherAtKickoff } from './weather'

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Sleeper's trending adds over the last 24 hours: sleeper id → adds. Gauges waiver competition. */
export async function sleeperTrending(): Promise<{ adds: Map<string, number>; fetchedAt: number }> {
  const res = await fetchCached<any[]>('https://api.sleeper.app/v1/players/nfl/trending/add?lookback_hours=24&limit=300', {
    maxAgeMs: 30 * 60_000
  })
  return { adds: new Map((res.data ?? []).map((r) => [String(r.player_id), Number(r.count)])), fetchedAt: res.fetchedAt }
}

/** Hourly Open-Meteo forecast at kickoff for an outdoor stadium. Null if the game is too far out. */
export async function kickoffWeather(homeAbbrev: string, kickoff: number): Promise<WeatherInfo | null> {
  const url = forecastUrl(homeAbbrev, kickoff)
  if (!url) return null
  const res = await fetchCached<any>(url, { maxAgeMs: 60 * 60_000 })
  return weatherAtKickoff(res.data, kickoff, res.fetchedAt)
}
