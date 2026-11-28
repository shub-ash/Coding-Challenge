import { useEffect, useState } from 'react'
import { getSubmission } from '@/lib/api'
import { isFinal } from '@/lib/status'
import { supabase, type Submission } from '@/lib/supabase'

const FALLBACK_POLL_MS = 3000

/**
 * Watch one submission while the judge moves it queued -> running -> verdict.
 *
 * Three layers, because each one alone can miss an update:
 *  1. Realtime UPDATE events for this row (RLS applies: you only receive your own rows).
 *  2. A fetch as soon as the channel reports SUBSCRIBED - the judge may have finished
 *     before we started listening, and that update would otherwise never arrive.
 *  3. A slow poll while the verdict is pending, in case the websocket silently drops.
 * Everything is torn down once the submission reaches a final status (or on unmount).
 */
export function useSubmission(submissionId: string | null): Submission | null {
  const [submission, setSubmission] = useState<Submission | null>(null)

  useEffect(() => {
    if (!submissionId) return
    const id = submissionId
    let stopped = false

    // Realtime events are just a doorbell: we always re-read the row over REST, so there is
    // a single code path and we never depend on what a websocket payload contains.
    async function refresh() {
      try {
        const row = await getSubmission(id)
        if (stopped || !row) return
        // Responses can arrive out of order; never let a stale "running" replace a verdict.
        setSubmission(prev => (prev?.id === row.id && isFinal(prev.status) && !isFinal(row.status) ? prev : row))
        if (isFinal(row.status)) stop()
      } catch {
        // Transient network error: the next poll or realtime event will try again.
      }
    }

    // A unique channel name per effect run: React StrictMode mounts effects twice in dev,
    // and reusing a topic that is still being torn down makes supabase-js throw.
    const channel = supabase
      .channel(`submission-${id}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'submissions', filter: `id=eq.${id}` }, () => {
        void refresh()
      })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') void refresh()
      })

    const pollTimer = window.setInterval(() => void refresh(), FALLBACK_POLL_MS)
    void refresh() // show the current state straight away

    function stop() {
      if (stopped) return
      stopped = true
      window.clearInterval(pollTimer)
      void supabase.removeChannel(channel)
    }

    return stop
  }, [submissionId])

  // Never show the previous submission's data while the next one loads.
  return submission?.id === submissionId ? submission : null
}
