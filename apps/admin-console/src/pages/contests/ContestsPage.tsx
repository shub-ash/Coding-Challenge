import { TrophyIcon } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { ContestPhaseBadge } from '@/components/ContestPhaseBadge'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { TableSkeleton } from '@/components/TableSkeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useQuery } from '@/hooks/use-query'
import { contestPhase } from '@/lib/contests'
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

export function ContestsPage() {
  const navigate = useNavigate()
  const { data: contests } = useQuery(fetchContests, [])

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
                <TableHead className="pr-4 text-right">Participants</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contests.map(contest => (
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
                    <ContestPhaseBadge phase={contestPhase(contest)} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">{formatDateTime(contest.starts_at)}</TableCell>
                  <TableCell className="text-muted-foreground">{formatDateTime(contest.ends_at)}</TableCell>
                  <TableCell className="text-right tabular-nums">{contest.problems[0]?.count ?? 0}</TableCell>
                  <TableCell className="pr-4 text-right tabular-nums">{contest.contest_participants[0]?.count ?? 0}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  )
}
