import type { WeatherInfo } from '@engine/types'
import { STADIUMS } from './stadiums'

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Open-Meteo hourly forecast URL for a home stadium on kickoff day, or null if out of range. */
export function forecastUrl(homeAbbrev: string, kickoff: number, now = Date.now()): string | null {
  const s = STADIUMS[homeAbbrev]
  if (!s) return null
  const hoursAhead = (kickoff - now) / 3600_000
  if (hoursAhead > 15 * 24 || hoursAhead < -6) return null
  const day = new Date(kickoff).toISOString().slice(0, 10)
  return (
    `https://api.open-meteo.com/v1/forecast?latitude=${s.lat}&longitude=${s.lon}` +
    `&hourly=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m&wind_speed_unit=mph&temperature_unit=fahrenheit` +
    `&precipitation_unit=inch&timezone=UTC&start_date=${day}&end_date=${day}`
  )
}

/** Averages the forecast over the game window (kickoff hour + next 2 hours). */
export function weatherAtKickoff(json: any, kickoff: number, fetchedAt: number): WeatherInfo | null {
  const h = json?.hourly
  if (!h?.time) return null
  const target = new Date(kickoff)
  target.setUTCMinutes(0, 0, 0)
  const idx: number[] = h.time
    .map((t: string, i: number) => ({ t: Date.parse(t + 'Z'), i }))
    .filter((x: { t: number }) => x.t >= target.getTime() && x.t <= target.getTime() + 2 * 3600_000)
    .map((x: { i: number }) => x.i)
  if (!idx.length) return null
  const avg = (arr: number[] | undefined): number | null => {
    const v = idx.map((i) => arr?.[i]).filter((x): x is number => typeof x === 'number')
    return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null
  }
  const wind = avg(h.wind_speed_10m)
  const gust = avg(h.wind_gusts_10m)
  const temp = avg(h.temperature_2m)
  const precip = idx.reduce((s, i) => s + (h.precipitation?.[i] ?? 0), 0)
  const parts = [
    wind !== null ? `Wind ${Math.round(wind)} mph${gust !== null && gust > wind + 5 ? ` (gusts ${Math.round(gust)})` : ''}` : null,
    temp !== null ? `${Math.round(temp)}°F` : null,
    precip >= 0.05 ? `${precip >= 0.3 ? 'Heavy' : 'Some'} rain/snow (${precip.toFixed(2)} in)` : null
  ].filter(Boolean)
  return { windMph: wind, gustMph: gust, tempF: temp, precipIn: precip, summary: parts.join(' · '), fetchedAt }
}
