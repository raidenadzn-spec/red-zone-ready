import { Notification } from 'electron'
import type { NotificationKind } from '@shared/ipc'
import type { LeagueAnalysis, PlayerCard } from '@engine/types'
import { firstTime, getDb, kvGet, kvSet } from './db'
import { appIconPath } from './icons'
import { getSettings, inQuietHours } from './settings'

export interface NotifyHooks {
  open: (route: string) => void
  badge: (level: 'info' | 'urgent') => void
}

let hooks: NotifyHooks | null = null
export function setNotifyHooks(h: NotifyHooks): void {
  hooks = h
}

/**
 * Sends one Windows notification (once per key), unless that kind is turned off or it's quiet
 * hours. During quiet hours the key is not marked, so a still-relevant alert goes out later.
 */
export function notify(kind: NotificationKind, key: string, title: string, body: string, route: string, urgent = false): void {
  const s = getSettings()
  if (!s.notifications[kind]) return
  if (inQuietHours(s) && !urgent) return
  if (!firstTime(`${kind}:${key}`)) return
  if (!Notification.isSupported()) return
  const n = new Notification({ title, body, icon: appIconPath, silent: false })
  n.on('click', () => hooks?.open(route))
  n.show()
  hooks?.badge(urgent ? 'urgent' : 'info')
}

const name = (s: LeagueAnalysis, id: number | null | undefined): string => (id !== null && id !== undefined ? s.players[id]?.name ?? 'a player' : 'nobody')
const multi = (all: LeagueAnalysis[], s: LeagueAnalysis): string => (all.length > 1 ? ` (${s.leagueName})` : '')

/** Alerts that depend on what changed in a refresh. */
export function afterRefresh(snaps: LeagueAnalysis[]): void {
  const s = getSettings()
  for (const snap of snaps) {
    const tag = multi(snaps, snap)
    const wk = `${snap.leagueId}:${snap.season}:${snap.week}`

    // New droppings worth claiming.
    const dropped = new Set(
      snap.transactions.filter((t) => Date.now() - t.date < 2 * 3600_000).flatMap((t) => t.drops)
    )
    for (const p of snap.waivers.plan) {
      if (!dropped.has(p.playerId)) continue
      if (Math.max(p.gainWeek, p.gainRos) < s.waiverThreshold) continue
      const c = snap.players[p.playerId]
      const clears = c?.waiverClears ? `Clears waivers ${new Date(c.waiverClears).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.` : 'Free agent: you can add him now.'
      const you = snap.waivers.rules.type === 'FAAB' ? `You have $${snap.waivers.faabLeft ?? '—'} FAAB.` : `You pick ${snap.waivers.myPick ?? '—'}.`
      const threat = p.threats[0] ? ` ${snap.teams[p.threats[0].teamId]?.name} is ahead of you and needs a ${c?.position}.` : ''
      notify('drops', `${wk}:${p.playerId}`, `${c?.name} was dropped${tag}`, `+${p.gainWeek.toFixed(1)} this week, +${p.gainRos.toFixed(1)} rest of season. ${clears} ${you}${threat}`, 'day:wed')
    }

    // Waiver competition for my #1 target.
    const top = snap.waivers.plan[0]
    const threat = top?.threats.find((t) => t.chance >= 0.35)
    if (top && threat && snap.waivers.rules.type === 'ORDER')
      notify('competition', `${wk}:${top.playerId}`, `Waiver competition${tag}`, snap.waivers.alerts[0] ?? `${snap.teams[threat.teamId]?.name} picks ahead of you and needs a ${snap.players[top.playerId]?.position}.`, 'day:tue')

    // Injury or status changes for my starters.
    const prev = kvGet<Record<string, string>>(`status:${snap.leagueId}`, {})
    const nowStatus: Record<string, string> = {}
    for (const r of snap.lineup.current) {
      const c = r.playerId !== null ? snap.players[r.playerId] : null
      if (!c) continue
      nowStatus[c.id] = c.injuryStatus
      const before = prev[c.id]
      if (before && before !== c.injuryStatus)
        notify('injuries', `${wk}:${c.id}:${c.injuryStatus}`, `${c.name}: ${pretty(before)} → ${pretty(c.injuryStatus)}${tag}`, swapText(snap, c), 'day:fri', c.injuryStatus === 'OUT')
    }
    kvSet(`status:${snap.leagueId}`, nowStatus)

    // Weather that changes a start/sit call.
    for (const ch of snap.lineup.changes) {
      const c = snap.players[ch.start]
      const sit = ch.sit !== null ? snap.players[ch.sit] : null
      const weatherMoved = [c, sit].some((p) => p?.week.adjustments.some((a) => a.source === 'Open-Meteo'))
      if (weatherMoved) notify('weather', `${wk}:${ch.start}:${ch.sit}`, `Weather changes a call${tag}`, ch.text, 'day:sat')
    }
  }
}

function pretty(s: string): string {
  return s.charAt(0) + s.slice(1).toLowerCase().replaceAll('_', ' ')
}

function swapText(snap: LeagueAnalysis, c: PlayerCard): string {
  const ch = snap.lineup.changes.find((x) => x.sit === c.id)
  return ch ? ch.text : `Check your ${c.position} spot before ${c.kickoff ? new Date(c.kickoff).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'kickoff'}.`
}

/** Alerts tied to the clock: claim plan, Thursday night, Sunday morning, inactives. Runs every minute. */
export function clockTick(snaps: LeagueAnalysis[], now = new Date()): void {
  if (!snaps.length) return
  const tag = (s: LeagueAnalysis): string => multi(snaps, s)
  const t = now.getTime()

  // Tuesday 6 PM: claim plan ready.
  if (now.getDay() === 2 && now.getHours() === 18 && now.getMinutes() < 5) {
    const lines = snaps.filter((s) => s.waivers.plan[0]).map((s) => `${s.leagueName}: claim ${name(s, s.waivers.plan[0].playerId)}`)
    if (lines.length) notify('claimPlan', `${snaps[0].season}:${snaps[0].week}`, 'Your claim plan is ready', lines.join('\n'), 'day:tue')
  }

  const kickoffs = [...new Set(snaps.flatMap((s) => Object.values(s.players).map((p) => p.kickoff).filter((k): k is number => !!k && k > t - 4 * 3600_000)))].sort()

  for (const s of snaps) {
    const starters = s.lineup.current.map((r) => (r.playerId !== null ? s.players[r.playerId] : null)).filter((c): c is PlayerCard => !!c)
    // Thursday night: 2 hours before kickoff, if a Thursday starter should change.
    for (const c of starters) {
      if (!c.kickoff) continue
      const k = new Date(c.kickoff)
      if (k.getDay() !== 4) continue
      const until = c.kickoff - t
      if (until <= 2 * 3600_000 && until > 0) {
        const ch = s.lineup.changes.find((x) => x.sit === c.id || x.start === c.id)
        if (ch) notify('thursday', `${s.leagueId}:${s.week}:${c.id}`, `Thursday night change${tag(s)}`, ch.text, 'day:thu', true)
      }
    }
    // Inactives: ~90 minutes before each kickoff window.
    for (const k of kickoffs) {
      const until = k - t
      if (until > 95 * 60_000 || until < 0) continue
      const window = starters.filter((c) => c.kickoff === k)
      for (const c of window.filter((c) => ['OUT', 'INJURY_RESERVE', 'SUSPENSION'].includes(c.injuryStatus) || c.week.median === 0)) {
        notify('inactives', `${s.leagueId}:${s.week}:${c.id}`, `${c.name} is not playing${tag(s)}`, swapText(s, c), 'day:sun', true)
      }
    }
  }

  // Sunday morning final check: ~90 minutes before the first Sunday kickoff.
  if (now.getDay() === 0) {
    const firstSunday = kickoffs.find((k) => new Date(k).getDay() === 0 && k > t)
    if (firstSunday && firstSunday - t <= 92 * 60_000) {
      const lines = snaps.map((s) => (s.lineup.changes.length ? `${s.leagueName}: ${s.lineup.changes.map((c) => c.text).join('; ')}` : `${s.leagueName}: no changes needed`))
      notify('sundayCheck', `${snaps[0].season}:${snaps[0].week}`, 'Sunday final check', lines.join('\n'), 'day:sun')
    }
  }
}

export function clearNotifiedOlderThan(days: number): void {
  getDb().prepare('DELETE FROM notified WHERE at < ?').run(Date.now() - days * 86400_000)
}
