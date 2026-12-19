import { Newspaper, PanelRightClose, PanelRightOpen } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card, IconButton } from './ui'

export function NewsPanel({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }): ReactNode {
  if (!open) {
    return (
      <aside className="news collapsed" aria-label="Injuries and news">
        <IconButton icon={PanelRightOpen} label="Show injuries and news" onClick={() => setOpen(true)} />
      </aside>
    )
  }
  return (
    <aside className="news" aria-label="Injuries and news">
      <Card>
        <div className="news-head">
          <Newspaper size="1.1em" aria-hidden />
          <h3>Injuries and news</h3>
          <IconButton icon={PanelRightClose} label="Hide injuries and news" onClick={() => setOpen(false)} />
        </div>
        <p className="muted small" style={{ marginTop: '1rem' }}>
          Injury designations, practice reports and news for your players, your opponent&apos;s players and your
          waiver targets will show up here once ESPN is connected.
        </p>
      </Card>
    </aside>
  )
}
