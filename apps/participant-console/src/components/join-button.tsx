import { Loader2, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { joinContest } from '@/lib/api'
import { errorMessage } from '@/lib/supabase'

export function JoinButton({
  contestId,
  onJoined,
  size = 'default',
}: {
  contestId: string
  onJoined: () => void
  size?: 'default' | 'sm' | 'lg'
}) {
  const [joining, setJoining] = useState(false)

  async function join() {
    setJoining(true)
    try {
      await joinContest(contestId)
      toast.success("You're in - good luck!")
      onJoined()
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setJoining(false)
    }
  }

  return (
    <Button size={size} onClick={join} disabled={joining}>
      {joining ? <Loader2 className="animate-spin" /> : <UserPlus />}
      Join contest
    </Button>
  )
}
