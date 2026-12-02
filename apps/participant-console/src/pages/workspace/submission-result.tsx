import type { LucideIcon } from 'lucide-react'
import { ChevronRight, CircleCheck, CircleX, Clock, EyeOff, ListChecks, MemoryStick, ServerCrash, TriangleAlert } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { CodeBlock } from '@/components/code-block'
import { StatusBadge } from '@/components/status-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { formatMemory, formatMs } from '@/lib/format'
import { getTestResults, isFinal, statusInfo, TONE_CLASSES, type StatusTone } from '@/lib/status'
import type { Submission, TestResult } from '@/lib/supabase'
import { cn } from '@/lib/utils'

const TONE_ICON: Record<StatusTone, LucideIcon> = {
  success: CircleCheck,
  error: CircleX,
  warning: TriangleAlert,
  pending: Clock,
}

/** Everything the judge reported for one submission: verdict, stats, compiler output, per-test rows. */
export function SubmissionResult({ submission, copyDisabled }: { submission: Submission; copyDisabled: boolean }) {
  const results = getTestResults(submission)
  const final = isFinal(submission.status)
  const firstFailure = results.find(r => r.status !== 'accepted' && !r.hidden)
  const notRun = submission.total_count - results.length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <StatusBadge status={submission.status} className="h-6 px-2.5 text-sm" />
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{submission.kind}</span>
        {final && submission.total_count > 0 && (
          <Stat icon={ListChecks}>
            {submission.passed_count} / {submission.total_count} tests passed
          </Stat>
        )}
        {submission.max_time_ms !== null && <Stat icon={Clock}>{formatMs(submission.max_time_ms)}</Stat>}
        {submission.max_memory_kb !== null && <Stat icon={MemoryStick}>{formatMemory(submission.max_memory_kb)}</Stat>}
      </div>

      {!final && (
        <p className="text-sm text-muted-foreground">
          {submission.status === 'queued' ? 'Waiting for a free judge…' : 'Running your code against the tests…'}
        </p>
      )}

      {submission.status === 'internal_error' && (
        <Alert>
          <ServerCrash />
          <AlertTitle>The judge ran into a problem</AlertTitle>
          <AlertDescription>
            This is on our side and doesn't count as a wrong attempt. Please try again in a moment.
          </AlertDescription>
        </Alert>
      )}

      {submission.compile_output && (
        <CodeBlock
          label={submission.status === 'compilation_error' ? 'Compiler output' : 'Details'}
          text={submission.compile_output}
          tone="error"
          copyDisabled={copyDisabled}
        />
      )}

      {results.length > 0 && (
        <div className="divide-y overflow-hidden rounded-lg border">
          {results.map(result => (
            <TestResultRow key={result.index} result={result} defaultOpen={result === firstFailure} copyDisabled={copyDisabled} />
          ))}
        </div>
      )}

      {final && submission.kind === 'submit' && notRun > 0 && results.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Judging stops at the first failing test - {notRun} remaining {notRun === 1 ? 'test was' : 'tests were'} not run.
        </p>
      )}
    </div>
  )
}

function Stat({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
      <Icon className="size-4" />
      {children}
    </span>
  )
}

/**
 * One test case. Visible tests (samples, custom input) expand to show input / expected /
 * actual output. Hidden tests only ever reveal their verdict - the judge never sends more.
 */
function TestResultRow({
  result,
  defaultOpen,
  copyDisabled,
}: {
  result: TestResult
  defaultOpen: boolean
  copyDisabled: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const { label, tone } = statusInfo(result.status)
  const Icon = TONE_ICON[tone]
  // Custom input has no expected output, so "accepted" only means it ran without errors.
  const verdict = result.expected_output === null && result.status === 'accepted' ? 'Ran' : label

  const summary = (
    <>
      <Icon className={cn('size-4 shrink-0', TONE_CLASSES[tone].text)} />
      <span className="font-medium">{result.label}</span>
      {result.hidden && (
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <EyeOff className="size-3" />
          Hidden test
        </span>
      )}
      <span className={cn('ml-auto text-xs font-medium', TONE_CLASSES[tone].text)}>{verdict}</span>
      <span className="w-16 text-right text-xs text-muted-foreground tabular-nums">
        {result.time_ms !== null ? formatMs(result.time_ms) : '—'}
      </span>
    </>
  )

  if (result.hidden) {
    return (
      <div className="flex flex-col gap-1 px-3 py-2 text-sm">
        <div className="flex items-center gap-2">
          {summary}
          <span className="size-4" />
        </div>
        {result.message && <p className="pl-6 text-xs text-muted-foreground">{result.message}</p>}
      </div>
    )
  }

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/50"
      >
        {summary}
        <ChevronRight className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-90')} />
      </button>
      {open && <TestDetails result={result} copyDisabled={copyDisabled} />}
    </div>
  )
}

function TestDetails({ result, copyDisabled }: { result: TestResult; copyDisabled: boolean }) {
  return (
    <div className="@container flex flex-col gap-3 border-t bg-muted/20 p-3">
      {result.message && <p className="text-xs text-muted-foreground">{result.message}</p>}
      <CodeBlock label="Input" text={result.input ?? ''} copyDisabled={copyDisabled} />
      <div className="grid gap-3 @lg:grid-cols-2">
        {typeof result.expected_output === 'string' && (
          <CodeBlock label="Expected output" text={result.expected_output} copyDisabled={copyDisabled} />
        )}
        <CodeBlock label="Your output" text={result.stdout ?? ''} copyDisabled={copyDisabled} />
      </div>
      {result.stderr && <CodeBlock label="Stderr" text={result.stderr} tone="error" copyDisabled={copyDisabled} />}
    </div>
  )
}
