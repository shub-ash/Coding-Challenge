import type { ReactNode } from 'react'
import { CodeEditor } from '@/components/CodeEditor'
import { OutputBlock, SubmissionResults } from '@/components/SubmissionResults'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useSubmission } from '@/hooks/use-submission'
import { formatDateTime, formatDuration, msBetween } from '@/lib/format'
import { languageLabel } from '@/lib/languages'
import type { SubmissionRow } from './SubmissionsPage'

interface SubmissionDetailSheetProps {
  /** The row clicked in the table (names come from there). Kept while closing so the slide-out animation isn't blank. */
  row: SubmissionRow | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function SubmissionDetailSheet({ row, open, onOpenChange }: SubmissionDetailSheetProps) {
  // The table only loads light columns; the full row (code, results) is fetched here and
  // stays live while the submission is still being judged.
  const submission = useSubmission(row?.id ?? null)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto data-[side=right]:sm:max-w-3xl">
        {row && (
          <>
            <SheetHeader className="border-b">
              <SheetTitle>
                {row.profiles?.display_name ?? 'Unknown'} · {row.problems?.title ?? 'Deleted problem'}
              </SheetTitle>
              <SheetDescription>
                {row.contests?.title} · <span className="font-mono text-xs">{row.id}</span>
              </SheetDescription>
            </SheetHeader>

            <div className="grid gap-6 p-4">
              {!submission ? (
                <div className="space-y-3">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-72 w-full" />
                </div>
              ) : (
                <>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
                    <Meta label="Language">{languageLabel(submission.language)}</Meta>
                    <Meta label="Kind">{submission.kind === 'submit' ? 'Submit (all tests)' : 'Run (samples)'}</Meta>
                    <Meta label="Attempts">{submission.attempts}</Meta>
                    <Meta label="Queue wait">{formatDuration(msBetween(submission.created_at, submission.started_at))}</Meta>
                    <Meta label="Created">{formatDateTime(submission.created_at)}</Meta>
                    <Meta label="Started">{formatDateTime(submission.started_at)}</Meta>
                    <Meta label="Finished">{formatDateTime(submission.finished_at)}</Meta>
                    <Meta label="Judge time">{formatDuration(msBetween(submission.started_at, submission.finished_at))}</Meta>
                  </dl>

                  <section className="grid gap-2">
                    <h3 className="text-sm font-medium">Result</h3>
                    <SubmissionResults submission={submission} />
                  </section>

                  <section className="grid gap-2">
                    <h3 className="text-sm font-medium">Source code</h3>
                    <CodeEditor
                      path={`submission/${submission.id}`}
                      language={submission.language}
                      value={submission.source_code}
                      readOnly
                      height={360}
                    />
                  </section>

                  {submission.custom_input !== null && <OutputBlock title="Custom input" text={submission.custom_input} />}
                </>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate">{children}</dd>
    </div>
  )
}
