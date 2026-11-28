// Small formatting helpers shared by the pages. All dates are shown in the browser's time zone.

const dateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' })

export const LOCAL_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

/** "27 Nov 2026, 10:45" (or an em dash for missing values). */
export function formatDateTime(iso: string | null | undefined): string {
  return iso ? dateTimeFormat.format(new Date(iso)) : '—'
}

/** Just the time for today's events, date + time for older ones (activity tables). */
export function formatTimestamp(iso: string): string {
  const date = new Date(iso)
  const isToday = date.toDateString() === new Date().toDateString()
  return isToday ? timeFormat.format(date) : dateTimeFormat.format(date)
}

/** Milliseconds between two timestamps, or null if either is missing. */
export function msBetween(from: string | null, to: string | null): number | null {
  if (!from || !to) return null
  return new Date(to).getTime() - new Date(from).getTime()
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 850 ms · 3.2 s · 4m 05s · 1h 02m 10s */
export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—'
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  const total = Math.round(ms / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return hours > 0 ? `${hours}h ${pad(minutes)}m ${pad(seconds)}s` : `${minutes}m ${pad(seconds)}s`
}

/** 12.4 MB */
export function formatMemory(kb: number | null | undefined): string {
  if (kb === null || kb === undefined) return '—'
  return kb < 1024 ? `${kb} KB` : `${(kb / 1024).toFixed(1)} MB`
}

// <input type="datetime-local"> has no time zone: its value looks like "2026-11-27T14:30" and
// means "local time". The database stores timestamptz, so we convert at the edges.

/** ISO timestamp -> "YYYY-MM-DDTHH:mm" in local time. */
export function toDatetimeLocal(iso: string): string {
  const date = new Date(iso)
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return shifted.toISOString().slice(0, 16)
}

/** "YYYY-MM-DDTHH:mm" (local time) -> ISO timestamp in UTC. */
export function fromDatetimeLocal(value: string): string {
  return new Date(value).toISOString()
}
