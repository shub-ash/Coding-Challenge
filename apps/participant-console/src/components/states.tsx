import type { LucideIcon } from 'lucide-react'
import { CircleAlert, Loader2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/supabase'
import { cn } from '@/lib/utils'

/** Centered spinner filling its container (pass "h-svh" for the whole screen). */
export function Spinner({ className }: { className?: string }) {
  return (
    <div className={cn('flex h-full items-center justify-center', className)}>
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
    </div>
  )
}

/** A failed query, with an optional retry. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle>Something went wrong</AlertTitle>
      <AlertDescription>{errorMessage(error)}</AlertDescription>
      {onRetry && (
        <AlertAction>
          <Button size="sm" variant="outline" onClick={onRetry}>
            Retry
          </Button>
        </AlertAction>
      )}
    </Alert>
  )
}

/** "Nothing here (yet)" placeholder: icon, title, optional explanation and actions. */
export function EmptyState({
  icon: Icon,
  title,
  children,
  className,
}: {
  icon: LucideIcon
  title: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center', className)}>
      <div className="flex size-10 items-center justify-center rounded-full bg-muted">
        <Icon className="size-5 text-muted-foreground" />
      </div>
      <p className="font-medium">{title}</p>
      {children && <div className="flex max-w-md flex-col items-center gap-3 text-sm text-muted-foreground">{children}</div>}
    </div>
  )
}
