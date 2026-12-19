import { AlertTriangle, Download, Info } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { DAY_KEYS, dayKeyFor, type DayKey } from '@shared/days'
import { Header } from './components/Header'
import { MatchupCard, NewsPanel, WinGauge } from './components/RightRail'
import { Sidebar } from './components/Sidebar'
import { Button } from './components/ui'
import { ago, pts } from './lib/format'
import type { LeagueFilter, Route } from './lib/route'
import { useUiSettings } from './lib/settings'
import { useAppState } from './lib/state'
import { AccuracyView } from './views/AccuracyView'
import { DayView } from './views/DayView'
import { HistoryView } from './views/HistoryView'
import { SettingsView } from './views/SettingsView'
import { SetupView } from './views/SetupView'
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
  const state = useAppState()
  const today = useToday()
  const [route, setRoute] = useState<Route>({ view: 'day', day: today })
  const [league, setLeague] = useState<LeagueFilter>('all')
  const [setup, setSetup] = useState(false)
  const [aiEnabled, setAiEnabled] = useState(false)

  useEffect(() => {
    void window.rzr.getSettings().then((s) => setAiEnabled(s.aiEnabled))
  }, [route])

  // Notifications and the tray can ask for a specific tab.
  useEffect(
    () =>
      window.rzr.onNavigate((r) => {
        setSetup(false)
        if (r === 'settings' || r === 'history' || r === 'accuracy' || r === 'kit') setRoute({ view: r })
        else if (r.startsWith('day:') && (DAY_KEYS as readonly string[]).includes(r.slice(4))) setRoute({ view: 'day', day: r.slice(4) as DayKey })
      }),
    []
  )

  // Seeing the window clears the taskbar badge.
  useEffect(() => {
    const clear = (): void => window.rzr.setAlertBadge('none')
    window.addEventListener('focus', clear)
    return () => window.removeEventListener('focus', clear)
  }, [])

  // Dev-only design system page.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'k') setRoute({ view: 'kit' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const snaps = useMemo(() => {
    if (!state) return []
    const order = state.leagues.map((l) => l.id)
    return Object.values(state.snapshots).sort((a, b) => order.indexOf(a.leagueId) - order.indexOf(b.leagueId))
  }, [state])
  const shown = league === 'all' ? snaps : snaps.filter((s) => s.leagueId === league)
  const focus = shown[0] ?? null

  if (!state) return <div className="frame loading" />

  const firstRun = !state.demo && (!state.connected || state.leagues.length === 0)
  if (firstRun || setup) {
    return (
      <SetupView
        state={state}
        startAt={setup ? 'leagues' : undefined}
        onDone={() => {
          setSetup(false)
          setRoute({ view: 'day', day: today })
        }}
      />
    )
  }

  let content: ReactNode
  switch (route.view) {
    case 'day':
      content = <DayView day={route.day} isToday={route.day === today} state={state} leagues={shown} aiEnabled={aiEnabled && state.ai.available} onOpenSettings={() => setSetup(true)} />
      break
    case 'settings':
      content = <SettingsView state={state} ui={ui} setUi={setUi} onAddLeagues={() => setSetup(true)} />
      break
    case 'history':
      content = <HistoryView leagues={state.leagues} />
      break
    case 'accuracy':
      content = <AccuracyView />
      break
    case 'kit':
      content = <StyleGuide />
      break
  }

  const stale = state.status.filter((s) => s.message)
  return (
    <div className="frame">
      <Sidebar route={route} setRoute={setRoute} goToday={() => setRoute({ view: 'day', day: today })} refreshing={state.refreshing} lastRefresh={state.lastRefresh} />
      <div className="workspace">
        <Header route={route} setRoute={setRoute} today={today} leagues={state.leagues.filter((l) => state.snapshots[l.id])} league={league} setLeague={setLeague} />
        <div className="banners">
          {state.demo && (
            <div className="banner info">
              <Info size="1.1em" aria-hidden /> Sample league for screenshots: real NFL players and projections, made-up league and team names.
            </div>
          )}
          {state.authProblem && (
            <div className="banner danger">
              <AlertTriangle size="1.1em" aria-hidden /> ESPN signed you out. Sign in again to keep your recommendations up to date.
              <Button variant="primary" onClick={() => void window.rzr.signIn().then(() => window.rzr.refresh())}>
                Sign in
              </Button>
            </div>
          )}
          {state.update.state === 'ready' && (
            <div className="banner info">
              <Download size="1.1em" aria-hidden /> A new version ({state.update.version}) is ready.
              <Button variant="primary" onClick={() => window.rzr.restartToUpdate()}>
                Restart to update
              </Button>
            </div>
          )}
          {stale.map((s) => (
            <div key={s.source} className="banner warn">
              <AlertTriangle size="1.1em" aria-hidden /> {s.message}
            </div>
          ))}
        </div>
        <div className="content">
          <main className="column">{content}</main>
          <aside className="column" aria-label="Matchup and news">
            <MatchupCard s={focus} />
            <WinGauge
              value={focus?.win?.winProbability ?? null}
              range={focus?.win ? `You: ${pts(focus.win.mine.p10, 0)}–${pts(focus.win.mine.p90, 0)} · Them: ${pts(focus.win.theirs.p10, 0)}–${pts(focus.win.theirs.p90, 0)}` : undefined}
              history={focus ? state.winHistory[focus.leagueId] : undefined}
            />
            <NewsPanel open={ui.newsOpen} setOpen={(newsOpen) => setUi({ newsOpen })} news={state.news} leagues={shown} />
            <p className="small muted status-line">
              {state.refreshing ? 'Updating…' : `Updated ${ago(state.lastRefresh)}`}
              {state.status.length > 0 && ` · ${state.status.filter((s) => s.ok).map((s) => s.source).join(', ')}`}
            </p>
          </aside>
        </div>
      </div>
    </div>
  )
}
