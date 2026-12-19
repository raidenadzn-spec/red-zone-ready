import { Clock } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { HistoryRow, LeagueRecord } from '@shared/ipc'
import { Card, EmptyState, Pill } from '@renderer/components/ui'
import { pct, signed, when } from '@renderer/lib/format'

/** Every recommendation the app made, whether it was followed, and how it turned out. */
export function HistoryView({ leagues }: { leagues: LeagueRecord[] }): ReactNode {
  const [data, setData] = useState<{ rows: HistoryRow[]; hitRate: number | null; resolved: number } | null>(null)
  useEffect(() => {
    void window.rzr.getHistory().then(setData)
  }, [])
  const name = (id: string): string => leagues.find((l) => l.id === id)?.name ?? 'League'
  return (
    <>
      <div className="view-head">
        <h1>History</h1>
        <p>Every start/sit change and top claim the app suggested, and how it turned out.</p>
      </div>
      {data && (
        <div className="tiles">
          <div className="fact">
            <div className="k">Start/sit calls that paid off</div>
            <div className="v big">{pct(data.hitRate)}</div>
            <div className="small muted">{data.resolved} calls with final scores</div>
          </div>
        </div>
      )}
      <Card title="Recommendations" icon={Clock}>
        {!data || data.rows.length === 0 ? (
          <EmptyState title="Nothing yet">Recommendations are logged as the app makes them. Results fill in after the games are final.</EmptyState>
        ) : (
          <table className="ptable">
            <thead>
              <tr>
                <th>When</th>
                <th>League</th>
                <th>Recommendation</th>
                <th>Expected</th>
                <th>Followed?</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    Wk {r.week}
                    <div className="small muted">{when(r.createdAt)}</div>
                  </td>
                  <td>{name(r.leagueId)}</td>
                  <td style={{ textAlign: 'left' }}>{r.text}</td>
                  <td>{signed(r.projectedGain)}</td>
                  <td>{r.followed === null ? '—' : r.followed ? <Pill tone="good">Yes</Pill> : <Pill>No</Pill>}</td>
                  <td>
                    {r.outcome === null ? (
                      '—'
                    ) : r.kind === 'start' ? (
                      <Pill tone={r.outcome > 0 ? 'good' : 'danger'}>{signed(r.outcome)} pts</Pill>
                    ) : (
                      `${r.outcome.toFixed(1)} pts next week`
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  )
}
