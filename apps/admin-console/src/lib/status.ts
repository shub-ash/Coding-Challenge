import type { SubmissionStatus } from './supabase'

export const STATUS_INFO: Record<SubmissionStatus, { label: string; tone: 'pending' | 'success' | 'error' | 'warning' }> = {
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

export const SUBMISSION_STATUSES = Object.keys(STATUS_INFO) as SubmissionStatus[]

export function isSubmissionStatus(value: string): value is SubmissionStatus {
  return value in STATUS_INFO
}
