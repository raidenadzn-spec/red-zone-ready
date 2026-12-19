import type { ReactNode } from 'react'
import { Card, EmptyState } from '@renderer/components/ui'

export function HistoryView(): ReactNode {
  return (
    <div className="stack">
      <div className="view-head">
        <h1>History</h1>
        <p>Every recommendation, whether you followed it, and how it turned out</p>
      </div>
      <Card>
        <EmptyState title="No recommendations yet">
          Once your leagues are connected, each recommendation is logged here with the points it gained or lost, and
          your season advice hit rate.
        </EmptyState>
      </Card>
    </div>
  )
}
