import { AlertTriangle, ArrowRightLeft, CalendarRange, ClipboardList, CloudSun, Crosshair, Gavel, HeartPulse, ListChecks, Shield, Sparkles, Swords, TrendingUp, Trophy, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { LeagueAnalysis, LineupRow } from '@engine/types'
import { PlayerRow } from '@renderer/components/PlayerRow'
import { Button, Card, Pill } from '@renderer/components/ui'
import { DASH, kickoff, ordinal, pct, pts, signed, when } from '@renderer/lib/format'

type S = { s: LeagueAnalysis }

const teamName = (s: LeagueAnalysis, id: number | null | undefined): string => (id === null || id === undefined ? DASH : s.teams[id]?.name ?? DASH)
const playerName = (s: LeagueAnalysis, id: number | null | undefined): string => (id === null || id === undefined ? DASH : s.players[id]?.name ?? DASH)

/* ---------------- lineup ---------------- */

export function LineupChanges({ s }: S): ReactNode {
  const ch = s.lineup.changes
  return (
    <Card title="Make these changes on ESPN" icon={ListChecks} aside={ch.length ? <Pill tone="red">{signed(s.lineup.projectedRecommended - s.lineup.projectedCurrent)} pts</Pill> : <Pill tone="good">All set</Pill>}>
      {ch.length === 0 ? (
        <p className="muted">Your current ESPN lineup is already the best one. Nothing to change.</p>
      ) : (
        <ol className="changes">
          {ch.map((c) => (
            <li key={`${c.start}-${c.sit}`}>
              <span>{c.text}</span>
              <Pill tone="good">{signed(c.gain)} pts</Pill>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

export function Lineup({ s, title = 'Recommended lineup', filter }: S & { title?: string; filter?: (r: LineupRow) => boolean }): ReactNode {
  const rows = s.lineup.recommended.filter((r) => (filter ? filter(r) : true))
  const current = new Set(s.lineup.current.map((r) => r.playerId))
  return (
    <Card title={title} icon={Users} aside={<span className="muted small">Projected {pts(s.lineup.projectedRecommended)}</span>}>
      <div className="plist">
        {rows.map((r, i) => (
          <PlayerRow
            key={`${r.slotId}-${i}`}
            slot={r.slot}
            card={r.playerId !== null ? s.players[r.playerId] : undefined}
            aside={r.playerId !== null && !current.has(r.playerId) ? <Pill tone="red">Start</Pill> : undefined}
          />
        ))}
      </div>
    </Card>
  )
}

export function Bench({ s }: S): ReactNode {
  const starting = new Set(s.lineup.recommended.map((r) => r.playerId))
  const mine = Object.values(s.players).filter((p) => p.onTeamId === s.myTeamId && !starting.has(p.id))
  return (
    <Card title="Bench" icon={Users}>
      <div className="plist">
        {mine.length === 0 ? <p className="muted">{DASH}</p> : mine.sort((a, b) => b.week.median - a.week.median).map((p) => <PlayerRow key={p.id} card={p} compact />)}
      </div>
    </Card>
  )
}

export function Edges({ s }: S): ReactNode {
  if (!s.opponentId) return null
  return (
    <Card title={`Slot by slot vs ${teamName(s, s.opponentId)}`} icon={Swords}>
      <table className="ptable">
        <thead>
          <tr>
            <th>Slot</th>
            <th>You</th>
            <th>Them</th>
            <th>Edge</th>
          </tr>
        </thead>
        <tbody>
          {s.edges.map((e, i) => (
            <tr key={i}>
              <td>{e.slot}</td>
              <td>{pts(e.mine)}</td>
              <td>{pts(e.theirs)}</td>
              <td className={e.mine - e.theirs >= 0 ? 'hl' : ''}>{signed(e.mine - e.theirs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {s.strategy && (
        <p className="strategy">
          <Pill tone={s.strategy.mode === 'upside' ? 'warn' : s.strategy.mode === 'safe' ? 'good' : undefined}>{s.strategy.mode === 'upside' ? 'Swing for upside' : s.strategy.mode === 'safe' ? 'Play it safe' : 'Straight projections'}</Pill> {s.strategy.text}
        </p>
      )}
    </Card>
  )
}

/* ---------------- Monday ---------------- */

export function Recap({ s }: S): ReactNode {
  const r = s.recap
  return (
    <Card title={r ? `Week ${r.week} recap` : 'Last week'} icon={Trophy}>
      {!r ? (
        <p className="muted">No completed matchup yet.</p>
      ) : (
        <div className="tiles">
          <Fact k="You" v={pts(r.myPoints)} />
          <Fact k={teamName(s, s.opponentId)} v={pts(r.theirPoints)} />
          <Fact k="Best possible lineup" v={pts(r.optimalPoints)} />
          <Fact k="Points left on the bench" v={pts(r.benchLeft)} />
        </div>
      )}
      {r && !r.final && <p className="small muted">Monday night’s game is still to be played. Final numbers come in after it ends.</p>}
    </Card>
  )
}

export function Standings({ s }: S): ReactNode {
  return (
    <Card title="Standings" icon={Trophy}>
      <table className="ptable">
        <thead>
          <tr>
            <th>Seed</th>
            <th>Team</th>
            <th>Record</th>
            <th>Points</th>
          </tr>
        </thead>
        <tbody>
          {s.standings.map((t) => (
            <tr key={t.teamId}>
              <td>{t.seed ?? DASH}</td>
              <td className={t.teamId === s.myTeamId ? 'sel' : ''} style={{ textAlign: 'left' }}>
                {teamName(s, t.teamId)}
              </td>
              <td>{t.record}</td>
              <td>{pts(t.pointsFor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

/* ---------------- Tuesday / Wednesday ---------------- */

export function ClaimPlan({ s }: S): ReactNode {
  const w = s.waivers
  const faab = w.rules.type === 'FAAB'
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  const process = w.rules.processDays?.length ? w.rules.processDays.map((d) => DAYS[d] ?? d).join(' and ') : null
  return (
    <Card
      title="Your claim plan"
      icon={ClipboardList}
      aside={<span className="muted small">{faab ? `FAAB left: $${w.faabLeft ?? DASH}` : `Your waiver spot: ${ordinal(w.myPick)}`}</span>}
    >
      {process && <p className="small muted">Claims process {process}. Submit these on ESPN in this order.</p>}
      {w.alerts.length > 0 && (
        <div className="alerts">
          {w.alerts.map((a) => (
            <p key={a} className="alert">
              <AlertTriangle size="1em" aria-hidden /> {a}
            </p>
          ))}
        </div>
      )}
      {w.plan.length === 0 ? (
        <p className="muted">No free agent would improve your team right now.</p>
      ) : (
        <div className="plist">
          {w.plan.map((c, i) => (
            <PlayerRow
              key={c.playerId}
              slot={`#${i + 1}`}
              card={s.players[c.playerId]}
              note={
                <>
                  {c.dropId !== null ? (
                    <>
                      Drop <strong>{playerName(s, c.dropId)}</strong> ·{' '}
                    </>
                  ) : null}
                  {signed(c.gainWeek)} this week, {signed(c.gainRos)} rest of season
                  {c.blocking ? <> · {c.blocking}</> : null}
                  {c.threats.length > 0 && (
                    <>
                      {' '}
                      · Competition: {c.threats.slice(0, 2).map((t) => `${teamName(s, t.teamId)} (${pct(t.chance)})`).join(', ')}
                    </>
                  )}
                </>
              }
              aside={
                faab && c.bid ? (
                  <span className="bid">
                    <span className="big">${c.bid.amount}</span>
                    <span className="small muted">{c.bid.winChance === null ? 'win chance —' : `${pct(c.bid.winChance)} to win`}</span>
                  </span>
                ) : c.availability !== null ? (
                  <span className="bid">
                    <span className="big">{pct(c.availability)}</span>
                    <span className="small muted">still there</span>
                  </span>
                ) : undefined
              }
            />
          ))}
        </div>
      )}
      {faab && w.bidHistoryCount < 4 && <p className="small muted">Bid win chances appear once your league has at least 4 past winning bids to learn from (now {w.bidHistoryCount}).</p>}
      {!faab && <p className="small muted">“Still there” is an estimate from each team’s needs and waiver spot, not a calibrated probability.</p>}
    </Card>
  )
}

export function BidLadder({ s }: S): ReactNode {
  const top = s.waivers.plan.find((c) => c.bid && c.bid.ladder.length)
  if (!top?.bid) return null
  return (
    <Card title={`Bid ladder: ${playerName(s, top.playerId)}`} icon={Gavel}>
      <p className="small muted">From this league’s past winning bids. Bid more, win more often. Here’s the trade-off:</p>
      <table className="ptable">
        <thead>
          <tr>
            <th>Bid</th>
            {top.bid.ladder.map((l) => (
              <th key={l.amount}>${l.amount}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Win chance</td>
            {top.bid.ladder.map((l) => (
              <td key={l.amount} className={l.amount === top.bid!.amount ? 'sel' : ''}>
                {pct(l.winChance)}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </Card>
  )
}

export function Competition({ s }: S): ReactNode {
  const rows = s.waivers.competition.filter((c) => c.teamId !== s.myTeamId).slice(0, 8)
  if (!rows.length) return null
  return (
    <Card title="Who else is shopping" icon={Crosshair}>
      <table className="ptable">
        <thead>
          <tr>
            <th>Team</th>
            <th>{s.waivers.rules.type === 'FAAB' ? 'FAAB' : 'Spot'}</th>
            <th>Needs</th>
            <th>Likely target</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.teamId}>
              <td style={{ textAlign: 'left' }}>{teamName(s, c.teamId)}</td>
              <td>{s.waivers.rules.type === 'FAAB' ? (c.faabLeft === null ? DASH : `$${c.faabLeft}`) : ordinal(c.pick)}</td>
              <td>{c.needs.slice(0, 2).map((n) => n.position).join(', ') || DASH}</td>
              <td>{c.likelyTargets[0] ? `${playerName(s, c.likelyTargets[0].playerId)} (${pct(c.likelyTargets[0].chance)})` : DASH}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

export function Needs({ s }: S): ReactNode {
  const mine = s.needs[s.myTeamId] ?? []
  return (
    <Card title="Where your team is thin" icon={HeartPulse}>
      {mine.length === 0 ? (
        <p className="muted">No clear weak spot.</p>
      ) : (
        <ul className="bullets">
          {mine.slice(0, 3).map((n) => (
            <li key={n.position}>
              <strong>{n.position}</strong>: {n.why.join('; ')}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export function Transactions({ s }: S): ReactNode {
  const tx = [...s.transactions].sort((a, b) => b.date - a.date).slice(0, 14)
  return (
    <Card title="Recent moves in your league" icon={ArrowRightLeft}>
      {tx.length === 0 ? (
        <p className="muted">No moves yet this week.</p>
      ) : (
        <ul className="txlist">
          {tx.map((t) => (
            <li key={t.id} className={t.teamId === s.myTeamId ? 'mine' : ''}>
              <span className="small muted">{when(t.date)}</span>
              <span>
                <strong>{teamName(s, t.teamId)}</strong>
                {t.adds.length > 0 && <> added {t.adds.map((id) => playerName(s, id)).join(', ')}</>}
                {t.adds.length > 0 && t.drops.length > 0 && ','}
                {t.drops.length > 0 && <> dropped {t.drops.map((id) => playerName(s, id)).join(', ')}</>}
                {t.bid !== null && <> for ${t.bid}</>}
              </span>
              {t.status !== 'EXECUTED' && <Pill>{t.status.toLowerCase()}</Pill>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export function FreeAgents({ s }: S): ReactNode {
  const positions = Object.keys(s.waivers.byPosition) as (keyof LeagueAnalysis['waivers']['byPosition'])[]
  const [pos, setPos] = useState(positions[0] ?? 'RB')
  const ids = s.waivers.byPosition[pos] ?? []
  return (
    <Card
      title="Best available"
      icon={TrendingUp}
      aside={
        <div className="segmented small-seg" role="group" aria-label="Position">
          {positions.map((p) => (
            <button key={p} aria-pressed={p === pos} onClick={() => setPos(p)}>
              {p}
            </button>
          ))}
        </div>
      }
    >
      <div className="plist">
        {ids.length === 0 ? <p className="muted">{DASH}</p> : ids.slice(0, 6).map((id) => <PlayerRow key={id} card={s.players[id]} note={s.players[id]?.faStatus === 'WAIVERS' ? <>On waivers until {when(s.players[id]?.waiverClears)}</> : <>Free agent: add any time</>} />)}
      </div>
    </Card>
  )
}

export function Streamers({ s }: S): ReactNode {
  if (!s.streamers.length) return null
  return (
    <Card title="Streaming D/ST and kickers" icon={Shield}>
      {s.streamers.map((g) => (
        <div key={g.position}>
          <h4>{g.position}</h4>
          <table className="ptable">
            <thead>
              <tr>
                <th>Player</th>
                {g.rows[0]?.weeks.map((w) => (
                  <th key={w.week}>Wk {w.week}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {g.rows.slice(0, 5).map((r) => (
                <tr key={r.playerId}>
                  <td style={{ textAlign: 'left' }}>{playerName(s, r.playerId)}</td>
                  {r.weeks.map((w) => (
                    <td key={w.week}>
                      {w.opponent} <span className="muted">{pts(w.value)}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </Card>
  )
}

/* ---------------- Thursday ---------------- */

export function ThursdayGame({ s }: S): ReactNode {
  const thu = (id: number | null): boolean => {
    const k = id !== null ? s.players[id]?.kickoff : null
    return !!k && new Date(k).getDay() === 4
  }
  const mine = s.lineup.recommended.filter((r) => thu(r.playerId))
  const theirs = s.opponentLineup.filter((r) => thu(r.playerId))
  return (
    <Card title="Thursday night" icon={CalendarRange}>
      {mine.length === 0 && theirs.length === 0 ? (
        <p className="muted">Nobody in your matchup plays Thursday night.</p>
      ) : (
        <>
          {mine.length > 0 && <h4>Your starters</h4>}
          <div className="plist">
            {mine.map((r, i) => (
              <PlayerRow key={i} slot={r.slot} card={r.playerId !== null ? s.players[r.playerId] : undefined} />
            ))}
          </div>
          {theirs.length > 0 && <h4>{teamName(s, s.opponentId)}’s starters</h4>}
          <div className="plist">
            {theirs.map((r, i) => (
              <PlayerRow key={i} slot={r.slot} card={r.playerId !== null ? s.players[r.playerId] : undefined} compact />
            ))}
          </div>
          <p className="small muted">Thursday players lock at kickoff ({kickoff(s.players[(mine[0] ?? theirs[0])?.playerId ?? -1]?.kickoff)}). Set them on ESPN before then.</p>
        </>
      )}
    </Card>
  )
}

/* ---------------- Friday ---------------- */

export function Injuries({ s }: S): ReactNode {
  const groups: { side: 'mine' | 'opponent' | 'target'; label: string }[] = [
    { side: 'mine', label: 'Your players' },
    { side: 'opponent', label: `${teamName(s, s.opponentId)}’s players` },
    { side: 'target', label: 'Your waiver targets' }
  ]
  return (
    <Card title="Injury report" icon={HeartPulse}>
      {s.injuries.length === 0 ? (
        <p className="muted">No injury designations for your matchup or targets.</p>
      ) : (
        groups.map((g) => {
          const list = s.injuries.filter((i) => i.side === g.side)
          if (!list.length) return null
          return (
            <div key={g.side}>
              <h4>{g.label}</h4>
              <div className="plist">
                {list.map((i) => (
                  <PlayerRow key={i.playerId} card={s.players[i.playerId]} compact />
                ))}
              </div>
            </div>
          )
        })
      )}
    </Card>
  )
}

export function Trades({ s }: S): ReactNode {
  return (
    <Card title="Trade ideas" icon={ArrowRightLeft}>
      {s.trades.length === 0 ? (
        <p className="muted">No trade helps both you and another team right now.</p>
      ) : (
        <div className="trades">
          {s.trades.slice(0, 4).map((t, i) => (
            <div key={i} className="trade">
              <div className="trade-head">
                <strong>With {teamName(s, t.teamId)}</strong>
                <Pill tone="good">You {signed(t.myGain)}</Pill>
                <Pill>Them {signed(t.theirGain)}</Pill>
              </div>
              <div className="trade-sides">
                <div>
                  <div className="small muted">You give</div>
                  {t.give.map((id) => (
                    <div key={id}>{playerName(s, id)}</div>
                  ))}
                </div>
                <div>
                  <div className="small muted">You get</div>
                  {t.get.map((id) => (
                    <div key={id}>{playerName(s, id)}</div>
                  ))}
                </div>
              </div>
              <ul className="bullets small">
                {t.why.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          ))}
          <p className="small muted">Gains are rest-of-season points for each starting lineup. The app never sends trade offers.</p>
        </div>
      )}
    </Card>
  )
}

export function Handcuffs({ s }: S): ReactNode {
  if (!s.handcuffs.length) return null
  return (
    <Card title="Handcuffs" icon={Shield}>
      <ul className="bullets">
        {s.handcuffs.map((h) => (
          <li key={h.starterId}>
            <strong>{playerName(s, h.starterId)}</strong> → {playerName(s, h.backupId)}. {h.note}
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function ByePlanner({ s }: S): ReactNode {
  const rows = s.byePlanner.filter((w) => w.gaps.length)
  return (
    <Card title="Byes and playoffs ahead" icon={CalendarRange}>
      {rows.length === 0 ? (
        <p className="muted">No bye-week holes in your lineup for the rest of the season.</p>
      ) : (
        <ul className="bullets">
          {rows.map((w) => (
            <li key={w.week}>
              <strong>Week {w.week}</strong>
              {w.isPlayoff && <Pill tone="red">Playoffs</Pill>}: short {w.gaps.map((g) => `${g.need - g.have} ${g.position}`).join(', ')}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/* ---------------- Saturday ---------------- */

export function Weather({ s }: S): ReactNode {
  const ids = new Set([...s.lineup.recommended, ...s.opponentLineup].map((r) => r.playerId))
  const affected = Object.values(s.players).filter((p) => ids.has(p.id) && p.weatherBadge)
  return (
    <Card title="Weather for your matchup" icon={CloudSun}>
      {affected.length === 0 ? (
        <p className="muted">No wind, cold or rain worth noting for anyone in your matchup.</p>
      ) : (
        <div className="plist">
          {affected.map((p) => (
            <PlayerRow key={p.id} card={p} compact />
          ))}
        </div>
      )}
      <p className="small muted">Forecasts from Open-Meteo at kickoff. Only wind and cold are applied to projections; rain is shown but has no reliable history to calibrate against.</p>
    </Card>
  )
}

export function LineMoves({ moves }: { moves: { game: string; spreadFrom: number | null; spreadTo: number | null; totalFrom: number | null; totalTo: number | null }[] }): ReactNode {
  return (
    <Card title="Betting lines that moved this week" icon={TrendingUp}>
      {moves.length === 0 ? (
        <p className="muted">No line moves since Tuesday (or the app hasn’t been open long enough to see them).</p>
      ) : (
        <table className="ptable">
          <thead>
            <tr>
              <th>Game</th>
              <th>Home spread</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {moves.map((m) => (
              <tr key={m.game}>
                <td style={{ textAlign: 'left' }}>{m.game}</td>
                <td>
                  {pts(m.spreadFrom)} → {pts(m.spreadTo)}
                </td>
                <td>
                  {pts(m.totalFrom)} → {pts(m.totalTo)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  )
}

export function Scouting({ s }: S): ReactNode {
  return (
    <Card title={`Scouting ${teamName(s, s.opponentId)}`} icon={Crosshair}>
      {s.scouting.notes.length === 0 ? (
        <p className="muted">{DASH}</p>
      ) : (
        <ul className="bullets">
          {s.scouting.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/* ---------------- Sunday ---------------- */

export function Inactives({ s }: S): ReactNode {
  const out = s.lineup.current
    .map((r) => (r.playerId !== null ? s.players[r.playerId] : undefined))
    .filter((p) => p && (['OUT', 'INJURY_RESERVE', 'SUSPENSION', 'DOUBTFUL'].includes(p.injuryStatus) || !p.opponent))
  return (
    <Card title="Starters who won’t play" icon={AlertTriangle}>
      {out.length === 0 ? (
        <p className="muted">Everyone in your ESPN lineup is expected to play.</p>
      ) : (
        <div className="plist">
          {out.map((p) => (
            <PlayerRow key={p!.id} card={p} compact note="Swap him out on ESPN before kickoff." />
          ))}
        </div>
      )}
    </Card>
  )
}

export function StillToPlay({ s }: S): ReactNode {
  // "Now" is the time of the last data refresh, so the list is stable between renders.
  const rows = s.lineup.current.filter((r) => {
    const k = r.playerId !== null ? s.players[r.playerId]?.kickoff : null
    return !!k && k > s.fetchedAt
  })
  return (
    <Card title="Still to play" icon={CalendarRange}>
      {rows.length === 0 ? (
        <p className="muted">All your starters have kicked off.</p>
      ) : (
        <div className="plist">
          {rows.map((r, i) => (
            <PlayerRow key={i} slot={r.slot} card={r.playerId !== null ? s.players[r.playerId] : undefined} compact />
          ))}
        </div>
      )}
    </Card>
  )
}

/* ---------------- AI write-up ---------------- */

export function AiSummary({ s, tab, enabled }: S & { tab: string; enabled: boolean }): ReactNode {
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!enabled) return null
  const go = async (): Promise<void> => {
    setBusy(true)
    const r = await window.rzr.aiSummary(s.leagueId, tab)
    setBusy(false)
    setText(r.text)
    setError(r.error)
  }
  return (
    <Card title="Plain-English summary" icon={Sparkles} aside={<Pill>Written by AI</Pill>}>
      {text ? (
        <div className="ai-text">{text}</div>
      ) : (
        <Button onClick={go} disabled={busy}>
          {busy ? 'Writing… (up to a minute)' : 'Write a summary of this page'}
        </Button>
      )}
      {error && <p className="small warn-text">{error}</p>}
      <p className="small muted">Written by Claude from the numbers on this page only. If it ever disagrees with the numbers, trust the numbers.</p>
    </Card>
  )
}

function Fact({ k, v }: { k: string; v: ReactNode }): ReactNode {
  return (
    <div className="fact">
      <div className="k">{k}</div>
      <div className="v big">{v}</div>
    </div>
  )
}
