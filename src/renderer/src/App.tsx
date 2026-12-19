import { useEffect, useState, type ReactNode } from 'react'
import { DAY_KEYS, dayKeyFor, type DayKey } from '@shared/days'
import { Header } from './components/Header'
import { MatchupCard, NewsPanel, WinGauge } from './components/RightRail'
import { Sidebar } from './components/Sidebar'
import type { LeagueFilter, Route } from './lib/route'
import { useUiSettings } from './lib/settings'
import { AccuracyView } from './views/AccuracyView'
import { DayView } from './views/DayView'
import { HistoryView } from './views/HistoryView'
import { SettingsView } from './views/SettingsView'
import { StyleGuide } from './views/StyleGuide'

function useToday(): DayKey {
  const [today, setToday] = useState(() => dayKeyFor(new Date()))
  useEffect(() => {
    const id = setInterval(() => setToday(dayKeyFor(new Date())), 60_000)
    return () => clearInterval(id)
  }, [])
  return today
}

export function App(): ReactNode {
  const [ui, setUi] = useUiSettings()
  const today = useToday()
  const [route, setRoute] = useState<Route>({ view: 'day', day: today })
  const [league, setLeague] = useState<LeagueFilter>('all')

  // Notifications and the tray can ask for a specific tab.
  useEffect(
    () =>
      window.rzr?.onNavigate((r) => {
        if (r === 'settings' || r === 'history' || r === 'accuracy' || r === 'kit') setRoute({ view: r })
        else if (r.startsWith('day:') && (DAY_KEYS as readonly string[]).includes(r.slice(4)))
          setRoute({ view: 'day', day: r.slice(4) as DayKey })
      }),
    []
  )

  // Dev-only design system page.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'k') setRoute({ view: 'kit' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  let content: ReactNode
  switch (route.view) {
    case 'day':
      content = <DayView day={route.day} isToday={route.day === today} onOpenSettings={() => setRoute({ view: 'settings' })} />
      break
    case 'settings':
      content = <SettingsView ui={ui} setUi={setUi} />
      break
    case 'history':
      content = <HistoryView />
      break
    case 'accuracy':
      content = <AccuracyView />
      break
    case 'kit':
      content = <StyleGuide />
      break
  }

  return (
    <div className="frame">
      <Sidebar route={route} setRoute={setRoute} goToday={() => setRoute({ view: 'day', day: today })} />
      <div className="workspace">
        <Header route={route} setRoute={setRoute} today={today} leagues={[]} league={league} setLeague={setLeague} />
        <div className="content">
          <main className="column">{content}</main>
          <aside className="column" aria-label="Matchup and news">
            <MatchupCard />
            <WinGauge value={null} />
            <NewsPanel open={ui.newsOpen} setOpen={(newsOpen) => setUi({ newsOpen })} />
          </aside>
        </div>
      </div>
    </div>
  )
}
