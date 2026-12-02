-- =============================================================================
-- Lock a participant out of a problem after five reported focus/full-screen exits
-- =============================================================================

create table public.problem_access_violations (
  event_id   uuid primary key,
  problem_id uuid not null references public.problems (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  occurred_at timestamptz not null default now()
);

create index problem_access_violations_user_problem_idx
  on public.problem_access_violations (user_id, problem_id);

alter table public.problem_access_violations enable row level security;
revoke all on public.problem_access_violations from anon, authenticated;
grant select on public.problem_access_violations to authenticated;

create policy "problem access violations: users read own, admins read all"
  on public.problem_access_violations for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create function public.is_problem_access_locked(p_problem_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) >= 5
  from public.problem_access_violations v
  where v.problem_id = p_problem_id
    and v.user_id = (select auth.uid());
$$;

revoke execute on function public.is_problem_access_locked(uuid) from public, anon;
grant execute on function public.is_problem_access_locked(uuid) to authenticated;

create function public.record_problem_access_violation(p_problem_id uuid, p_event_id uuid)
returns table (violation_count integer, is_locked boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_count integer;
begin
  if v_user_id is null then
    raise exception 'You must be signed in' using errcode = '28000';
  end if;

  if p_event_id is null then
    raise exception 'An event id is required' using errcode = '22023';
  end if;

  if public.is_admin() then
    return query select 0, false;
    return;
  end if;

  if not exists (
    select 1
    from public.problems p
    join public.contests c on c.id = p.contest_id
    join public.contest_participants cp on cp.contest_id = c.id and cp.user_id = v_user_id
    where p.id = p_problem_id
      and c.is_published
      and c.starts_at <= now()
  ) then
    raise exception 'You cannot report an event for this problem' using errcode = '42501';
  end if;

  -- Serialize events for this participant/problem so simultaneous focus events cannot
  -- take the count past the threshold or accept an event after the lock is applied.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':' || p_problem_id::text, 0));

  select count(*)::integer into v_count
  from public.problem_access_violations v
  where v.problem_id = p_problem_id and v.user_id = v_user_id;

  if v_count < 5 then
    insert into public.problem_access_violations (event_id, problem_id, user_id)
    values (p_event_id, p_problem_id, v_user_id)
    on conflict (event_id) do nothing;

    select count(*)::integer into v_count
    from public.problem_access_violations v
    where v.problem_id = p_problem_id and v.user_id = v_user_id;
  end if;

  return query select v_count, v_count >= 5;
end;
$$;

revoke execute on function public.record_problem_access_violation(uuid, uuid) from public, anon;
grant execute on function public.record_problem_access_violation(uuid, uuid) to authenticated;

create function public.admin_clear_problem_access_lock(p_problem_id uuid, p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  delete from public.problem_access_violations
  where problem_id = p_problem_id and user_id = p_user_id;

  return found;
end;
$$;

revoke execute on function public.admin_clear_problem_access_lock(uuid, uuid) from public, anon;
grant execute on function public.admin_clear_problem_access_lock(uuid, uuid) to authenticated;

drop policy "problems: participants of started contests (admins all)" on public.problems;

create policy "problems: participants of started contests (admins all)"
  on public.problems for select to authenticated
  using (
    (select public.is_admin())
    or (
      public.can_view_contest_problems(contest_id)
      and not (select public.is_problem_access_locked(id))
    )
  );

create function public.reject_locked_problem_submission()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_admin() and public.is_problem_access_locked(new.problem_id) then
    raise exception 'You are locked out of this problem. Contact the contest administrator.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke execute on function public.reject_locked_problem_submission() from public, anon, authenticated;

create trigger submissions_reject_locked_problem
  before insert on public.submissions
  for each row execute function public.reject_locked_problem_submission();

alter publication supabase_realtime add table public.problem_access_violations;
