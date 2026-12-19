import { RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { DAYS, type DayKey } from '@shared/days'
import type { AppState } from '@shared/ipc'
import type { LeagueAnalysis } from '@engine/types'
import { Button, EmptyState } from '@renderer/components/ui'
import * as X from './sections'

/** One day tab. With "All leagues", each league gets its own section. */
export function DayView({ day, isToday, state, leagues, aiEnabled, onOpenSettings }: {
  day: DayKey
  isToday: boolean
  state: AppState
  leagues: LeagueAnalysis[]
  aiEnabled: boolean
  onOpenSettings: () => void
}): ReactNode {
  const info = DAYS[day]
  const head = (
    <div className="view-head">
      <h1>{info.title}</h1>
      <p>
        {isToday ? 'Today · ' : ''}
        {info.subtitle}
        {state.week ? ` · NFL week ${state.week}` : ''}
      </p>
    </div>
  )

  if (!leagues.length) {
    return (
      <>
        {head}
        <div className="card">
          {state.refreshing ? (
            <EmptyState title="Getting your leagues ready…">Downloading your rosters, projections, injuries, weather and betting lines. The first time takes a minute or two.</EmptyState>
          ) : state.leagues.length === 0 ? (
            <EmptyState title="No leagues yet" actions={<Button variant="primary" onClick={onOpenSettings}>Add a league</Button>}>
              Pick the ESPN leagues you want help with.
            </EmptyState>
          ) : (
            <EmptyState title="Nothing to show yet" actions={<Button icon={RefreshCw} onClick={() => void window.rzr.refresh()}>Try again</Button>}>
              The NFL may be in the off-season, or ESPN couldn’t be reached. Recommendations appear here once the season is on.
            </EmptyState>
          )}
        </div>
      </>
    )
  }

  return (
    <>
      {head}
      {leagues.map((s) => (
        <section key={s.leagueId} className="stack league-block" aria-label={s.leagueName}>
          {leagues.length > 1 && (
            <h2 className="league-title">
              {s.leagueName} <span className="muted small">· {s.teams[s.myTeamId]?.name}</span>
            </h2>
          )}
          <DayContent day={day} s={s} state={state} />
          <X.AiSummary s={s} tab={day} enabled={aiEnabled} />
        </section>
      ))}
    </>
  )
}

function DayContent({ day, s, state }: { day: DayKey; s: LeagueAnalysis; state: AppState }): ReactNode {
  switch (day) {
    case 'mon':
      return (
        <>
          <X.Recap s={s} />
          <div className="grid-2">
            <X.Standings s={s} />
            <X.Needs s={s} />
          </div>
          <X.StillToPlay s={s} />
        </>
      )
    case 'tue':
      return (
        <>
          <X.ClaimPlan s={s} />
          <div className="grid-2">
            <X.BidLadder s={s} />
            <X.Competition s={s} />
          </div>
          <X.Needs s={s} />
        </>
      )
    case 'wed':
      return (
        <>
          <X.Transactions s={s} />
          <X.FreeAgents s={s} />
          <X.Streamers s={s} />
        </>
      )
    case 'thu':
      return (
        <>
          <X.LineupChanges s={s} />
          <X.ThursdayGame s={s} />
          <X.Lineup s={s} />
          <X.Edges s={s} />
        </>
      )
    case 'fri':
      return (
        <>
          <X.Injuries s={s} />
          <X.Trades s={s} />
          <div className="grid-2">
            <X.Handcuffs s={s} />
            <X.ByePlanner s={s} />
          </div>
        </>
      )
    case 'sat':
      return (
        <>
          <X.Weather s={s} />
          <X.LineMoves moves={state.lineMoves} />
          <X.LineupChanges s={s} />
          <X.Scouting s={s} />
        </>
      )
    case 'sun':
      return (
        <>
          <X.Inactives s={s} />
          <X.LineupChanges s={s} />
          <X.Lineup s={s} title="Final lineup" />
          <X.Bench s={s} />
        </>
      )
  }
}
