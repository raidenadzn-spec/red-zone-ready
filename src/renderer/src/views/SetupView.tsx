import { Check, Link2, LogIn, ShieldCheck } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { AppState, LeagueRecord } from '@shared/ipc'
import mark from '@renderer/assets/mark.svg'
import { Button, Card, Pill } from '@renderer/components/ui'

type Step = 'welcome' | 'signin' | 'leagues'

/** First run: Welcome → Sign in to ESPN → Choose leagues. Also reused from Settings to add leagues. */
export function SetupView({ state, onDone, startAt }: { state: AppState; onDone: () => void; startAt?: Step }): ReactNode {
  const [step, setStep] = useState<Step>(startAt ?? (state.connected ? 'leagues' : 'welcome'))
  return (
    <div className="setup">
      <div className="setup-inner">
        <ol className="steps" aria-label="Setup steps">
          {(['welcome', 'signin', 'leagues'] as Step[]).map((s, i) => (
            <li key={s} aria-current={s === step ? 'step' : undefined} className={order(s) < order(step) ? 'done' : ''}>
              <span className="n">{order(s) < order(step) ? <Check size="0.9em" /> : i + 1}</span>
              {s === 'welcome' ? 'Welcome' : s === 'signin' ? 'Sign in to ESPN' : 'Choose leagues'}
            </li>
          ))}
        </ol>
        {step === 'welcome' && <Welcome next={() => setStep(state.connected ? 'leagues' : 'signin')} />}
        {step === 'signin' && <SignIn connected={state.connected} next={() => setStep('leagues')} />}
        {step === 'leagues' && <ChooseLeagues existing={state.leagues} onDone={onDone} />}
      </div>
    </div>
  )
}

const order = (s: Step): number => (s === 'welcome' ? 0 : s === 'signin' ? 1 : 2)

function Welcome({ next }: { next: () => void }): ReactNode {
  return (
    <Card className="setup-card">
      <img src={mark} alt="" className="setup-mark" />
      <h1>Welcome to Red Zone Ready</h1>
      <p className="lead">Your fantasy football game plan for every day of the week: who to start, who to pick up, and what to bid.</p>
      <ul className="promise">
        <li>
          <ShieldCheck size="1.1em" aria-hidden />
          <span>
            It only <strong>recommends</strong>. It never changes your lineup, makes claims or proposes trades. You make every move on ESPN.
          </span>
        </li>
        <li>
          <ShieldCheck size="1.1em" aria-hidden />
          <span>Everything stays on this computer. Your ESPN sign-in is stored encrypted and never shared.</span>
        </li>
        <li>
          <ShieldCheck size="1.1em" aria-hidden />
          <span>Every number comes from real data. If something isn’t available you’ll see “—”, never a guess.</span>
        </li>
      </ul>
      <Button variant="primary" onClick={next}>
        Get started
      </Button>
    </Card>
  )
}

function SignIn({ connected, next }: { connected: boolean; next: () => void }): ReactNode {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (connected) next()
  }, [connected, next])
  const go = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    const ok = await window.rzr.signIn()
    setBusy(false)
    if (ok) next()
    else setError('Sign-in wasn’t finished. Try again, and sign in all the way until you see your ESPN page.')
  }
  return (
    <Card className="setup-card">
      <h1>Sign in to ESPN</h1>
      <p className="lead">A window with ESPN’s own sign-in page will open. Use the same email and password you use for ESPN Fantasy. The window closes by itself when you’re done.</p>
      <Button variant="primary" icon={LogIn} onClick={go} disabled={busy}>
        {busy ? 'Waiting for you to sign in…' : 'Open ESPN sign-in'}
      </Button>
      {error && <p className="error-text">{error}</p>}
      <p className="small muted">Red Zone Ready never sees your password. It keeps only the sign-in cookie ESPN gives your browser, encrypted with Windows.</p>
    </Card>
  )
}

function ChooseLeagues({ existing, onDone }: { existing: LeagueRecord[]; onDone: () => void }): ReactNode {
  const [found, setFound] = useState<LeagueRecord[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [link, setLink] = useState('')
  const [inspecting, setInspecting] = useState(false)
  const [inspect, setInspect] = useState<{ league: LeagueRecord; teams: { id: number; name: string; owners: string }[] } | null>(null)
  const [linkError, setLinkError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void window.rzr.discoverLeagues().then((r) => {
      const all = [...r.leagues]
      for (const l of existing) if (!all.some((x) => x.id === l.id)) all.push(l)
      setFound(all)
      setError(r.error)
      setPicked(Object.fromEntries(all.map((l) => [l.id, true])))
    })
  }, [existing])

  const lookUp = async (): Promise<void> => {
    setInspecting(true)
    setLinkError(null)
    const r = await window.rzr.inspectLeague(link.trim())
    setInspecting(false)
    if ('error' in r) setLinkError(r.error)
    else setInspect(r)
  }

  const addInspected = (teamId: number): void => {
    if (!inspect) return
    const team = inspect.teams.find((t) => t.id === teamId)
    const rec = { ...inspect.league, teamId, teamName: team?.name ?? null }
    setFound((f) => [...(f ?? []).filter((x) => x.id !== rec.id), rec])
    setPicked((p) => ({ ...p, [rec.id]: true }))
    setInspect(null)
    setLink('')
  }

  const save = async (): Promise<void> => {
    setSaving(true)
    const chosen = (found ?? []).filter((l) => picked[l.id] && l.teamId !== null)
    for (const l of existing) if (!chosen.some((c) => c.id === l.id)) await window.rzr.removeLeague(l.id)
    await window.rzr.saveLeagues(chosen)
    setSaving(false)
    onDone()
  }

  const chosenCount = (found ?? []).filter((l) => picked[l.id] && l.teamId !== null).length
  return (
    <Card className="setup-card wide">
      <h1>Choose your leagues</h1>
      {found === null ? (
        <p className="lead">Looking up your ESPN leagues…</p>
      ) : (
        <>
          <p className="lead">{found.length ? 'These are the leagues on your ESPN account. Tick the ones you want help with.' : 'No leagues were found on this ESPN account for this season. You can add one with its link below.'}</p>
          {error && <p className="small warn-text">{error}</p>}
          <div className="list">
            {found.map((l) => (
              <label key={l.id} className="check-row">
                <input type="checkbox" checked={!!picked[l.id]} disabled={l.teamId === null} onChange={(e) => setPicked((p) => ({ ...p, [l.id]: e.target.checked }))} />
                <span className="grow">
                  <strong>{l.name}</strong>
                  <span className="small muted"> · {l.teamName ?? 'Your team wasn’t found'}</span>
                </span>
                {l.teamId === null && <Pill tone="warn">Pick your team with the link below</Pill>}
              </label>
            ))}
          </div>
        </>
      )}

      <div className="divider" />
      <h3>
        <Link2 size="1em" aria-hidden /> Add a league with its link
      </h3>
      <p className="small muted">On ESPN, open your league, copy the address from the top of the browser, and paste it here.</p>
      <div className="row">
        <input className="input" placeholder="https://fantasy.espn.com/football/league?leagueId=…" value={link} onChange={(e) => setLink(e.target.value)} />
        <Button onClick={lookUp} disabled={!link.trim() || inspecting}>
          {inspecting ? 'Looking…' : 'Look up'}
        </Button>
      </div>
      {linkError && <p className="error-text">{linkError}</p>}
      {inspect && (
        <div className="inspect">
          <p>
            <strong>{inspect.league.name}</strong>. Which team is yours?
          </p>
          <div className="team-pick">
            {inspect.teams.map((t) => (
              <Button key={t.id} variant={t.id === inspect.league.teamId ? 'primary' : 'default'} onClick={() => addInspected(t.id)}>
                {t.name}
                {t.owners ? <span className="small muted"> ({t.owners})</span> : null}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="setup-actions">
        <Button variant="primary" onClick={save} disabled={saving || chosenCount === 0}>
          {saving ? 'Saving…' : `Done: follow ${chosenCount} league${chosenCount === 1 ? '' : 's'}`}
        </Button>
      </div>
    </Card>
  )
}
