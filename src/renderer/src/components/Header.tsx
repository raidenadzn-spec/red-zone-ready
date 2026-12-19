import { Flag } from 'lucide-react'
import type { ReactNode } from 'react'
import { DAY_KEYS, DAYS, type DayKey } from '@shared/days'
import type { LeagueFilter, Route } from '@renderer/lib/route'
import { Segmented } from './ui'

export interface LeagueOption {
  id: string
  name: string
}

export function Header({ route, setRoute, today, leagues, league, setLeague }: {
  route: Route
  setRoute: (r: Route) => void
  today: DayKey
  leagues: LeagueOption[]
  league: LeagueFilter
  setLeague: (l: LeagueFilter) => void
}): ReactNode {
  const activeDay = route.view === 'day' ? route.day : ('' as DayKey)
  const date = new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })
  return (
    <header className="header">
      <span className="date">
        <Flag size="0.95rem" aria-hidden />
        {date}
      </span>
      <div className="grow" />
      <Segmented
        label="Day of the week"
        value={activeDay}
        onChange={(day) => setRoute({ view: 'day', day })}
        options={DAY_KEYS.map((k) => ({
          value: k,
          label: DAYS[k].short,
          dot: k === today,
          title: `${DAYS[k].title}${k === today ? ' (today)' : ''}`
        }))}
      />
      <div className="grow" />
      <Segmented
        label="League"
        value={league}
        onChange={setLeague}
        options={[{ value: 'all', label: 'All leagues' }, ...leagues.map((l) => ({ value: l.id, label: l.name }))]}
      />
    </header>
  )
}
