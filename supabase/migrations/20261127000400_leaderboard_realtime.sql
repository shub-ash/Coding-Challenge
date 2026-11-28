-- =============================================================================
-- Leaderboard + Realtime
-- =============================================================================
-- contest_solves holds one row per (contest, user, problem) for the FIRST accepted
-- 'submit'. It is maintained by a trigger on submissions, so the leaderboard is a cheap
-- aggregate over a tiny table instead of a scan over every submission.
--
-- Fairness: solved_at is when the participant SUBMITTED (submissions.created_at), not
-- when the judge finished. If the queue backs up during a rush, nobody is penalised for
-- waiting on our infrastructure.
-- =============================================================================

create table public.contest_solves (
  contest_id     uuid not null references public.contests (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  problem_id     uuid not null references public.problems (id) on delete cascade,
  submission_id  uuid not null references public.submissions (id) on delete cascade,
  solved_at      timestamptz not null,
  wrong_attempts integer not null default 0,
  primary key (contest_id, user_id, problem_id)
);

create index contest_solves_contest_idx on public.contest_solves (contest_id);

alter table public.contest_solves enable row level security;
revoke all on public.contest_solves from anon, authenticated;
grant select on public.contest_solves to authenticated;

create policy "contest_solves: visible for published contests"
  on public.contest_solves for select to authenticated
  using (
    (select public.is_admin())
    or exists (select 1 from public.contests c where c.id = contest_id and c.is_published)
  );

create function public.record_contest_solve()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wrong integer;
begin
  -- Count failed submits before this one (internal errors are our fault, not theirs).
  select count(*) into v_wrong
  from public.submissions s
  where s.user_id = new.user_id
    and s.problem_id = new.problem_id
    and s.kind = 'submit'
    and s.created_at < new.created_at
    and s.status in ('wrong_answer', 'time_limit_exceeded', 'memory_limit_exceeded',
                     'runtime_error', 'compilation_error');

  insert into public.contest_solves (contest_id, user_id, problem_id, submission_id, solved_at, wrong_attempts)
  values (new.contest_id, new.user_id, new.problem_id, new.id, new.created_at, v_wrong)
  -- Jobs can finish out of order (retries, parallel workers). Keep the EARLIEST accepted submit.
  on conflict (contest_id, user_id, problem_id) do update
    set submission_id  = excluded.submission_id,
        solved_at      = excluded.solved_at,
        wrong_attempts = excluded.wrong_attempts
    where excluded.solved_at < public.contest_solves.solved_at;

  return new;
end;
$$;

revoke execute on function public.record_contest_solve() from public, anon, authenticated;

create trigger submissions_record_solve
  after update of status on public.submissions
  for each row
  when (new.kind = 'submit' and new.status = 'accepted' and old.status is distinct from 'accepted')
  execute function public.record_contest_solve();

-- ---------------------------------------------------------------------------
-- Leaderboard view
--   Ranking: most problems solved, then earliest time of the last solve
--   ("who completed the challenge first"). Ties share a rank.
--   security_invoker = true -> the caller's RLS applies (no privilege escalation via the view).
-- ---------------------------------------------------------------------------
create view public.leaderboard
with (security_invoker = true)
as
with per_user as (
  select
    cp.contest_id,
    cp.user_id,
    count(cs.problem_id)::integer            as solved_count,
    max(cs.solved_at)                         as last_solved_at,
    coalesce(sum(cs.wrong_attempts), 0)::integer as wrong_attempts
  from public.contest_participants cp
  left join public.contest_solves cs
    on cs.contest_id = cp.contest_id and cs.user_id = cp.user_id
  group by cp.contest_id, cp.user_id
)
select
  rank() over (
    partition by pu.contest_id
    order by pu.solved_count desc, pu.last_solved_at asc nulls last
  )::integer                                                     as rank,
  pu.contest_id,
  pu.user_id,
  pr.display_name,
  pu.solved_count,
  pu.wrong_attempts,
  pu.last_solved_at,
  case when pu.last_solved_at is null then null
       else extract(epoch from pu.last_solved_at - c.starts_at)::integer
  end                                                            as finish_time_secs
from per_user pu
join public.profiles pr on pr.id = pu.user_id
join public.contests c on c.id = pu.contest_id;

grant select on public.leaderboard to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime
--   submissions    -> a participant watches their own submission go queued -> running -> verdict
--                     (RLS applies to Realtime too, so they only receive their own rows)
--   contest_solves -> every participant's leaderboard refreshes when anyone solves something
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.submissions;
alter publication supabase_realtime add table public.contest_solves;
