-- =============================================================================
-- Row Level Security
-- =============================================================================
-- The browser talks to Postgres directly (via PostgREST), so RLS *is* the API's
-- authorization layer. Rules of thumb used here:
--   * Participants can read published contests; problems only once the contest has
--     started AND they have joined; only SAMPLE test cases; only THEIR submissions.
--   * Nobody inserts submissions directly - only through public.submit_code(), which
--     validates and enqueues atomically.
--   * Admins (profiles.is_admin) can do everything through the admin console.
--   * The judge worker does not use RLS at all: it has its own role with access to a
--     handful of SECURITY DEFINER functions (see the queue migration).
--
-- Policies call helper functions wrapped in (select ...) so Postgres evaluates them
-- once per statement (initPlan) instead of once per row.
-- =============================================================================

-- Can the current user see the problems of this contest?
create function public.can_view_contest_problems(p_contest_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
      or exists (
           select 1
           from public.contests c
           join public.contest_participants cp
             on cp.contest_id = c.id and cp.user_id = auth.uid()
           where c.id = p_contest_id
             and c.is_published
             and c.starts_at <= now()
         );
$$;

alter table public.profiles             enable row level security;
alter table public.contests             enable row level security;
alter table public.problems             enable row level security;
alter table public.test_cases           enable row level security;
alter table public.contest_participants enable row level security;
alter table public.submissions          enable row level security;

-- Explicit grants (don't rely on platform defaults). RLS then filters rows.
revoke all on public.profiles, public.contests, public.problems, public.test_cases,
              public.contest_participants, public.submissions
  from anon, authenticated;

grant select on public.profiles, public.contests, public.problems, public.test_cases,
                public.contest_participants, public.submissions
  to authenticated;
grant insert, update, delete on public.contests, public.problems, public.test_cases to authenticated;
grant insert, delete on public.contest_participants to authenticated;
-- Users may only ever change their display name - never is_admin.
grant update (display_name) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- profiles: names are public to signed-in users (leaderboard); edit only your own
-- ---------------------------------------------------------------------------
create policy "profiles: signed-in users can read"
  on public.profiles for select to authenticated
  using (true);

create policy "profiles: users update their own"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- contests
-- ---------------------------------------------------------------------------
create policy "contests: read published (admins read all)"
  on public.contests for select to authenticated
  using (is_published or (select public.is_admin()));

create policy "contests: admins insert"
  on public.contests for insert to authenticated
  with check ((select public.is_admin()));

create policy "contests: admins update"
  on public.contests for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "contests: admins delete"
  on public.contests for delete to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- problems: hidden until the contest starts and you've joined
-- ---------------------------------------------------------------------------
create policy "problems: participants of started contests (admins all)"
  on public.problems for select to authenticated
  using (public.can_view_contest_problems(contest_id));

create policy "problems: admins insert"
  on public.problems for insert to authenticated
  with check ((select public.is_admin()));

create policy "problems: admins update"
  on public.problems for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "problems: admins delete"
  on public.problems for delete to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- test_cases: participants only ever see samples
-- ---------------------------------------------------------------------------
create policy "test_cases: samples for participants (admins all)"
  on public.test_cases for select to authenticated
  using (
    (select public.is_admin())
    or (
      is_sample
      and exists (
        select 1 from public.problems p
        where p.id = test_cases.problem_id
          and public.can_view_contest_problems(p.contest_id)
      )
    )
  );

create policy "test_cases: admins insert"
  on public.test_cases for insert to authenticated
  with check ((select public.is_admin()));

create policy "test_cases: admins update"
  on public.test_cases for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "test_cases: admins delete"
  on public.test_cases for delete to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- contest_participants
-- ---------------------------------------------------------------------------
create policy "participants: visible for published contests"
  on public.contest_participants for select to authenticated
  using (
    (select public.is_admin())
    or exists (select 1 from public.contests c where c.id = contest_id and c.is_published)
  );

create policy "participants: join an open published contest"
  on public.contest_participants for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.contests c
      where c.id = contest_id and c.is_published and c.ends_at > now()
    )
  );

create policy "participants: admins remove"
  on public.contest_participants for delete to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- submissions: read your own. Writes only via submit_code() / the judge.
-- ---------------------------------------------------------------------------
create policy "submissions: read own (admins all)"
  on public.submissions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Helper functions are internal - don't expose them to anonymous callers.
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.can_view_contest_problems(uuid) from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.can_view_contest_problems(uuid) to authenticated;
