import { Settings } from 'lucide-react'
import type { ReactNode } from 'react'
import { DAYS, type DayKey } from '@shared/days'
import { Button, Card, EmptyState, Tile } from '@renderer/components/ui'
import { DAY_SECTIONS } from './dayContent'

export function DayView({ day, isToday, onOpenSettings }: {
  day: DayKey
  isToday: boolean
  onOpenSettings: () => void
}): ReactNode {
  const info = DAYS[day]
  return (
    <>
      <section className="card">
        <div className="hero-head">
          <div style={{ flex: 1 }}>
            <h2>{info.title}</h2>
            <div className="sub">
              {info.subtitle}
              {isToday && ' · today'}
            </div>
          </div>
          <Button variant="outline" disabled title="Connect ESPN first">
            AI summary
          </Button>
          <Button variant="primary" onClick={onOpenSettings}>
            Connect ESPN
          </Button>
        </div>
        <div className="tiles">
          {DAY_SECTIONS[day].map((s, i) => (
            <Tile key={s.title} icon={s.icon} title={s.title} subtitle={s.subtitle} accent={i === 0} value="—" />
          ))}
        </div>
      </section>
      <Card>
        <EmptyState
          title="Connect ESPN to build your game plan"
          actions={
            <Button variant="primary" icon={Settings} onClick={onOpenSettings}>
              Open Settings
            </Button>
          }
        >
          Sign in to ESPN once and pick your leagues. Red Zone Ready only recommends: it never changes your lineup,
          roster, claims or trades.
        </EmptyState>
      </Card>
    </>
  )
}
