-- =============================================================================
-- Submission queue (Supabase Queues / pgmq) + the judge worker's API
-- =============================================================================
--
--   browser ── rpc submit_code() ──► INSERT submission + pgmq.send()   (one transaction)
--                                              │
--   worker  ── judge.claim_jobs() ◄────────────┘  read_with_poll + visibility timeout
--   worker  ── judge.complete_job()  UPDATE submission + pgmq.archive()  (one transaction)
--
-- Why the queue lives in Postgres:
--   * The insert and the enqueue commit or roll back together. With an external broker
--     (SQS, Redis, RabbitMQ) you'd need an outbox pattern to avoid "row saved but job
--     never queued" (or the reverse).
--   * One less service to run/pay for. pgmq comfortably handles thousands of msgs/sec,
--     far beyond what code execution throughput will ever be here.
--
-- Delivery semantics: at-least-once. A message read by a worker is invisible for
-- `visibility timeout` seconds; if the worker crashes (or its droplet is scaled in) the
-- message simply reappears and another worker picks it up. Duplicate processing is
-- harmless because complete_job() only updates rows that are still 'running'.
-- =============================================================================

create extension if not exists pgmq;

select pgmq.create('code_runs');

-- ---------------------------------------------------------------------------
-- submit_code(): the ONLY way to create a submission
-- ---------------------------------------------------------------------------
create function public.submit_code(
  p_problem_id   uuid,
  p_language     text,
  p_source_code  text,
  p_kind         text default 'submit',
  p_custom_input text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id        uuid := auth.uid();
  v_is_admin       boolean := public.is_admin();
  v_problem        public.problems%rowtype;
  v_contest        public.contests%rowtype;
  v_recent_count   integer;
  v_inflight_count integer;
  v_submission_id  uuid;
begin
  if v_user_id is null then
    raise exception 'You must be signed in' using errcode = '28000';
  end if;

  if p_kind not in ('run', 'submit') then
    raise exception 'kind must be "run" or "submit"' using errcode = '22023';
  end if;

  if p_source_code is null or octet_length(p_source_code) = 0 then
    raise exception 'Source code is empty' using errcode = '22023';
  end if;

  if octet_length(p_source_code) > 65536 then
    raise exception 'Source code is larger than 64 KB' using errcode = '22023';
  end if;

  if p_custom_input is not null and p_kind <> 'run' then
    raise exception 'Custom input is only allowed for runs' using errcode = '22023';
  end if;

  select * into v_problem from public.problems where id = p_problem_id;
  if not found then
    raise exception 'Problem not found' using errcode = 'P0002';
  end if;

  select * into v_contest from public.contests where id = v_problem.contest_id;

  if not (p_language = any (v_problem.allowed_languages)) then
    raise exception 'Language "%" is not allowed for this problem', p_language using errcode = '22023';
  end if;

  -- Admins can always run/submit (to validate test cases before a contest goes live).
  if not v_is_admin then
    if not v_contest.is_published or now() < v_contest.starts_at then
      raise exception 'This contest has not started yet' using errcode = '42501';
    end if;

    if p_kind = 'submit' and now() >= v_contest.ends_at then
      raise exception 'This contest has ended - you can still use Run to practice' using errcode = '42501';
    end if;

    if not exists (
      select 1 from public.contest_participants
      where contest_id = v_contest.id and user_id = v_user_id
    ) then
      raise exception 'Join the contest before submitting' using errcode = '42501';
    end if;

    -- Rate limiting. The advisory lock serialises concurrent requests from the same user
    -- so the counts below can't be raced (two tabs, a script, a double click...).
    perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

    select count(*) into v_recent_count
    from public.submissions
    where user_id = v_user_id and created_at > now() - interval '1 minute';

    if v_recent_count >= 10 then
      raise exception 'Too many submissions - please wait a minute' using errcode = '53400';
    end if;

    select count(*) into v_inflight_count
    from public.submissions
    where user_id = v_user_id and status in ('queued', 'running');

    if v_inflight_count >= 3 then
      raise exception 'You already have 3 submissions being judged - wait for them to finish' using errcode = '53400';
    end if;
  end if;

  insert into public.submissions (user_id, contest_id, problem_id, kind, language, source_code, custom_input)
  values (v_user_id, v_contest.id, v_problem.id, p_kind, p_language, p_source_code, p_custom_input)
  returning id into v_submission_id;

  -- Same transaction as the insert: both happen or neither does.
  perform pgmq.send('code_runs', jsonb_build_object('submission_id', v_submission_id));

  return v_submission_id;
end;
$$;

revoke execute on function public.submit_code(uuid, text, text, text, text) from public, anon;
grant execute on function public.submit_code(uuid, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Queue statistics (admin dashboard + autoscaler edge function)
-- ---------------------------------------------------------------------------
create function public.queue_stats()
returns table (
  queued             bigint,
  running            bigint,
  oldest_queued_secs integer,
  judged_last_5_min  bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_admin() or coalesce(auth.jwt() ->> 'role', '') = 'service_role') then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  return query
  select
    (select count(*) from public.submissions s where s.status = 'queued'),
    (select count(*) from public.submissions s where s.status = 'running'),
    (select extract(epoch from now() - min(s.created_at))::integer
       from public.submissions s where s.status = 'queued'),
    (select count(*) from public.submissions s where s.finished_at > now() - interval '5 minutes');
end;
$$;

revoke execute on function public.queue_stats() from public, anon;
grant execute on function public.queue_stats() to authenticated, service_role;

-- =============================================================================
-- Judge worker API
-- =============================================================================
-- The worker connects with its own Postgres role, judge_worker, which can ONLY execute
-- the functions in the `judge` schema. If a sandbox escape ever compromised a worker
-- droplet, the attacker would hold credentials that can claim jobs and write verdicts -
-- not read user data, not drop tables, not mint admins.
--
-- The role is created NOLOGIN here. Each environment enables login with its own secret:
--   alter role judge_worker with login password '<strong random password>';
-- (seed.sql does this for local development only.)
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'judge_worker') then
    create role judge_worker nologin noinherit;
  end if;
end;
$$;

create schema judge;
revoke all on schema judge from public;
grant usage on schema judge to judge_worker;

-- Claim up to p_max_jobs jobs. Long-polls for up to p_poll_seconds when the queue is
-- empty, so idle workers don't hammer the database.
create function judge.claim_jobs(
  p_max_jobs           integer,
  p_visibility_timeout integer default 120,
  p_poll_seconds       integer default 5,
  p_max_attempts       integer default 3
)
returns table (
  msg_id          bigint,
  attempt         integer,
  submission_id   uuid,
  kind            text,
  language        text,
  source_code     text,
  custom_input    text,
  time_limit_ms   integer,
  memory_limit_mb integer,
  tests           jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  m   record;
  sub public.submissions%rowtype;
begin
  for m in
    select * from pgmq.read_with_poll('code_runs', p_visibility_timeout, p_max_jobs, p_poll_seconds, 250)
  loop
    select * into sub
    from public.submissions s
    where s.id = (m.message ->> 'submission_id')::uuid
    for update;

    -- Already judged (duplicate delivery) or deleted: just drop the message.
    if not found or sub.status not in ('queued', 'running') then
      perform pgmq.delete('code_runs', m.msg_id);
      continue;
    end if;

    -- Poison message protection: give up after N deliveries.
    if m.read_ct > p_max_attempts then
      update public.submissions s
      set status = 'internal_error',
          error = format('Gave up after %s attempts. Last error: %s', p_max_attempts, coalesce(sub.error, 'worker timed out')),
          finished_at = clock_timestamp()
      where s.id = sub.id;
      perform pgmq.archive('code_runs', m.msg_id);
      continue;
    end if;

    -- clock_timestamp(), not now(): now() is the transaction start, which can be up to
    -- p_poll_seconds earlier because read_with_poll waited inside this transaction.
    update public.submissions s
    set status = 'running', started_at = clock_timestamp(), attempts = m.read_ct
    where s.id = sub.id;

    return query
    select
      m.msg_id,
      m.read_ct,
      sub.id,
      sub.kind,
      sub.language,
      sub.source_code,
      sub.custom_input,
      p.time_limit_ms,
      p.memory_limit_mb,
      coalesce(
        (select jsonb_agg(
                  jsonb_build_object(
                    'id', t.id,
                    'input', t.input,
                    'expected_output', t.expected_output,
                    'is_sample', t.is_sample
                  )
                  order by t.is_sample desc, t.position, t.created_at
                )
         from public.test_cases t
         where t.problem_id = sub.problem_id
           and (sub.kind = 'submit' or t.is_sample)),
        '[]'::jsonb
      )
    from public.problems p
    where p.id = sub.problem_id;
  end loop;
end;
$$;

-- Heartbeat: long-running jobs push their visibility timeout forward so they aren't
-- handed to a second worker while still being processed.
create function judge.extend_job(p_msg_id bigint, p_visibility_timeout integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pgmq.set_vt('code_runs', p_msg_id, p_visibility_timeout);
end;
$$;

-- Write the verdict and acknowledge the message - atomically.
create function judge.complete_job(
  p_msg_id         bigint,
  p_submission_id  uuid,
  p_status         text,
  p_passed_count   integer,
  p_total_count    integer,
  p_results        jsonb,
  p_compile_output text,
  p_max_time_ms    integer,
  p_max_memory_kb  integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  if p_status not in ('accepted', 'wrong_answer', 'time_limit_exceeded', 'memory_limit_exceeded',
                      'runtime_error', 'compilation_error', 'internal_error') then
    raise exception 'Invalid final status %', p_status using errcode = '22023';
  end if;

  update public.submissions
  set status         = p_status,
      passed_count   = p_passed_count,
      total_count    = p_total_count,
      results        = coalesce(p_results, '[]'::jsonb),
      compile_output = left(p_compile_output, 16384),
      max_time_ms    = p_max_time_ms,
      max_memory_kb  = p_max_memory_kb,
      error          = null,
      finished_at    = now()
  where id = p_submission_id
    and status = 'running';   -- idempotency guard: first writer wins

  get diagnostics v_updated = row_count;

  -- Archive (rather than delete) keeps a replayable history in pgmq.a_code_runs.
  perform pgmq.archive('code_runs', p_msg_id);

  return v_updated > 0;
end;
$$;

-- Transient failure (e.g. Piston restarting): put the job back with a delay.
create function judge.release_job(
  p_msg_id         bigint,
  p_submission_id  uuid,
  p_error          text,
  p_retry_in_secs  integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.submissions
  set status = 'queued', error = left(p_error, 2000)
  where id = p_submission_id and status = 'running';

  perform pgmq.set_vt('code_runs', p_msg_id, greatest(p_retry_in_secs, 0));
end;
$$;

revoke all on all functions in schema judge from public;
grant execute on all functions in schema judge to judge_worker;
