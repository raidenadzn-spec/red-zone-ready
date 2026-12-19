/** Day tabs run Monday → Sunday, matching the fantasy week. */
export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type DayKey = (typeof DAY_KEYS)[number]

export interface DayInfo {
  key: DayKey
  short: string
  title: string
  subtitle: string
}

export const DAYS: Record<DayKey, DayInfo> = {
  mon: { key: 'mon', short: 'Mon', title: 'Weekly recap', subtitle: 'Scores, bench points and standings' },
  tue: { key: 'tue', short: 'Tue', title: 'Waiver targets', subtitle: 'Claims run Wednesday' },
  wed: { key: 'wed', short: 'Wed', title: 'Waiver results', subtitle: 'Who you got and new free agents' },
  thu: { key: 'thu', short: 'Thu', title: 'Lineup plan', subtitle: 'Start/sit and win probability' },
  fri: { key: 'fri', short: 'Fri', title: 'Injuries & trades', subtitle: 'The Friday deep dive' },
  sat: { key: 'sat', short: 'Sat', title: 'Weather & lines', subtitle: 'Wind, rain and line moves' },
  sun: { key: 'sun', short: 'Sun', title: 'Game day', subtitle: 'Final check and live scoring' }
}

/** Maps a JS Date (local time) to its Monday-first day tab. */
export function dayKeyFor(date: Date): DayKey {
  // getDay(): 0 = Sunday … 6 = Saturday
  return DAY_KEYS[(date.getDay() + 6) % 7]
}
