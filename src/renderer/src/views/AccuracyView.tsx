import { FlaskConical, Target } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { LiveAccuracy, ModelInfo } from '@shared/ipc'
import { Card, Pill } from '@renderer/components/ui'
import { pct, pct1, pts } from '@renderer/lib/format'

/** How well the projections have done: the shipped backtest, and this season live. */
export function AccuracyView(): ReactNode {
  const [data, setData] = useState<{ model: ModelInfo; live: LiveAccuracy } | null>(null)
  useEffect(() => {
    void window.rzr.getAccuracy().then(setData)
  }, [])
  const bt = data?.model.backtest
  return (
    <>
      <div className="view-head">
        <h1>Accuracy</h1>
        <p>How these projections compare with ESPN’s own, on real past games.</p>
      </div>

      <Card title="Backtest on past seasons" icon={FlaskConical}>
        {!bt ? (
          <p className="muted">No backtest is bundled with this version.</p>
        ) : (
          <>
            <p className="small muted">
              For each season from {bt.seasons[0]} to {bt.seasons.at(-1)}, the adjustments were chosen and fitted using only earlier seasons, then scored on that season’s {bt.n.toLocaleString()} player-weeks. Lower error is better.
            </p>
            <div className="tiles">
              <div className="fact">
                <div className="k">Average miss, ESPN</div>
                <div className="v big">{pts(bt.baselineMae, 2)} pts</div>
              </div>
              <div className="fact">
                <div className="k">Average miss, Red Zone Ready</div>
                <div className="v big">{pts(bt.engineMae, 2)} pts</div>
              </div>
              <div className="fact">
                <div className="k">Close start/sit calls right, ESPN</div>
                <div className="v big">{pct1(bt.baselineStartSit)}</div>
              </div>
              <div className="fact">
                <div className="k">Close start/sit calls right, Red Zone Ready</div>
                <div className="v big">{pct1(bt.engineStartSit)}</div>
              </div>
            </div>
            <table className="ptable" style={{ marginTop: '1rem' }}>
              <thead>
                <tr>
                  <th>Season</th>
                  <th>Player-weeks</th>
                  <th>ESPN miss</th>
                  <th>Our miss</th>
                  <th>ESPN start/sit</th>
                  <th>Our start/sit</th>
                </tr>
              </thead>
              <tbody>
                {bt.bySeason.map((s) => (
                  <tr key={s.season}>
                    <td>{s.season}</td>
                    <td>{s.n.toLocaleString()}</td>
                    <td>{pts(s.baselineMae, 2)}</td>
                    <td className={s.engineMae < s.baselineMae ? 'better' : s.engineMae > s.baselineMae ? 'worse' : ''}>{pts(s.engineMae, 2)}</td>
                    <td>{pct1(s.baselineStartSit)}</td>
                    <td className={s.engineStartSit > s.baselineStartSit ? 'better' : s.engineStartSit < s.baselineStartSit ? 'worse' : ''}>{pct1(s.engineStartSit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="small muted" style={{ marginTop: '0.8rem' }}>
              “Close calls” are pairs of players at the same position projected within 3 points of each other. Those are hard to call, so anything above 50% is an edge.
            </p>
          </>
        )}
      </Card>

      <Card title="This season, your players" icon={Target}>
        {!data || data.live.n === 0 ? (
          <p className="muted">Fills in as your starters’ games go final.</p>
        ) : (
          <div className="tiles">
            <div className="fact">
              <div className="k">Starters scored</div>
              <div className="v big">{data.live.n}</div>
            </div>
            <div className="fact">
              <div className="k">Average miss, ESPN</div>
              <div className="v big">{pts(data.live.espnMae, 2)}</div>
            </div>
            <div className="fact">
              <div className="k">Average miss, Red Zone Ready</div>
              <div className="v big">{pts(data.live.ourMae, 2)}</div>
            </div>
          </div>
        )}
      </Card>

      {data && (
        <Card title="Adjustments" icon={FlaskConical}>
          <p className="small muted">
            Each adjustment is how much players beat or missed ESPN’s projection in those games, compared with all other games, with a 95% range. It’s used only if the range rules out “no effect” and it made the backtest more accurate.
          </p>
          <table className="ptable">
            <thead>
              <tr>
                <th>Condition</th>
                <th>Position</th>
                <th>Effect</th>
                <th>95% range</th>
                <th>Games</th>
                <th>Used?</th>
              </tr>
            </thead>
            <tbody>
              {[...data.model.effects]
                .sort((a, b) => Number(b.enabled) - Number(a.enabled) || Number(b.significant) - Number(a.significant))
                .map((e) => (
                  <tr key={e.id}>
                    <td style={{ textAlign: 'left' }}>{e.label}</td>
                    <td>{e.position}</td>
                    <td>
                      {e.ratio >= 1 ? '+' : '−'}
                      {Math.abs(Math.round((e.ratio - 1) * 100))}%
                    </td>
                    <td className="small">
                      {Math.round((e.lo - 1) * 100)}% to {Math.round((e.hi - 1) * 100)}%
                    </td>
                    <td>{e.n.toLocaleString()}</td>
                    <td>{e.enabled ? <Pill tone="good">Used</Pill> : e.significant ? <Pill>Didn’t help</Pill> : <Pill>Not significant</Pill>}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          <h4 style={{ marginTop: '1rem' }}>Injury designations</h4>
          <ul className="bullets small">
            {Object.entries(data.model.playProbability).map(([k, v]) => (
              <li key={k}>
                Players listed <strong>{k.toLowerCase()}</strong> played {pct(v.p)} of the time ({v.n.toLocaleString()} cases).
              </li>
            ))}
          </ul>
          <p className="small muted">Model built {data.model.generatedAt ? new Date(data.model.generatedAt).toLocaleDateString() : '—'} from seasons {data.model.seasons.join(', ')}.</p>
        </Card>
      )}
    </>
  )
}
