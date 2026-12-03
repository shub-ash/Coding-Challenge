import { CalendarClock, ChevronRight, CircleCheck, Info, Lock, RefreshCw, SearchX, Trophy } from 'lucide-react'
import { useCallback, useEffect, useRef } from 'react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { ContestCountdown, ContestPhaseBadge, JoinedBadge } from '@/components/contest-badges'
import { JoinButton } from '@/components/join-button'
import { BackLink, Page } from '@/components/page'
import { EmptyState, ErrorState } from '@/components/states'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useAsync } from '@/hooks/use-async'
import { useContestPhase } from '@/hooks/use-contest-phase'
import { getContest, hasJoined, listProblems, listSolvedProblemIds, type ProblemSummary } from '@/lib/api'
import type { ContestPhase } from '@/lib/contest'
import { formatDateRange } from '@/lib/format'
import type { Contest } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { useUserId } from '@/stores/auth'

export default function ContestPage() {
  const { contestId = '' } = useParams()
  // key: a different contest gets a fresh component (no stale data from the previous one).
  return <ContestLoader key={contestId} contestId={contestId} />
}

function ContestLoader({ contestId }: { contestId: string }) {
  const userId = useUserId()
  const { data, error, reload } = useAsync(
    useCallback(async () => {
      const [contest, joined, problems, solvedIds] = await Promise.all([
        getContest(contestId),
        hasJoined(contestId, userId),
        listProblems(contestId), // [] until the contest has started and we've joined (RLS)
        listSolvedProblemIds(contestId, userId),
      ])
      return { contest, joined, problems, solvedIds }
    }, [contestId, userId]),
  )

  if (!data) {
    return <Page>{error ? <ErrorState error={error} onRetry={reload} /> : <ContestSkeleton />}</Page>
  }

  if (!data.contest) {
    return (
      <Page>
        <BackLink to="/">All contests</BackLink>
        <EmptyState icon={SearchX} title="Contest not found">
          It may have been removed, or it isn't published yet.
        </EmptyState>
      </Page>
    )
  }

  return <ContestView {...data} contest={data.contest} onChange={reload} />
}

function ContestView({
  contest,
  joined,
  problems,
  solvedIds,
  onChange,
}: {
  contest: Contest
  joined: boolean
  problems: ProblemSummary[]
  solvedIds: Set<string>
  onChange: () => void
}) {
  const phase = useContestPhase(contest)

  // Problems unlock when the contest starts: fetch them again the moment it does.
  const previousPhase = useRef(phase)
  useEffect(() => {
    if (previousPhase.current === 'upcoming' && phase === 'live') onChange()
    previousPhase.current = phase
  }, [phase, onChange])

  return (
    <Page>
      <BackLink to="/">All contests</BackLink>

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{contest.title}</h1>
            <ContestPhaseBadge phase={phase} />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="size-4" />
              {formatDateRange(contest.starts_at, contest.ends_at)}
            </span>
            <ContestCountdown contest={contest} />
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {joined ? <JoinedBadge /> : phase !== 'ended' && <JoinButton contestId={contest.id} onJoined={onChange} />}
          <Button asChild variant="outline">
            <Link to={`/contests/${contest.id}/leaderboard`}>
              <Trophy />
              Leaderboard
            </Link>
          </Button>
        </div>
      </header>

      {contest.description && <p className="leading-relaxed whitespace-pre-line text-muted-foreground">{contest.description}</p>}

      <ProblemsSection contest={contest} phase={phase} joined={joined} problems={problems} solvedIds={solvedIds} onChange={onChange} />
    </Page>
  )
}

function ProblemsSection({
  contest,
  phase,
  joined,
  problems,
  solvedIds,
  onChange,
}: {
  contest: Contest
  phase: ContestPhase
  joined: boolean
  problems: ProblemSummary[]
  solvedIds: Set<string>
  onChange: () => void
}) {
  if (!joined && phase === 'ended') {
    return (
      <EmptyState icon={Lock} title="This contest has ended">
        Only participants can see its problems. The leaderboard shows the final results.
      </EmptyState>
    )
  }

  if (!joined) {
    return (
      <EmptyState icon={Lock} title="Join to see the problems">
        {phase === 'upcoming' ? (
          <>
            <span>Problems unlock when the contest starts. Join now so you're ready.</span>
            <ContestCountdown contest={contest} className="font-medium text-foreground" />
          </>
        ) : (
          <span>The contest is live - join and start solving right away.</span>
        )}
        <JoinButton contestId={contest.id} onJoined={onChange} />
      </EmptyState>
    )
  }

  if (phase === 'upcoming') {
    return (
      <EmptyState icon={CalendarClock} title="You're registered">
        <span>Problems unlock when the contest starts. This page updates on its own - no need to refresh.</span>
        <ContestCountdown contest={contest} className="font-medium text-foreground" />
      </EmptyState>
    )
  }

  if (problems.length === 0) {
    return (
      <EmptyState icon={Lock} title="No problems available yet">
        <span>They may still be unlocking. Try again in a moment.</span>
        <Button variant="outline" onClick={onChange}>
          <RefreshCw />
          Refresh
        </Button>
      </EmptyState>
    )
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">Problems</h2>
        <span className="text-sm text-muted-foreground">
          {problems.filter(p => solvedIds.has(p.id)).length} / {problems.length} solved
        </span>
      </div>

      {phase === 'ended' && (
        <Alert>
          <Info />
          <AlertDescription>
            The contest has ended, so submissions are closed - but you can still use Run to practise.
          </AlertDescription>
        </Alert>
      )}

      <Card className="gap-0 py-0">
        <ul className="divide-y">
          {problems.map((problem, index) => {
            const solved = solvedIds.has(problem.id)
            return (
              <li key={problem.id}>
                <Link
                  to={`/contests/${contest.id}/problems/${problem.id}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
                  onClick={event => {
                    if (
                      event.defaultPrevented ||
                      event.button !== 0 ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey ||
                      document.fullscreenElement
                    ) {
                      return
                    }

                    if (!document.fullscreenEnabled || typeof document.documentElement.requestFullscreen !== 'function') {
                      toast.error('Full screen is unavailable. Use the full-screen button in the workspace.')
                      return
                    }

                    void document.documentElement.requestFullscreen().catch(() => {
                      toast.error('Could not enter full screen automatically. Use the full-screen button in the workspace.')
                    })
                  }}
                >
                  <span
                    className={cn(
                      'flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-sm font-semibold',
                      solved && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                    )}
                  >
                    {String.fromCharCode(65 + index)}
                  </span>
                  <span className="flex-1 font-medium">{problem.title}</span>
                  {solved && (
                    <span className="inline-flex items-center gap-1 text-sm text-emerald-600 dark:text-emerald-400">
                      <CircleCheck className="size-4" />
                      Solved
                    </span>
                  )}
                  <ChevronRight className="size-4 text-muted-foreground" />
                </Link>
              </li>
            )
          })}
        </ul>
      </Card>
    </section>
  )
}

function ContestSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-4 w-28" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-32 w-full rounded-xl" />
    </div>
  )
}
