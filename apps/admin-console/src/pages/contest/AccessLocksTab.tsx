import { useEffect } from 'react'
import { ShieldAlertIcon, ShieldCheckIcon, UnlockIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { TableSkeleton } from '@/components/TableSkeleton'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useQuery } from '@/hooks/use-query'
import { formatDateTime } from '@/lib/format'
import { supabase } from '@/lib/supabase'

async function fetchAccessViolations(contestId: string) {
  const { data, error } = await supabase
    .from('problem_access_violations')
    .select('event_id, user_id, problem_id, occurred_at, profiles(display_name), problems!inner(title, contest_id)')
    .eq('problems.contest_id', contestId)
    .order('occurred_at')
  if (error) throw error
  return data
}

type Violation = Awaited<ReturnType<typeof fetchAccessViolations>>[number]

function lockedParticipants(violations: Violation[]) {
  const grouped = new Map<
    string,
    {
      userId: string
      problemId: string
      participantName: string
      problemTitle: string
      violationCount: number
      lastViolationAt: string
    }
  >()

  for (const violation of violations) {
    const key = `${violation.user_id}:${violation.problem_id}`
    const current = grouped.get(key)
    if (current) {
      current.violationCount += 1
      current.lastViolationAt = violation.occurred_at
    } else {
      grouped.set(key, {
        userId: violation.user_id,
        problemId: violation.problem_id,
        participantName: violation.profiles?.display_name ?? 'Unknown',
        problemTitle: violation.problems?.title ?? 'Deleted problem',
        violationCount: 1,
        lastViolationAt: violation.occurred_at,
      })
    }
  }

  return [...grouped.values()].filter(row => row.violationCount >= 5)
}

export function AccessLocksTab({ contestId }: { contestId: string }) {
  const { data: violations, error, reload } = useQuery(() => fetchAccessViolations(contestId), [contestId])
  const locks = lockedParticipants(violations ?? [])

  useEffect(() => {
    const channel = supabase
      .channel(`contest-access-locks-${contestId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'problem_access_violations' },
        () => void reload(),
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [contestId, reload])

  async function unlockProblem(userId: string, problemId: string, name: string, title: string) {
    const { data, error } = await supabase.rpc('admin_clear_problem_access_lock', {
      p_problem_id: problemId,
      p_user_id: userId,
    })
    if (error) throw error
    if (!data) throw new Error('This problem lock no longer exists.')
    toast.success(`Restored ${name}'s access to “${title}”`)
    await reload()
  }

  if (!violations && error) {
    return (
      <EmptyState
        icon={ShieldAlertIcon}
        title="Could not load access locks"
        description={error}
        action={
          <Button variant="outline" onClick={() => void reload()}>
            Retry
          </Button>
        }
      />
    )
  }

  if (!violations) return <TableSkeleton rows={3} />

  if (locks.length === 0) {
    return (
      <EmptyState
        icon={ShieldCheckIcon}
        title="No problem access locks"
        description="A participant is locked out of an individual problem after five recorded focus or full-screen exits."
      />
    )
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {locks.length} participant/problem lock{locks.length === 1 ? '' : 's'}. Unlocking removes the recorded events; the
        participant can then reopen that problem.
      </p>
      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Participant</TableHead>
              <TableHead>Problem</TableHead>
              <TableHead className="text-right">Events</TableHead>
              <TableHead>Last event</TableHead>
              <TableHead className="pr-4 text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {locks.map(lock => (
              <TableRow key={`${lock.userId}:${lock.problemId}`}>
                <TableCell className="pl-4 font-medium">{lock.participantName}</TableCell>
                <TableCell>{lock.problemTitle}</TableCell>
                <TableCell className="text-right tabular-nums">{lock.violationCount}/5</TableCell>
                <TableCell className="text-muted-foreground">{formatDateTime(lock.lastViolationAt)}</TableCell>
                <TableCell className="pr-4 text-right">
                  <ConfirmDialog
                    trigger={
                      <Button variant="outline" size="sm">
                        <UnlockIcon /> Unlock
                      </Button>
                    }
                    title={`Restore ${lock.participantName}'s access?`}
                    description={`This removes the five recorded events for “${lock.problemTitle}”. The participant can reopen this problem and the count starts over.`}
                    confirmLabel="Restore access"
                    onConfirm={() =>
                      unlockProblem(lock.userId, lock.problemId, lock.participantName, lock.problemTitle)
                    }
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <ShieldAlertIcon className="size-4" />
        Browsers report focus changes; a participant with control of their browser can still bypass client-side detection.
      </p>
    </div>
  )
}
