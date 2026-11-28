import { UserMinusIcon, UsersIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { TableSkeleton } from '@/components/TableSkeleton'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useQuery } from '@/hooks/use-query'
import { formatDateTime } from '@/lib/format'
import { supabase } from '@/lib/supabase'

async function fetchParticipants(contestId: string) {
  const { data, error } = await supabase
    .from('contest_participants')
    .select('user_id, joined_at, profiles(display_name)')
    .eq('contest_id', contestId)
    .order('joined_at')
  if (error) throw error
  return data
}

export function ParticipantsTab({ contestId }: { contestId: string }) {
  const { data: participants, reload } = useQuery(() => fetchParticipants(contestId), [contestId])

  async function removeParticipant(userId: string, name: string) {
    const { error } = await supabase.from('contest_participants').delete().eq('contest_id', contestId).eq('user_id', userId)
    if (error) throw error
    toast.success(`Removed ${name}`)
    await reload()
  }

  if (!participants) return <TableSkeleton rows={3} />

  if (participants.length === 0) {
    return (
      <EmptyState
        icon={UsersIcon}
        title="Nobody has joined yet"
        description="Participants join from the participant site once the contest is published."
      />
    )
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {participants.length} participant{participants.length === 1 ? '' : 's'}. Removing someone takes them off the
        leaderboard and blocks new submissions; they can re-join while the contest is open.
      </p>
      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Name</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead className="pr-4 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {participants.map(participant => {
              const name = participant.profiles?.display_name ?? 'Unknown'
              return (
                <TableRow key={participant.user_id}>
                  <TableCell className="pl-4 font-medium">{name}</TableCell>
                  <TableCell className="text-muted-foreground">{formatDateTime(participant.joined_at)}</TableCell>
                  <TableCell className="pr-4 text-right">
                    <ConfirmDialog
                      trigger={
                        <Button variant="ghost" size="sm" className="text-destructive">
                          <UserMinusIcon /> Remove
                        </Button>
                      }
                      title={`Remove ${name} from this contest?`}
                      description="Their submissions are kept, but they disappear from the leaderboard until they join again."
                      confirmLabel="Remove"
                      onConfirm={() => removeParticipant(participant.user_id, name)}
                    />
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
