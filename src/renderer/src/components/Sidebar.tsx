import { CalendarDays, Clock, RefreshCw, Settings, Target, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import mark from '@renderer/assets/mark.svg'
import type { Route } from '@renderer/lib/route'

function NavButton({ icon: Icon, label, active, onClick }: {
  icon: LucideIcon
  label: string
  active: boolean
  onClick: () => void
}): ReactNode {
  return (
    <button className="nav-btn" aria-current={active ? 'page' : undefined} onClick={onClick}>
      <Icon size="1.35rem" aria-hidden />
      {label}
    </button>
  )
}

export function Sidebar({ route, setRoute, goToday }: {
  route: Route
  setRoute: (r: Route) => void
  goToday: () => void
}): ReactNode {
  return (
    <nav className="sidebar" aria-label="Main">
      <img className="mark" src={mark} alt="Red Zone Ready" />
      <NavButton icon={CalendarDays} label="This week" active={route.view === 'day'} onClick={goToday} />
      <NavButton icon={Clock} label="History" active={route.view === 'history'} onClick={() => setRoute({ view: 'history' })} />
      <NavButton icon={Target} label="Accuracy" active={route.view === 'accuracy'} onClick={() => setRoute({ view: 'accuracy' })} />
      <div className="spacer" />
      <NavButton icon={Settings} label="Settings" active={route.view === 'settings'} onClick={() => setRoute({ view: 'settings' })} />
      <button className="round-btn" aria-label="Refresh data" title="Connect ESPN first" disabled>
        <RefreshCw size="1.15rem" aria-hidden />
      </button>
    </nav>
  )
}
