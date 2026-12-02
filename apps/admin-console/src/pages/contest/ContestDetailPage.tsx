import { ArrowLeftIcon, ListChecksIcon, SearchXIcon } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router'
import { ContestPhaseBadge } from '@/components/ContestPhaseBadge'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useQuery } from '@/hooks/use-query'
import { contestPhase } from '@/lib/contests'
import { formatDateTime, formatDuration, msBetween } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { LeaderboardTab } from './LeaderboardTab'
import { ParticipantsTab } from './ParticipantsTab'
import { ProblemsTab } from './ProblemsTab'
import { SettingsTab } from './SettingsTab'
import { AccessLocksTab } from './AccessLocksTab'

async function fetchContest(contestId: string) {
  const { data, error } = await supabase.from('contests').select('*').eq('id', contestId).maybeSingle()
  if (error) throw error
  return data
}

const TABS = ['problems', 'participants', 'access-locks', 'leaderboard', 'settings'] as const

export function ContestDetailPage() {
  const { contestId = '' } = useParams()
  // The active tab lives in the URL (?tab=...) so "back" from the problem editor lands on Problems.
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = TABS.find(t => t === searchParams.get('tab')) ?? 'problems'
  const { data: contest, reload } = useQuery(() => fetchContest(contestId), [contestId])

  if (contest === undefined) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (contest === null) {
    return (
      <EmptyState
        icon={SearchXIcon}
        title="Contest not found"
        description="It may have been deleted."
        action={
          <Button asChild variant="outline">
            <Link to="/">Back to contests</Link>
          </Button>
        }
      />
    )
  }

  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/" className="inline-flex items-center gap-1 hover:text-foreground">
            <ArrowLeftIcon className="size-3.5" /> Contests
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-3">
            {contest.title}
            <ContestPhaseBadge phase={contestPhase(contest)} />
          </span>
        }
        description={`${formatDateTime(contest.starts_at)} → ${formatDateTime(contest.ends_at)} (${formatDuration(msBetween(contest.starts_at, contest.ends_at))})`}
        actions={
          <Button asChild variant="outline">
            <Link to={`/submissions?contest=${contest.id}`}>
              <ListChecksIcon /> Submissions
            </Link>
          </Button>
        }
      />

      <Tabs value={tab} onValueChange={value => setSearchParams({ tab: value }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="problems">Problems</TabsTrigger>
          <TabsTrigger value="participants">Participants</TabsTrigger>
          <TabsTrigger value="access-locks">Access locks</TabsTrigger>
          <TabsTrigger value="leaderboard">Leaderboard</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
        <div className="pt-4">
          <TabsContent value="problems">
            <ProblemsTab contestId={contest.id} />
          </TabsContent>
          <TabsContent value="participants">
            <ParticipantsTab contestId={contest.id} />
          </TabsContent>
          <TabsContent value="access-locks">
            <AccessLocksTab contestId={contest.id} />
          </TabsContent>
          <TabsContent value="leaderboard">
            <LeaderboardTab contest={contest} />
          </TabsContent>
          <TabsContent value="settings">
            <SettingsTab contest={contest} onSaved={reload} />
          </TabsContent>
        </div>
      </Tabs>
    </>
  )
}
