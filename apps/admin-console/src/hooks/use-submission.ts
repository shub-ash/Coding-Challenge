import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { createChannel } from '@/lib/realtime'
import { isFinal } from '@/lib/status'
import { errorMessage, supabase, type Submission } from '@/lib/supabase'

const FALLBACK_POLL_MS = 5000

/**
 * Follow one submission live (queued -> running -> verdict).
 *
 * 1. Subscribe to Realtime UPDATEs for this row.
 * 2. Once SUBSCRIBED, fetch the row once: the judge may have finished before the
 *    subscription existed, in which case no UPDATE will ever arrive.
 * 3. Poll slowly as a safety net (a dropped websocket message) until the verdict is final.
 */
export function useSubmission(id: string | null): Submission | null {
  const [submission, setSubmission] = useState<Submission | null>(null)

  useEffect(() => {
    if (!id) return
    let active = true
    let poll: number | undefined

    const apply = (row: Submission) => {
      if (!active) return
      // Never step back from a final verdict (a slow poll response can arrive after the update).
      setSubmission(previous =>
        previous?.id === row.id && isFinal(previous.status) && !isFinal(row.status) ? previous : row,
      )
      if (isFinal(row.status)) window.clearInterval(poll)
    }

    const fetchRow = async () => {
      const { data, error } = await supabase.from('submissions').select('*').eq('id', id).single()
      if (error) toast.error(errorMessage(error))
      else apply(data)
    }

    const channel = createChannel(`submission-${id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'submissions', filter: `id=eq.${id}` },
        payload => apply(payload.new as Submission),
      )
      .subscribe(status => {
        if (status === 'SUBSCRIBED') void fetchRow()
      })

    poll = window.setInterval(() => void fetchRow(), FALLBACK_POLL_MS)

    return () => {
      active = false
      window.clearInterval(poll)
      void supabase.removeChannel(channel)
    }
  }, [id])

  // Don't show the previous submission while the new one loads.
  return submission?.id === id ? submission : null
}
