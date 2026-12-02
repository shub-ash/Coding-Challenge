-- =============================================================================
-- Contests can only be deleted when nobody can be competing in them
-- =============================================================================
-- Deleting a contest cascades to its problems, test cases, participants, submissions
-- and leaderboard. Allowed:
--   * drafts         - never visible to participants;
--   * ended contests - results are final, nothing is running.
-- Live and upcoming contests are refused, even for admins, so a mis-click or a buggy
-- script can't wipe an event that is about to start or still running. This guards
-- against accidents, not against a determined admin: to remove an upcoming contest,
-- unpublish it first (it becomes a draft).
--
-- The admin console only shows the delete button for these phases. This policy is what
-- actually enforces the rule, because the browser talks to Postgres directly (RLS is
-- the API). Postgres doesn't raise an error when a policy refuses a delete; the delete
-- just affects 0 rows. So the console asks for the deleted row back and treats an
-- empty result as a refusal.

drop policy "contests: admins delete" on public.contests;

create policy "contests: admins delete drafts and ended"
  on public.contests for delete to authenticated
  using (
    (select public.is_admin())
    and (not is_published or ends_at <= now())
  );
