import type { LeagueRecord } from '@shared/ipc'
import { getDb, kvGet, kvSet } from './db'
import * as espn from './espn/client'
import { parseFanLeagues, parseFanName, parseLeagueLink, parseMembers, parseSeasons, parseTeams } from './espn/parse'
import { log } from './log'
import { loadAuth } from './secure'

export function listLeagues(): LeagueRecord[] {
  return (getDb().prepare('SELECT id, team_id, name, team_name FROM leagues ORDER BY added_at').all() as {
    id: string
    team_id: number | null
    name: string | null
    team_name: string | null
  }[]).map((r) => ({ id: r.id, teamId: r.team_id, name: r.name ?? `League ${r.id}`, teamName: r.team_name }))
}

export function saveLeague(l: LeagueRecord): void {
  getDb()
    .prepare(
      `INSERT INTO leagues (id, team_id, name, team_name, added_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET team_id = excluded.team_id, name = excluded.name, team_name = excluded.team_name`
    )
    .run(l.id, l.teamId, l.name, l.teamName, Date.now())
}

export function removeLeague(id: string): void {
  const db = getDb()
  db.prepare('DELETE FROM leagues WHERE id = ?').run(id)
  db.prepare('DELETE FROM snapshots WHERE league_id = ?').run(id)
}

export async function currentSeason(): Promise<{ season: number; week: number }> {
  try {
    const res = await espn.seasons()
    const s = parseSeasons(res.data)
    if (s) return { season: s.season, week: s.currentWeek }
  } catch (err) {
    log('warn', 'Season lookup failed; using the date', err)
  }
  // Fallback by date: the NFL season year is the calendar year until spring.
  const now = new Date()
  return { season: now.getMonth() < 2 ? now.getFullYear() - 1 : now.getFullYear(), week: 1 }
}

/** Leagues found on the signed-in ESPN account for the current season. */
export async function discoverLeagues(): Promise<{ accountName: string | null; leagues: LeagueRecord[] }> {
  const auth = loadAuth()
  if (!auth) return { accountName: null, leagues: [] }
  const { season } = await currentSeason()
  const res = await espn.fan(auth.swid)
  const found = parseFanLeagues(res.data)
  const accountName = parseFanName(res.data)
  if (accountName) kvSet('espn.accountName', accountName)
  const thisSeason = found.filter((f) => f.season === season)
  const list = (thisSeason.length ? thisSeason : found).map((f) => ({ id: f.leagueId, teamId: f.teamId, name: f.leagueName, teamName: f.teamName }))
  return { accountName, leagues: list }
}

export function accountName(): string | null {
  return kvGet<string | null>('espn.accountName', null)
}

/** Looks up a league from a pasted link or ID, and lists its teams so the user can confirm theirs. */
export async function inspectLeague(linkOrId: string): Promise<{
  league: LeagueRecord
  teams: { id: number; name: string; owners: string }[]
} | { error: string }> {
  const parsed = parseLeagueLink(linkOrId)
  if (!parsed) return { error: 'That doesn’t look like an ESPN fantasy football league link.' }
  const { season } = await currentSeason()
  try {
    const res = await espn.league(parsed.leagueId, season, ['mTeam', 'mSettings'], { maxAgeMs: 0 })
    const teams = parseTeams(res.data)
    const members = parseMembers(res.data)
    const auth = loadAuth()
    const mine = parsed.teamId ?? teams.find((t) => auth && t.ownerIds.includes(auth.swid))?.id ?? null
    return {
      league: {
        id: parsed.leagueId,
        teamId: mine,
        name: res.data?.settings?.name ?? `League ${parsed.leagueId}`,
        teamName: teams.find((t) => t.id === mine)?.name ?? null
      },
      teams: teams.map((t) => ({ id: t.id, name: t.name, owners: t.ownerIds.map((o) => members[o]).filter(Boolean).join(', ') }))
    }
  } catch (err) {
    log('warn', `League lookup failed for ${parsed.leagueId}`, err)
    return { error: 'Couldn’t open that league. Check the link, and that you’re signed in to the ESPN account that’s in it.' }
  }
}
