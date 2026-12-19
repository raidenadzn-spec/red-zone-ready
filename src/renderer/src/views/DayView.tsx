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
    <div className="stack">
      <div className="view-head">
        <h1>{info.title}</h1>
        <p>
          {info.subtitle}
          {isToday && ' · today'}
        </p>
      </div>
      <div className="grid">
        {DAY_SECTIONS[day].map((s) => (
          <Tile key={s.title} icon={s.icon} title={s.title} subtitle={s.subtitle} tone={s.tone} value="—" />
        ))}
      </div>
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
    </div>
  )
}
