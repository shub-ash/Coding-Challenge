import { Check, Timer } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { useNow } from '@/hooks/use-now'
import { describeContestTiming, type ContestPhase } from '@/lib/contest'
import type { Contest } from '@/lib/supabase'
import { cn } from '@/lib/utils'

const PHASE_BADGE: Record<ContestPhase, { label: string; className: string }> = {
  live: { label: 'Live', className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  upcoming: { label: 'Upcoming', className: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  ended: { label: 'Ended', className: 'bg-muted text-muted-foreground' },
}

export function ContestPhaseBadge({ phase }: { phase: ContestPhase }) {
  const { label, className } = PHASE_BADGE[phase]
  return (
    <Badge variant="outline" className={cn('border-transparent', className)}>
      {phase === 'live' && <span className="size-1.5 animate-pulse rounded-full bg-current" />}
      {label}
    </Badge>
  )
}

export function JoinedBadge() {
  return (
    <Badge variant="secondary">
      <Check />
      Joined
    </Badge>
  )
}

/** "Starts in …" / "Ends in …" / "Ended …", ticking every second. */
export function ContestCountdown({ contest, className }: { contest: Pick<Contest, 'starts_at' | 'ends_at'>; className?: string }) {
  const now = useNow(1000)
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums', className)}>
      <Timer className="size-4 shrink-0" />
      {describeContestTiming(contest, now)}
    </span>
  )
}
