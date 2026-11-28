import { ChevronRightIcon, EyeOffIcon, TriangleAlertIcon } from 'lucide-react'
import { StatusBadge } from '@/components/StatusBadge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { formatDuration, formatMemory } from '@/lib/format'
import { isFinal } from '@/lib/status'
import type { Submission, TestResult } from '@/lib/supabase'

/** Verdict, compiler output, diagnostics and per-test results of one submission. */
export function SubmissionResults({ submission }: { submission: Submission }) {
  const results = submission.results as unknown as TestResult[]
  const final = isFinal(submission.status)
  const notRun = submission.total_count - results.length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <StatusBadge status={submission.status} className="h-6 px-2.5 text-sm" />
        {final && (
          <span>
            <strong>{submission.passed_count}</strong> / {submission.total_count} tests passed
          </span>
        )}
        <span className="text-muted-foreground">Max time {formatDuration(submission.max_time_ms)}</span>
        <span className="text-muted-foreground">Max memory {formatMemory(submission.max_memory_kb)}</span>
      </div>

      {!final && (
        <p className="text-sm text-muted-foreground">
          {submission.status === 'queued'
            ? 'Waiting in the queue for a judge worker…'
            : 'A worker is running the tests…'}
        </p>
      )}

      {submission.compile_output && <OutputBlock title="Compiler output" text={submission.compile_output} />}

      {submission.error && (
        <Alert>
          <TriangleAlertIcon />
          <AlertTitle>Internal diagnostic</AlertTitle>
          <AlertDescription className="font-mono text-xs whitespace-pre-wrap">{submission.error}</AlertDescription>
        </Alert>
      )}

      {results.length > 0 && (
        <div className="divide-y rounded-lg border">
          {results.map(result => (
            <TestResultRow key={result.index} result={result} />
          ))}
        </div>
      )}

      {final && submission.kind === 'submit' && notRun > 0 && results.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Judging stops at the first failing test, so the remaining {notRun} test{notRun === 1 ? ' was' : 's were'} not
          run.
        </p>
      )}
    </div>
  )
}

function TestResultRow({ result }: { result: TestResult }) {
  const summary = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm">
      <span className="flex min-w-28 items-center gap-1.5 font-medium">
        {result.hidden ? (
          <EyeOffIcon className="size-3.5 text-muted-foreground" />
        ) : (
          <ChevronRightIcon className="size-3.5 text-muted-foreground transition-transform group-open:rotate-90" />
        )}
        {result.label}
      </span>
      <StatusBadge status={result.status} />
      <span className="text-muted-foreground tabular-nums">{formatDuration(result.time_ms)}</span>
      <span className="text-muted-foreground tabular-nums">{formatMemory(result.memory_kb)}</span>
      {result.message && <span className="basis-full text-xs text-muted-foreground">{result.message}</span>}
    </div>
  )

  // The judge never stores input/output for hidden tests - not even for admins.
  if (result.hidden) return <div title="Hidden test: input and output are not stored with results">{summary}</div>

  return (
    <details className="group">
      <summary className="cursor-pointer list-none hover:bg-muted/50 [&::-webkit-details-marker]:hidden">{summary}</summary>
      <div className="grid gap-3 border-t bg-muted/20 p-3 md:grid-cols-2">
        <OutputBlock title="Input" text={result.input ?? ''} />
        {result.expected_output !== null && result.expected_output !== undefined && (
          <OutputBlock title="Expected output" text={result.expected_output} />
        )}
        <OutputBlock title="Program output (stdout)" text={result.stdout ?? ''} />
        {result.stderr && <OutputBlock title="stderr" text={result.stderr} />}
      </div>
    </details>
  )
}

export function OutputBlock({ title, text }: { title: string; text: string }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-xs font-medium text-muted-foreground">{title}</div>
      <pre className="max-h-64 overflow-auto rounded-md bg-muted p-2 font-mono text-xs break-all whitespace-pre-wrap">
        {text || <span className="text-muted-foreground italic">(empty)</span>}
      </pre>
    </div>
  )
}
