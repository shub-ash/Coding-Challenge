import { formatCountdown, formatDateTime } from './format'
import type { Contest } from './supabase'

export type ContestPhase = 'upcoming' | 'live' | 'ended'

/** Where a contest is in its time window. Mirrors the checks the database does. */
export function getContestPhase(contest: Pick<Contest, 'starts_at' | 'ends_at'>, now = Date.now()): ContestPhase {
  if (now < new Date(contest.starts_at).getTime()) return 'upcoming'
  if (now < new Date(contest.ends_at).getTime()) return 'live'
  return 'ended'
}

/** "Starts in 2d 3h 4m" / "Ends in 1h 02m 03s" / "Ended Nov 27, 2026, 12:00 PM". */
export function describeContestTiming(contest: Pick<Contest, 'starts_at' | 'ends_at'>, now = Date.now()): string {
  switch (getContestPhase(contest, now)) {
    case 'upcoming':
      return `Starts in ${formatCountdown(new Date(contest.starts_at).getTime() - now)}`
    case 'live':
      return `Ends in ${formatCountdown(new Date(contest.ends_at).getTime() - now)}`
    case 'ended':
      return `Ended ${formatDateTime(contest.ends_at)}`
  }
}
