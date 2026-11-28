import { InboxIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { StatusBadge } from '@/components/StatusBadge'
import { TableSkeleton } from '@/components/TableSkeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useQuery } from '@/hooks/use-query'
import { formatDateTime, formatDuration, formatTimestamp, msBetween } from '@/lib/format'
import { languageLabel } from '@/lib/languages'
import { createChannel } from '@/lib/realtime'
import { STATUS_INFO, SUBMISSION_STATUSES } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { SubmissionDetailSheet } from './SubmissionDetailSheet'

const PAGE_SIZE = 100
const ALL = 'all' // Radix Select items can't have an empty value

interface Filters {
  contest: string
  status: string
  kind: string
}

async function fetchSubmissions({ contest, status, kind }: Filters) {
  // Light columns only - source code and per-test results are loaded when a row is opened.
  let query = supabase
    .from('submissions')
    .select(
      'id, created_at, started_at, finished_at, language, kind, status, passed_count, total_count, attempts, profiles(display_name), problems(title), contests(title)',
    )
    .order('created_at', { ascending: false })
    .limit(PAGE_SIZE)
  if (contest !== ALL) query = query.eq('contest_id', contest)
  if (status !== ALL) query = query.eq('status', status)
  if (kind !== ALL) query = query.eq('kind', kind)
  const { data, error } = await query
  if (error) throw error
  return data
}

export type SubmissionRow = Awaited<ReturnType<typeof fetchSubmissions>>[number]

async function fetchContestOptions() {
  const { data, error } = await supabase.from('contests').select('id, title').order('starts_at', { ascending: false })
  if (error) throw error
  return data
}

export default function SubmissionsPage() {
  // Filters live in the URL, so /submissions?contest=<id> can be linked from a contest page.
  const [searchParams, setSearchParams] = useSearchParams()
  const filters: Filters = {
    contest: searchParams.get('contest') ?? ALL,
    status: searchParams.get('status') ?? ALL,
    kind: searchParams.get('kind') ?? ALL,
  }
  const { data: rows, reload } = useQuery(() => fetchSubmissions(filters), [filters.contest, filters.status, filters.kind])
  const { data: contests } = useQuery(fetchContestOptions, [])
  const [selected, setSelected] = useState<SubmissionRow | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [live, setLive] = useState(false)

  function openDetail(row: SubmissionRow) {
    setSelected(row)
    setDetailOpen(true)
  }

  function setFilter(name: keyof Filters, value: string) {
    const next = new URLSearchParams(searchParams)
    if (value === ALL) next.delete(name)
    else next.set(name, value)
    setSearchParams(next, { replace: true })
  }

  // Realtime: any insert/update on submissions (admins receive every row) -> refetch the list.
  // During a rush there are several events per second (queued -> running -> verdict for each
  // submission), so they're batched: at most one refetch every 500 ms.
  useEffect(() => {
    let timer: number | undefined
    const channel = createChannel('admin-submissions')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'submissions' }, () => {
        if (timer === undefined) {
          timer = window.setTimeout(() => {
            timer = undefined
            void reload()
          }, 500)
        }
      })
      .subscribe(status => setLive(status === 'SUBSCRIBED'))
    return () => {
      window.clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [reload])

  return (
    <>
      <PageHeader
        title="Submissions"
        description={
          <span className="flex items-center gap-2">
            <span className={cn('size-2 rounded-full', live ? 'animate-pulse bg-emerald-500' : 'bg-muted-foreground/40')} />
            {live ? 'Live' : 'Connecting…'} · latest {PAGE_SIZE} matching submissions. Queue wait = created → picked up by
            a worker; judge time = picked up → verdict.
          </span>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <Select value={filters.contest} onValueChange={value => setFilter('contest', value)}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder="Contest" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All contests</SelectItem>
            {contests?.map(contest => (
              <SelectItem key={contest.id} value={contest.id}>
                {contest.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filters.status} onValueChange={value => setFilter('status', value)}>
          <SelectTrigger className="w-52">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            {SUBMISSION_STATUSES.map(status => (
              <SelectItem key={status} value={status}>
                {STATUS_INFO[status].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filters.kind} onValueChange={value => setFilter('kind', value)}>
          <SelectTrigger className="w-36">
            <SelectValue placeholder="Kind" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Submit & run</SelectItem>
            <SelectItem value="submit">Submit only</SelectItem>
            <SelectItem value="run">Run only</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {!rows ? (
        <TableSkeleton rows={8} />
      ) : rows.length === 0 ? (
        <EmptyState icon={InboxIcon} title="No submissions" description="Nothing matches these filters yet." />
      ) : (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Time</TableHead>
                <TableHead>Participant</TableHead>
                <TableHead>Problem</TableHead>
                <TableHead>Language</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Passed</TableHead>
                <TableHead className="text-right">Queue wait</TableHead>
                <TableHead className="text-right">Judge time</TableHead>
                <TableHead className="pr-4 text-right">Attempts</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(row => (
                <TableRow key={row.id} className="cursor-pointer" onClick={() => openDetail(row)}>
                  <TableCell className="pl-4 whitespace-nowrap text-muted-foreground" title={formatDateTime(row.created_at)}>
                    {formatTimestamp(row.created_at)}
                  </TableCell>
                  <TableCell className="font-medium">{row.profiles?.display_name ?? '—'}</TableCell>
                  <TableCell>
                    <div>{row.problems?.title ?? '—'}</div>
                    <div className="text-xs text-muted-foreground">{row.contests?.title}</div>
                  </TableCell>
                  <TableCell>{languageLabel(row.language)}</TableCell>
                  <TableCell className="text-muted-foreground">{row.kind}</TableCell>
                  <TableCell>
                    <StatusBadge status={row.status} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.total_count > 0 ? `${row.passed_count}/${row.total_count}` : '—'}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDuration(msBetween(row.created_at, row.started_at))}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDuration(msBetween(row.started_at, row.finished_at))}
                  </TableCell>
                  <TableCell className={cn('pr-4 text-right tabular-nums', row.attempts > 1 && 'font-medium text-amber-700 dark:text-amber-400')}>
                    {row.attempts}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <SubmissionDetailSheet row={selected} open={detailOpen} onOpenChange={setDetailOpen} />
    </>
  )
}
