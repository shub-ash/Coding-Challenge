import { ArrowLeftIcon, SearchXIcon } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useQuery } from '@/hooks/use-query'
import { supabase } from '@/lib/supabase'
import { ProblemForm } from './ProblemForm'
import { TestCasesSection } from './TestCasesSection'
import { ValidatePanel } from './ValidatePanel'

async function fetchEditorData(contestId: string, problemId: string) {
  const isNew = problemId === 'new'
  const [contest, problem, last] = await Promise.all([
    supabase.from('contests').select('id, title').eq('id', contestId).maybeSingle(),
    isNew ? null : supabase.from('problems').select('*').eq('id', problemId).eq('contest_id', contestId).maybeSingle(),
    // New problems go to the end of the list by default.
    supabase.from('problems').select('position').eq('contest_id', contestId).order('position', { ascending: false }).limit(1),
  ])
  if (contest.error) throw contest.error
  if (problem?.error) throw problem.error
  if (last.error) throw last.error
  return {
    contest: contest.data,
    problem: problem?.data ?? null,
    notFound: !contest.data || (!isNew && !problem?.data),
    nextPosition: (last.data[0]?.position ?? 0) + 1,
  }
}

/** /contests/:contestId/problems/:problemId - where problemId is "new" when creating one. */
export default function ProblemEditorPage() {
  const { contestId = '', problemId = 'new' } = useParams()
  const { data, reload } = useQuery(() => fetchEditorData(contestId, problemId), [contestId, problemId])
  const [unsaved, setUnsaved] = useState({ problem: false, tests: false })
  const hasUnsavedChanges = unsaved.problem || unsaved.tests

  const onProblemDirty = useCallback((dirty: boolean) => setUnsaved(u => ({ ...u, problem: dirty })), [])
  const onTestsDirty = useCallback((dirty: boolean) => setUnsaved(u => ({ ...u, tests: dirty })), [])

  // Ask before closing the tab with unsaved work.
  useEffect(() => {
    if (!hasUnsavedChanges) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasUnsavedChanges])

  // While switching from "new" to the created problem, `data` still holds the "new" result.
  if (!data || (problemId !== 'new' && data.problem?.id !== problemId && !data.notFound)) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-96 w-full" />
      </div>
    )
  }

  const contestLink = `/contests/${contestId}?tab=problems`

  if (data.notFound || !data.contest) {
    return (
      <EmptyState
        icon={SearchXIcon}
        title="Problem not found"
        description="It may have been deleted."
        action={
          <Button asChild variant="outline">
            <Link to={data.contest ? contestLink : '/'}>Back</Link>
          </Button>
        }
      />
    )
  }

  const { problem } = data

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow={
          <Link to={contestLink} className="inline-flex items-center gap-1 hover:text-foreground">
            <ArrowLeftIcon className="size-3.5" /> {data.contest.title}
          </Link>
        }
        title={problem ? problem.title : 'New problem'}
        description={
          problem ? (
            <span>
              Jump to <a href="#test-cases" className="underline underline-offset-2">test cases</a> ·{' '}
              <a href="#validate" className="underline underline-offset-2">validate</a>
            </span>
          ) : (
            'Save the problem first - then you can add test cases and validate it.'
          )
        }
      />

      <div className="grid gap-6">
        {/* key: a fresh form (with fresh state) when switching between problems. */}
        <ProblemForm
          key={problem?.id ?? 'new'}
          contestId={contestId}
          problem={problem}
          nextPosition={data.nextPosition}
          onSaved={() => void reload()}
          onDirtyChange={onProblemDirty}
        />
        {problem && (
          <>
            <TestCasesSection key={`tests-${problem.id}`} problemId={problem.id} onDirtyChange={onTestsDirty} />
            <ValidatePanel key={`validate-${problem.id}`} problem={problem} hasUnsavedChanges={hasUnsavedChanges} />
          </>
        )}
      </div>
    </div>
  )
}
