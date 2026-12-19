import { RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './ui'

/** This week's matchup at a glance. Every value shows "—" until real data is loaded. */
export function StatusStrip({ lastRefresh }: { lastRefresh: Date | null }): ReactNode {
  return (
    <div className="strip" role="status">
      <span className="item">Opponent <b>—</b></span>
      <span className="item">Projected <b>— vs —</b></span>
      <span className="item">Win chance <b>—</b></span>
      <span className="item">Waiver priority / FAAB <b>—</b></span>
      <span className="grow" />
      <span className="item muted small">
        {lastRefresh ? `Updated ${lastRefresh.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'No data yet'}
      </span>
      <Button icon={RefreshCw} disabled title="Connect ESPN first">
        Refresh
      </Button>
    </div>
  )
}
