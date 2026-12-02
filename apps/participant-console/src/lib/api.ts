// Every server call the participant console makes, in one place.
//
// Each function throws on failure (PostgREST / RPC errors carry a readable `message`;
// show it with errorMessage()), so callers can use try/catch or the useAsync hook.
//
// Row Level Security shapes every result - keep it in mind when reading these:
//   * contests:   published ones only.
//   * problems:   [] until the contest has started AND you have joined it.
//   * test_cases: sample tests only.
//   * submissions: only your own rows.
import type { Language } from './languages'
import { supabase, type Contest, type LeaderboardRow, type Problem, type Submission, type TestCase } from './supabase'

// ---------------------------------------------------------------------------
// Contests
// ---------------------------------------------------------------------------

export async function listContests(): Promise<Contest[]> {
  const { data, error } = await supabase.from('contests').select('*').eq('is_published', true).order('starts_at')
  if (error) throw error
  return data
}

export async function getContest(contestId: string): Promise<Contest | null> {
  const { data, error } = await supabase.from('contests').select('*').eq('id', contestId).maybeSingle()
  if (error) throw error
  return data
}

/** Ids of the contests the user has joined. (RLS shows everyone's rows, so filter by user.) */
export async function listJoinedContestIds(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase.from('contest_participants').select('contest_id').eq('user_id', userId)
  if (error) throw error
  return new Set(data.map(row => row.contest_id))
}

export async function hasJoined(contestId: string, userId: string): Promise<boolean> {
  const { count, error } = await supabase
    .from('contest_participants')
    .select('contest_id', { count: 'exact', head: true })
    .eq('contest_id', contestId)
    .eq('user_id', userId)
  if (error) throw error
  return (count ?? 0) > 0
}

/** user_id defaults to auth.uid() in the database. Allowed until the contest ends. */
export async function joinContest(contestId: string): Promise<void> {
  const { error } = await supabase.from('contest_participants').insert({ contest_id: contestId })
  if (!error) return
  if (error.code === '23505') return // unique violation: already joined (e.g. in another tab)
  if (error.code === '42501') throw new Error('This contest is closed for joining.') // RLS check failed
  throw error
}

// ---------------------------------------------------------------------------
// Problems
// ---------------------------------------------------------------------------

export type ProblemSummary = Pick<Problem, 'id' | 'title' | 'position'>

/** Empty until the contest has started and the user has joined (RLS). */
export async function listProblems(contestId: string): Promise<ProblemSummary[]> {
  const { data, error } = await supabase
    .from('problems')
    .select('id, title, position')
    .eq('contest_id', contestId)
    .order('position')
    .order('created_at')
  if (error) throw error
  return data
}

export async function getProblem(problemId: string): Promise<Problem | null> {
  const { data, error } = await supabase.from('problems').select('*').eq('id', problemId).maybeSingle()
  if (error) throw error
  return data
}

export async function getProblemAccessState(
  problemId: string,
  userId: string,
): Promise<{ violationCount: number; isLocked: boolean }> {
  const { data, error } = await supabase
    .from('problem_access_violations')
    .select('event_id')
    .eq('problem_id', problemId)
    .eq('user_id', userId)
  if (error) throw error
  return { violationCount: data.length, isLocked: data.length >= 5 }
}

export async function recordProblemAccessViolation(problemId: string, eventId: string) {
  const { data, error } = await supabase.rpc('record_problem_access_violation', {
    p_problem_id: problemId,
    p_event_id: eventId,
  })
  if (error) throw error
  const state = data[0]
  if (!state) throw new Error('The server did not return the problem access state.')
  return { violationCount: state.violation_count, isLocked: state.is_locked }
}

export async function listSampleTests(problemId: string): Promise<TestCase[]> {
  const { data, error } = await supabase
    .from('test_cases')
    .select('*')
    .eq('problem_id', problemId)
    .eq('is_sample', true)
    .order('position')
    .order('created_at')
  if (error) throw error
  return data
}

/** Problems the user has an accepted *submit* (not run) for. */
export async function listSolvedProblemIds(contestId: string, userId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('submissions')
    .select('problem_id')
    .eq('contest_id', contestId)
    .eq('user_id', userId)
    .eq('kind', 'submit')
    .eq('status', 'accepted')
  if (error) throw error
  return new Set(data.map(row => row.problem_id))
}

// ---------------------------------------------------------------------------
// Submissions
// ---------------------------------------------------------------------------

export type SubmissionKind = 'run' | 'submit'

export type SubmissionSummary = Pick<
  Submission,
  'id' | 'kind' | 'language' | 'status' | 'passed_count' | 'total_count' | 'created_at'
>

/** The user's latest submissions for a problem (newest first). Light columns only. */
export async function listMySubmissions(problemId: string, userId: string): Promise<SubmissionSummary[]> {
  const { data, error } = await supabase
    .from('submissions')
    .select('id, kind, language, status, passed_count, total_count, created_at')
    .eq('problem_id', problemId)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw error
  return data
}

export async function getSubmission(submissionId: string): Promise<Submission | null> {
  const { data, error } = await supabase.from('submissions').select('*').eq('id', submissionId).maybeSingle()
  if (error) throw error
  return data
}

export interface SubmitCodeArgs {
  problemId: string
  language: Language
  sourceCode: string
  kind: SubmissionKind
  /** Extra stdin for a run (the judge adds it as a "Custom input" test). Not allowed for submits. */
  customInput?: string
}

/**
 * Queue code for judging and return the new submission id. The database validates
 * everything (joined? contest open? rate limits?) and raises readable errors.
 */
export async function submitCode({ problemId, language, sourceCode, kind, customInput }: SubmitCodeArgs): Promise<string> {
  const { data, error } = await supabase.rpc('submit_code', {
    p_problem_id: problemId,
    p_language: language,
    p_source_code: sourceCode,
    p_kind: kind,
    p_custom_input: kind === 'run' ? customInput : undefined,
  })
  if (error) throw error
  return data
}

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------

export async function getLeaderboard(contestId: string): Promise<LeaderboardRow[]> {
  const { data, error } = await supabase
    .from('leaderboard')
    .select('*')
    .eq('contest_id', contestId)
    .order('rank')
    .order('display_name')
  if (error) throw error
  return data
}
