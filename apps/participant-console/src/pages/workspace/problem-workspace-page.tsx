import { ChevronLeft, FileText, History, Lock, PartyPopper, Trophy } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useDefaultLayout } from 'react-resizable-panels'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { ContestCountdown } from '@/components/contest-badges'
import { BackLink, Page } from '@/components/page'
import { EmptyState, ErrorState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAsync } from '@/hooks/use-async'
import { useIsPast } from '@/hooks/use-now'
import { useRunShortcuts } from '@/hooks/use-run-shortcuts'
import { useSubmission } from '@/hooks/use-submission'
import { getContest, getProblem, listMySubmissions, listSampleTests, submitCode, type SubmissionKind } from '@/lib/api'
import { LANGUAGE_INFO, type Language } from '@/lib/languages'
import { allowedLanguages, starterCode } from '@/lib/problem'
import { isFinal } from '@/lib/status'
import { errorMessage, type Contest, type Problem, type Submission, type TestCase } from '@/lib/supabase'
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
  const { data, error, reload } = useAsync(
    useCallback(async () => {
      const [contest, problem, samples] = await Promise.all([
        getContest(contestId),
        getProblem(problemId), // null unless the contest has started and we've joined (RLS)
        listSampleTests(problemId),
      ])
      return { contest, problem, samples }
    }, [contestId, problemId]),
  )

  if (!data) {
    return error ? (
      <Page>
        <ErrorState error={error} onRetry={reload} />
      </Page>
    ) : (
      <WorkspaceSkeleton />
    )
  }

  const { contest, problem, samples } = data
  if (!contest || !problem || problem.contest_id !== contest.id) {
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

  return <Workspace contest={contest} problem={problem} samples={samples} />
}

function Workspace({ contest, problem, samples }: { contest: Contest; problem: Problem; samples: TestCase[] }) {
  const userId = useUserId()
  const contestEnded = useIsPast(contest.ends_at)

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

  return (
    <div className="flex h-full flex-col">
      <WorkspaceHeader contest={contest} problem={problem} />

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
              <ProblemDescription problem={problem} samples={samples} solved={solved} />
            </TabsContent>
            <TabsContent value="submissions" className="min-h-0 overflow-y-auto">
              <SubmissionsPanel
                submissions={submissions.data}
                error={submissions.error}
                onRetry={reloadSubmissions}
                selectedId={selectedSubmissionId}
                onSelect={setSelectedSubmissionId}
                onLoadCode={loadSubmissionCode}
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
              />
            </ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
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
