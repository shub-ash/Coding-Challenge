import { MedalIcon, RefreshCwIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { TableSkeleton } from '@/components/TableSkeleton'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useQuery } from '@/hooks/use-query'
import { formatDateTime, formatDuration } from '@/lib/format'
import { createChannel } from '@/lib/realtime'
import { supabase, type Contest } from '@/lib/supabase'
import { cn } from '@/lib/utils'

async function fetchLeaderboard(contestId: string) {
  const [rows, problems] = await Promise.all([
    supabase.from('leaderboard').select('*').eq('contest_id', contestId).order('rank').order('display_name'),
    supabase.from('problems').select('id', { count: 'exact', head: true }).eq('contest_id', contestId),
  ])
  if (rows.error) throw rows.error
  if (problems.error) throw problems.error
  return { rows: rows.data, problemCount: problems.count ?? 0 }
}

export function LeaderboardTab({ contest }: { contest: Contest }) {
  const { data, reload, loading } = useQuery(() => fetchLeaderboard(contest.id), [contest.id])
  const [live, setLive] = useState(false)

  // contest_solves gets a row whenever someone solves a problem for the first time
  // (maintained by a trigger), so it's the perfect "leaderboard changed" signal.
  useEffect(() => {
    const channel = createChannel(`leaderboard-${contest.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'contest_solves', filter: `contest_id=eq.${contest.id}` },
        () => void reload(),
      )
      .subscribe(status => setLive(status === 'SUBSCRIBED'))
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [contest.id, reload])

  if (!data) return <TableSkeleton rows={4} />

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className={cn('size-2 rounded-full', live ? 'animate-pulse bg-emerald-500' : 'bg-muted-foreground/40')} />
          {live ? 'Live - updates when someone solves a problem.' : 'Connecting…'} Ranked by problems solved, then by
          the earliest time of the last solve.
        </p>
        {/* New participants don't trigger a realtime event (only solves do). */}
        <Button variant="outline" size="sm" disabled={loading} onClick={() => void reload()}>
          <RefreshCwIcon className={cn(loading && 'animate-spin')} /> Refresh
        </Button>
      </div>

      {data.rows.length === 0 ? (
        <EmptyState icon={MedalIcon} title="No participants yet" description="The leaderboard fills up as people join." />
      ) : (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16 pl-4">Rank</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="text-right">Solved</TableHead>
                <TableHead className="text-right">Wrong attempts</TableHead>
                <TableHead className="text-right">Finish time</TableHead>
                <TableHead className="pr-4">Last solve</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map(row => (
                <TableRow key={row.user_id}>
                  <TableCell className="pl-4 font-medium tabular-nums">{row.rank}</TableCell>
                  <TableCell className="font-medium">{row.display_name}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.solved_count ?? 0} <span className="text-muted-foreground">/ {data.problemCount}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{row.wrong_attempts ?? 0}</TableCell>
                  <TableCell className="text-right tabular-nums" title="Time from contest start to the last solve">
                    {row.finish_time_secs === null ? '—' : formatDuration(row.finish_time_secs * 1000)}
                  </TableCell>
                  <TableCell className="pr-4 text-muted-foreground">{formatDateTime(row.last_solved_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
