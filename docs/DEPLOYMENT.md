# Deploying to the cloud

This guide takes the project from a fresh GitHub repo to a running platform:

```
GitHub ──(Actions)──► Supabase (DB, auth, realtime, queue, edge function)
                  ├──► GHCR (worker + piston images) ◄── pulled by DigitalOcean droplets
                  └──► Cloudflare Pages (participant + admin consoles)
```

You need accounts on **GitHub, Supabase, DigitalOcean and Cloudflare**, plus a local
checkout with `pnpm install` done in the repo root.

---

## 1. Supabase project

1. Create a project at <https://supabase.com/dashboard>. Choose a region close to where
   your droplets will run, and save the **database password**.
2. Link the project and push the schema:
   ```bash
   pnpm exec supabase login
   pnpm exec supabase link --project-ref <project-ref>
   pnpm exec supabase db push          # applies supabase/migrations/* (never seed.sql)
   ```
3. **Auth settings** (Dashboard → Authentication):
   - *URL Configuration*: set **Site URL** to the participant console URL. Add both console
     URLs to **Redirect URLs** (you'll know them after step 5, so you can come back).
   - *Sign In / Providers → Email*: the built-in email sender is heavily rate-limited.
     For an event, either configure **custom SMTP** or turn **Confirm email** off, so a
     room full of people can sign up at once.
4. Note the **Project URL** and **publishable key** (Dashboard → Project Settings → API Keys).
   The frontends need them.

## 2. The worker's database role

The migrations create a `judge_worker` role with **no login and no table access**.
Enable login for it with a strong password (SQL Editor):

```sql
alter role judge_worker with login password '<long-random-password>';
```

The worker connects through the **Supavisor session pooler**, which is reachable over
IPv4 from DigitalOcean. Dashboard → **Connect** → *Session pooler* shows a string like
`postgresql://postgres.<ref>:[PASSWORD]@aws-0-<region>.pooler.supabase.com:5432/postgres`.
Replace the user with `judge_worker.<ref>`:

```
DATABASE_URL=postgresql://judge_worker.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
```

Quick check from your laptop:
`psql "$DATABASE_URL" -c "select * from judge.claim_jobs(1, 30, 1)"` should return 0 rows,
and `select * from profiles` should fail with *permission denied*. That failure is the point.

> If your pooler refuses the custom role, use the direct host `db.<ref>.supabase.co:5432`
> instead. It is IPv6-only, so enable IPv6 on the droplets (`"ipv6": true` below).

## 3. Your first admin

Sign up through the participant console (or Dashboard → Authentication → Add user), then
run this in the SQL editor:

```sql
update public.profiles set is_admin = true
where id = (select id from auth.users where email = 'you@yourcompany.com');
```

Admins are promoted only with SQL. That's deliberate: there's no UI to escalate privileges,
so there's nothing to secure.

## 4. GitHub repository settings

Push the repo to GitHub, then add these under *Settings → Secrets and variables → Actions*:

| Name | Kind | Used by | Value |
|---|---|---|---|
| `SUPABASE_ACCESS_TOKEN` | secret | deploy-database | <https://supabase.com/dashboard/account/tokens> |
| `SUPABASE_DB_PASSWORD` | secret | deploy-database | project DB password |
| `SUPABASE_PROJECT_REF` | variable | deploy-database | e.g. `abcdefghijklmnopqrst` |
| `SUPABASE_URL` | variable | deploy-frontends | `https://<ref>.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | variable | deploy-frontends | `sb_publishable_…` (public by design) |
| `CLOUDFLARE_API_TOKEN` | secret | deploy-frontends | token with *Cloudflare Pages: Edit* |
| `CLOUDFLARE_ACCOUNT_ID` | secret | deploy-frontends | Cloudflare dashboard sidebar |

Create a `production` environment (*Settings → Environments*) if you want approvals
before deploys. The deploy workflows reference it.

**Images:** run *Build Piston image* and *Deploy worker* once (Actions tab →
*Run workflow*). They publish:

- `ghcr.io/<owner>/coding-platform-piston:latest`
- `ghcr.io/<owner>/coding-platform-worker:latest`

Make both packages **public** (Package settings → Change visibility). They contain no
secrets, and droplets can then pull without credentials. If they must stay private, set
`GHCR_USER`/`GHCR_TOKEN` (a PAT with `read:packages`) in `deploy/.env`.

## 5. Frontends on Cloudflare Pages

Create the two Pages projects once (the dashboard's *Direct Upload* works too):

```bash
pnpm dlx wrangler pages project create coding-platform-participant --production-branch main
pnpm dlx wrangler pages project create coding-platform-admin --production-branch main
```

Then run *Deploy frontends* (or push a change under `apps/`). The sites go live at
`https://coding-platform-participant.pages.dev` and `https://coding-platform-admin.pages.dev`.
Add custom domains in Pages if you like, then go back to step 1.3 and set the auth URLs.

## 6. Worker droplets (DigitalOcean autoscale pool)

1. Render the droplet's user-data (cloud-init). It installs Docker, writes the compose
   file and `.env`, starts the containers, and enables the auto-update timer:
   ```bash
   cp deploy/.env.example deploy/.env      # fill in images + DATABASE_URL
   ./deploy/render-cloud-init.sh deploy/.env > deploy/user-data.yaml   # contains secrets: gitignored
   ```
2. Create the pool (control panel → *Droplets → Autoscale pools*, or the API):
   ```bash
   export DO_TOKEN=dop_v1_...
   jq -n --rawfile ud deploy/user-data.yaml '{
     name: "judge-workers",
     config: { min_instances: 1, max_instances: 5, target_cpu_utilization: 0.7, cooldown_minutes: 5 },
     droplet_template: {
       size: "s-2vcpu-4gb", region: "<region e.g. blr1/fra1/nyc3>", image: "ubuntu-24-04-x64",
       ssh_keys: ["<your-ssh-key-fingerprint>"], tags: ["judge-worker"],
       ipv6: true, with_droplet_agent: true, user_data: $ud
     }
   }' | curl -sS -X POST https://api.digitalocean.com/v2/droplets/autoscale \
          -H "Authorization: Bearer $DO_TOKEN" -H "Content-Type: application/json" -d @-
   ```
   - **Size:** 2 vCPU / 4 GB is a good unit (one JVM run can use ~450 MB with its
     allowance). The worker runs one job per vCPU automatically.
   - Ubuntu 22.04+ uses cgroup v2, which Piston's sandbox requires.
3. **Firewall** (Networking → Firewalls), applied to tag `judge-worker`: allow no
   inbound traffic except SSH from your IP, and allow all outbound (Supabase + GHCR).
   Nothing needs to reach the droplets.
4. **Verify** on a droplet (first boot takes ~2–4 min: Docker install + ~1 GB image pull):
   ```bash
   ssh root@<droplet-ip>
   cd /opt/coding-platform && docker compose ps
   curl -s localhost:8080/health          # {"healthy":true,"pistonReady":true,...}
   docker compose logs -f worker
   ```

**Deploying a new worker version:** merge to `main`. CI pushes `:latest`, and within
~2 minutes every droplet's timer pulls it and recreates the worker. The worker drains
in-flight jobs on SIGTERM.

**Faster scale-out (optional):** once one droplet is healthy, take a snapshot of it and
use the snapshot as the pool image. New droplets then boot with Docker and both images
already present.

## 7. End-to-end check against production

```bash
SUPABASE_URL=https://<ref>.supabase.co \
SUPABASE_PUBLISHABLE_KEY=sb_publishable_... \
SMOKE_EMAIL=<admin email> SMOKE_PASSWORD=<admin password> \
SMOKE_PROBLEM_ID=<id of a problem whose tests are a+b, e.g. a copy of the seed problem> \
node scripts/smoke-test.mjs
```

## 8. (Optional) Queue-depth autoscaler

The DigitalOcean pool scales on CPU. The `autoscaler` Edge Function adds a floor based
on the queue backlog (see ARCHITECTURE §3.12).

1. Set the function's secrets:
   ```bash
   cp supabase/functions/.env.example supabase/functions/.env   # fill in; keep DRY_RUN=true at first
   pnpm exec supabase secrets set --env-file supabase/functions/.env
   pnpm exec supabase functions deploy autoscaler
   ```
   `DO_AUTOSCALE_POOL_ID` comes from the create response (or `GET /v2/droplets/autoscale`).
2. Schedule it every minute (SQL editor; enable the **pg_cron** and **pg_net**
   extensions first under Database → Extensions):
   ```sql
   select vault.create_secret('https://<ref>.supabase.co/functions/v1/autoscaler', 'autoscaler_url');
   select vault.create_secret('<same AUTOSCALER_SECRET>', 'autoscaler_secret');

   select cron.schedule('autoscale-workers', '* * * * *', $$
     select net.http_post(
       url     := (select decrypted_secret from vault.decrypted_secrets where name = 'autoscaler_url'),
       headers := jsonb_build_object(
                    'content-type', 'application/json',
                    'x-autoscaler-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'autoscaler_secret')),
       body    := '{}'::jsonb
     );
   $$);
   ```
3. Watch its decisions (Dashboard → Edge Functions → autoscaler → Logs) during a test
   load. When they look right, set `DRY_RUN=false` and redeploy the secrets.

---

## Event-day runbook

**The day before**
- [ ] Create the contest in the admin console. Add problems and tests, and use **Validate**
      with a reference solution in at least two languages.
- [ ] Publish the contest (participants can join early, but problems stay hidden until the start).
- [ ] Run the smoke test against production.

**One hour before**
- [ ] Pre-scale: raise the pool's `min_instances` (e.g. 1 droplet per ~15 participants).
      Autoscaling is the safety net, not the plan.
- [ ] Open the admin console's **System** page (queue depth and oldest-queued age).

**During**
- If *oldest queued* keeps growing, raise `min_instances`. Rankings stay fair either way,
  because they use submission time, not judging time.
- If a submission shows `internal_error`, check the admin **Submissions** view (`error`
  column) and the worker logs.

**After**
- [ ] Lower `min_instances` back to 1, or delete the pool if you won't need it for a while.
- [ ] Optionally purge the queue archive: `select pgmq.purge_queue('code_runs');` (only the
      pending queue) / `truncate pgmq.a_code_runs;` (archive).
