# Architecture & design decisions

This document explains **how the platform works and why it's built this way**. For each
decision it lists the alternatives we considered and the trade-offs. The three goals
behind every choice were **simplicity, scalability and cost**.

---

## 1. The big picture

```mermaid
flowchart LR
  subgraph CF["Cloudflare Pages (static)"]
    P[participant-console]
    A[admin-console]
  end

  subgraph SB["Supabase"]
    AUTH[Auth]
    REST[PostgREST API]
    RT[Realtime]
    subgraph PG["Postgres"]
      T[(tables + RLS)]
      Q[[pgmq queue: code_runs]]
      J[judge.* functions]
    end
    EF[Edge Function: autoscaler]
  end

  subgraph DO["DigitalOcean autoscale pool"]
    subgraph D1["droplet"]
      W1[worker] --> PI1[Piston]
    end
    subgraph D2["droplet …"]
      W2[worker] --> PI2[Piston]
    end
  end

  P & A -- "auth / queries / rpc submit_code" --> REST
  P & A -- "live updates" --> RT
  REST --> T & Q
  W1 & W2 -- "judge.claim_jobs (long-poll)<br/>judge.complete_job" --> J
  J --> Q & T
  T -- "WAL changes" --> RT
  EF -. "queue depth → min droplets" .-> DO
```

| Component | Role | Why it exists |
|---|---|---|
| **participant-console / admin-console** | React SPAs (Vite, TS, Tailwind, shadcn/ui, Zustand, Zod, Monaco) | Static files on a CDN: free, fast and no servers to run |
| **Supabase Auth** | Sign-up / sign-in, JWTs | Gives us auth without building it ourselves |
| **Postgres + RLS** | All data. RLS acts as the authorization layer for the browser | The browser talks to the DB through PostgREST, so a policy is our "API" |
| **pgmq (Supabase Queues)** | Job queue between "submit" and "judge" | Sits inside the same transaction as the data (see §3.2) |
| **Realtime** | Pushes verdicts and leaderboard changes to browsers | No polling loops in the UI |
| **Worker (Node.js + TS)** | Claims jobs, runs tests through Piston, writes verdicts | The only component that runs untrusted code |
| **Piston** | Sandboxed code execution (isolate: namespaces + cgroups) | Ready-made, multi-language and self-hostable |
| **Edge Function `autoscaler`** (optional) | Turns queue depth into a DigitalOcean pool size | Scheduled glue code that holds a secret, which is a good fit for serverless |

## 2. Life of a submission

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant DB as Postgres (Supabase)
  participant W as Worker
  participant P as Piston

  B->>DB: rpc submit_code(problem, lang, code, 'submit')
  Note over DB: one transaction:<br/>checks (auth, window, joined, rate limit)<br/>INSERT submission (queued)<br/>pgmq.send('code_runs', {id})
  DB-->>B: submission id
  B->>DB: subscribe (Realtime) to that row
  W->>DB: judge.claim_jobs(n) — long-poll ≤5 s
  Note over DB: message hidden for 120 s (visibility timeout)<br/>status → running
  DB-->>W: job + test cases
  loop each test (stop at first failure)
    W->>P: POST /api/v2/execute (code, stdin, limits)
    P-->>W: stdout, exit code, time, memory
  end
  W->>DB: judge.complete_job(verdict, results)
  Note over DB: one transaction:<br/>UPDATE submission (guarded)<br/>pgmq.archive(msg)<br/>trigger → contest_solves (if accepted)
  DB-->>B: Realtime: status = accepted
```

---

## 3. Decisions and trade-offs

### 3.1 Code execution engine: **Piston** (self-hosted)

| Option | Pros | Cons |
|---|---|---|
| **Piston** ✅ | One container with many languages. A simple HTTP API. Sandboxing via `isolate` (the IOI sandbox). Per-request time/memory limits, and networking off by default | Needs `--privileged`. Compiles on *every* request. Upstream is fairly quiet (base image last built Feb 2025) |
| Judge0 | Popular, with batch submissions and its own queue | Heavier (it bundles Postgres + Redis + workers). That duplicates our queue/DB |
| Docker-per-run (DIY) | Full control | ~0.5–1 s container start per run, plus giving the worker the Docker socket is root-equivalent. Re-implementing limits is easy to get wrong |
| Firecracker / gVisor | Strongest isolation (a microVM per run) | Large operational effort. Overkill for an internal event |
| AWS Lambda / Cloud Run per run | No servers | Cold starts, per-language images, and cost/latency for compiled languages |

**What we measured** (local, Apple Silicon running x86 Piston under emulation, so real
x86 droplets are roughly 3–5× faster):

| | wall time per execution |
|---|---|
| Python "a+b" | ~0.3–0.6 s |
| JavaScript | ~0.5 s |
| Java (single-file launcher compiles inside the run) | ~2 s |
| TypeScript via Piston's `tsc` | **~5.5 s compile + 0.6 s run, on every test** |
| 8 Python runs in parallel | 0.68 s total |

Sandbox checks we ran ourselves: an infinite loop gets killed at the limit (`TO`), opening
a network socket fails, `[0]*10**9` is OOM-killed at the memory limit, and a compile
error is reported.

### 3.2 The submit path: **a Postgres function, not an Edge Function**

The draft stack put an Edge Function in front of the queue. We call the Postgres function
`submit_code()` directly instead (via `supabase.rpc`):

- **Atomic enqueue.** The `INSERT` into `submissions` and `pgmq.send()` commit or roll back
  together. With an Edge Function, or any external broker, you get two writes that can
  half-fail ("row saved but job never queued"), and you'd need an *outbox pattern* to fix
  that. Putting the queue in the database removes the problem entirely.
- **No cold start, one fewer network hop** on the path users wait on.
- **Validation lives next to the data**: contest window, joined check, allowed language,
  64 KB size limit, and rate limiting (10/min, max 3 in flight). An advisory lock makes
  the rate limit race-free.

Edge Functions are still used where they fit: the optional `autoscaler`, which is
scheduled, holds the DigitalOcean token and calls an external API.

### 3.3 Queue: **pgmq** (Supabase Queues)

| Option | Why not (here) |
|---|---|
| Redis + BullMQ | Another service to run and pay for, plus enqueue isn't transactional with the DB |
| AWS SQS / RabbitMQ / Kafka | The same transactional gap. Kafka is massive overkill |
| `SELECT … FOR UPDATE SKIP LOCKED` on the submissions table | Works well! But pgmq gives us visibility timeouts, read counts, archive and metrics for free |

The judge's throughput is limited by CPU, not by the queue. pgmq handles thousands of
messages per second, and we need a few per second.

### 3.4 Delivery semantics: **at-least-once + idempotent completion**

A job can be delivered more than once (worker crash, droplet scaled in, network blip).
We design for it instead of trying to prevent it:

| Mechanism | Where | What it handles |
|---|---|---|
| **Visibility timeout** (120 s) | `pgmq.read_with_poll` | A claimed job is invisible to other workers. If the worker dies, it reappears automatically |
| **Heartbeat** | worker, every VT/3 | Long jobs push their timeout forward, so a slow job isn't handed to a second worker |
| **Guarded update** | `judge.complete_job` (`… WHERE status = 'running'`) | If two workers finish the same job, the first write wins and the second is a no-op |
| **Skip finished jobs** | `judge.claim_jobs` | A duplicate message for a finished submission is just deleted |
| **Retry with backoff** | `judge.release_job` (5 s, 10 s, 20 s…) | Transient failures, e.g. Piston restarting |
| **Poison-message cap** | `read_ct > MAX_ATTEMPTS` → `internal_error` | A job that crashes every worker can't loop forever |
| **Graceful shutdown** | SIGTERM → stop polling, finish in-flight work (≤45 s), release the rest | Deploys and scale-in |

All of this is verified locally: a worker killed with `SIGKILL` mid-job had its job
retried by another worker after the timeout (`attempts = 2`, accepted), and a `SIGTERM`
during a job let it finish before the container exited.

### 3.5 The worker's database access: **least privilege**

The worker runs next to untrusted code, so we assume a droplet *could* be compromised
by a sandbox escape. It connects as `judge_worker`, a role that **can't read or write
any table**. Its only permission is `EXECUTE` on four `SECURITY DEFINER` functions:

```
judge.claim_jobs(n, vt, poll, max_attempts)   judge.extend_job(msg, vt)
judge.complete_job(msg, submission, verdict…)  judge.release_job(msg, submission, err, delay)
```

A stolen credential can claim jobs and write verdicts. It can't read emails or source
code from other submissions, mint admins, or drop tables. The narrow API also makes the
worker very easy to reason about: its whole DB surface is 4 functions.

It connects through Supabase's **Supavisor session pooler**. That's IPv4-reachable from
DigitalOcean (the direct DB host is IPv6-only), and the pooler keeps connection counts
sane as droplets come and go.

### 3.6 TypeScript: **strip types in the worker, run as JavaScript**

Piston compiles on every request. For TypeScript that's `tsc` at **~5.5 s per test case**
(measured). Instead, the worker transforms TS→JS **once per submission** with esbuild
(about 1 ms) and runs the result on the Node runtime.

- ✅ 10-test submission: ~10× faster, and it uses far less CPU
- ✅ `import fs from 'fs'` works (it's converted to CommonJS)
- ⚠️ **Type errors are not reported**, only syntax errors. For a judge that grades
  *output*, that's acceptable. The editor still shows type errors as you type.
- Transforming untrusted code is safe: esbuild parses and prints code and never executes it.

(TypeScript 7's npm package no longer has `transpileModule`, so esbuild was the clean
option anyway.)

### 3.7 Fair time limits across languages

A JVM needs ~0.5 s just to start, and Piston's Java launcher compiles inside the run
stage. Real judges handle this with per-language limits, and so do we
(`worker/src/languages.ts`):

| Language | effective limit | extra memory |
|---|---|---|
| JavaScript / TypeScript | limit + 250 ms | +64 MB |
| Python | 2 × limit + 200 ms | — |
| Java | 2 × limit + 2000 ms | +192 MB (JVM baseline ~130 MB) |
| C# (Mono) | 1.5 × limit + 500 ms | +64 MB |

**Wall-clock time** is the real limit. CPU time gets 2× headroom because multi-threaded
runtimes (JIT and GC threads) burn more CPU-ms than wall-ms; a single-threaded busy loop
is still stopped by the wall clock. Concurrency defaults to one job per vCPU, because
oversubscribing the CPU makes honest solutions time out.

### 3.8 Running tests: one execution per test, **fail fast** on submit

- **Per-test execution** gives a precise verdict for each test ("failed on test 4"),
  separate limits per test, and no shared state between tests.
- **Fail fast** on *submit* (like LeetCode/Codeforces): stop at the first failure, which
  saves CPU. *Run* executes every sample so the participant sees them all.
- The cost: compiled languages recompile for every test. An alternative is a multi-test
  input format (`T` cases in one stdin, compile once), at the price of per-test verdicts.
  Worth revisiting only if Java/C# load turns out to dominate.

**Output comparison** normalizes CRLF to LF, strips trailing whitespace on each line, and
ignores trailing blank lines, so a missing final newline doesn't fail a correct answer.

### 3.9 Protecting hidden tests

- RLS: participants can only `SELECT` test cases with `is_sample = true`.
- The worker stores **no input, expected output, stdout or stderr for hidden tests**, only
  the verdict and time. Otherwise a participant could `print(input)` to stderr and
  rebuild the hidden tests one submission at a time.
- Problems themselves are invisible until the contest starts **and** you've joined.

### 3.10 Real-time updates

- Submission status uses **Postgres Changes** on `submissions`, filtered by id. RLS applies
  to Realtime too, so you only receive your own rows.
- The leaderboard subscribes to `contest_solves` and re-queries the `leaderboard` view.
- The UI subscribes, then fetches once (the verdict may land before the socket is ready),
  and keeps a slow poll fallback. Realtime is treated as an optimization, not something
  correctness depends on.
- At large scale, Postgres Changes checks RLS once per subscriber per change. The next step
  would be *Broadcast from the database* (`realtime.send` in a trigger). That isn't needed
  at event scale.

### 3.11 Leaderboard and fairness

- `contest_solves` holds one row per (contest, user, problem). A trigger maintains it
  when a *submit* becomes `accepted`, so the leaderboard is a tiny aggregate rather than
  a scan of every submission.
- **Ranking:** most problems solved, then the earliest time of the last solve ("who
  finished first"). Ties share a rank. Wrong attempts are shown but not penalized (an
  ICPC-style penalty would be an easy change to the view).
- **Fairness:** `solved_at` is when the participant *submitted*, not when the judge
  finished. If the queue backs up during the start-of-contest rush, nobody loses rank
  because of our infrastructure. Out-of-order completions keep the earliest accepted
  submission.

### 3.12 Scaling the workers

- **Unit of scale = a droplet** running one worker plus one Piston. Inside a droplet,
  concurrency ≈ vCPUs.
- **DigitalOcean autoscale pools** scale on CPU/memory. That works, but it's *reactive*.
- **Optional queue-depth floor:** the `autoscaler` Edge Function runs every minute (pg_cron),
  reads `queue_stats()`, and raises the pool's `min_instances` when a backlog builds,
  *before* CPUs saturate. It lowers the floor one step at a time to avoid flapping. It
  ships with `DRY_RUN=true`.
- **Scale-in safety:** DigitalOcean shuts a droplet down and destroys it 60 s later. The
  worker drains on SIGTERM within 45 s, and anything left behind reappears after the
  visibility timeout. Either way no job is lost.
- **Fast boot:** language runtimes are *baked into the Piston image*, so a new droplet
  pulls one image instead of downloading ~1 GB of runtimes before it can work. We also
  found and fixed a nasty startup issue: Piston's entrypoint runs `chown -R` over
  `/piston`, which on overlayfs copies all ~2.6 GB of runtimes into the container layer
  (minutes of startup, gigabytes of disk). The baked image chowns at build time and
  ships a fast entrypoint, so it now starts in about a second.
- **Pragmatic advice:** for a team event, pre-scale before it starts (raise `min_instances`)
  and lower it afterwards. Autoscaling is the safety net.

### 3.13 Frontends

- **Two apps** (as proposed): the admin code never ships to participants, and each app
  can be deployed separately. The real security boundary is still RLS, because a
  participant calling admin endpoints by hand gets nothing. Trade-off: a little duplicated
  code (Supabase client, types, UI kit). We kept "no shared packages" for simplicity.
- **Cloudflare Pages**: free, global CDN, SPA routing handled automatically.
- **Monaco** loads from a CDN (`@monaco-editor/react` default), which keeps the bundle
  small. You can self-host it if your network blocks jsDelivr.

### 3.14 CI/CD: **push images, droplets pull**

- GitHub Actions builds the images and pushes them to GHCR. Every droplet runs a
  systemd timer: `docker compose pull && docker compose up -d` every 2 minutes. That
  restarts only containers whose image changed, and the worker drains gracefully.
- Why not SSH from CI into each droplet? Droplets come and go with autoscaling, so CI
  would have to discover them, hold SSH keys, and handle half-finished rollouts. With
  pull-based deploys, a new droplet always starts on the latest version, and CI needs no
  access to the servers.
- Database migrations: `supabase db push` on merge to `main`. The seed never runs in production.
- **CI runs a real end-to-end test**: it starts Supabase, Piston and the worker on an x86
  runner, then submits code in all 5 languages and checks every verdict type.

---

## 4. Security model

| Threat | Mitigation |
|---|---|
| Malicious code (fork bombs, infinite loops, memory bombs) | isolate sandbox: process/time/memory/output limits per run (all verified) |
| Code phoning home / attacking the network | `PISTON_DISABLE_NETWORKING=true`. Sandboxed code gets no network (verified) |
| Sandbox escape → droplet root | Piston needs `--privileged`, so treat droplets as **disposable and low-value**: no inbound ports (DO firewall), only the least-privilege `judge_worker` credential on the box, and droplets are recreated often |
| Reading hidden tests | RLS + the judge never echoes hidden data (§3.9) |
| Users editing their own role / others' data | RLS everywhere. Column privileges: users can update only `display_name` |
| Repeated focus/full-screen exits during a contest problem | Five browser-reported events lock that participant out of that problem; only an admin can clear the recorded events. Browser focus signals remain client-reported and are not tamper-proof |
| An admin deleting a running event by mistake | The contests delete policy only allows drafts and ended contests; live/upcoming ones must be unpublished first |
| Spam / denial of service via submissions | Rate limits in `submit_code`, a 64 KB code cap, bounded test sizes, and back-pressure (workers only take what they can run) |
| Leaked browser key | It's the *publishable* key, public by design. RLS decides what it can do |

## 5. What happens when…

| Failure | Behaviour |
|---|---|
| A worker crashes mid-job | The job reappears after the visibility timeout and another worker runs it (`attempts` + 1) |
| Piston restarts | The worker releases the job with backoff, then retries |
| A job kills every worker | After 3 deliveries it's marked `internal_error`, and the queue keeps moving |
| The DB is unreachable for the worker | Claim loop backs off exponentially. In-flight jobs time out and reappear later |
| The browser's Realtime socket drops | The UI's fallback poll still shows the verdict |
| A droplet is scaled in | SIGTERM → drain → remaining jobs released immediately |
| The queue grows faster than it drains | Scaling (§3.12). Verdict *times* stay fair because ranking uses submit time |

## 6. Cost (rough, check current pricing)

| Piece | Likely cost for an internal event |
|---|---|
| Cloudflare Pages | Free |
| Supabase | Free tier is enough for an event (note: free projects **pause after ~1 week of inactivity**; Pro is ~$25/month) |
| DigitalOcean | A 2 vCPU / 4 GB droplet is ~$24/month (~$0.04/hour). A 3-hour event with 3 droplets costs well under $1. Billing is per second |
| GHCR | Free for public images (they contain no secrets) |
| GitHub Actions | Free tier minutes are plenty |

## 7. Known limitations and ideas

- **C#** couldn't run on the Apple Silicon dev machine: Mono crashes under x86 emulation.
  It works on real x86 hosts, and the CI end-to-end job covers it.
- Only stdin/stdout problems: no function-signature harness (LeetCode style), no special
  checkers (floating point tolerance, multiple valid answers). A "checker program" per
  problem would be the next step.
- No plagiarism detection, no ICPC penalty, no contest "freeze".
- Admins are promoted with SQL (deliberately: there's no privilege-escalation UI to secure).
- `pgmq.a_code_runs` (the archive) grows forever. Purge it after events, or use
  `pgmq.delete` instead of `archive`.
- Piston upstream is quiet. If that becomes a problem, Judge0 or a DIY isolate setup can
  slot in behind the same `Executor` interface (`worker/src/piston.ts`).
