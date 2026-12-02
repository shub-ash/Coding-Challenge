import { ArrowLeft, ChevronRight, FileInput, History } from 'lucide-react'
import { CodeBlock } from '@/components/code-block'
import { EmptyState, ErrorState } from '@/components/states'
import { StatusBadge } from '@/components/status-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useSubmission } from '@/hooks/use-submission'
import type { SubmissionSummary } from '@/lib/api'
import { formatDateTime, formatTimeAgo } from '@/lib/format'
import { LANGUAGE_INFO, type Language } from '@/lib/languages'
import { isFinal } from '@/lib/status'
import type { Submission } from '@/lib/supabase'
import { SubmissionResult } from './submission-result'

const languageLabel = (language: string) => LANGUAGE_INFO[language as Language]?.label ?? language

/** The user's submissions for this problem; click one to see its results and code. */
export function SubmissionsPanel({
  submissions,
  error,
  onRetry,
  selectedId,
  onSelect,
  onLoadCode,
  copyDisabled,
}: {
  submissions: SubmissionSummary[] | undefined
  error: unknown
  onRetry: () => void
  selectedId: string | null
  onSelect: (id: string | null) => void
  onLoadCode: (submission: Submission) => void
  copyDisabled: boolean
}) {
  if (selectedId) {
    return <SubmissionDetail id={selectedId} onBack={() => onSelect(null)} onLoadCode={onLoadCode} copyDisabled={copyDisabled} />
  }

  if (!submissions) {
    return (
      <div className="flex flex-col gap-2 p-4">
        {error ? <ErrorState error={error} onRetry={onRetry} /> : [0, 1, 2].map(i => <Skeleton key={i} className="h-10 w-full" />)}
      </div>
    )
  }

  if (submissions.length === 0) {
    return (
      <div className="p-4">
        <EmptyState icon={History} title="No submissions yet">
          Use Run to try your code on the samples, then Submit when you're confident.
        </EmptyState>
      </div>
    )
  }

  return (
    <ul className="divide-y">
      {submissions.map(submission => (
        <li key={submission.id}>
          <button
            type="button"
            onClick={() => onSelect(submission.id)}
            className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors hover:bg-muted/50"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-center gap-2">
                <StatusBadge status={submission.status} />
                {isFinal(submission.status) && submission.total_count > 0 && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {submission.passed_count}/{submission.total_count} passed
                  </span>
                )}
              </div>
              <span className="text-xs text-muted-foreground">
                {languageLabel(submission.language)} · {formatTimeAgo(submission.created_at)}
              </span>
            </div>
            <Badge variant={submission.kind === 'submit' ? 'secondary' : 'outline'} className="capitalize">
              {submission.kind}
            </Badge>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </li>
      ))}
    </ul>
  )
}

function SubmissionDetail({
  id,
  onBack,
  onLoadCode,
  copyDisabled,
}: {
  id: string
  onBack: () => void
  onLoadCode: (submission: Submission) => void
  copyDisabled: boolean
}) {
  // Same live watcher as the results pane, so a still-running submission updates here too.
  const submission = useSubmission(id)

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
          <ArrowLeft />
          All submissions
        </Button>
        {submission && (
          <Button variant="outline" size="sm" onClick={() => onLoadCode(submission)}>
            <FileInput />
            Load code into editor
          </Button>
        )}
      </div>

      {submission ? (
        <>
          <p className="text-xs text-muted-foreground">
            {languageLabel(submission.language)} · submitted {formatDateTime(submission.created_at)}
          </p>
          <SubmissionResult submission={submission} copyDisabled={copyDisabled} />
          <CodeBlock label="Source code" text={submission.source_code} copyDisabled={copyDisabled} />
        </>
      ) : (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}
    </div>
  )
}
