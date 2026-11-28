import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react'
import { toast } from 'sonner'
import { errorMessage } from '@/lib/supabase'

interface QueryState<T> {
  data: T | undefined
  error: string | null
  loading: boolean
}

/**
 * A deliberately tiny data-fetching hook (no cache, no library).
 *
 *   const { data, loading, reload } = useQuery(() => fetchContests(), [])
 *
 * - runs `fetcher` on mount and whenever `deps` change (like useEffect);
 * - keeps the previous `data` while refetching, so tables don't flash;
 * - `reload()` re-runs it, e.g. after a mutation or when a realtime event arrives;
 * - ignores responses that arrive out of order;
 * - shows errors as a toast and exposes them as `error`.
 */
export function useQuery<T>(fetcher: () => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<QueryState<T>>({ data: undefined, error: null, loading: true })
  const fetcherRef = useRef(fetcher)
  const latestRequest = useRef(0)

  // Always call the newest fetcher (it closes over the current props/filters).
  useEffect(() => {
    fetcherRef.current = fetcher
  })

  const reload = useCallback(async () => {
    const request = ++latestRequest.current
    try {
      const data = await fetcherRef.current()
      if (request === latestRequest.current) setState({ data, error: null, loading: false })
    } catch (error) {
      if (request !== latestRequest.current) return
      setState(previous => ({ ...previous, error: errorMessage(error), loading: false }))
      // Same id = same toast, so a failing poll doesn't stack up dozens of identical toasts.
      toast.error(errorMessage(error), { id: errorMessage(error) })
    }
  }, [])

  // The caller decides when to refetch: `deps` works exactly like a useEffect dependency list,
  // which the linter can't verify for a list passed in from outside.
  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    setState(previous => ({ ...previous, loading: true }))
    void reload()
  }, deps)
  /* eslint-enable react-hooks/exhaustive-deps */

  return { ...state, reload }
}
