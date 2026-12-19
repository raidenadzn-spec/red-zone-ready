import {
  Activity, ArrowLeftRight, BarChart3, CalendarClock, CloudRain, ClipboardList, Flame, Gauge, HeartPulse,
  ListOrdered, ShieldAlert, Sparkles, Swords, Trophy, UserPlus, Users, Wind, type LucideIcon
} from 'lucide-react'
import type { DayKey } from '@shared/days'

export interface Section {
  icon: LucideIcon
  title: string
  subtitle: string
  tone?: 'sage' | 'slate' | 'pale' | 'lavender'
}

/** What each day tab will show. Used for the tiles and empty states until data is connected. */
export const DAY_SECTIONS: Record<DayKey, Section[]> = {
  mon: [
    { icon: Trophy, title: 'Your matchups', subtitle: 'Final or live score in each league' },
    { icon: BarChart3, title: 'Points left on the bench', subtitle: 'Best lineup vs. the one you played', tone: 'slate' },
    { icon: Sparkles, title: 'Best and worst calls', subtitle: 'How last week’s advice turned out', tone: 'pale' },
    { icon: ListOrdered, title: 'Standings', subtitle: 'And the playoff picture', tone: 'lavender' }
  ],
  tue: [
    { icon: UserPlus, title: 'Top waiver targets', subtitle: 'Top 5 at each position, per league' },
    { icon: ClipboardList, title: 'Claim plan', subtitle: '#1 target, backups and drops', tone: 'slate' },
    { icon: Swords, title: 'Claim competition', subtitle: 'Teams ahead of you and their needs', tone: 'pale' },
    { icon: ShieldAlert, title: 'Handcuffs & streamers', subtitle: 'Backup RBs, D/ST and kickers', tone: 'lavender' }
  ],
  wed: [
    { icon: ClipboardList, title: 'Waiver results', subtitle: 'Who you got, who you missed' },
    { icon: Users, title: 'Opponent moves', subtitle: 'What your next opponent changed', tone: 'slate' },
    { icon: UserPlus, title: 'New free agents', subtitle: 'Dropped since yesterday', tone: 'pale' },
    { icon: ListOrdered, title: 'Updated claim plan', subtitle: 'For Thursday’s daily claims', tone: 'lavender' }
  ],
  thu: [
    { icon: ClipboardList, title: 'Recommended lineup', subtitle: 'Compared with your ESPN lineup' },
    { icon: ArrowLeftRight, title: 'Start / sit', subtitle: 'Verdicts with reasons', tone: 'slate' },
    { icon: Gauge, title: 'Win probability', subtitle: '10,000 simulated games', tone: 'pale' },
    { icon: Flame, title: 'Thursday night', subtitle: 'Starters to check before kickoff', tone: 'lavender' }
  ],
  fri: [
    { icon: HeartPulse, title: 'Practice reports', subtitle: 'Final designations for starters' },
    { icon: ShieldAlert, title: 'Backup plans', subtitle: 'A replacement for every questionable starter', tone: 'slate' },
    { icon: ArrowLeftRight, title: 'Trade ideas', subtitle: 'Fair offers that help both sides', tone: 'pale' },
    { icon: Users, title: 'Opponent scouting', subtitle: 'Their injuries and likely changes', tone: 'lavender' }
  ],
  sat: [
    { icon: Wind, title: 'Game-day weather', subtitle: 'Outdoor games, at kickoff' },
    { icon: Activity, title: 'Line moves', subtitle: 'Spreads and totals since Tuesday', tone: 'slate' },
    { icon: ArrowLeftRight, title: 'Lineup check', subtitle: 'Your lineup vs. the plan', tone: 'pale' },
    { icon: CloudRain, title: 'Weather effects', subtitle: 'Measured from past games', tone: 'lavender' }
  ],
  sun: [
    { icon: CalendarClock, title: 'Morning final check', subtitle: 'The changes to make before kickoff' },
    { icon: ShieldAlert, title: 'Inactive alerts', subtitle: 'Before each kickoff window', tone: 'slate' },
    { icon: Activity, title: 'Live scoring', subtitle: 'Updated every minute', tone: 'pale' },
    { icon: Users, title: 'Still to play', subtitle: 'Players left on each side', tone: 'lavender' }
  ]
}
