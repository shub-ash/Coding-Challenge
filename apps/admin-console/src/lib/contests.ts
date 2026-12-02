import { z } from 'zod'
import { fromDatetimeLocal } from './format'
import type { Contest } from './supabase'

/** Where a contest is in its life cycle, as participants experience it. */
export type ContestPhase = 'draft' | 'upcoming' | 'live' | 'ended'

export function contestPhase(contest: Pick<Contest, 'is_published' | 'starts_at' | 'ends_at'>, now = Date.now()): ContestPhase {
  if (!contest.is_published) return 'draft'
  if (now < Date.parse(contest.starts_at)) return 'upcoming'
  if (now < Date.parse(contest.ends_at)) return 'live'
  return 'ended'
}

/**
 * Only contests nobody can be competing in may be deleted. The contests delete RLS policy
 * enforces the same rule; this just decides whether to show the button.
 */
export function canDeleteContest(phase: ContestPhase) {
  return phase === 'draft' || phase === 'ended'
}

/**
 * Contest details form. Times are the raw values of <input type="datetime-local"> (local time);
 * `toContestRow` converts them to ISO timestamps for the database.
 * The limits mirror the CHECK constraints in the schema, so users see friendly errors first.
 */
export const contestFormSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(200, 'At most 200 characters'),
    description: z.string().max(20_000, 'At most 20,000 characters'),
    starts_at: z.string().min(1, 'Pick a start time'),
    ends_at: z.string().min(1, 'Pick an end time'),
  })
  .refine(v => !v.starts_at || !v.ends_at || new Date(v.ends_at) > new Date(v.starts_at), {
    path: ['ends_at'],
    message: 'The contest must end after it starts',
  })

export type ContestFormValues = z.input<typeof contestFormSchema>

export function toContestRow(values: z.output<typeof contestFormSchema>) {
  return {
    title: values.title,
    description: values.description,
    starts_at: fromDatetimeLocal(values.starts_at),
    ends_at: fromDatetimeLocal(values.ends_at),
  }
}
