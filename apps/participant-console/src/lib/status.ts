import type { Submission, SubmissionStatus, TestResult } from './supabase'

export type StatusTone = 'pending' | 'success' | 'error' | 'warning'

export const STATUS_INFO: Record<SubmissionStatus, { label: string; tone: StatusTone }> = {
  queued: { label: 'Queued', tone: 'pending' },
  running: { label: 'Running', tone: 'pending' },
  accepted: { label: 'Accepted', tone: 'success' },
  wrong_answer: { label: 'Wrong Answer', tone: 'error' },
  time_limit_exceeded: { label: 'Time Limit Exceeded', tone: 'warning' },
  memory_limit_exceeded: { label: 'Memory Limit Exceeded', tone: 'warning' },
  runtime_error: { label: 'Runtime Error', tone: 'error' },
  compilation_error: { label: 'Compilation Error', tone: 'error' },
  internal_error: { label: 'Internal Error', tone: 'warning' },
}

export const isFinal = (s: string) => s !== 'queued' && s !== 'running'

/** STATUS_INFO for a raw status string from the database (falls back gracefully). */
export function statusInfo(status: string): { label: string; tone: StatusTone } {
  return STATUS_INFO[status as SubmissionStatus] ?? { label: status, tone: 'warning' }
}

/** Tailwind classes per tone, shared by badges and per-test verdicts. */
export const TONE_CLASSES: Record<StatusTone, { badge: string; text: string }> = {
  pending: { badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300', text: 'text-sky-600 dark:text-sky-400' },
  success: { badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', text: 'text-emerald-600 dark:text-emerald-400' },
  error: { badge: 'bg-red-500/15 text-red-700 dark:text-red-300', text: 'text-red-600 dark:text-red-400' },
  warning: { badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300', text: 'text-amber-600 dark:text-amber-400' },
}

/** submissions.results is jsonb; this is the shape the judge worker writes into it. */
export function getTestResults(submission: Pick<Submission, 'results'>): TestResult[] {
  return Array.isArray(submission.results) ? (submission.results as unknown as TestResult[]) : []
}
