import { useCallback, useEffect, useState } from 'react'

interface AsyncState<T> {
  /** undefined until the first successful load */
  data: T | undefined
  /** the last failure, cleared by the next success */
  error: unknown
}

/**
 * Run an async function (usually a query from lib/api.ts) and keep its latest result.
 *
 *   const contests = useAsync(useCallback(() => listContests(), []))
 *   if (contests.data) ... else if (contests.error) ... else <Skeleton />
 *
 * Pass a memoised function: the query re-runs whenever that function changes.
 * `reload()` re-runs it and keeps showing the current data meanwhile (no skeleton flash).
 */
export function useAsync<T>(fn: () => Promise<T>) {
  const [state, setState] = useState<AsyncState<T>>({ data: undefined, error: undefined })
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let cancelled = false // ignore results that arrive after unmount or a newer request
    fn().then(
      data => {
        if (!cancelled) setState({ data, error: undefined })
      },
      (error: unknown) => {
        if (!cancelled) setState(s => ({ data: s.data, error }))
      },
    )
    return () => {
      cancelled = true
    }
  }, [fn, version])

  const reload = useCallback(() => setVersion(v => v + 1), [])

  return { ...state, reload }
}
