import { Bell, Gauge, Heart, Plus, Search, Shield, Star, Trophy, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button, Card, EmptyState, ListRow, Pill, Segmented, Slider, Tile, Toggle } from '@renderer/components/ui'

/** Developer-only page showing every design-system piece (open with Ctrl+Shift+K in `npm run dev`). */
export function StyleGuide(): ReactNode {
  const [seg, setSeg] = useState('b')
  const [on, setOn] = useState(true)
  const [val, setVal] = useState(40)
  return (
    <div className="stack">
      <div className="view-head">
        <h1>Design system</h1>
        <p>Every component, in every state</p>
      </div>
      <div className="grid">
        <Tile icon={Trophy} title="Matchup" subtitle="Week 15" value="62%" />
        <Tile icon={Users} title="Waivers" subtitle="3 targets" tone="slate" />
        <Tile icon={Star} title="Pale tile" subtitle="Inspiration" tone="pale" />
        <Tile icon={Gauge} title="Lavender tile" subtitle="Focus" tone="lavender" />
      </div>
      <div className="grid-2">
        <Card title="Buttons">
          <div style={{ display: 'flex', gap: '0.7rem', flexWrap: 'wrap' }}>
            <Button icon={Plus}>Default</Button>
            <Button variant="primary">Primary</Button>
            <Button variant="slate">Slate</Button>
            <Button variant="lavender">Lavender</Button>
            <Button variant="danger">Danger</Button>
            <Button disabled>Disabled</Button>
          </div>
        </Card>
        <Card title="Inputs">
          <div className="stack" style={{ gap: '0.8rem' }}>
            <div className="field">
              <label htmlFor="sg-in">League link</label>
              <input id="sg-in" className="input" placeholder="https://fantasy.espn.com/football/team?leagueId=…" />
            </div>
            <select className="select" aria-label="Example select">
              <option>Default</option>
              <option>Focused</option>
            </select>
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
              <Toggle label="Example" checked={on} onChange={setOn} />
              <Slider label="Example" min={0} max={100} value={val} onChange={setVal} />
            </div>
            <Segmented label="Example" value={seg} onChange={setSeg} options={[{ value: 'a', label: 'Nover' }, { value: 'b', label: 'Selected' }, { value: 'c', label: 'Other' }]} />
          </div>
        </Card>
        <Card title="List panel">
          <div className="list">
            <ListRow icon={Shield} title="Default" />
            <ListRow icon={Heart} title="Injuries" subtitle="2 starters questionable" aside={<Pill tone="warn">Q</Pill>} />
            <ListRow icon={Bell} title="Alerts" aside={<Pill tone="lavender">3 new</Pill>} />
            <ListRow icon={Search} title="Scouting" />
          </div>
        </Card>
        <Card title="Pill table">
          <table className="ptable">
            <thead>
              <tr><th>Slot</th><th>Mine</th><th>Theirs</th></tr>
            </thead>
            <tbody>
              <tr><td>QB</td><td className="hl">Edge</td><td>Even</td></tr>
              <tr><td>RB</td><td>Even</td><td className="sel">Edge</td></tr>
            </tbody>
          </table>
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem', flexWrap: 'wrap' }}>
            <Pill>Neutral</Pill><Pill tone="sage">Healthy</Pill><Pill tone="warn">Questionable</Pill><Pill tone="danger">Out</Pill><Pill tone="lavender">Wind 22 mph</Pill>
          </div>
        </Card>
      </div>
      <Card>
        <EmptyState title="Empty state">A friendly message with a line illustration.</EmptyState>
      </Card>
    </div>
  )
}
