import { ChevronLeft, Expand, FileText, History, Lock, Minimize, PartyPopper, ShieldAlert, Trophy } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useDefaultLayout } from 'react-resizable-panels'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { ContestCountdown } from '@/components/contest-badges'
import { BackLink, Page } from '@/components/page'
import { EmptyState, ErrorState } from '@/components/states'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAsync } from '@/hooks/use-async'
import { useIsPast } from '@/hooks/use-now'
import { useRunShortcuts } from '@/hooks/use-run-shortcuts'
import { useSubmission } from '@/hooks/use-submission'
import { useTestEnvironment } from '@/hooks/use-test-environment'
import {
  getContest,
  getProblem,
  getProblemAccessState,
  listMySubmissions,
  listSampleTests,
  submitCode,
  type SubmissionKind,
} from '@/lib/api'
import { LANGUAGE_INFO, type Language } from '@/lib/languages'
import { allowedLanguages, starterCode } from '@/lib/problem'
import { isFinal } from '@/lib/status'
import { errorMessage, supabase, type Contest, type Problem, type Submission, type TestCase } from '@/lib/supabase'
import { useUserId } from '@/stores/auth'
import { draftKey, useDrafts } from '@/stores/drafts'
import { EditorPanel } from './editor-panel'
import { ProblemDescription } from './problem-description'
import { ResultsPanel } from './results-panel'
import { SubmissionsPanel } from './submissions-panel'

/** Route: /contests/:contestId/problems/:problemId (lazy-loaded - it pulls in Monaco & markdown). */
export default function ProblemWorkspacePage() {
  const { contestId = '', problemId = '' } = useParams()
  // key: switching problems starts from a clean slate (no stale results or selections).
  return <WorkspaceLoader key={`${contestId}/${problemId}`} contestId={contestId} problemId={problemId} />
}

function WorkspaceLoader({ contestId, problemId }: { contestId: string; problemId: string }) {
  const userId = useUserId()
  const { data, error, reload } = useAsync(
    useCallback(async () => {
      const [contest, accessState, problem, samples] = await Promise.all([
        getContest(contestId),
        getProblemAccessState(problemId, userId),
        getProblem(problemId), // null unless the contest has started and we've joined (RLS)
        listSampleTests(problemId),
      ])
      return { contest, accessState, problem, samples }
    }, [contestId, problemId, userId]),
  )

  // Keep a participant's locked screen current after an administrator clears the events.
  useEffect(() => {
    const channel = supabase
      .channel(`problem-access-reset-${problemId}-${userId}`)
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'problem_access_violations' },
        () => reload(),
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [problemId, reload, userId])

  if (!data) {
    return error ? (
      <Page>
        <ErrorState error={error} onRetry={reload} />
      </Page>
    ) : (
      <WorkspaceSkeleton />
    )
  }

  const { contest, accessState, problem, samples } = data
  if (!contest) {
    return (
      <Page>
        <BackLink to={`/contests/${contestId}`}>Back to the contest</BackLink>
        <EmptyState icon={Lock} title="This problem isn't available" />
      </Page>
    )
  }

  if (accessState.isLocked) {
    return (
      <WorkspaceLocked
        contestId={contestId}
        violationCount={accessState.violationCount}
        onCheckAccess={reload}
      />
    )
  }

  if (!problem || problem.contest_id !== contest.id) {
    return (
      <Page>
        <BackLink to={`/contests/${contestId}`}>Back to the contest</BackLink>
        <EmptyState icon={Lock} title="This problem isn't available">
          <span>Problems unlock once the contest has started and you have joined it.</span>
          <Button asChild variant="outline">
            <Link to={`/contests/${contestId}`}>Go to the contest</Link>
          </Button>
        </EmptyState>
      </Page>
    )
  }

  return (
    <Workspace
      key={`${problem.id}:${accessState.violationCount}`}
      contest={contest}
      problem={problem}
      samples={samples}
      initialViolationCount={accessState.violationCount}
      onCheckAccess={reload}
    />
  )
}

function Workspace({
  contest,
  problem,
  samples,
  initialViolationCount,
  onCheckAccess,
}: {
  contest: Contest
  problem: Problem
  samples: TestCase[]
  initialViolationCount: number
  onCheckAccess: () => void
}) {
  const userId = useUserId()
  const contestEnded = useIsPast(contest.ends_at)
  const workspaceRef = useRef<HTMLDivElement>(null)
  const testEnvironment = useTestEnvironment(workspaceRef, problem.id, userId, initialViolationCount, false)

  // ---- Editor: language + code, persisted per (problem, language) -------------------
  const languages = allowedLanguages(problem)
  const savedLanguage = useDrafts(s => s.languageByProblem[problem.id] ?? s.lastLanguage)
  const language = savedLanguage && languages.includes(savedLanguage) ? savedLanguage : languages[0]
  const draft = useDrafts(s => s.code[draftKey(problem.id, language)])
  const starter = starterCode(problem, language)
  const code = draft ?? starter
  const setLanguage = useDrafts(s => s.setLanguage)
  const setCode = useDrafts(s => s.setCode)
  const clearCode = useDrafts(s => s.clearCode)

  // ---- Submissions --------------------------------------------------------------------
  const submissions = useAsync(useCallback(() => listMySubmissions(problem.id, userId), [problem.id, userId]))
  const reloadSubmissions = submissions.reload
  const latest = submissions.data?.[0]
  const solved = submissions.data?.some(s => s.kind === 'submit' && s.status === 'accepted') ?? false

  // The results pane shows the submission just made, or else the latest one - so after a
  // refresh mid-judging the verdict still shows up.
  const [activeId, setActiveId] = useState<string | null>(null)
  const shownId = activeId ?? latest?.id ?? null
  const shown = useSubmission(shownId)
  const shownStatus = shown?.status ?? (activeId ? 'queued' : latest?.status)
  const [sending, setSending] = useState(false)
  const pending = sending || (shownStatus !== undefined && !isFinal(shownStatus))

  const [customInputEnabled, setCustomInputEnabled] = useState(false)
  const [customInput, setCustomInput] = useState(samples[0]?.input ?? '')

  // Left pane
  const [tab, setTab] = useState('description')
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string | null>(null)

  // React exactly once when the verdict we're waiting for arrives.
  const awaitingVerdictFor = useRef<string | null>(null)
  useEffect(() => {
    if (!shown) return
    if (!isFinal(shown.status)) {
      awaitingVerdictFor.current = shown.id
      return
    }
    if (awaitingVerdictFor.current !== shown.id) return // an old verdict, nothing new
    awaitingVerdictFor.current = null
    reloadSubmissions()
    if (shown.kind === 'submit' && shown.status === 'accepted') {
      toast.success('Accepted - problem solved!', {
        description: 'Nice work. Check the leaderboard to see where you stand.',
        icon: <PartyPopper className="size-4" />,
      })
    }
  }, [shown, reloadSubmissions])

  async function send(kind: SubmissionKind) {
    if (testEnvironment.isLocked) return
    if (testEnvironment.reportPending || testEnvironment.reportError) {
      toast.error('Wait until the test integrity check is saved before submitting.')
      return
    }
    if (pending) return
    if (kind === 'submit' && contestEnded) {
      toast.error('The contest has ended - use Run to practise.')
      return
    }
    setSending(true)
    try {
      const id = await submitCode({
        problemId: problem.id,
        language,
        sourceCode: code,
        kind,
        customInput: customInputEnabled ? customInput : undefined,
      })
      awaitingVerdictFor.current = id
      setActiveId(id)
      reloadSubmissions()
    } catch (error) {
      // Rate limits, "contest has ended", "join the contest first"... all readable.
      toast.error(errorMessage(error))
    } finally {
      setSending(false)
    }
  }

  useRunShortcuts(
    () => void send('run'),
    () => void send('submit'),
  )

  function loadSubmissionCode(submission: Submission) {
    const target = submission.language as Language
    if (!languages.includes(target)) {
      toast.error(`${submission.language} is no longer allowed for this problem`)
      return
    }
    setLanguage(problem.id, target)
    setCode(problem.id, target, submission.source_code)
    toast.success(`Loaded your ${LANGUAGE_INFO[target].label} code into the editor`)
  }

  // Remember the split sizes between visits.
  const columns = useDefaultLayout({ id: 'workspace-columns', storage: localStorage })
  const rows = useDefaultLayout({ id: 'workspace-rows', storage: localStorage })

  if (testEnvironment.isLocked) {
    return (
      <WorkspaceLocked
        contestId={contest.id}
        violationCount={testEnvironment.incidentCount}
        onCheckAccess={onCheckAccess}
      />
    )
  }

  return (
    <div ref={workspaceRef} className="flex h-full flex-col bg-background">
      <WorkspaceHeader contest={contest} problem={problem} />

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-xs">
        <span className="text-muted-foreground">
          Test mode blocks copy/paste and reports focus changes. A fifth report locks this problem; browser or OS switching cannot be blocked.
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void testEnvironment.toggleFullscreen().catch(error => toast.error(errorMessage(error)))}
        >
          {testEnvironment.isFullscreen ? <Minimize /> : <Expand />}
          {testEnvironment.isFullscreen ? 'Exit full screen' : 'Enter full screen'}
        </Button>
      </div>

      {(testEnvironment.reportPending || testEnvironment.incidentCount > 0) && (
        <Alert
          variant={testEnvironment.reportPending ? 'destructive' : 'default'}
          className={`mx-3 mt-2 w-auto shrink-0 ${
            testEnvironment.reportPending ? '' : 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200'
          }`}
        >
          <ShieldAlert />
          <AlertTitle>
            {testEnvironment.lastIncidentType === 'fullscreen-exit'
              ? 'Full screen exited'
              : testEnvironment.lastIncidentType === 'tab-switch'
                ? 'Tab switch detected'
                : 'Focus change recorded'}
          </AlertTitle>
          <AlertDescription>
            Focus/full-screen events detected: {testEnvironment.incidentCount + testEnvironment.pendingIncidentCount}/5.
            {' '}
            {testEnvironment.reportPending
              ? 'Saving this event now. Submissions are paused until it is saved.'
              : 'The fifth event locks this problem.'}
          </AlertDescription>
        </Alert>
      )}

      {/* {testEnvironment.funnyGif && (
        <div
          key={testEnvironment.funnyGif.id}
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[60] w-64 overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xl"
        >
          <img
            src={
              testEnvironment.funnyGif.type === 'clipboard'
                ? 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExYXo0NXdkMTJjYjd2YjdhazdscGVodjR4N3d0bG0ycGFneG56Z3BoNyZlcD12MV9naWZzX3NlYXJjaCZjdD1n/GpyS1lJXJYupG/giphy.gif'
                : 'https://media.giphy.com/media/v1.Y2lkPWVjZjA1ZTQ3bGlwaTZjb3c3MmI0bnplbjRsa3pnaXNuaTR6ZHFuaG9xMW05aW8wNCZlcD12MV9naWZzX3NlYXJjaCZjdD1n/mFdnWF1RTI7fi/giphy.gif'
            }
            alt=""
            className="aspect-video w-full object-cover"
          />
          <p className="px-3 py-2 text-sm font-medium">
            {testEnvironment.funnyGif.type === 'clipboard'
              ? 'Nice try! Copy and paste are disabled.'
              : 'We noticed you switched tabs. Back to the challenge!'}
          </p>
        </div>
      )} */}

      {testEnvironment.reportError && (
        <Alert variant="destructive" className="mx-3 mt-2 w-auto shrink-0">
          <ShieldAlert />
          <AlertTitle>Test integrity could not be verified</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>Submissions are paused until the event is saved. {testEnvironment.reportError}</span>
            <Button variant="outline" size="sm" onClick={() => void testEnvironment.retryIntegrityCheck()}>
              Retry check
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <ResizablePanelGroup
        orientation="horizontal"
        className="min-h-0 flex-1"
        defaultLayout={columns.defaultLayout}
        onLayoutChanged={columns.onLayoutChanged}
      >
        <ResizablePanel id="problem" defaultSize="42%" minSize="25%" className="flex flex-col">
          <Tabs value={tab} onValueChange={setTab} className="min-h-0 flex-1 gap-0">
            <div className="flex h-11 shrink-0 items-center border-b px-3">
              <TabsList>
                <TabsTrigger value="description">
                  <FileText />
                  Description
                </TabsTrigger>
                <TabsTrigger value="submissions">
                  <History />
                  Submissions
                </TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="description" className="min-h-0 overflow-y-auto">
              <ProblemDescription problem={problem} samples={samples} solved={solved} copyDisabled />
            </TabsContent>
            <TabsContent value="submissions" className="min-h-0 overflow-y-auto">
              <SubmissionsPanel
                submissions={submissions.data}
                error={submissions.error}
                onRetry={reloadSubmissions}
                selectedId={selectedSubmissionId}
                onSelect={setSelectedSubmissionId}
                onLoadCode={loadSubmissionCode}
                copyDisabled
              />
            </TabsContent>
          </Tabs>
        </ResizablePanel>

        <ResizableHandle withHandle />

        <ResizablePanel id="code" minSize="30%" className="flex flex-col">
          <ResizablePanelGroup
            orientation="vertical"
            className="min-h-0 flex-1"
            defaultLayout={rows.defaultLayout}
            onLayoutChanged={rows.onLayoutChanged}
          >
            <ResizablePanel id="editor" defaultSize="60%" minSize="20%" className="flex flex-col">
              <EditorPanel
                languages={languages}
                language={language}
                onLanguageChange={next => setLanguage(problem.id, next)}
                code={code}
                onCodeChange={next => setCode(problem.id, language, next)}
                canReset={code !== starter}
                onReset={() => clearCode(problem.id, language)}
              />
            </ResizablePanel>

            <ResizableHandle withHandle />

            <ResizablePanel id="results" minSize="15%" className="flex flex-col">
              <ResultsPanel
                submission={shown}
                loading={shownId !== null && shown === null}
                pending={pending}
                contestEnded={contestEnded}
                customInputEnabled={customInputEnabled}
                onCustomInputEnabledChange={setCustomInputEnabled}
                customInput={customInput}
                onCustomInputChange={setCustomInput}
                onRun={() => void send('run')}
                onSubmit={() => void send('submit')}
                copyDisabled
              />
            </ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  )
}

function WorkspaceLocked({
  contestId,
  violationCount,
  onCheckAccess,
}: {
  contestId: string
  violationCount: number
  onCheckAccess: () => void
}) {
  return (
    <Page>
      <BackLink to={`/contests/${contestId}`}>Back to the contest</BackLink>
      <Alert variant="destructive">
        <ShieldAlert />
        <AlertTitle>Access to this problem is locked</AlertTitle>
        <AlertDescription>
          Five focus or full-screen exits were recorded for this problem. You cannot reopen it or submit code unless a
          contest administrator removes the restriction.
        </AlertDescription>
      </Alert>
      <p className="text-sm text-muted-foreground">Recorded events: {violationCount}</p>
      <Button variant="outline" onClick={onCheckAccess}>
        Check access again
      </Button>
    </Page>
  )
}

function WorkspaceHeader({ contest, problem }: { contest: Contest; problem: Problem }) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b px-3 text-sm">
      <Link
        to={`/contests/${contest.id}`}
        className="inline-flex min-w-0 items-center gap-1 text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4 shrink-0" />
        <span className="max-w-60 truncate">{contest.title}</span>
      </Link>
      <span className="text-muted-foreground">/</span>
      <span className="truncate font-medium">{problem.title}</span>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        <ContestCountdown contest={contest} className="text-xs" />
        <Button asChild variant="ghost" size="sm">
          <Link to={`/contests/${contest.id}/leaderboard`}>
            <Trophy />
            Leaderboard
          </Link>
        </Button>
      </div>
    </div>
  )
}

function WorkspaceSkeleton() {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 items-center border-b px-3">
        <Skeleton className="h-4 w-64" />
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="flex w-[42%] flex-col gap-4 border-r p-5">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-5 w-72" />
          <Skeleton className="h-40 w-full" />
        </div>
        <div className="flex flex-1 flex-col gap-3 p-3">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="w-full flex-1" />
        </div>
      </div>
    </div>
  )
}
