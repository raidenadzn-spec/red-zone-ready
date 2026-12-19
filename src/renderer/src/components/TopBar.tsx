import { Clock, Settings, Target } from 'lucide-react'
import type { ReactNode } from 'react'
import { DAY_KEYS, DAYS, type DayKey } from '@shared/days'
import mark from '@renderer/assets/mark.svg'
import type { LeagueFilter, Route } from '@renderer/lib/route'
import { IconButton, Segmented } from './ui'

export interface LeagueOption {
  id: string
  name: string
}

export function TopBar({ route, setRoute, today, leagues, league, setLeague }: {
  route: Route
  setRoute: (r: Route) => void
  today: DayKey
  leagues: LeagueOption[]
  league: LeagueFilter
  setLeague: (l: LeagueFilter) => void
}): ReactNode {
  const activeDay = route.view === 'day' ? route.day : ('' as DayKey)
  return (
    <>
      <header className="topbar">
        <div className="logo">
          <img src={mark} alt="" />
          Red Zone Ready
        </div>
        <Segmented
          label="League"
          tone="slate"
          value={league}
          onChange={setLeague}
          options={[{ value: 'all', label: 'All leagues' }, ...leagues.map((l) => ({ value: l.id, label: l.name }))]}
        />
        <div className="spacer" />
        <IconButton icon={Target} label="Accuracy" active={route.view === 'accuracy'} onClick={() => setRoute({ view: 'accuracy' })} />
        <IconButton icon={Clock} label="History" active={route.view === 'history'} onClick={() => setRoute({ view: 'history' })} />
        <IconButton icon={Settings} label="Settings" active={route.view === 'settings'} onClick={() => setRoute({ view: 'settings' })} />
      </header>
      <nav className="daybar" aria-label="Days of the week">
        <Segmented
          label="Day"
          value={activeDay}
          onChange={(day) => setRoute({ view: 'day', day })}
          options={DAY_KEYS.map((k) => ({
            value: k,
            label: DAYS[k].short,
            dot: k === today,
            title: `${DAYS[k].title}${k === today ? ' (today)' : ''}`
          }))}
        />
      </nav>
    </>
  )
}
