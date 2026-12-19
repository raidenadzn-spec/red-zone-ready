import { app } from 'electron'
import type { NotificationKind, Settings } from '@shared/ipc'
import { kvGet, kvSet } from './db'

const DEFAULTS: Settings = {
  notifications: {
    drops: true,
    competition: true,
    injuries: true,
    claimPlan: true,
    thursday: true,
    weather: true,
    sundayCheck: true,
    inactives: true
  } satisfies Record<NotificationKind, boolean>,
  waiverThreshold: 3,
  quietStart: '22:00',
  quietEnd: '07:00',
  startWithWindows: true,
  aiEnabled: false,
  textSize: 18
}

export function getSettings(): Settings {
  const s = kvGet<Partial<Settings>>('settings', {})
  return { ...DEFAULTS, ...s, notifications: { ...DEFAULTS.notifications, ...(s.notifications ?? {}) } }
}

export function setSettings(patch: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...patch }
  kvSet('settings', next)
  if (patch.startWithWindows !== undefined) applyLoginItem(next.startWithWindows)
  return next
}

export function applyLoginItem(on: boolean): void {
  if (!app.isPackaged) return
  app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] })
}

export function inQuietHours(s: Settings, now = new Date()): boolean {
  const mins = (t: string): number => {
    const [h, m] = t.split(':').map(Number)
    return h * 60 + (m || 0)
  }
  const cur = now.getHours() * 60 + now.getMinutes()
  const a = mins(s.quietStart)
  const b = mins(s.quietEnd)
  return a === b ? false : a < b ? cur >= a && cur < b : cur >= a || cur < b
}
