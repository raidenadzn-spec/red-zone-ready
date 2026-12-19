import type { DayKey } from '@shared/days'

export type Route =
  | { view: 'day'; day: DayKey }
  | { view: 'settings' }
  | { view: 'history' }
  | { view: 'accuracy' }
  | { view: 'kit' }

/** League switcher value: a league id, or "all". */
export type LeagueFilter = 'all' | string
