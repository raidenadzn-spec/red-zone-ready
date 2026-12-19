import type { Position } from '@shared/espn'
import type { LeagueRules, Matchup, Player, ProTeam, RosterEntry, TeamInfo, Transaction } from '@shared/types'
import type { GameContext } from './conditions'
import type { SimResult } from './montecarlo'
import type { WeekValue } from './value'

export interface WeatherInfo {
  windMph: number | null
  gustMph: number | null
  tempF: number | null
  precipIn: number | null
  summary: string
  fetchedAt: number
}

export interface GameInfo {
  proTeamId: number
  opponentId: number
  opponent: string
  home: boolean
  kickoff: number
  state: 'pre' | 'in' | 'post'
  /** Share of the game still to play, from the game clock. */
  remaining: number
  context: GameContext
  weather: WeatherInfo | null
  spreadFetchedAt: number | null
}

export interface FreeAgent {
  player: Player
  status: 'FREEAGENT' | 'WAIVERS'
  waiverClears: number | null
}

/** Everything the engine needs about one league, already fetched and parsed. */
export interface LeagueData {
  leagueId: string
  season: number
  week: number
  myTeamId: number
  rules: LeagueRules
  teams: TeamInfo[]
  rosters: Record<number, RosterEntry[]>
  freeAgents: FreeAgent[]
  matchups: Matchup[]
  transactions: Transaction[]
  proTeams: ProTeam[]
  games: Record<number, GameInfo>
  /** ESPN player id → Sleeper adds in the last 24 hours. */
  sleeperAdds: Record<number, number>
  /** Last 4 weeks of league-scored points by player id (oldest first). */
  recentPoints: Record<number, (number | null)[]>
  /** Opponent-adjusted defense rank vs each position, by ESPN team abbreviation (1 = gives up the most). */
  defenseRanks: Record<string, Partial<Record<Position, number>>>
  /** Usage trend by ESPN player id, from nflverse: last 3 games vs season. */
  usage: Record<number, { last3: number; season: number; metric: string }>
  fetchedAt: number
}

export interface PlayerCard {
  id: number
  name: string
  position: Position
  team: string
  opponent: string | null
  home: boolean | null
  kickoff: number | null
  injuryStatus: string
  eligibleSlots: number[]
  onTeamId: number | null
  faStatus: 'FREEAGENT' | 'WAIVERS' | null
  waiverClears: number | null
  week: WeekValue
  /** Rest-of-season value (league points), playoff weeks weighted. */
  ros: number
  rosWeeks: number
  reasons: string[]
  weatherBadge: string | null
  last4: (number | null)[]
  defenseRank: number | null
  usage: { last3: number; season: number; metric: string } | null
  percentOwned: number | null
  sleeperAdds: number | null
  /** This week's game once it has kicked off: points so far (league scoring), and whether it's over. */
  live: { state: 'in' | 'post'; points: number | null } | null
}

export interface LineupRow {
  slotId: number
  slot: string
  playerId: number | null
  value: number
}

export interface LineupChange {
  start: number
  sit: number | null
  slot: string
  gain: number
  text: string
}

export interface NeedRow {
  position: Position
  score: number
  why: string[]
}

export interface ClaimTarget {
  playerId: number
  dropId: number | null
  gainWeek: number
  gainRos: number
  /** Order leagues: chance he's still there when your claim processes. */
  availability: number | null
  /** FAAB leagues. */
  bid: { amount: number; winChance: number | null; ladder: { amount: number; winChance: number }[] } | null
  threats: { teamId: number; chance: number }[]
  blocking: string | null
}

export interface CompetitionRow {
  teamId: number
  pick: number | null
  faabLeft: number | null
  needs: NeedRow[]
  likelyTargets: { playerId: number; chance: number }[]
}

export interface TradeIdea {
  teamId: number
  give: number[]
  get: number[]
  myGain: number
  theirGain: number
  acceptChance: number
  why: string[]
}

export interface LeagueAnalysis {
  leagueId: string
  leagueName: string
  season: number
  week: number
  isPlayoffs: boolean
  myTeamId: number
  opponentId: number | null
  teams: Record<number, { id: number; name: string; abbrev: string; record: string; pointsFor: number; seed: number | null; waiverRank: number | null; faabLeft: number | null; logo: string | null }>
  players: Record<number, PlayerCard>
  lineup: {
    recommended: LineupRow[]
    current: LineupRow[]
    changes: LineupChange[]
    projectedRecommended: number
    projectedCurrent: number
  }
  opponentLineup: LineupRow[]
  opponentProjected: number
  edges: { slot: string; mine: number; theirs: number }[]
  win: SimResult | null
  strategy: { mode: 'upside' | 'safe' | 'neutral'; text: string } | null
  waivers: {
    byPosition: Record<Position, number[]>
    plan: ClaimTarget[]
    competition: CompetitionRow[]
    alerts: string[]
    myPick: number | null
    faabLeft: number | null
    rules: LeagueRules['waiver']
    bidHistoryCount: number
  }
  needs: Record<number, NeedRow[]>
  trades: TradeIdea[]
  handcuffs: { starterId: number; backupId: number; note: string }[]
  streamers: { position: 'D/ST' | 'K'; rows: { playerId: number; weeks: { week: number; opponent: string; value: number | null }[] }[] }[]
  byePlanner: { week: number; isPlayoff: boolean; gaps: { position: Position; have: number; need: number }[] }[]
  standings: { teamId: number; record: string; pointsFor: number; seed: number | null }[]
  scouting: { notes: string[] }
  recap: {
    week: number
    myPoints: number | null
    theirPoints: number | null
    optimalPoints: number | null
    benchLeft: number | null
    final: boolean
  } | null
  transactions: { id: string; date: number; teamId: number; type: string; adds: number[]; drops: number[]; bid: number | null; status: string }[]
  injuries: { playerId: number; status: string; side: 'mine' | 'opponent' | 'target' }[]
  fetchedAt: number
  /** Sim inputs kept for live re-simulation on game day. */
  simulation: { mine: number[]; theirs: number[] }
}
