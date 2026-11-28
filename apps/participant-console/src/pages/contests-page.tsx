import { CalendarClock, ChevronRight, Trophy } from 'lucide-react'
import { useCallback } from 'react'
import { Link } from 'react-router'
import { ContestCountdown, ContestPhaseBadge, JoinedBadge } from '@/components/contest-badges'
import { JoinButton } from '@/components/join-button'
import { Page } from '@/components/page'
import { EmptyState, ErrorState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useAsync } from '@/hooks/use-async'
import { useNow } from '@/hooks/use-now'
import { listContests, listJoinedContestIds } from '@/lib/api'
import { getContestPhase, type ContestPhase } from '@/lib/contest'
import { formatDateRange } from '@/lib/format'
import type { Contest } from '@/lib/supabase'
import { useUserId } from '@/stores/auth'

const SECTIONS: { phase: ContestPhase; title: string }[] = [
  { phase: 'live', title: 'Live now' },
  { phase: 'upcoming', title: 'Upcoming' },
  { phase: 'ended', title: 'Past' },
]

export default function ContestsPage() {
  const userId = useUserId()
  const { data, error, reload } = useAsync(
    useCallback(async () => {
      const [contests, joinedIds] = await Promise.all([listContests(), listJoinedContestIds(userId)])
      return { contests, joinedIds }
    }, [userId]),
  )
  // Re-group every second so a contest moves from "Upcoming" to "Live now" on its own.
  const now = useNow(1000)

  return (
    <Page>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Contests</h1>
        <p className="text-muted-foreground">Join a contest, solve its problems, and climb the leaderboard.</p>
      </div>

      {data ? (
        <ContestSections contests={data.contests} joinedIds={data.joinedIds} now={now} onJoined={reload} />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <ContestsSkeleton />
      )}
    </Page>
  )
}

function ContestSections({
  contests,
  joinedIds,
  now,
  onJoined,
}: {
  contests: Contest[]
  joinedIds: Set<string>
  now: number
  onJoined: () => void
}) {
  const byPhase: Record<ContestPhase, Contest[]> = { live: [], upcoming: [], ended: [] }
  for (const contest of contests) byPhase[getContestPhase(contest, now)].push(contest)
  byPhase.ended.reverse() // most recent first

  if (contests.length === 0) {
    return (
      <EmptyState icon={Trophy} title="No contests yet">
        Check back soon - contests appear here as soon as the organisers publish them.
      </EmptyState>
    )
  }

  return (
    <>
      {byPhase.live.length === 0 && byPhase.upcoming.length === 0 && (
        <EmptyState icon={CalendarClock} title="Nothing running right now">
          There are no live or upcoming contests. Past contests and their leaderboards are below.
        </EmptyState>
      )}
      {SECTIONS.filter(({ phase }) => byPhase[phase].length > 0).map(({ phase, title }) => (
        <section key={phase} className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
          {byPhase[phase].map(contest => (
            <ContestCard
              key={contest.id}
              contest={contest}
              phase={phase}
              joined={joinedIds.has(contest.id)}
              onJoined={onJoined}
            />
          ))}
        </section>
      ))}
    </>
  )
}

function ContestCard({
  contest,
  phase,
  joined,
  onJoined,
}: {
  contest: Contest
  phase: ContestPhase
  joined: boolean
  onJoined: () => void
}) {
  const href = `/contests/${contest.id}`

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          <Link to={href} className="hover:underline">
            {contest.title}
          </Link>
        </CardTitle>
        <CardDescription className="inline-flex items-center gap-1.5">
          <CalendarClock className="size-4 shrink-0" />
          {formatDateRange(contest.starts_at, contest.ends_at)}
        </CardDescription>
        <CardAction>
          <ContestPhaseBadge phase={phase} />
        </CardAction>
      </CardHeader>
      {contest.description && (
        <CardContent>
          <p className="line-clamp-2 text-muted-foreground">{contest.description}</p>
        </CardContent>
      )}
      <CardFooter className="flex-wrap justify-between gap-3">
        <ContestCountdown contest={contest} />
        <div className="flex items-center gap-2">
          {joined ? <JoinedBadge /> : phase !== 'ended' && <JoinButton size="sm" contestId={contest.id} onJoined={onJoined} />}
          <Button asChild size="sm" variant="outline">
            <Link to={href}>
              {phase === 'ended' ? 'View' : 'Open'}
              <ChevronRight />
            </Link>
          </Button>
        </div>
      </CardFooter>
    </Card>
  )
}

function ContestsSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-4 w-24" />
      {[0, 1].map(i => (
        <Skeleton key={i} className="h-44 w-full rounded-xl" />
      ))}
    </div>
  )
}
