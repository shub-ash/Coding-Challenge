import { Badge } from '@/components/ui/badge'
import type { ContestPhase } from '@/lib/contests'
import { cn } from '@/lib/utils'

const PHASES: Record<ContestPhase, { label: string; className: string }> = {
  draft: { label: 'Draft', className: 'border-dashed border-border bg-transparent text-muted-foreground' },
  upcoming: { label: 'Upcoming', className: 'bg-sky-500/15 text-sky-700 dark:text-sky-400' },
  live: { label: 'Live', className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' },
  ended: { label: 'Ended', className: 'bg-muted text-muted-foreground' },
}

export function ContestPhaseBadge({ phase }: { phase: ContestPhase }) {
  const { label, className } = PHASES[phase]
  return (
    <Badge className={cn(className)}>
      {phase === 'live' && <span className="size-1.5 animate-pulse rounded-full bg-current" />}
      {label}
    </Badge>
  )
}
