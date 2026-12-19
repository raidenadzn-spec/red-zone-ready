/** ESPN fantasy football IDs. These are ESPN's own codes, not league rules. */

/** Lineup slot IDs used in mSettings.rosterSettings.lineupSlotCounts and player.eligibleSlots. */
export const SLOT: Record<number, string> = {
  0: 'QB', 1: 'TQB', 2: 'RB', 3: 'RB/WR', 4: 'WR', 5: 'WR/TE', 6: 'TE', 7: 'OP', 8: 'DT', 9: 'DE', 10: 'LB',
  11: 'DL', 12: 'CB', 13: 'S', 14: 'DB', 15: 'DP', 16: 'D/ST', 17: 'K', 18: 'P', 19: 'HC', 20: 'Bench', 21: 'IR',
  22: 'Unknown', 23: 'FLEX', 24: 'ER', 25: 'Rookie'
}
export const BENCH_SLOT = 20
export const IR_SLOT = 21
/** Slots that are never "starting" slots. */
export const NON_STARTING = new Set([BENCH_SLOT, IR_SLOT, 22, 24, 25])

/** player.defaultPositionId → position name. */
export const POSITION: Record<number, Position> = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST' }
export type Position = 'QB' | 'RB' | 'WR' | 'TE' | 'K' | 'D/ST'
export const POSITIONS: Position[] = ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST']
/** The primary slot ID for each position (used for free-agent filters). */
export const POSITION_SLOT: Record<Position, number> = { QB: 0, RB: 2, WR: 4, TE: 6, K: 17, 'D/ST': 16 }

/** Stat IDs, for display in value breakdowns. Scoring never depends on these names. */
export const STAT_NAME: Record<number, string> = {
  0: 'Pass attempts', 1: 'Completions', 3: 'Passing yards', 4: 'Passing TDs', 19: 'Passing 2-pt', 20: 'Interceptions',
  23: 'Carries', 24: 'Rushing yards', 25: 'Rushing TDs', 26: 'Rushing 2-pt', 42: 'Receiving yards', 43: 'Receiving TDs',
  44: 'Receiving 2-pt', 53: 'Receptions', 58: 'Targets', 64: 'Sacks taken', 68: 'Fumbles', 72: 'Fumbles lost',
  74: 'FG made 50+', 77: 'FG made 40–49', 80: 'FG made 0–39', 83: 'FG made', 85: 'FG missed', 86: 'Extra points',
  88: 'XP missed', 89: 'Points allowed 0', 90: 'Points allowed 1–6', 91: 'Points allowed 7–13', 92: 'Points allowed 14–17',
  95: 'Interceptions (D)', 96: 'Fumble recoveries', 97: 'Blocked kicks', 98: 'Safeties', 99: 'Sacks',
  101: 'Kick return TDs', 102: 'Punt return TDs', 103: 'INT return TDs', 104: 'Fumble return TDs', 120: 'Points allowed',
  127: 'Yards allowed'
}

/** NFL team abbreviations as nflverse spells them, keyed by ESPN abbreviation where they differ. */
export const ESPN_TO_NFLVERSE: Record<string, string> = { WSH: 'WAS', LAR: 'LA' }
export function nflverseTeam(espnAbbrev: string): string {
  return ESPN_TO_NFLVERSE[espnAbbrev] ?? espnAbbrev
}
