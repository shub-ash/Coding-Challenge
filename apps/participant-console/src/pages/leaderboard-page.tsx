import { Medal, Users } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { ContestCountdown } from '@/components/contest-badges'
import { BackLink, Page } from '@/components/page'
import { EmptyState, ErrorState } from '@/components/states'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAsync } from '@/hooks/use-async'
import { getContest, getLeaderboard } from '@/lib/api'
import { formatClock } from '@/lib/format'
import { supabase, type LeaderboardRow } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { useUserId } from '@/stores/auth'

const MEDAL_COLORS = ['text-amber-500', 'text-zinc-400', 'text-orange-700 dark:text-orange-400']

export default function LeaderboardPage() {
  const { contestId = '' } = useParams()
  return <Leaderboard key={contestId} contestId={contestId} />
}

function Leaderboard({ contestId }: { contestId: string }) {
  const userId = useUserId()
  const contest = useAsync(useCallback(() => getContest(contestId), [contestId]))
  const board = useAsync(useCallback(() => getLeaderboard(contestId), [contestId]))
  const live = useLiveRefresh(contestId, board.reload)

  return (
    <Page>
      <BackLink to={`/contests/${contestId}`}>{contest.data?.title ?? 'Back to contest'}</BackLink>

      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Leaderboard</h1>
          {live && (
            <Badge variant="outline" className="border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <span className="size-1.5 animate-pulse rounded-full bg-current" />
              Live
            </Badge>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          Ranked by problems solved, then by who finished first. Finish time is measured from the contest start to the
          last accepted submission.
        </p>
        {contest.data && <ContestCountdown contest={contest.data} />}
      </header>

      {board.data ? (
        <LeaderboardTable rows={board.data} currentUserId={userId} />
      ) : board.error ? (
        <ErrorState error={board.error} onRetry={board.reload} />
      ) : (
        <Skeleton className="h-64 w-full rounded-xl" />
      )}
    </Page>
  )
}

/**
 * Refetch the leaderboard whenever someone in this contest solves a problem.
 * contest_solves gets one row per (user, problem) on the first accepted submit, so we
 * listen to its INSERT/UPDATE events and re-read the `leaderboard` view (debounced, since
 * a burst of solves should cost one query). Returns true while the channel is connected.
 */
function useLiveRefresh(contestId: string, refetch: () => void): boolean {
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    let timer: number | undefined
    const refetchSoon = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(refetch, 500)
    }
    const filter = `contest_id=eq.${contestId}`

    // Unique name: StrictMode mounts effects twice in development.
    const channel = supabase
      .channel(`leaderboard-${contestId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'contest_solves', filter }, refetchSoon)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'contest_solves', filter }, refetchSoon)
      .subscribe(status => {
        setConnected(status === 'SUBSCRIBED')
        // Catch anything that changed between the first fetch and the subscription going live.
        if (status === 'SUBSCRIBED') refetchSoon()
      })

    return () => {
      window.clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [contestId, refetch])

  return connected
}

function LeaderboardTable({ rows, currentUserId }: { rows: LeaderboardRow[]; currentUserId: string }) {
  if (rows.length === 0) {
    return (
      <EmptyState icon={Users} title="No participants yet">
        The table fills up as people join the contest.
      </EmptyState>
    )
  }

  return (
    <Card className="py-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-16 pl-4">Rank</TableHead>
            <TableHead>Participant</TableHead>
            <TableHead className="text-right">Solved</TableHead>
            <TableHead className="text-right">Finish time</TableHead>
            <TableHead className="pr-4 text-right">Wrong attempts</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(row => {
            const isMe = row.user_id === currentUserId
            const solved = row.solved_count ?? 0
            const medal = solved > 0 && row.rank !== null && row.rank <= 3 ? MEDAL_COLORS[row.rank - 1] : null
            return (
              <TableRow key={row.user_id} className={cn(isMe && 'bg-primary/5 hover:bg-primary/10')}>
                <TableCell className="pl-4 font-medium tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    {row.rank}
                    {medal && <Medal className={cn('size-4', medal)} />}
                  </span>
                </TableCell>
                <TableCell className={cn(isMe && 'font-medium')}>
                  {row.display_name}
                  {isMe && (
                    <Badge variant="secondary" className="ml-2">
                      You
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">{solved}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.finish_time_secs !== null ? formatClock(row.finish_time_secs) : <span className="text-muted-foreground">—</span>}
                </TableCell>
                <TableCell className="pr-4 text-right tabular-nums">{row.wrong_attempts ?? 0}</TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </Card>
  )
}
