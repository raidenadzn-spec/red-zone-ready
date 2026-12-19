import { BrowserWindow, clipboard, ipcMain } from 'electron'
import { readFileSync } from 'node:fs'
import cron from 'node-cron'
import type { AppState, LeagueRecord, Settings } from '@shared/ipc'
import type { LeagueAnalysis } from '@engine/types'
import { aiAvailable, summarize } from './ai'
import { getDb, resetCache } from './db'
import * as espn from './espn/client'
import { signIn, signOut } from './espn/auth'
import { getHistory, liveAccuracy } from './history'
import { accountName, discoverLeagues, inspectLeague, listLeagues, removeLeague, saveLeague } from './leagues'
import { log, readLog } from './log'
import { getModel } from './model'
import { afterRefresh, clearNotifiedOlderThan, clockTick } from './notify'
import { refreshAll, stripHtml } from './refresh'
import { loadAuth } from './secure'
import { getSettings, setSettings } from './settings'
import { restartToUpdate } from './updater'

/* eslint-disable @typescript-eslint/no-explicit-any */

const state: AppState = {
  connected: false,
  accountName: null,
  leagues: [],
  season: null,
  week: null,
  snapshots: {},
  status: [],
  refreshing: false,
  lastRefresh: null,
  authProblem: false,
  news: [],
  lineMoves: [],
  winHistory: {},
  update: { state: 'none', version: null },
  ai: { available: false, reason: null },
  demo: false
}

let getWindow: () => BrowserWindow | null = () => null

function push(): void {
  syncIdentity()
  getWindow()?.webContents.send('app:state', state)
}

function syncIdentity(): void {
  if (state.demo) {
    state.connected = true
    state.accountName = 'Sample account'
    state.leagues = Object.values(state.snapshots).map((s) => ({ id: s.leagueId, teamId: s.myTeamId, name: s.leagueName, teamName: s.teams[s.myTeamId]?.name ?? null }))
    return
  }
  state.connected = !!loadAuth()
  state.accountName = accountName()
  state.leagues = listLeagues()
}

export function setUpdateState(s: AppState['update']['state'], version: string | null): void {
  state.update = { state: s, version }
  push()
}

/** Loads the last saved analysis so the app shows something instantly on launch. */
function loadSnapshots(): void {
  const rows = getDb().prepare('SELECT league_id, json, computed_at FROM snapshots').all() as { league_id: string; json: string; computed_at: number }[]
  const ids = new Set(listLeagues().map((l) => l.id))
  for (const r of rows) {
    if (!ids.has(r.league_id)) continue
    try {
      state.snapshots[r.league_id] = JSON.parse(r.json) as LeagueAnalysis
      state.lastRefresh = Math.max(state.lastRefresh ?? 0, r.computed_at)
    } catch {
      // ignore a bad row
    }
  }
  const any = Object.values(state.snapshots)[0]
  if (any) {
    state.season = any.season
    state.week = any.week
  }
}

let running: Promise<void> | null = null

export function refresh(opts: { live?: boolean } = {}): Promise<void> {
  if (running) return running
  // Nothing to do before sign-in and setup. Checked before `running` is set: an early return inside
  // the async body would leave `running` holding a finished promise, and every later refresh would
  // silently reuse it (the 1.0.0 "Nothing to show yet" bug).
  if (!loadAuth() && !listLeagues().length) return Promise.resolve()
  running = (async () => {
    try {
      state.refreshing = !opts.live
      push()
      const res = await refreshAll(opts)
      state.authProblem = res.authProblem
      state.status = res.status
      state.season = res.season
      state.week = res.week
      if (res.news.length) state.news = res.news
      state.lineMoves = res.lineMoves
      for (const [id, s] of Object.entries(res.snapshots)) {
        state.snapshots[id] = s
        if (s.win) {
          const h = (state.winHistory[id] ??= [])
          if (opts.live || !h.length) h.push({ t: Date.now(), p: s.win.winProbability })
          if (h.length > 400) h.splice(0, h.length - 400)
        }
      }
      for (const id of Object.keys(state.snapshots)) if (!state.leagues.some((l) => l.id === id) && !listLeagues().some((l) => l.id === id)) delete state.snapshots[id]
      state.lastRefresh = Date.now()
      if (!opts.live) afterRefresh(Object.values(res.snapshots))
    } catch (err) {
      log('error', 'Refresh failed', err)
    } finally {
      state.refreshing = false
      running = null
      push()
    }
  })()
  return running
}

function gamesInProgress(now = Date.now()): boolean {
  for (const s of Object.values(state.snapshots))
    for (const p of Object.values(s.players)) if (p.kickoff && now >= p.kickoff - 5 * 60_000 && now <= p.kickoff + 4 * 3600_000) return true
  return false
}

export function startController(win: () => BrowserWindow | null, opts: { offline?: boolean } = {}): void {
  getWindow = win
  loadSnapshots()
  // Screenshot mode can show a clearly labelled sample league (see scripts/demo.ts). Never in normal use.
  const demo = process.env['RZR_DEMO']
  if (opts.offline && demo) {
    const snap = JSON.parse(readFileSync(demo, 'utf8')) as LeagueAnalysis
    state.snapshots = { [snap.leagueId]: snap }
    state.season = snap.season
    state.week = snap.week
    state.lastRefresh = snap.fetchedAt
    state.demo = true
  }
  push()

  ipcMain.handle('state:get', () => {
    syncIdentity()
    return state
  })
  ipcMain.handle('state:refresh', () => refresh())
  ipcMain.handle('espn:signIn', async () => {
    const auth = await signIn(getWindow())
    push()
    return !!auth
  })
  ipcMain.handle('espn:signOut', async () => {
    await signOut()
    state.authProblem = false
    push()
  })
  ipcMain.handle('leagues:discover', async () => {
    try {
      return { ...(await discoverLeagues()), error: null }
    } catch (err) {
      log('warn', 'League discovery failed', err)
      return { accountName: null, leagues: [], error: 'Couldn’t list your leagues automatically. Paste a league link instead.' }
    }
  })
  ipcMain.handle('leagues:inspect', (_e, link: string) => inspectLeague(link))
  ipcMain.handle('leagues:save', async (_e, leagues: LeagueRecord[]) => {
    for (const l of leagues) saveLeague(l)
    push()
    void refresh()
  })
  ipcMain.handle('leagues:remove', (_e, id: string) => {
    removeLeague(id)
    delete state.snapshots[id]
    push()
  })
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => setSettings(patch))
  ipcMain.handle('news:player', async (_e, playerId: number) => {
    try {
      const res = await espn.playerNews(playerId)
      return ((res.data as any)?.feed ?? []).map((f: any) => ({
        id: String(f.id),
        playerId,
        headline: f.headline ?? '',
        story: stripHtml(f.story ?? f.description ?? '').slice(0, 900),
        published: Date.parse(f.published ?? '') || 0
      }))
    } catch (err) {
      log('warn', 'Player news failed', err)
      return []
    }
  })
  ipcMain.handle('history:get', () => getHistory())
  ipcMain.handle('accuracy:get', () => {
    const m = getModel()
    return {
      model: { generatedAt: m.generatedAt, seasons: m.seasons, backtest: m.backtest, effects: m.effects, playProbability: m.playProbability },
      live: liveAccuracy()
    }
  })
  ipcMain.handle('data:reset', () => {
    resetCache()
    state.snapshots = {}
    push()
    void refresh()
  })
  ipcMain.handle('log:copy', () => clipboard.writeText(readLog()))
  ipcMain.handle('ai:summary', async (_e, leagueId: string, tab: string) => {
    if (!getSettings().aiEnabled) return { text: null, error: 'AI write-ups are off. Turn them on in Settings.' }
    const snap = state.snapshots[leagueId]
    if (!snap) return { text: null, error: 'No data for this league yet.' }
    return summarize(snap, tab, summaryData(snap, tab))
  })
  ipcMain.on('update:restart', () => restartToUpdate())

  if (opts.offline) return

  void aiAvailable().then((a) => {
    state.ai = { available: a.available, reason: a.reason }
    push()
  })

  // Full refresh on launch and every 30 minutes (this is also the new-drops monitor).
  void refresh()
  cron.schedule('*/30 * * * *', () => void refresh(), { name: 'full-refresh', noOverlap: true })
  // Every minute: clock-based alerts, and live scoring while games are on.
  cron.schedule('* * * * *', () => {
    clockTick(Object.values(state.snapshots))
    if (gamesInProgress()) void refresh({ live: true })
  }, { name: 'minute', noOverlap: true })
  cron.schedule('0 4 * * *', () => clearNotifiedOlderThan(21), { name: 'cleanup' })
}

/** The computed data a tab's AI summary may use (nothing else is sent). */
function summaryData(s: LeagueAnalysis, tab: string): unknown {
  const p = (id: number | null | undefined): unknown => {
    if (id === null || id === undefined) return null
    const c = s.players[id]
    return c ? { name: c.name, pos: c.position, team: c.team, opp: c.opponent, status: c.injuryStatus, projected: +c.week.median.toFixed(1), floor: c.week.floor, ceiling: c.week.ceiling, reasons: c.reasons } : null
  }
  const common = { week: s.week, winProbability: s.win?.winProbability ?? null, opponent: s.opponentId !== null ? s.teams[s.opponentId]?.name : null }
  switch (tab) {
    case 'tue':
    case 'wed':
      return { ...common, claimPlan: s.waivers.plan.map((c) => ({ add: p(c.playerId), drop: p(c.dropId), gainWeek: +c.gainWeek.toFixed(1), gainRestOfSeason: +c.gainRos.toFixed(1), availability: c.availability, bid: c.bid?.amount ?? null, bidWinChance: c.bid?.winChance ?? null })), alerts: s.waivers.alerts }
    case 'fri':
      return { ...common, injuries: s.injuries.map((i) => ({ ...(p(i.playerId) as object), side: i.side })), trades: s.trades.map((t) => ({ with: s.teams[t.teamId]?.name, give: t.give.map(p), get: t.get.map(p), why: t.why })) }
    default:
      return { ...common, changes: s.lineup.changes.map((c) => c.text), lineup: s.lineup.recommended.map((r) => ({ slot: r.slot, player: p(r.playerId) })), strategy: s.strategy?.text ?? null, opponentNotes: s.scouting.notes }
  }
}
