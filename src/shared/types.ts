import type { Position } from './espn'

/** Where a number came from, so every recommendation can show its inputs. */
export type SourceName = 'ESPN' | 'nflverse' | 'Sleeper' | 'Open-Meteo' | 'Vegas' | 'Model'
export interface SourceRef {
  source: SourceName
  label: string
  value: string
  fetchedAt: number | null
}

export interface ScoringItem {
  statId: number
  points: number
  /** Per-slot overrides, e.g. a TE premium: { 6: 1.5 } means 1.5 per unit in the TE slot. */
  pointsOverrides?: Record<number, number>
  isReverseItem?: boolean
}

export interface WaiverRules {
  type: 'FAAB' | 'ORDER'
  /** For order leagues: rolling ("move to last after a claim") or reset by inverse standings each week. */
  orderStyle?: 'rolling' | 'reset' | 'unknown'
  budget?: number
  minBid?: number
  processDays: number[] // 0 = Sunday … 6 = Saturday
  processHour: number | null
  waiverHours: number | null
}

export interface LeagueRules {
  name: string
  size: number
  scoringItems: ScoringItem[]
  /** slotId → count, starting slots only (bench/IR removed). */
  starters: Record<number, number>
  benchCount: number
  irCount: number
  waiver: WaiverRules
  playoffTeamCount: number
  regularSeasonWeeks: number
  playoffWeeks: number[]
  matchupPeriodLength: number
}

export interface TeamInfo {
  id: number
  name: string
  abbrev: string
  ownerIds: string[]
  wins: number
  losses: number
  ties: number
  pointsFor: number
  pointsAgainst: number
  playoffSeed: number | null
  waiverRank: number | null
  faabSpent: number | null
  logo: string | null
}

export interface StatLine {
  [statId: string]: number
}

export interface PlayerWeek {
  week: number
  projected: StatLine | null
  actual: StatLine | null
  espnProjectedTotal: number | null
  espnActualTotal: number | null
}

export interface Player {
  id: number
  name: string
  position: Position
  proTeamId: number
  team: string
  eligibleSlots: number[]
  injuryStatus: string
  percentOwned: number | null
  percentChange: number | null
  weeks: Record<number, PlayerWeek>
  seasonProjected: StatLine | null
  seasonActual: StatLine | null
  /** ESPN lock flags for this scoring period. */
  locked: boolean
}

export interface RosterEntry {
  player: Player
  slotId: number
  acquisitionType: string | null
}

export interface MatchupSide {
  teamId: number
  points: number | null
  projected: number | null
  lineup: { playerId: number; slotId: number; points: number | null }[]
}

export interface Matchup {
  id: number
  /** ESPN matchup period. */
  period: number
  /** The NFL weeks (scoring periods) this matchup covers. */
  scoringPeriods: number[]
  home: MatchupSide
  away: MatchupSide | null
  winner: 'HOME' | 'AWAY' | 'TIE' | 'UNDECIDED'
  playoffTier: string | null
}

export interface Transaction {
  id: string
  type: string
  status: string
  teamId: number
  proposedDate: number
  processDate: number | null
  bidAmount: number | null
  items: { type: 'ADD' | 'DROP' | 'TRADE' | string; playerId: number; fromTeamId: number; toTeamId: number }[]
}

export interface ProGame {
  id: number
  week: number
  date: number
  homeTeamId: number
  awayTeamId: number
}

export interface ProTeam {
  id: number
  abbrev: string
  name: string
  byeWeek: number
  games: Record<number, ProGame[]>
}
