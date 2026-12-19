import { Newspaper, PanelRightClose, PanelRightOpen, Shield, User } from 'lucide-react'
import type { ReactNode } from 'react'
import type { NewsItem } from '@shared/ipc'
import type { LeagueAnalysis } from '@engine/types'
import { DASH, ago, ordinal, pts, statusLabel, statusTone } from '@renderer/lib/format'
import { Card, IconButton, Pill } from './ui'

/** This week's matchup for one league. Every value shows "—" until real data is loaded. */
export function MatchupCard({ s }: { s: LeagueAnalysis | null }): ReactNode {
  const me = s ? s.teams[s.myTeamId] : null
  const opp = s && s.opponentId !== null ? s.teams[s.opponentId] : null
  const w = s?.waivers
  return (
    <section className="card matchup">
      <div className="label">{s ? `${s.leagueName} · week ${s.week}${s.isPlayoffs ? ' · playoffs' : ''}` : 'This week’s matchup'}</div>
      <div className="avatars">
        <div className="avatar me" title={me?.name ?? 'Your team'}>
          {me?.abbrev ? <span>{me.abbrev}</span> : <User size="1.6rem" aria-hidden />}
        </div>
        <span className="vs">vs</span>
        <div className="avatar" title={opp?.name ?? 'Opponent'}>
          {opp?.abbrev ? <span>{opp.abbrev}</span> : <Shield size="1.6rem" aria-hidden />}
        </div>
      </div>
      <div className="score">
        {pts(s?.win?.mine.median ?? s?.lineup.projectedRecommended ?? null)} : {pts(s?.win?.theirs.median ?? s?.opponentProjected ?? null)}
      </div>
      <div className="small muted">Projected points</div>
      <div className="facts">
        <div className="fact">
          <div className="k">Opponent</div>
          <div className="v">{opp ? `${opp.name}` : DASH}</div>
          {opp && <div className="small muted">{opp.record}</div>}
        </div>
        <div className="fact">
          <div className="k">{w?.rules.type === 'FAAB' ? 'FAAB left' : 'Waiver spot'}</div>
          <div className="v">{!w ? DASH : w.rules.type === 'FAAB' ? (w.faabLeft === null ? DASH : `$${w.faabLeft}`) : ordinal(w.myPick)}</div>
          {me && <div className="small muted">{me.record}</div>}
        </div>
      </div>
    </section>
  )
}

/** Win probability as a 240° arc gauge. `value` is 0–1, or null when unknown. */
export function WinGauge({ value, range, history }: { value: number | null; range?: string; history?: { t: number; p: number }[] }): ReactNode {
  const r = 80
  const cx = 100
  const cy = 100
  const start = 150 // degrees, measured clockwise from 3 o'clock
  const sweep = 240
  const pt = (deg: number): [number, number] => {
    const a = (deg * Math.PI) / 180
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
  }
  const arc = (from: number, to: number): string => {
    const [x1, y1] = pt(from)
    const [x2, y2] = pt(to)
    return `M ${x1} ${y1} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`
  }
  const end = value === null ? null : start + sweep * Math.min(1, Math.max(0, value))
  const knob = end === null ? null : pt(end)
  return (
    <section className="card gauge">
      <div className="dial">
        <svg viewBox="0 0 200 160" aria-hidden>
          <defs>
            <linearGradient id="gauge-red" x1="0" x2="1">
              <stop offset="0" stopColor="#5c0d13" />
              <stop offset="1" stopColor="#ff4a52" />
            </linearGradient>
            <filter id="gauge-glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="4" />
            </filter>
          </defs>
          <path d={arc(start, start + sweep)} stroke="#2a2a2f" strokeWidth="14" fill="none" strokeLinecap="round" />
          {end !== null && knob && (
            <>
              <path d={arc(start, end)} stroke="url(#gauge-red)" strokeWidth="14" fill="none" strokeLinecap="round" />
              <circle cx={knob[0]} cy={knob[1]} r="12" fill="#ff4a52" filter="url(#gauge-glow)" />
              <circle cx={knob[0]} cy={knob[1]} r="8" fill="#ff4a52" stroke="#fff" strokeWidth="3" />
            </>
          )}
        </svg>
        <div className="value">{value === null ? DASH : `${Math.round(value * 100)}%`}</div>
      </div>
      <div className="caption">Win probability</div>
      <div className="sub">{value === null ? 'Appears once your matchup is loaded' : 'From 10,000 simulated games'}</div>
      {range && <div className="sub">{range}</div>}
      {history && history.length > 2 && <Spark points={history} />}
    </section>
  )
}

/** Win probability through game day. */
function Spark({ points }: { points: { t: number; p: number }[] }): ReactNode {
  const t0 = points[0].t
  const t1 = points.at(-1)!.t
  const x = (t: number): number => (t1 === t0 ? 0 : ((t - t0) / (t1 - t0)) * 180 + 10)
  const y = (p: number): number => 50 - p * 40
  const d = points.map((pt, i) => `${i ? 'L' : 'M'} ${x(pt.t).toFixed(1)} ${y(pt.p).toFixed(1)}`).join(' ')
  return (
    <svg className="spark" viewBox="0 0 200 60" role="img" aria-label="Win probability through the day">
      <line x1="10" x2="190" y1={y(0.5)} y2={y(0.5)} stroke="#2a2a2f" strokeDasharray="3 4" />
      <path d={d} stroke="#ff4a52" strokeWidth="2.5" fill="none" strokeLinejoin="round" />
    </svg>
  )
}

export function NewsPanel({ open, setOpen, news, leagues }: {
  open: boolean
  setOpen: (v: boolean) => void
  news: NewsItem[]
  leagues: LeagueAnalysis[]
}): ReactNode {
  const toggle = (
    <IconButton icon={open ? PanelRightClose : PanelRightOpen} label={open ? 'Hide injuries and news' : 'Show injuries and news'} onClick={() => setOpen(!open)} />
  )
  // Players who matter: mine, my opponent's, my top waiver targets.
  const relevant = new Map<number, { name: string; status: string; tag: string }>()
  for (const s of leagues) {
    for (const i of s.injuries) {
      const p = s.players[i.playerId]
      if (p) relevant.set(p.id, { name: p.name, status: p.injuryStatus, tag: i.side === 'mine' ? 'Yours' : i.side === 'opponent' ? 'Opponent' : 'Target' })
    }
    for (const p of Object.values(s.players))
      if (!relevant.has(p.id) && (p.onTeamId === s.myTeamId || p.onTeamId === s.opponentId))
        relevant.set(p.id, { name: p.name, status: p.injuryStatus, tag: p.onTeamId === s.myTeamId ? 'Yours' : 'Opponent' })
    for (const c of s.waivers.plan.slice(0, 5)) {
      const p = s.players[c.playerId]
      if (p && !relevant.has(p.id)) relevant.set(p.id, { name: p.name, status: p.injuryStatus, tag: 'Target' })
    }
  }
  const items = news.filter((n) => relevant.has(n.playerId)).slice(0, 12)
  const injured = [...relevant.entries()].filter(([, v]) => statusLabel(v.status)).slice(0, 10)
  return (
    <Card title="Injuries and news" icon={Newspaper} aside={toggle} className={`news ${open ? '' : 'collapsed'}`}>
      {open && (
        <>
          {injured.length > 0 && (
            <ul className="inj">
              {injured.map(([id, v]) => (
                <li key={id}>
                  <span>{v.name}</span>
                  <span className="small muted">{v.tag}</span>
                  <Pill tone={statusTone(v.status)}>{statusLabel(v.status)}</Pill>
                </li>
              ))}
            </ul>
          )}
          {items.length === 0 ? (
            <p className="muted small">No recent ESPN news for your players, your opponent’s players or your waiver targets.</p>
          ) : (
            <ul className="newslist">
              {items.map((n) => (
                <li key={n.id}>
                  <strong>{n.headline}</strong>
                  <div className="small muted">
                    {relevant.get(n.playerId)?.tag} · {ago(n.published)}
                  </div>
                  {n.story && <p className="small clamp">{n.story}</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Card>
  )
}
