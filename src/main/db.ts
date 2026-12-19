import { app } from 'electron'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/**
 * Local SQLite database in the user's app data folder (Node's built-in SQLite, so there is no
 * native module to rebuild). Holds settings, cached API responses, league snapshots, the
 * recommendation history and notification bookkeeping. Nothing here leaves the computer.
 */
let db: DatabaseSync | null = null

export function dataDir(): string {
  const dir = app.getPath('userData')
  mkdirSync(dir, { recursive: true })
  return dir
}

export function getDb(): DatabaseSync {
  if (db) return db
  db = new DatabaseSync(join(dataDir(), 'red-zone-ready.db'))
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, body TEXT NOT NULL, fetched_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS leagues (
      id TEXT PRIMARY KEY, team_id INTEGER, name TEXT, team_name TEXT, added_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS snapshots (league_id TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at INTEGER NOT NULL,
      league_id TEXT NOT NULL,
      season INTEGER NOT NULL,
      week INTEGER NOT NULL,
      kind TEXT NOT NULL,
      player_id INTEGER,
      alt_player_id INTEGER,
      text TEXT NOT NULL,
      projected_gain REAL,
      followed INTEGER,
      outcome REAL,
      resolved_at INTEGER,
      UNIQUE (league_id, season, week, kind, player_id, alt_player_id)
    );
    CREATE TABLE IF NOT EXISTS lines (
      game_id TEXT NOT NULL, fetched_at INTEGER NOT NULL, home_spread REAL, total REAL,
      PRIMARY KEY (game_id, fetched_at)
    );
    CREATE TABLE IF NOT EXISTS notified (key TEXT PRIMARY KEY, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS seen_players (league_id TEXT NOT NULL, player_id INTEGER NOT NULL, status TEXT, at INTEGER NOT NULL,
      PRIMARY KEY (league_id, player_id));
    CREATE TABLE IF NOT EXISTS ai_cache (key TEXT PRIMARY KEY, text TEXT NOT NULL, at INTEGER NOT NULL);
  `)
  return db
}

export function kvGet<T>(key: string, fallback: T): T {
  const row = getDb().prepare('SELECT value FROM kv WHERE key = ?').get(key) as { value: string } | undefined
  if (!row) return fallback
  try {
    return JSON.parse(row.value) as T
  } catch {
    return fallback
  }
}

export function kvSet(key: string, value: unknown): void {
  getDb().prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value))
}

export function kvDelete(key: string): void {
  getDb().prepare('DELETE FROM kv WHERE key = ?').run(key)
}

/** Clears cached downloads and computed snapshots (Settings → Reset saved data). Keeps sign-in, leagues and history. */
export function resetCache(): void {
  getDb().exec('DELETE FROM cache; DELETE FROM snapshots; DELETE FROM lines; DELETE FROM seen_players; DELETE FROM ai_cache;')
}

/** Returns true the first time a key is seen, so each notification goes out once. */
export function firstTime(key: string): boolean {
  const res = getDb().prepare('INSERT OR IGNORE INTO notified (key, at) VALUES (?, ?)').run(key, Date.now())
  return res.changes > 0
}
