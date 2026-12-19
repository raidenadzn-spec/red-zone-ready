import { Bell, Bot, Copy, Database, Link2, Monitor, Palette, Plus, Trash2, Type } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { AppInfo } from '@shared/ipc'
import { Button, Card, Pill, Segmented, Slider, Toggle } from '@renderer/components/ui'
import type { UiSettings } from '@renderer/lib/settings'

const TEXT_SIZES = [
  { px: 16, name: 'Normal' },
  { px: 18, name: 'Large' },
  { px: 20, name: 'Larger' },
  { px: 22, name: 'Largest' }
]

function Row({ title, desc, children }: { title: string; desc?: string; children: ReactNode }): ReactNode {
  return (
    <div className="setting">
      <div className="grow">
        <div>{title}</div>
        {desc && <div className="desc">{desc}</div>}
      </div>
      {children}
    </div>
  )
}

const coming = 'Available after ESPN setup (next update)'

export function SettingsView({ ui, setUi }: { ui: UiSettings; setUi: (p: Partial<UiSettings>) => void }): ReactNode {
  const [info, setInfo] = useState<AppInfo | null>(null)
  useEffect(() => {
    window.rzr?.getAppInfo().then(setInfo)
  }, [])
  const sizeName = TEXT_SIZES.find((s) => s.px === ui.textSize)?.name ?? `${ui.textSize}px`

  return (
    <div className="stack">
      <div className="view-head">
        <h1>Settings</h1>
        {info && <p>Version {info.version}</p>}
      </div>
      <div className="grid-2">
        <Card title="ESPN connection" icon={Link2} aside={<Pill>Not connected</Pill>}>
          <p className="muted small" style={{ marginBottom: '1rem' }}>
            You sign in on ESPN’s own page. Your sign-in is stored encrypted on this computer only.
          </p>
          <Button variant="primary" disabled title={coming}>
            Connect to ESPN
          </Button>
        </Card>

        <Card title="Leagues" icon={Plus}>
          <p className="muted small" style={{ marginBottom: '1rem' }}>
            Your leagues are found automatically after you sign in. You can also add one by pasting its link.
          </p>
          <Button icon={Plus} disabled title={coming}>
            Add a league
          </Button>
        </Card>

        <Card title="Text and display" icon={Type}>
          <Row title="Text size" desc={sizeName}>
            <div style={{ width: '12rem' }}>
              <Slider label="Text size" min={16} max={22} step={2} value={ui.textSize} onChange={(v) => setUi({ textSize: v })} />
            </div>
          </Row>
          <Row title="Theme">
            <Segmented
              label="Theme"
              value={ui.theme}
              onChange={(theme) => setUi({ theme })}
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
                { value: 'system', label: 'Auto' }
              ]}
            />
          </Row>
        </Card>

        <Card title="Notifications" icon={Bell} aside={<Pill>{coming.split(' (')[0]}</Pill>}>
          {[
            'New players worth claiming',
            'Waiver competition alerts',
            'Injury changes for my starters',
            'Claim plan ready (Tuesday 6 PM)',
            'Thursday night starter changes',
            'Weather that changes a start/sit call',
            'Sunday morning final check',
            'Inactive alerts before kickoff'
          ].map((t) => (
            <Row key={t} title={t}>
              <Toggle label={t} checked={false} onChange={() => {}} disabled />
            </Row>
          ))}
        </Card>

        <Card title="Computer" icon={Monitor}>
          <Row title="Start with Windows" desc="Keeps notifications coming while the window is closed">
            <Toggle label="Start with Windows" checked={false} onChange={() => {}} disabled />
          </Row>
        </Card>

        <Card title="AI write-ups" icon={Bot} aside={<Pill>Off</Pill>}>
          <p className="muted small">
            Optional. If the Claude Code app is installed and signed in with a Claude Pro or Max plan, Red Zone Ready can
            add a short plain-English summary to each tab. It uses only the numbers shown in the app. Everything else
            works without it.
          </p>
        </Card>

        <Card title="Data and troubleshooting" icon={Database}>
          <Row title="Reset saved data" desc="Downloads everything again on the next refresh">
            <Button icon={Trash2} variant="danger" disabled title={coming}>
              Reset
            </Button>
          </Row>
          <Row title="Error log" desc="Copy it to attach to a bug report">
            <Button icon={Copy} disabled title={coming}>
              Copy error log
            </Button>
          </Row>
        </Card>

        <Card title="About" icon={Palette}>
          <p className="muted small">
            Red Zone Ready recommends moves. It never changes your lineup, roster, claims or trades in ESPN: you make
            every change yourself.
          </p>
        </Card>
      </div>
    </div>
  )
}
