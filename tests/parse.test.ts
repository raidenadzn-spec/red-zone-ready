import { describe, expect, it } from 'vitest'
import {
  matchupPeriodMap,
  parseFanLeagues,
  parseLeagueLink,
  parseMatchups,
  parsePlayer,
  parseProTeams,
  parseRosters,
  parseRules,
  parseScoreboard,
  parseSeasons,
  parseTeams,
  parseTransactions
} from '../src/main/espn/parse'
import { scoreLine } from '@engine/scoring'

/* Fixtures follow the shapes of ESPN's fantasy API responses. No real league, team or person. */

const settingsFixture = (faab: boolean) => ({
  settings: {
    name: 'Fixture League',
    size: 10,
    scoringSettings: {
      scoringItems: [
        { statId: 53, points: 1, pointsOverrides: { 6: 1.5 } },
        { statId: 42, points: 0.1 },
        { statId: 99, points: 0, pointsOverrides: { 16: 1 } }
      ]
    },
    rosterSettings: { lineupSlotCounts: { 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 16: 1, 17: 1, 20: 7, 21: 1, 1: 0 } },
    acquisitionSettings: faab
      ? { isUsingAcquisitionBudget: true, acquisitionBudget: 100, minimumBid: 0, waiverProcessDays: ['WEDNESDAY'], waiverProcessHour: 3, waiverHours: 48 }
      : { isUsingAcquisitionBudget: false, waiverOrderReset: false, waiverProcessDays: ['WEDNESDAY', 'SATURDAY'] },
    scheduleSettings: {
      matchupPeriodCount: 14,
      playoffTeamCount: 4,
      playoffMatchupPeriodLength: 1,
      matchupPeriods: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [String(i + 1), [i + 1]]))
    }
  },
  status: { finalScoringPeriod: 17 }
})

describe('ESPN parsers', () => {
  it('reads league rules: FAAB, slots, overrides, playoffs', () => {
    const r = parseRules(settingsFixture(true))
    expect(r.waiver.type).toBe('FAAB')
    expect(r.waiver.budget).toBe(100)
    expect(r.waiver.processDays).toEqual([3])
    expect(r.starters).toEqual({ 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 16: 1, 17: 1 })
    expect(r.benchCount).toBe(7)
    expect(r.irCount).toBe(1)
    expect(r.regularSeasonWeeks).toBe(14)
    expect(r.playoffWeeks).toEqual([15, 16, 17])
    // TE premium: 1.5 per catch in the TE slot, 1 elsewhere; sacks only count for D/ST.
    expect(scoreLine({ 53: 4 }, r.scoringItems, 6).total).toBe(6)
    expect(scoreLine({ 53: 4 }, r.scoringItems, 4).total).toBe(4)
    expect(scoreLine({ 99: 3 }, r.scoringItems, 16).total).toBe(3)
  })

  it('reads waiver order leagues', () => {
    const r = parseRules(settingsFixture(false))
    expect(r.waiver.type).toBe('ORDER')
    expect(r.waiver.orderStyle).toBe('rolling')
    expect(r.waiver.processDays).toEqual([3, 6])
  })

  it('finds a league in any ESPN link, or a bare id', () => {
    expect(parseLeagueLink('https://fantasy.espn.com/football/league?leagueId=123456&seasonId=2026')).toEqual({ leagueId: '123456', teamId: null })
    expect(parseLeagueLink('https://fantasy.espn.com/football/team?leagueId=98765&teamId=4&seasonId=2026')).toEqual({ leagueId: '98765', teamId: 4 })
    expect(parseLeagueLink('  4455667 ')).toEqual({ leagueId: '4455667', teamId: null })
    expect(parseLeagueLink('https://www.espn.com/nfl/')).toBeNull()
  })

  it('reads the current season', () => {
    expect(parseSeasons([{ id: 2025, active: false }, { id: 2026, active: true, currentScoringPeriod: { id: 15 } }])).toEqual({ season: 2026, currentWeek: 15 })
  })

  it('reads pro teams with upper-case abbreviations', () => {
    const t = parseProTeams({ settings: { proTeams: [{ id: 0, abbrev: 'FA' }, { id: 28, abbrev: 'Wsh', location: 'Washington', name: 'Commanders', byeWeek: 12, proGamesByScoringPeriod: { 15: [{ id: 1, date: 1, homeProTeamId: 28, awayProTeamId: 6 }] } }] } })
    expect(t).toHaveLength(1)
    expect(t[0].abbrev).toBe('WSH')
    expect(t[0].games[15][0].homeTeamId).toBe(28)
  })

  it('reads teams and rosters with player stats', () => {
    const json = {
      teams: [
        {
          id: 3,
          name: 'Team Three',
          abbrev: 'T3',
          owners: ['{OWNER}'],
          record: { overall: { wins: 9, losses: 5, ties: 0, pointsFor: 1500.5, pointsAgainst: 1400 } },
          playoffSeed: 2,
          waiverRank: 9,
          roster: {
            entries: [
              {
                lineupSlotId: 4,
                acquisitionType: 'DRAFT',
                injuryStatus: 'QUESTIONABLE',
                playerPoolEntry: {
                  player: {
                    id: 101,
                    fullName: 'Fixture Receiver',
                    defaultPositionId: 3,
                    proTeamId: 12,
                    eligibleSlots: [3, 4, 23, 20, 21],
                    ownership: { percentOwned: 98.2 },
                    stats: [
                      { seasonId: 2026, scoringPeriodId: 15, statSourceId: 1, statSplitTypeId: 1, appliedTotal: 14.2, stats: { 53: 6, 42: 82 } },
                      { seasonId: 2026, scoringPeriodId: 14, statSourceId: 0, statSplitTypeId: 1, appliedTotal: 20.1, stats: { 53: 8, 42: 121 } },
                      { seasonId: 2026, scoringPeriodId: 0, statSourceId: 1, statSplitTypeId: 0, stats: { 53: 24 } },
                      { seasonId: 2025, scoringPeriodId: 15, statSourceId: 0, statSplitTypeId: 1, stats: { 53: 1 } }
                    ]
                  }
                }
              },
              { lineupSlotId: 20, playerPoolEntry: { player: { id: 999, defaultPositionId: 9 } } }
            ]
          }
        }
      ]
    }
    const teams = parseTeams(json)
    expect(teams[0]).toMatchObject({ id: 3, wins: 9, losses: 5, pointsFor: 1500.5, playoffSeed: 2, waiverRank: 9, ownerIds: ['{OWNER}'] })
    const rosters = parseRosters(json, 2026, (id) => (id === 12 ? 'KC' : 'FA'))
    expect(rosters[3]).toHaveLength(1) // IDP player skipped
    const p = rosters[3][0].player
    expect(p).toMatchObject({ name: 'Fixture Receiver', position: 'WR', team: 'KC', injuryStatus: 'QUESTIONABLE', percentOwned: 98.2 })
    expect(p.weeks[15].espnProjectedTotal).toBe(14.2)
    expect(p.weeks[14].actual).toEqual({ 53: 8, 42: 121 })
    expect(p.seasonProjected).toEqual({ 53: 24 })
    expect(p.weeks[15].actual).toBeNull() // last season's stats are ignored
  })

  it('maps matchups to their NFL weeks, including two-week playoff rounds', () => {
    const periods = matchupPeriodMap({ settings: { scheduleSettings: { matchupPeriods: { 14: [14], 15: [15, 16] } } } })
    const m = parseMatchups(
      {
        schedule: [
          {
            id: 70,
            matchupPeriodId: 15,
            home: { teamId: 3, totalPointsLive: 41.5, rosterForCurrentScoringPeriod: { entries: [{ playerId: 101, lineupSlotId: 4, playerPoolEntry: { appliedStatTotal: 12.3 } }] } },
            away: { teamId: 5, totalPoints: 30 },
            winner: 'UNDECIDED',
            playoffTierType: 'WINNERS_BRACKET'
          },
          { id: 71, matchupPeriodId: 14, home: { teamId: 1, totalPoints: 100 } }
        ]
      },
      periods
    )
    expect(m[0].scoringPeriods).toEqual([15, 16])
    expect(m[0].home.points).toBe(41.5)
    expect(m[0].home.lineup[0]).toEqual({ playerId: 101, slotId: 4, points: 12.3 })
    expect(m[1].away).toBeNull() // a bye
  })

  it('reads transactions with bids', () => {
    const t = parseTransactions({ transactions: [{ id: 'a-1', type: 'WAIVER', status: 'EXECUTED', teamId: 2, proposedDate: 10, processDate: 20, bidAmount: 17, items: [{ type: 'ADD', playerId: 5, fromTeamId: 0, toTeamId: 2 }] }] })
    expect(t[0]).toMatchObject({ id: 'a-1', bidAmount: 17, teamId: 2 })
    expect(t[0].items[0].type).toBe('ADD')
  })

  it('finds football leagues in a fan profile, skipping other sports', () => {
    const fan = {
      preferences: [
        { metaData: { entry: { entryId: 4, seasonId: 2026, gameId: 1, abbrev: 'FFL', entryLocation: 'Team', entryNickname: 'Four', groups: [{ groupId: 111, groupName: 'Fixture League' }] } } },
        { metaData: { entry: { entryId: 9, seasonId: 2026, gameId: 2, abbrev: 'FLB', groups: [{ groupId: 222, groupName: 'Baseball' }] } } }
      ]
    }
    expect(parseFanLeagues(fan)).toEqual([{ leagueId: '111', teamId: 4, season: 2026, leagueName: 'Fixture League', teamName: 'Team Four' }])
  })

  it('reads the NFL scoreboard: lines, roof, game clock', () => {
    const sb = parseScoreboard({
      events: [
        {
          id: '401',
          date: '2026-12-20T18:00Z',
          competitions: [
            {
              competitors: [
                { homeAway: 'home', team: { abbreviation: 'BUF' } },
                { homeAway: 'away', team: { abbreviation: 'NYJ' } }
              ],
              venue: { indoor: false, address: { city: 'Orchard Park' } },
              status: { period: 3, clock: 450, type: { state: 'in' } },
              odds: [{ spread: -7.5, overUnder: 44.5, details: 'BUF -7.5' }]
            }
          ]
        }
      ]
    })
    expect(sb[0]).toMatchObject({ home: 'BUF', away: 'NYJ', homeSpread: -7.5, total: 44.5, indoor: false, state: 'in' })
    expect(sb[0].remaining).toBeCloseTo(1 - (2 * 900 + 450) / 3600)
  })

  it('skips unsupported positions', () => {
    expect(parsePlayer({ player: { id: 1, defaultPositionId: 11 } }, 2026, () => 'FA')).toBeNull()
  })
})
