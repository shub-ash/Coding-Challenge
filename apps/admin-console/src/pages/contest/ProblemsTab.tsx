import { ArrowDownIcon, ArrowUpIcon, FileCode2Icon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { TableSkeleton } from '@/components/TableSkeleton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useQuery } from '@/hooks/use-query'
import { formatDuration } from '@/lib/format'
import { LANGUAGES, languageLabel } from '@/lib/languages'
import { errorMessage, supabase } from '@/lib/supabase'

async function fetchProblems(contestId: string) {
  const { data, error } = await supabase
    .from('problems')
    // Only is_sample from each test case - enough to count samples vs hidden without
    // downloading (possibly large) inputs and outputs.
    .select('id, title, position, time_limit_ms, memory_limit_mb, allowed_languages, test_cases(is_sample)')
    .eq('contest_id', contestId)
    .order('position')
    .order('created_at')
  if (error) throw error
  return data
}

type ProblemRow = Awaited<ReturnType<typeof fetchProblems>>[number]

export function ProblemsTab({ contestId }: { contestId: string }) {
  const { data: problems, reload } = useQuery(() => fetchProblems(contestId), [contestId])
  const [reordering, setReordering] = useState(false)

  /** Swap a problem with its neighbour, then renumber everything 1..n (fixes duplicate positions too). */
  async function move(index: number, offset: -1 | 1) {
    if (!problems) return
    const order = [...problems]
    const [moved] = order.splice(index, 1)
    order.splice(index + offset, 0, moved)
    // Only write the rows whose position actually changes.
    const updates = order
      .map((problem, i) => ({ problem, position: i + 1 }))
      .filter(({ problem, position }) => problem.position !== position)

    setReordering(true)
    const results = await Promise.all(
      updates.map(({ problem, position }) => supabase.from('problems').update({ position }).eq('id', problem.id)),
    )
    setReordering(false)
    const failed = results.find(r => r.error)
    if (failed?.error) toast.error(errorMessage(failed.error))
    await reload()
  }

  async function deleteProblem(problem: ProblemRow) {
    const { error } = await supabase.from('problems').delete().eq('id', problem.id)
    if (error) throw error
    toast.success(`Deleted “${problem.title}”`)
    await reload()
  }

  const addButton = (
    <Button asChild>
      <Link to={`/contests/${contestId}/problems/new`}>
        <PlusIcon /> Add problem
      </Link>
    </Button>
  )

  if (!problems) return <TableSkeleton rows={3} />

  if (problems.length === 0) {
    return (
      <EmptyState
        icon={FileCode2Icon}
        title="No problems yet"
        description="Add a problem with a statement, sample and hidden test cases, then validate it with a reference solution."
        action={addButton}
      />
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">Participants see problems in this order.</p>
        {addButton}
      </div>
      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12 pl-4">#</TableHead>
              <TableHead>Title</TableHead>
              <TableHead>Limits</TableHead>
              <TableHead>Tests</TableHead>
              <TableHead>Languages</TableHead>
              <TableHead className="pr-4 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {problems.map((problem, index) => {
              const samples = problem.test_cases.filter(t => t.is_sample).length
              const hidden = problem.test_cases.length - samples
              return (
                <TableRow key={problem.id}>
                  <TableCell className="pl-4 text-muted-foreground tabular-nums">{index + 1}</TableCell>
                  <TableCell className="font-medium">
                    <Link to={`/contests/${contestId}/problems/${problem.id}`} className="hover:underline">
                      {problem.title}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDuration(problem.time_limit_ms)} · {problem.memory_limit_mb} MB
                  </TableCell>
                  <TableCell>
                    {problem.test_cases.length === 0 ? (
                      <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400">No tests</Badge>
                    ) : (
                      <span className="tabular-nums">
                        {problem.test_cases.length}{' '}
                        <span className="text-muted-foreground">
                          ({samples} sample{samples === 1 ? '' : 's'}, {hidden} hidden)
                        </span>
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {problem.allowed_languages.length === LANGUAGES.length
                      ? 'All'
                      : problem.allowed_languages.map(languageLabel).join(', ')}
                  </TableCell>
                  <TableCell className="pr-4">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Move up"
                        disabled={index === 0 || reordering}
                        onClick={() => void move(index, -1)}
                      >
                        <ArrowUpIcon />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Move down"
                        disabled={index === problems.length - 1 || reordering}
                        onClick={() => void move(index, 1)}
                      >
                        <ArrowDownIcon />
                      </Button>
                      <Button asChild variant="ghost" size="icon-sm" aria-label="Edit">
                        <Link to={`/contests/${contestId}/problems/${problem.id}`}>
                          <PencilIcon />
                        </Link>
                      </Button>
                      <ConfirmDialog
                        trigger={
                          <Button variant="ghost" size="icon-sm" aria-label="Delete" className="text-destructive">
                            <Trash2Icon />
                          </Button>
                        }
                        title={`Delete “${problem.title}”?`}
                        description="Its test cases and every submission for it will be deleted too. This cannot be undone."
                        confirmLabel="Delete problem"
                        onConfirm={() => deleteProblem(problem)}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
