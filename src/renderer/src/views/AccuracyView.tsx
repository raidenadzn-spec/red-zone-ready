import type { ReactNode } from 'react'
import { Card, EmptyState } from '@renderer/components/ui'

export function AccuracyView(): ReactNode {
  return (
    <div className="stack">
      <div className="view-head">
        <h1>Accuracy</h1>
        <p>How the projections compare with ESPN’s and with what actually happened</p>
      </div>
      <Card>
        <EmptyState title="No backtest results yet">
          The backtest replays past seasons week by week using only the data available at the time. Its results, and
          this season’s live accuracy, will show here.
        </EmptyState>
      </Card>
    </div>
  )
}
