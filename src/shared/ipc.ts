import type { LeagueAnalysis } from '@engine/types'
import type { BacktestSummary, Effect } from '@engine/model'

/** The surface the preload script exposes to the renderer as `window.rzr`. */
export interface AppInfo {
  name: string
  version: string
  platform: string
}

export interface LeagueRecord {
  id: string
  teamId: number | null
  name: string
  teamName: string | null
}

export interface SourceStatus {
  source: 'ESPN' | 'nflverse' | 'Sleeper' | 'Open-Meteo' | 'Vegas' | 'News'
  ok: boolean
  fetchedAt: number | null
  stale: boolean
  message: string | null
}

export type NotificationKind =
  | 'drops'
  | 'competition'
  | 'injuries'
  | 'claimPlan'
  | 'thursday'
  | 'weather'
  | 'sundayCheck'
  | 'inactives'

export const NOTIFICATION_LABELS: Record<NotificationKind, string> = {
  drops: 'New players worth claiming',
  competition: 'Waiver competition alerts',
  injuries: 'Injury changes for my starters',
  claimPlan: 'Claim plan ready (Tuesday 6 PM)',
  thursday: 'Thursday night starter changes',
  weather: 'Weather that changes a start/sit call',
  sundayCheck: 'Sunday morning final check',
  inactives: 'Inactive alerts before kickoff'
}

export interface Settings {
  notifications: Record<NotificationKind, boolean>
  /** Minimum projected gain (points this week or rest of season) for a "new player" alert. */
  waiverThreshold: number
  quietStart: string
  quietEnd: string
  startWithWindows: boolean
  aiEnabled: boolean
  textSize: number
}

export interface NewsItem {
  id: string
  playerId: number
  headline: string
  story: string
  published: number
}

export interface ModelInfo {
  generatedAt: string
  seasons: number[]
  backtest: BacktestSummary | null
  effects: Effect[]
  playProbability: Record<string, { p: number; n: number }>
}

export interface LineMove {
  game: string
  spreadFrom: number | null
  spreadTo: number | null
  totalFrom: number | null
  totalTo: number | null
}

export interface AppState {
  connected: boolean
  accountName: string | null
  leagues: LeagueRecord[]
  season: number | null
  week: number | null
  snapshots: Record<string, LeagueAnalysis>
  status: SourceStatus[]
  refreshing: boolean
  lastRefresh: number | null
  authProblem: boolean
  news: NewsItem[]
  /** Betting line moves since Tuesday (Saturday tab). */
  lineMoves: LineMove[]
  /** Live win probability through the day, per league. */
  winHistory: Record<string, { t: number; p: number }[]>
  update: { state: 'none' | 'downloading' | 'ready'; version: string | null }
  ai: { available: boolean; reason: string | null }
  /** Screenshot mode only: showing a sample league built from real ESPN players. */
  demo: boolean
}

export interface HistoryRow {
  id: number
  createdAt: number
  leagueId: string
  season: number
  week: number
  kind: 'start' | 'claim'
  playerId: number | null
  altPlayerId: number | null
  text: string
  projectedGain: number | null
  followed: boolean | null
  outcome: number | null
}

export interface LiveAccuracy {
  n: number
  ourMae: number | null
  espnMae: number | null
}

export interface DiscoverResult {
  accountName: string | null
  leagues: LeagueRecord[]
  error: string | null
}

export type InspectResult =
  | { league: LeagueRecord; teams: { id: number; name: string; owners: string }[] }
  | { error: string }

export interface RzrApi {
  getAppInfo(): Promise<AppInfo>
  getState(): Promise<AppState>
  onState(handler: (s: AppState) => void): () => void
  refresh(): Promise<void>
  signIn(): Promise<boolean>
  signOut(): Promise<void>
  discoverLeagues(): Promise<DiscoverResult>
  inspectLeague(linkOrId: string): Promise<InspectResult>
  saveLeagues(leagues: LeagueRecord[]): Promise<void>
  removeLeague(id: string): Promise<void>
  getSettings(): Promise<Settings>
  setSettings(patch: Partial<Settings>): Promise<Settings>
  getPlayerNews(playerId: number): Promise<NewsItem[]>
  getHistory(): Promise<{ rows: HistoryRow[]; hitRate: number | null; resolved: number }>
  getAccuracy(): Promise<{ model: ModelInfo; live: LiveAccuracy }>
  resetCache(): Promise<void>
  copyLog(): Promise<void>
  aiSummary(leagueId: string, tab: string): Promise<{ text: string | null; error: string | null }>
  restartToUpdate(): void
  /** Fires when a notification or the tray asks the window to open a tab. */
  onNavigate(handler: (route: string) => void): () => void
  setAlertBadge(level: 'none' | 'info' | 'urgent'): void
}
