import type { ContestPhase } from '@/lib/contest'
import type { Contest } from '@/lib/supabase'
import { useIsPast } from './use-now'

/** The contest's phase, re-rendering only when it changes (at start and at end). */
export function useContestPhase(contest: Pick<Contest, 'starts_at' | 'ends_at'>): ContestPhase {
  const started = useIsPast(contest.starts_at)
  const ended = useIsPast(contest.ends_at)
  if (ended) return 'ended'
  return started ? 'live' : 'upcoming'
}
