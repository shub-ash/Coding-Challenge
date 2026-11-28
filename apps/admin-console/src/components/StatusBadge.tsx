import { Loader2Icon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { isSubmissionStatus, STATUS_INFO } from '@/lib/status'
import { cn } from '@/lib/utils'

const TONE_CLASSES = {
  pending: 'bg-muted text-muted-foreground',
  success: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  error: 'bg-red-500/15 text-red-700 dark:text-red-400',
  warning: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
} as const

/** Colour-coded verdict of a submission (or of a single test). */
export function StatusBadge({ status, className }: { status: string; className?: string }) {
  if (!isSubmissionStatus(status)) return <Badge variant="outline">{status}</Badge>
  const { label, tone } = STATUS_INFO[status]
  return (
    <Badge className={cn(TONE_CLASSES[tone], className)}>
      {tone === 'pending' && <Loader2Icon className="animate-spin" />}
      {label}
    </Badge>
  )
}
