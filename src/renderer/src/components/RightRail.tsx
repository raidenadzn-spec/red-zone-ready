import { Newspaper, PanelRightClose, PanelRightOpen, Shield, User } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card, IconButton } from './ui'

/** This week's matchup. Every value shows "—" until real data is loaded. */
export function MatchupCard(): ReactNode {
  return (
    <section className="card matchup">
      <div className="label">This week’s matchup</div>
      <div className="avatars">
        <div className="avatar me" title="Your team">
          <User size="1.6rem" aria-hidden />
        </div>
        <span className="vs">vs</span>
        <div className="avatar" title="Opponent">
          <Shield size="1.6rem" aria-hidden />
        </div>
      </div>
      <div className="score">— : —</div>
      <div className="small muted">Projected points</div>
      <div className="facts">
        <div className="fact">
          <div className="k">Opponent</div>
          <div className="v">—</div>
        </div>
        <div className="fact">
          <div className="k">Waivers / FAAB</div>
          <div className="v">—</div>
        </div>
      </div>
    </section>
  )
}

/** Win probability as a 240° arc gauge. `value` is 0–1, or null when unknown. */
export function WinGauge({ value }: { value: number | null }): ReactNode {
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
      <div className="value">{value === null ? '—' : `${Math.round(value * 100)}%`}</div>
      </div>
      <div className="caption">Win probability</div>
      <div className="sub">{value === null ? 'Available once ESPN is connected' : 'From 10,000 simulated games'}</div>
    </section>
  )
}

export function NewsPanel({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }): ReactNode {
  const toggle = (
    <IconButton
      icon={open ? PanelRightClose : PanelRightOpen}
      label={open ? 'Hide injuries and news' : 'Show injuries and news'}
      onClick={() => setOpen(!open)}
    />
  )
  return (
    <Card title="Injuries and news" icon={Newspaper} aside={toggle} className={`news ${open ? '' : 'collapsed'}`}>
      {open && (
        <p className="muted small">
          Injury designations, practice reports and news for your players, your opponent’s players and your waiver
          targets will show up here once ESPN is connected.
        </p>
      )}
    </Card>
  )
}
