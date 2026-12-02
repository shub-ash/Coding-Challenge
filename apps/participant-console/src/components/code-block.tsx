import type { ReactNode } from 'react'
import { CopyButton } from '@/components/copy-button'
import { cn } from '@/lib/utils'

/** A labelled monospace block (test input, output, compiler messages...) with a copy button. */
export function CodeBlock({
  label,
  text,
  className,
  tone = 'default',
  copyDisabled = false,
}: {
  label: ReactNode
  text: string
  className?: string
  tone?: 'default' | 'error'
  copyDisabled?: boolean
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <CopyButton text={text} disabled={copyDisabled} />
      </div>
      <pre
        className={cn(
          'max-h-60 overflow-auto rounded-lg border bg-muted/50 px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre',
          tone === 'error' && 'border-red-500/30 bg-red-500/5 text-red-700 dark:text-red-300',
        )}
      >
        {text === '' ? <span className="text-muted-foreground italic">(empty)</span> : text}
      </pre>
    </div>
  )
}
