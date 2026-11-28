import { Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { statusInfo, TONE_CLASSES } from '@/lib/status'
import { cn } from '@/lib/utils'

/** Submission verdict, coloured by tone; queued/running get a spinner ("Running…"). */
export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const { label, tone } = statusInfo(status)
  const pending = tone === 'pending'

  return (
    <Badge variant="outline" className={cn('border-transparent', TONE_CLASSES[tone].badge, className)}>
      {pending && <Loader2 className="animate-spin" />}
      {pending ? `${label}…` : label}
    </Badge>
  )
}
