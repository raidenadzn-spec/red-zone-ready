import { POSITION_SLOT } from '@shared/espn'
import type { HistoryRow, LiveAccuracy } from '@shared/ipc'
import { score } from '@engine/scoring'
import type { LeagueAnalysis, LeagueData } from '@engine/types'
import { getDb } from './db'

/**
 * The recommendation log: every start/sit change and #1 waiver claim we suggest, whether the user
 * followed it, and how it turned out once the games are final.
 */
export function ensureTables(): void {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS projections (
      league_id TEXT NOT NULL, season INTEGER NOT NULL, week INTEGER NOT NULL, player_id INTEGER NOT NULL,
      ours REAL NOT NULL, espn REAL NOT NULL, actual REAL,
      PRIMARY KEY (league_id, season, week, player_id)
    );
  `)
}

export function recordRecommendations(s: LeagueAnalysis): void {
  ensureTables()
  const db = getDb()
  const ins = db.prepare(
    `INSERT INTO history (created_at, league_id, season, week, kind, player_id, alt_player_id, text, projected_gain)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(league_id, season, week, kind, player_id, alt_player_id) DO UPDATE SET text = excluded.text, projected_gain = excluded.projected_gain`
  )
  for (const c of s.lineup.changes) {
    if (c.gain < 0.5) continue
    ins.run(Date.now(), s.leagueId, s.season, s.week, 'start', c.start, c.sit ?? -1, c.text, c.gain)
  }
  const top = s.waivers.plan[0]
  if (top) {
    const p = s.players[top.playerId]
    ins.run(Date.now(), s.leagueId, s.season, s.week, 'claim', top.playerId, top.dropId ?? -1, `Claim ${p?.name ?? 'player'}${top.dropId && s.players[top.dropId] ? `, drop ${s.players[top.dropId].name}` : ''}`, top.gainWeek + top.gainRos)
  }
  // Pre-kickoff projections for my starters, for this season's live accuracy.
  const up = db.prepare(
    `INSERT INTO projections (league_id, season, week, player_id, ours, espn) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(league_id, season, week, player_id) DO UPDATE SET ours = excluded.ours, espn = excluded.espn WHERE projections.actual IS NULL`
  )
  for (const id of Object.values(s.lineup.current).map((r) => r.playerId)) {
    const c = id !== null ? s.players[id] : null
    if (!c || c.kickoff === null || c.kickoff < Date.now()) continue
    up.run(s.leagueId, s.season, s.week, c.id, c.week.median, c.week.base)
  }
}

/** Fills in outcomes for past weeks from final stats. */
export function resolveHistory(leagueId: string, data: LeagueData): void {
  ensureTables()
  const db = getDb()
  const players = new Map<number, LeagueData['rosters'][number][number]['player']>()
  for (const r of Object.values(data.rosters)) for (const e of r) players.set(e.player.id, e.player)
  for (const f of data.freeAgents) players.set(f.player.id, f.player)
  const pts = (id: number, week: number): number | null => {
    const p = players.get(id)
    const a = p?.weeks[week]?.actual
    return p && a ? score(a, data.rules.scoringItems, POSITION_SLOT[p.position]) : null
  }
  const open = db
    .prepare('SELECT id, week, kind, player_id, alt_player_id FROM history WHERE league_id = ? AND season = ? AND week < ? AND resolved_at IS NULL')
    .all(leagueId, data.season, data.week) as { id: number; week: number; kind: string; player_id: number; alt_player_id: number }[]
  const upd = db.prepare('UPDATE history SET followed = ?, outcome = ?, resolved_at = ? WHERE id = ?')
  for (const h of open) {
    const m = data.matchups.find((x) => x.scoringPeriods.includes(h.week) && (x.home.teamId === data.myTeamId || x.away?.teamId === data.myTeamId))
    const side = m ? (m.home.teamId === data.myTeamId ? m.home : m.away) : null
    if (h.kind === 'start') {
      const a = pts(h.player_id, h.week)
      const b = h.alt_player_id > 0 ? pts(h.alt_player_id, h.week) : 0
      if (a === null || b === null) continue
      const slot = side?.lineup.find((l) => l.playerId === h.player_id)?.slotId
      const followed = slot === undefined ? null : slot !== 20 && slot !== 21 ? 1 : 0
      upd.run(followed, a - b, Date.now(), h.id)
    } else {
      const a = pts(h.player_id, h.week + 1)
      if (a === null) continue
      const onRoster = (data.rosters[data.myTeamId] ?? []).some((e) => e.player.id === h.player_id)
      upd.run(onRoster ? 1 : 0, a, Date.now(), h.id)
    }
  }
  const proj = db
    .prepare('SELECT week, player_id FROM projections WHERE league_id = ? AND season = ? AND week < ? AND actual IS NULL')
    .all(leagueId, data.season, data.week) as { week: number; player_id: number }[]
  const setActual = db.prepare('UPDATE projections SET actual = ? WHERE league_id = ? AND season = ? AND week = ? AND player_id = ?')
  for (const p of proj) {
    const a = pts(p.player_id, p.week)
    if (a !== null) setActual.run(a, leagueId, data.season, p.week, p.player_id)
  }
}

export function getHistory(): { rows: HistoryRow[]; hitRate: number | null; resolved: number } {
  ensureTables()
  const rows = (getDb().prepare('SELECT * FROM history ORDER BY created_at DESC LIMIT 300').all() as Record<string, unknown>[]).map((r) => ({
    id: r.id as number,
    createdAt: r.created_at as number,
    leagueId: r.league_id as string,
    season: r.season as number,
    week: r.week as number,
    kind: r.kind as 'start' | 'claim',
    playerId: r.player_id as number | null,
    altPlayerId: (r.alt_player_id as number) > 0 ? (r.alt_player_id as number) : null,
    text: r.text as string,
    projectedGain: r.projected_gain as number | null,
    followed: r.followed === null ? null : r.followed === 1,
    outcome: r.outcome as number | null
  }))
  const starts = rows.filter((r) => r.kind === 'start' && r.outcome !== null)
  return {
    rows,
    resolved: starts.length,
    hitRate: starts.length ? starts.filter((r) => (r.outcome as number) > 0).length / starts.length : null
  }
}

export function liveAccuracy(): LiveAccuracy {
  ensureTables()
  const rows = getDb().prepare('SELECT ours, espn, actual FROM projections WHERE actual IS NOT NULL').all() as { ours: number; espn: number; actual: number }[]
  if (!rows.length) return { n: 0, ourMae: null, espnMae: null }
  const mae = (k: 'ours' | 'espn'): number => rows.reduce((s, r) => s + Math.abs(r[k] - r.actual), 0) / rows.length
  return { n: rows.length, ourMae: mae('ours'), espnMae: mae('espn') }
}
