import { Trash2Icon, TrophyIcon } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { ContestPhaseBadge } from '@/components/ContestPhaseBadge'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { TableSkeleton } from '@/components/TableSkeleton'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useQuery } from '@/hooks/use-query'
import { canDeleteContest, contestPhase } from '@/lib/contests'
import { formatDateTime } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { NewContestDialog } from './NewContestDialog'

async function fetchContests() {
  const { data, error } = await supabase
    .from('contests')
    // `problems!problems_contest_id_fkey`: contests and problems are ALSO linked through
    // contest_solves, so PostgREST needs to be told which relationship to follow.
    .select('*, problems!problems_contest_id_fkey(count), contest_participants(count)')
    .order('starts_at', { ascending: false })
  if (error) throw error
  return data
}

type ContestRow = Awaited<ReturnType<typeof fetchContests>>[number]

export function ContestsPage() {
  const navigate = useNavigate()
  const { data: contests, reload } = useQuery(fetchContests, [])

  async function deleteContest(contest: ContestRow) {
    // RLS refuses live/upcoming contests by deleting 0 rows, not by raising an error,
    // so ask for the deleted row back: an empty result means the delete was refused.
    const { data, error } = await supabase.from('contests').delete().eq('id', contest.id).select('id')
    if (error) throw error
    if (data.length === 0) {
      void reload()
      throw new Error('Only draft and ended contests can be deleted.')
    }
    toast.success(`Deleted “${contest.title}”`)
    await reload()
  }

  return (
    <>
      <PageHeader
        title="Contests"
        description="Create contests, add problems and test cases, then publish when you're ready."
        actions={<NewContestDialog />}
      />

      {!contests ? (
        <TableSkeleton />
      ) : contests.length === 0 ? (
        <EmptyState
          icon={TrophyIcon}
          title="No contests yet"
          description="Create your first contest, add a problem or two and validate them with a reference solution."
          action={<NewContestDialog />}
        />
      ) : (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Title</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Starts</TableHead>
                <TableHead>Ends</TableHead>
                <TableHead className="text-right">Problems</TableHead>
                <TableHead className="text-right">Participants</TableHead>
                <TableHead className="w-12 pr-4">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contests.map(contest => {
                const phase = contestPhase(contest)
                return (
                  <TableRow
                    key={contest.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/contests/${contest.id}`)}
                  >
                    <TableCell className="pl-4 font-medium">
                      <Link to={`/contests/${contest.id}`} className="hover:underline" onClick={e => e.stopPropagation()}>
                        {contest.title}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <ContestPhaseBadge phase={phase} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">{formatDateTime(contest.starts_at)}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDateTime(contest.ends_at)}</TableCell>
                    <TableCell className="text-right tabular-nums">{contest.problems[0]?.count ?? 0}</TableCell>
                    <TableCell className="text-right tabular-nums">{contest.contest_participants[0]?.count ?? 0}</TableCell>
                    {/* The dialog renders in a portal, but React still bubbles its clicks through
                        this cell, so stop them here or every click would open the contest. */}
                    <TableCell className="pr-4 text-right" onClick={canDeleteContest(phase) ? e => e.stopPropagation() : undefined}>
                      {canDeleteContest(phase) && (
                        <ConfirmDialog
                          trigger={
                            <Button variant="ghost" size="icon-sm" aria-label={`Delete ${contest.title}`} className="text-destructive">
                              <Trash2Icon />
                            </Button>
                          }
                          title={`Delete “${contest.title}”?`}
                          description="Its problems, test cases, participants, submissions and leaderboard will be deleted too. This cannot be undone."
                          confirmLabel="Delete contest"
                          onConfirm={() => deleteContest(contest)}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  )
}
