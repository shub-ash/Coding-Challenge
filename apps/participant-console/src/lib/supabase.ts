import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { env } from './env'

export const supabase = createClient<Database>(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
})

export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']
export type Views<T extends keyof Database['public']['Views']> = Database['public']['Views'][T]['Row']

export type Contest = Tables<'contests'>
export type Problem = Tables<'problems'>
export type TestCase = Tables<'test_cases'>
export type Submission = Tables<'submissions'>
export type Profile = Tables<'profiles'>
export type LeaderboardRow = Views<'leaderboard'>

export type SubmissionStatus =
  | 'queued'
  | 'running'
  | 'accepted'
  | 'wrong_answer'
  | 'time_limit_exceeded'
  | 'memory_limit_exceeded'
  | 'runtime_error'
  | 'compilation_error'
  | 'internal_error'

/** Shape of each entry in submissions.results (written by the judge worker). */
export interface TestResult {
  index: number
  label: string
  status: Exclude<SubmissionStatus, 'queued' | 'running'>
  hidden: boolean
  time_ms: number | null
  memory_kb: number | null
  message?: string
  input?: string
  expected_output?: string | null
  stdout?: string
  stderr?: string
}

/** Turn a PostgREST / RPC error into something worth showing a user. */
export function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) return String((error as { message: unknown }).message)
  return 'Something went wrong'
}
