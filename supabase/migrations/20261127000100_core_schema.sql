-- =============================================================================
-- Core schema: profiles, contests, problems, test cases, participants, submissions
-- =============================================================================
-- Design notes
--  * Text columns + CHECK constraints instead of Postgres enums: adding a language or
--    status later is a one-line migration (enums need ALTER TYPE ... ADD VALUE and
--    can't be used in the same transaction).
--  * Every size is bounded (code, inputs, outputs). Unbounded user input is how a
--    "simple" platform gets knocked over.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 50),
  is_admin     boolean not null default false,
  created_at   timestamptz not null default now()
);

comment on column public.profiles.is_admin is
  'Grants access to the admin console. Only settable with SQL / service role (see docs/DEPLOYMENT.md).';

-- Create a profile automatically whenever someone signs up.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(
      coalesce(
        nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
        split_part(new.email, '@', 1),
        'participant'
      ),
      50
    )
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Small helper used by RLS policies. SECURITY DEFINER so it can read profiles
-- regardless of the caller's policies (and to avoid policy recursion).
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

-- Generic updated_at maintenance
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Contests
-- ---------------------------------------------------------------------------
create table public.contests (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 1 and 200),
  description  text not null default '' check (char_length(description) <= 20000),
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  is_published boolean not null default false,
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint contests_valid_window check (ends_at > starts_at)
);

create index contests_starts_at_idx on public.contests (starts_at desc);

create trigger contests_set_updated_at
  before update on public.contests
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Problems
-- ---------------------------------------------------------------------------
create table public.problems (
  id                uuid primary key default gen_random_uuid(),
  contest_id        uuid not null references public.contests (id) on delete cascade,
  title             text not null check (char_length(title) between 1 and 200),
  statement         text not null default '' check (char_length(statement) <= 50000), -- Markdown
  position          integer not null default 0,
  time_limit_ms     integer not null default 2000 check (time_limit_ms between 100 and 10000),
  memory_limit_mb   integer not null default 256 check (memory_limit_mb between 32 and 1024),
  allowed_languages text[] not null default array['javascript', 'typescript', 'python', 'java', 'csharp'],
  -- { "python": "import sys\n...", "java": "public class Main ..." }
  starter_code      jsonb not null default '{}'::jsonb check (jsonb_typeof(starter_code) = 'object'),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint problems_languages_valid check (
    cardinality(allowed_languages) > 0
    and allowed_languages <@ array['javascript', 'typescript', 'python', 'java', 'csharp']
  )
);

create index problems_contest_idx on public.problems (contest_id, position);

create trigger problems_set_updated_at
  before update on public.problems
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Test cases
--   is_sample = true  -> shown to participants in the statement and used by "Run"
--   is_sample = false -> hidden; only the judge (and admins) can read them
-- ---------------------------------------------------------------------------
create table public.test_cases (
  id              uuid primary key default gen_random_uuid(),
  problem_id      uuid not null references public.problems (id) on delete cascade,
  position        integer not null default 0,
  input           text not null default '' check (octet_length(input) <= 1048576),
  expected_output text not null default '' check (octet_length(expected_output) <= 1048576),
  is_sample       boolean not null default false,
  created_at      timestamptz not null default now()
);

create index test_cases_problem_idx on public.test_cases (problem_id, position);

-- ---------------------------------------------------------------------------
-- Contest participants
-- ---------------------------------------------------------------------------
create table public.contest_participants (
  contest_id uuid not null references public.contests (id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  joined_at  timestamptz not null default now(),
  primary key (contest_id, user_id)
);

create index contest_participants_user_idx on public.contest_participants (user_id);

-- ---------------------------------------------------------------------------
-- Submissions
--   kind = 'run'    -> sample tests (+ optional custom stdin). Never affects the leaderboard.
--   kind = 'submit' -> all tests, stops at first failure, counts for the leaderboard.
--
-- Lifecycle: queued -> running -> <final verdict>
--   running -> queued happens when a worker hits a transient failure and releases the job.
-- ---------------------------------------------------------------------------
create table public.submissions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  contest_id     uuid not null references public.contests (id) on delete cascade,
  problem_id     uuid not null references public.problems (id) on delete cascade,
  kind           text not null check (kind in ('run', 'submit')),
  language       text not null check (language in ('javascript', 'typescript', 'python', 'java', 'csharp')),
  source_code    text not null check (octet_length(source_code) between 1 and 65536),
  custom_input   text check (octet_length(custom_input) <= 65536),
  status         text not null default 'queued' check (status in (
                   'queued', 'running',
                   'accepted', 'wrong_answer', 'time_limit_exceeded', 'memory_limit_exceeded',
                   'runtime_error', 'compilation_error', 'internal_error'
                 )),
  passed_count   integer not null default 0,
  total_count    integer not null default 0,
  -- Per-test results written by the judge. Hidden tests never include input/output.
  results        jsonb not null default '[]'::jsonb,
  compile_output text,
  max_time_ms    integer,
  max_memory_kb  integer,
  attempts       integer not null default 0,
  error          text,          -- internal diagnostic (why a job was retried / gave up)
  created_at     timestamptz not null default now(),
  started_at     timestamptz,
  finished_at    timestamptz
);

create index submissions_user_created_idx on public.submissions (user_id, created_at desc);
create index submissions_problem_user_idx on public.submissions (problem_id, user_id, created_at);
create index submissions_contest_created_idx on public.submissions (contest_id, created_at desc);
create index submissions_unfinished_idx on public.submissions (status) where status in ('queued', 'running');
