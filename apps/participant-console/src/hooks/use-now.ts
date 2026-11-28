import { useEffect, useState } from 'react'

/** Current time (ms), refreshed every `intervalMs`. Drives countdowns. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(timer)
  }, [intervalMs])

  return now
}

/**
 * Has `iso` passed yet? Re-renders exactly once, when it does - cheaper than useNow()
 * for big components that only care about a boundary (e.g. "contest has ended").
 */
export function useIsPast(iso: string): boolean {
  const target = new Date(iso).getTime()
  const [now, setNow] = useState(Date.now)
  const past = now >= target

  useEffect(() => {
    if (past) return
    // setTimeout can't wait longer than ~24 days; if we wake up early we just re-schedule.
    const delay = Math.min(target - Date.now() + 50, 2_000_000_000)
    const timer = window.setTimeout(() => setNow(Date.now()), delay)
    return () => window.clearTimeout(timer)
  }, [past, target, now])

  return past
}
