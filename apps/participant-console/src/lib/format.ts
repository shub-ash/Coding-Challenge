// Small display formatters. All dates come from Postgres as ISO strings (timestamptz).

const pad = (n: number) => String(n).padStart(2, '0')

const dateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const relativeFormat = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' })

/** "2d 3h 4m", "3h 04m 05s", "4m 05s", "12s". Negative durations show as "0s". */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const days = Math.floor(total / 86_400)
  const hours = Math.floor((total % 86_400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60

  if (days > 0) return `${days}d ${hours}h ${minutes}m`
  if (hours > 0) return `${hours}h ${pad(minutes)}m ${pad(seconds)}s`
  if (minutes > 0) return `${minutes}m ${pad(seconds)}s`
  return `${seconds}s`
}

/** Seconds as a stopwatch: 3725 -> "1:02:05". */
export function formatClock(totalSeconds: number): string {
  const secs = Math.max(0, Math.round(totalSeconds))
  return `${Math.floor(secs / 3600)}:${pad(Math.floor((secs % 3600) / 60))}:${pad(secs % 60)}`
}

/** "Nov 27, 2026, 10:30 AM" in the viewer's locale and time zone. */
export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso))
}

/** A start-end window; the browser collapses shared parts ("Nov 27, 2026, 10:00 AM – 12:00 PM"). */
export function formatDateRange(startIso: string, endIso: string): string {
  return dateTimeFormat.formatRange(new Date(startIso), new Date(endIso))
}

/** "just now", "5 min. ago", "3 hr. ago", or the full date for anything older than a day. */
export function formatTimeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((now - new Date(iso).getTime()) / 1000)
  if (seconds < 45) return 'just now'
  if (seconds < 3600) return relativeFormat.format(-Math.round(seconds / 60), 'minute')
  if (seconds < 86_400) return relativeFormat.format(-Math.round(seconds / 3600), 'hour')
  return formatDateTime(iso)
}

export function formatMs(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`
}

export function formatMemory(kb: number): string {
  return kb < 1024 ? `${kb} KB` : `${(kb / 1024).toFixed(1)} MB`
}
