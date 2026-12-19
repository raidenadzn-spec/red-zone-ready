import { Bell, ClipboardCopy, Info, LogIn, LogOut, Plus, RotateCcw, Sparkles, Trash2, Type, Users } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { NOTIFICATION_LABELS, type AppInfo, type AppState, type NotificationKind, type Settings } from '@shared/ipc'
import { Button, Card, Slider, Toggle } from '@renderer/components/ui'
import type { UiSettings } from '@renderer/lib/settings'

export function SettingsView({ state, ui, setUi, onAddLeagues }: {
  state: AppState
  ui: UiSettings
  setUi: (p: Partial<UiSettings>) => void
  onAddLeagues: () => void
}): ReactNode {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  useEffect(() => {
    void window.rzr.getSettings().then(setSettings)
    void window.rzr.getAppInfo().then(setInfo)
  }, [])
  const patch = (p: Partial<Settings>): void => {
    void window.rzr.setSettings(p).then(setSettings)
  }

  return (
    <>
      <div className="view-head">
        <h1>Settings</h1>
      </div>

      <Card title="ESPN account" icon={Users}>
        <div className="setting">
          <div className="grow">
            <div>{state.connected ? `Signed in${state.accountName ? ` as ${state.accountName}` : ''}` : 'Not signed in'}</div>
            <div className="desc">{state.authProblem ? 'ESPN asked you to sign in again.' : 'Your sign-in is stored encrypted on this computer only.'}</div>
          </div>
          {state.connected && !state.authProblem ? (
            <Button icon={LogOut} onClick={() => void window.rzr.signOut()}>
              Sign out
            </Button>
          ) : (
            <Button variant="primary" icon={LogIn} onClick={() => void window.rzr.signIn().then(() => window.rzr.refresh())}>
              Sign in
            </Button>
          )}
        </div>
        {state.leagues.map((l) => (
          <div className="setting" key={l.id}>
            <div className="grow">
              <div>{l.name}</div>
              <div className="desc">{l.teamName ?? 'Team not set'}</div>
            </div>
            <Button icon={Trash2} className="danger" onClick={() => void window.rzr.removeLeague(l.id)}>
              Remove
            </Button>
          </div>
        ))}
        <div className="setting">
          <div className="grow" />
          <Button icon={Plus} onClick={onAddLeagues}>
            Add or change leagues
          </Button>
        </div>
      </Card>

      <Card title="Text size" icon={Type}>
        <div className="setting">
          <div className="grow">
            <Slider label="Text size" value={ui.textSize} min={15} max={24} onChange={(textSize) => setUi({ textSize })} />
          </div>
          <span style={{ minWidth: '3rem', textAlign: 'right' }}>{ui.textSize}px</span>
        </div>
      </Card>

      {settings && (
        <>
          <Card title="Notifications" icon={Bell}>
            {(Object.keys(NOTIFICATION_LABELS) as NotificationKind[]).map((k) => (
              <div className="setting" key={k}>
                <div className="grow">{NOTIFICATION_LABELS[k]}</div>
                <Toggle label={NOTIFICATION_LABELS[k]} checked={settings.notifications[k]} onChange={(v) => patch({ notifications: { ...settings.notifications, [k]: v } })} />
              </div>
            ))}
            <div className="setting">
              <div className="grow">
                <div>Only tell me about new players worth at least {settings.waiverThreshold} points</div>
                <div className="desc">This week or rest of season, compared with who you’d drop.</div>
                <Slider label="Waiver alert threshold" value={settings.waiverThreshold} min={1} max={10} onChange={(waiverThreshold) => patch({ waiverThreshold })} />
              </div>
            </div>
            <div className="setting">
              <div className="grow">
                <div>Quiet hours</div>
                <div className="desc">No notifications between these times, except urgent game-day ones.</div>
              </div>
              <input className="input time" type="time" aria-label="Quiet hours start" value={settings.quietStart} onChange={(e) => patch({ quietStart: e.target.value })} />
              <span className="muted">to</span>
              <input className="input time" type="time" aria-label="Quiet hours end" value={settings.quietEnd} onChange={(e) => patch({ quietEnd: e.target.value })} />
            </div>
            <div className="setting">
              <div className="grow">
                <div>Start with Windows</div>
                <div className="desc">Runs quietly in the tray so alerts can reach you. Recommended.</div>
              </div>
              <Toggle label="Start with Windows" checked={settings.startWithWindows} onChange={(startWithWindows) => patch({ startWithWindows })} />
            </div>
          </Card>

          <Card title="AI summaries (optional)" icon={Sparkles}>
            <div className="setting">
              <div className="grow">
                <div>Plain-English write-ups with Claude</div>
                <div className="desc">
                  {state.ai.available
                    ? 'Uses the Claude account signed in to Claude Code on this computer, so it counts against that account’s plan, never anyone else’s and never a paid API key. Only the numbers on the page are sent. Off by default.'
                    : `${state.ai.reason ?? 'Claude Code isn’t installed.'} This is optional; everything else works without it.`}
                </div>
              </div>
              <Toggle label="AI summaries" disabled={!state.ai.available} checked={settings.aiEnabled} onChange={(aiEnabled) => patch({ aiEnabled })} />
            </div>
          </Card>
        </>
      )}

      <Card title="Help and data" icon={Info}>
        <div className="setting">
          <div className="grow">
            <div>Copy the app log</div>
            <div className="desc">If something looks wrong, paste this into a message to whoever set this up for you. It never includes your sign-in.</div>
          </div>
          <Button
            icon={ClipboardCopy}
            onClick={() =>
              void window.rzr.copyLog().then(() => {
                setCopied(true)
                setTimeout(() => setCopied(false), 2500)
              })
            }
          >
            {copied ? 'Copied' : 'Copy log'}
          </Button>
        </div>
        <div className="setting">
          <div className="grow">
            <div>Re-download all data</div>
            <div className="desc">Clears saved downloads and fetches everything fresh. Your leagues and settings stay.</div>
          </div>
          {confirmReset ? (
            <>
              <Button onClick={() => setConfirmReset(false)}>Cancel</Button>
              <Button
                variant="primary"
                onClick={() => {
                  setConfirmReset(false)
                  void window.rzr.resetCache()
                }}
              >
                Yes, re-download
              </Button>
            </>
          ) : (
            <Button icon={RotateCcw} onClick={() => setConfirmReset(true)}>
              Re-download
            </Button>
          )}
        </div>
        <div className="setting">
          <div className="grow">
            <div>Version {info?.version ?? '—'}</div>
            <div className="desc">
              {state.update.state === 'ready'
                ? `Version ${state.update.version} is ready.`
                : state.update.state === 'downloading'
                  ? `Downloading version ${state.update.version}…`
                  : 'Updates download automatically from GitHub.'}
            </div>
          </div>
          {state.update.state === 'ready' && (
            <Button variant="primary" onClick={() => window.rzr.restartToUpdate()}>
              Restart to update
            </Button>
          )}
        </div>
      </Card>
    </>
  )
}
