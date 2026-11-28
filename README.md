# Code Challenge Platform

A small, self-hosted coding-challenge platform (think a mini LeetCode/HackerRank) for
team events:

- **Admins** create contests, problems and test cases, and validate them with a reference solution.
- **Participants** sign up, join a contest, read the problem, and write code in
  **JavaScript, TypeScript, Python, Java or C#** in the browser. They can **Run** it
  against the samples or **Submit** it against hidden tests.
- Code runs in a sandbox, the verdict arrives in real time, and a live **leaderboard**
  shows who finished first.

```
 participant-console ─┐                         ┌─ droplet: worker ─► Piston (sandbox)
                      ├─► Supabase ◄── queue ───┤
 admin-console ───────┘   (Postgres, Auth,      └─ droplet: worker ─► Piston (sandbox)
   Cloudflare Pages        Realtime, pgmq)            DigitalOcean autoscale pool
```

**Read next:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how it works, why it
was built this way, and the trade-offs. [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) is the
cloud setup and event-day runbook.

## Repository layout

| Path | What |
|---|---|
| [`apps/participant-console`](apps/participant-console) | React app for participants: contests, problem workspace (Monaco), leaderboard |
| [`apps/admin-console`](apps/admin-console) | React app for organisers: contests, problems, test cases, validation, submissions, queue stats |
| [`supabase/migrations`](supabase/migrations) | Schema, RLS policies, queue + `submit_code()`, judge API, leaderboard (heavily commented) |
| [`supabase/seed.sql`](supabase/seed.sql) | Local demo data: users, contests, 2 problems with edge-case tests |
| [`supabase/functions/autoscaler`](supabase/functions/autoscaler) | Optional Edge Function: queue depth → DigitalOcean pool size |
| [`worker`](worker) | Node.js + TypeScript judge worker (queue consumer → Piston → verdict) |
| [`piston`](piston) | Piston image with language runtimes baked in |
| [`deploy`](deploy) | Droplet docker-compose + cloud-init renderer |
| [`scripts/smoke-test.mjs`](scripts/smoke-test.mjs) | End-to-end test: submits code in every language and checks every verdict |
| [`.github/workflows`](.github/workflows) | CI (incl. a real end-to-end run) and deployments |

Each app has its own `package.json` and lockfile. There's no workspace and no shared
packages. The root `package.json` only holds the Supabase CLI and convenience scripts.

## Run it locally

**Prerequisites:** Node 24+, pnpm 10+, Docker (with ~10 GB of free disk; the images are large).

```bash
pnpm install                    # Supabase CLI
pnpm db:start                   # Postgres, Auth, PostgREST, Realtime (Docker); applies migrations + seed
docker compose up -d --build    # Piston (sandbox) + judge worker
node scripts/smoke-test.mjs     # optional: prove the whole pipeline works
                                # (on Apple Silicon add SMOKE_SKIP=csharp; see below)

cd apps/participant-console && pnpm install && cp .env.example .env.local && pnpm dev   # http://localhost:5173
cd apps/admin-console       && pnpm install && cp .env.example .env.local && pnpm dev   # http://localhost:5174
```

Seeded accounts (password `password123`):

| Email | Role |
|---|---|
| `admin@example.com` | admin (admin console) |
| `alice@example.com` | participant, already joined the live contest |
| `bob@example.com` | participant, not joined yet |

Useful commands:

```bash
pnpm db:reset                   # re-apply migrations + seed (wipes local data)
pnpm db:status                  # local URLs and keys
docker compose logs -f worker   # watch jobs being judged
curl localhost:8080/health      # worker health
cd worker && pnpm test          # worker unit tests
pnpm exec supabase gen types typescript --local > apps/<app>/src/lib/database.types.ts   # after schema changes
```

### Apple Silicon notes

Piston's runtimes are x86-64, so on an M-series Mac they run under emulation:

- Everything is roughly **3–5× slower**. `docker-compose.yml` sets `TIME_LIMIT_SCALE=3`
  and `WORKER_CONCURRENCY=1` so correct solutions don't time out. On x86 hosts use `1`
  and the default concurrency.
- **C# (Mono) crashes under emulation.** It works on real x86 machines, such as the
  droplets and the CI runner, so skip it locally with `SMOKE_SKIP=csharp`.
- Give Docker Desktop at least **4 GB RAM**. With 2 GB, Java runs start swapping.

## How a submission flows (short version)

1. The browser calls `rpc('submit_code')`. In **one transaction** it validates, inserts
   the submission, and puts a message on the `code_runs` queue.
2. A worker long-polls the queue (`judge.claim_jobs`). The message becomes invisible for
   120 s, so if the worker dies it reappears for another worker.
3. The worker runs each test through Piston (sandboxed, no network, time/memory limits),
   compares the output, and stops at the first failure.
4. `judge.complete_job` writes the verdict and acknowledges the message in **one
   transaction**. A trigger updates the leaderboard, and Realtime pushes the change to
   the browser.

The details and alternatives are in [ARCHITECTURE.md](docs/ARCHITECTURE.md).
# Coding-Challenge
