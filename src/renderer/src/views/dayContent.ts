import {
  Activity, ArrowLeftRight, BarChart3, CalendarClock, CloudRain, ClipboardList, Flame, Gauge, HeartPulse,
  ListOrdered, ShieldAlert, Sparkles, Swords, Trophy, UserPlus, Users, Wind, type LucideIcon
} from 'lucide-react'
import type { DayKey } from '@shared/days'

export interface Section {
  icon: LucideIcon
  title: string
  subtitle: string
}

/** What each day tab will show. Used for the tiles and empty states until data is connected. */
export const DAY_SECTIONS: Record<DayKey, Section[]> = {
  mon: [
    { icon: Trophy, title: 'Your matchups', subtitle: 'Final or live score in each league' },
    { icon: BarChart3, title: 'Points left on the bench', subtitle: 'Best lineup vs. the one you played' },
    { icon: Sparkles, title: 'Best and worst calls', subtitle: 'How last week’s advice turned out' },
    { icon: ListOrdered, title: 'Standings', subtitle: 'And the playoff picture' }
  ],
  tue: [
    { icon: UserPlus, title: 'Top waiver targets', subtitle: 'Top 5 at each position, per league' },
    { icon: ClipboardList, title: 'Claim plan', subtitle: '#1 target, backups and drops' },
    { icon: Swords, title: 'Claim competition', subtitle: 'Teams ahead of you and their needs' },
    { icon: ShieldAlert, title: 'Handcuffs & streamers', subtitle: 'Backup RBs, D/ST and kickers' }
  ],
  wed: [
    { icon: ClipboardList, title: 'Waiver results', subtitle: 'Who you got, who you missed' },
    { icon: Users, title: 'Opponent moves', subtitle: 'What your next opponent changed' },
    { icon: UserPlus, title: 'New free agents', subtitle: 'Dropped since yesterday' },
    { icon: ListOrdered, title: 'Updated claim plan', subtitle: 'For Thursday’s daily claims' }
  ],
  thu: [
    { icon: ClipboardList, title: 'Recommended lineup', subtitle: 'Compared with your ESPN lineup' },
    { icon: ArrowLeftRight, title: 'Start / sit', subtitle: 'Verdicts with reasons' },
    { icon: Gauge, title: 'Win probability', subtitle: '10,000 simulated games' },
    { icon: Flame, title: 'Thursday night', subtitle: 'Starters to check before kickoff' }
  ],
  fri: [
    { icon: HeartPulse, title: 'Practice reports', subtitle: 'Final designations for starters' },
    { icon: ShieldAlert, title: 'Backup plans', subtitle: 'A replacement for every questionable starter' },
    { icon: ArrowLeftRight, title: 'Trade ideas', subtitle: 'Fair offers that help both sides' },
    { icon: Users, title: 'Opponent scouting', subtitle: 'Their injuries and likely changes' }
  ],
  sat: [
    { icon: Wind, title: 'Game-day weather', subtitle: 'Outdoor games, at kickoff' },
    { icon: Activity, title: 'Line moves', subtitle: 'Spreads and totals since Tuesday' },
    { icon: ArrowLeftRight, title: 'Lineup check', subtitle: 'Your lineup vs. the plan' },
    { icon: CloudRain, title: 'Weather effects', subtitle: 'Measured from past games' }
  ],
  sun: [
    { icon: CalendarClock, title: 'Morning final check', subtitle: 'The changes to make before kickoff' },
    { icon: ShieldAlert, title: 'Inactive alerts', subtitle: 'Before each kickoff window' },
    { icon: Activity, title: 'Live scoring', subtitle: 'Updated every minute' },
    { icon: Users, title: 'Still to play', subtitle: 'Players left on each side' }
  ]
}
