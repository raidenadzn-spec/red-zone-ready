import { ChevronDown, CloudRain, Wind } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { NewsItem } from '@shared/ipc'
import type { PlayerCard } from '@engine/types'
import { ago, DASH, initials, kickoff, pct, pts, statusLabel, statusTone, when } from '@renderer/lib/format'
import { Pill } from './ui'

/**
 * One player: initials badge, name, team and game, injury and weather badges, projection with
 * floor–ceiling, and the 1–3 reasons. Click to see where every number came from.
 */
export function PlayerRow({ card, slot, aside, note, compact }: {
  card: PlayerCard | undefined
  slot?: string
  aside?: ReactNode
  note?: ReactNode
  compact?: boolean
}): ReactNode {
  const [open, setOpen] = useState(false)
  if (!card) {
    return (
      <div className="prow empty-slot">
        {slot && <span className="slot">{slot}</span>}
        <span className="muted">Empty</span>
      </div>
    )
  }
  const status = statusLabel(card.injuryStatus)
  const w = card.week
  const game = card.opponent ? `${card.home ? 'vs' : '@'} ${card.opponent}` : 'Bye'
  return (
    <div className={`prow ${open ? 'open' : ''}`}>
      <button className="prow-main" onClick={() => setOpen(!open)} aria-expanded={open}>
        {slot && <span className="slot">{slot}</span>}
        <span className={`badge pos-${card.position.replace('/', '')}`} aria-hidden>
          {initials(card.name)}
        </span>
        <span className="who">
          <span className="name">
            {card.name}
            {status && <Pill tone={statusTone(card.injuryStatus)}>{status}</Pill>}
            {card.weatherBadge && (
              <Pill tone="warn">
                {/rain|snow/i.test(card.weatherBadge) ? <CloudRain size="0.9em" aria-hidden /> : <Wind size="0.9em" aria-hidden />}
                {card.weatherBadge}
              </Pill>
            )}
          </span>
          <span className="meta">
            {card.position} · {card.team} · {game}
            {card.kickoff ? ` · ${kickoff(card.kickoff)}` : ''}
          </span>
          {!compact && card.reasons.length > 0 && (
            <ul className="reasons">
              {card.reasons.slice(0, 3).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          {note && <span className="note">{note}</span>}
        </span>
        {aside}
        {card.live ? (
          <span className="proj">
            <span className="big">{pts(card.live.points)}</span>
            <span className={`range ${card.live.state === 'in' ? 'live' : ''}`}>{card.live.state === 'post' ? `Final · proj ${pts(w.median)}` : `Live · proj ${pts(w.median)}`}</span>
          </span>
        ) : (
          <span className="proj">
            <span className="big">{pts(w.median)}</span>
            <span className="range">{w.floor === null || w.ceiling === null ? `${DASH} to ${DASH}` : `${pts(w.floor)} to ${pts(w.ceiling)}`}</span>
          </span>
        )}
        <ChevronDown className="chev" size="1.1em" aria-hidden />
      </button>
      {open && <Breakdown card={card} />}
    </div>
  )
}

function Breakdown({ card }: { card: PlayerCard }): ReactNode {
  const w = card.week
  const [news, setNews] = useState<NewsItem[] | null>(null)
  useEffect(() => {
    let alive = true
    void window.rzr.getPlayerNews(card.id).then((n) => alive && setNews(n))
    return () => {
      alive = false
    }
  }, [card.id])
  return (
    <div className="breakdown">
      <div className="bd-grid">
        <div>
          <h4>How we got {pts(w.median)}</h4>
          <table className="kv">
            <tbody>
              <tr>
                <td>ESPN projection, your league’s scoring</td>
                <td>{pts(w.base)}</td>
              </tr>
              {w.adjustments.map((a) => (
                <tr key={a.label}>
                  <td>
                    {a.label}
                    <div className="small muted">
                      {a.detail} · {a.source}
                    </div>
                  </td>
                  <td>×{a.ratio.toFixed(2)}</td>
                </tr>
              ))}
              <tr className="total">
                <td>Projection</td>
                <td>{pts(w.median)}</td>
              </tr>
              <tr>
                <td>Bad day / good day (10th–90th percentile)</td>
                <td>
                  {pts(w.floor)} to {pts(w.ceiling)}
                </td>
              </tr>
              <tr>
                <td>Chance he plays</td>
                <td>{pct(w.playProbability)}</td>
              </tr>
              <tr>
                <td>Rest of season (per game, playoffs weighted)</td>
                <td>{pts(card.ros)}</td>
              </tr>
            </tbody>
          </table>
          {w.scoringMismatch && (
            <p className="small warn-text">
              Our scoring for your league differs from ESPN’s own number ({pts(w.espnApplied)}). We use your league’s settings.
            </p>
          )}
          {w.notApplied.length > 0 && (
            <div className="small muted not-applied">
              Checked but not used (didn’t hold up in testing): {w.notApplied.join('; ')}
            </div>
          )}
        </div>
        <div>
          <h4>Last 4 weeks</h4>
          <div className="last4">
            {card.last4.length ? card.last4.map((p, i) => <span key={i}>{pts(p)}</span>) : <span className="muted">{DASH}</span>}
          </div>
          {w.scoring.length > 0 && (
            <>
              <h4>Projected stats → points</h4>
              <table className="kv small">
                <tbody>
                  {w.scoring.slice(0, 8).map((s) => (
                    <tr key={s.label}>
                      <td>{s.label}</td>
                      <td>{s.points.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          <h4>Sources</h4>
          <ul className="sources small">
            {w.sources.map((s, i) => (
              <li key={i}>
                <span className="muted">{s.source}:</span> {s.label} {s.value !== undefined && s.value !== null ? <strong>{s.value}</strong> : null}
                {s.fetchedAt ? <span className="muted"> · {ago(s.fetchedAt)}</span> : null}
              </li>
            ))}
            {card.percentOwned !== null && (
              <li>
                <span className="muted">ESPN:</span> rostered in <strong>{card.percentOwned.toFixed(1)}%</strong> of leagues
              </li>
            )}
            {card.sleeperAdds !== null && (
              <li>
                <span className="muted">Sleeper:</span> added <strong>{card.sleeperAdds.toLocaleString()}</strong> times in the last 24 hours
              </li>
            )}
          </ul>
        </div>
      </div>
      <h4>News</h4>
      {news === null ? (
        <p className="small muted">Loading…</p>
      ) : news.length === 0 ? (
        <p className="small muted">No recent ESPN news.</p>
      ) : (
        <ul className="newslist">
          {news.slice(0, 3).map((n) => (
            <li key={n.id}>
              <strong>{n.headline}</strong>
              <span className="small muted"> · {when(n.published)}</span>
              {n.story && <p className="small">{n.story}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
