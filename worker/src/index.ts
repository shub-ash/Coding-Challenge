import http from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { loadConfig } from './config.ts';
import { createJudgeDb } from './db.ts';
import { judge, type Job, type JudgeOutcome } from './judge.ts';
import { LANGUAGE_SPECS } from './languages.ts';
import { createLogger } from './logger.ts';
import { PistonClient, PistonError } from './piston.ts';

const config = loadConfig();
const log = createLogger(config.LOG_LEVEL, { worker: config.WORKER_ID });
const piston = new PistonClient(config.PISTON_URL);
// +2 connections: one for the long-poll, one spare for heartbeats/completions.
const db = createJudgeDb(config.DATABASE_URL, config.WORKER_CONCURRENCY + 2);

const active = new Map<string, Job>();
const inFlight = new Set<Promise<void>>();
const stats = { claimed: 0, completed: 0, released: 0, gaveUp: 0, startedAt: new Date().toISOString(), lastPollAt: 0 };
let stopping = false;
let pistonReady = false;

// ---------------------------------------------------------------------------
// Job processing
// ---------------------------------------------------------------------------

function retryDelaySecs(attempt: number): number {
  // Exponential backoff: 5s, 10s, 20s ... capped at 60s.
  return Math.min(60, 5 * 2 ** (attempt - 1));
}

function internalErrorOutcome(message: string, totalCount: number): JudgeOutcome {
  return { status: 'internal_error', passedCount: 0, totalCount, results: [], compileOutput: message, maxTimeMs: null, maxMemoryKb: null };
}

async function processJob(job: Job): Promise<void> {
  const jobLog = log.child({ submission: job.submissionId, msgId: job.msgId, attempt: job.attempt, language: job.language, kind: job.kind });
  active.set(job.msgId, job);

  // Heartbeat: keep the message invisible while we're still working on it.
  const heartbeat = setInterval(() => {
    db.extendJob(job.msgId, config.VISIBILITY_TIMEOUT_SECS).catch(err => jobLog.warn('heartbeat failed', { err }));
  }, (config.VISIBILITY_TIMEOUT_SECS * 1000) / 3);

  const startedAt = Date.now();
  try {
    let outcome: JudgeOutcome;
    try {
      outcome = await judge(job, piston, { timeLimitScale: config.TIME_LIMIT_SCALE });
    } catch (err) {
      if (err instanceof PistonError && !err.retryable) {
        // A bad request won't get better by retrying.
        jobLog.error('permanent execution failure', { err });
        outcome = internalErrorOutcome('The judge could not execute this submission.', job.tests.length);
      } else {
        throw err;
      }
    }

    const updated = await db.completeJob(job, outcome);
    stats.completed++;
    jobLog.info('job completed', { status: outcome.status, passed: outcome.passedCount, total: outcome.totalCount, durationMs: Date.now() - startedAt, duplicate: !updated });
  } catch (err) {
    // Transient (Piston restarting, DB blip...). Put it back with backoff; after
    // MAX_ATTEMPTS deliveries claim_jobs() marks it internal_error.
    const delay = retryDelaySecs(job.attempt);
    jobLog.warn('job failed, releasing for retry', { err, retryInSecs: delay });
    try {
      await db.releaseJob(job, (err as Error).message ?? String(err), delay);
      stats.released++;
    } catch (releaseErr) {
      // DB unreachable too. Fine: the visibility timeout will expire and the job reappears.
      jobLog.error('release failed; job will reappear after visibility timeout', { err: releaseErr });
    }
  } finally {
    clearInterval(heartbeat);
    active.delete(job.msgId);
  }
}

function track(job: Job): void {
  const p = processJob(job).finally(() => inFlight.delete(p));
  inFlight.add(p);
}

// ---------------------------------------------------------------------------
// Startup: wait for Piston and verify every runtime we need is installed
// ---------------------------------------------------------------------------

async function waitForPiston(): Promise<void> {
  const needed = [...new Set(Object.values(LANGUAGE_SPECS).map(s => `${s.runtime}@${s.version}`))];
  for (let attempt = 1; !stopping; attempt++) {
    try {
      const runtimes = await piston.runtimes();
      const installed = new Set(runtimes.map(r => `${r.language}@${r.version}`));
      const missing = needed.filter(n => !installed.has(n));
      if (missing.length === 0) {
        pistonReady = true;
        log.info('piston ready', { runtimes: needed });
        return;
      }
      log.warn('piston is missing runtimes', { missing });
    } catch (err) {
      if (attempt % 5 === 1) log.info('waiting for piston', { url: config.PISTON_URL, err: (err as Error).message });
    }
    await sleep(2000);
  }
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------

async function run(): Promise<void> {
  log.info('worker starting', {
    concurrency: config.WORKER_CONCURRENCY,
    visibilityTimeoutSecs: config.VISIBILITY_TIMEOUT_SECS,
    pollSeconds: config.POLL_SECONDS,
    maxAttempts: config.MAX_ATTEMPTS,
    timeLimitScale: config.TIME_LIMIT_SCALE,
  });

  await waitForPiston();

  let consecutiveErrors = 0;
  while (!stopping) {
    const free = config.WORKER_CONCURRENCY - inFlight.size;
    if (free <= 0) {
      // All slots busy: wait for any job to finish before asking for more work.
      // (Back-pressure - we never take more than we can run.)
      await Promise.race(inFlight);
      continue;
    }

    try {
      const jobs = await db.claimJobs(free, config.VISIBILITY_TIMEOUT_SECS, config.POLL_SECONDS, config.MAX_ATTEMPTS);
      stats.lastPollAt = Date.now();
      consecutiveErrors = 0;
      for (const job of jobs) {
        stats.claimed++;
        track(job);
      }
    } catch (err) {
      consecutiveErrors++;
      const backoff = Math.min(30_000, 1000 * 2 ** consecutiveErrors);
      log.error('failed to claim jobs', { err, backoffMs: backoff });
      await sleep(backoff);
    }
  }
}

async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log.info('shutting down', { signal, inFlight: inFlight.size });

  // Let running jobs finish, up to the grace period.
  const drained = await Promise.race([
    Promise.allSettled([...inFlight]).then(() => true),
    sleep(config.SHUTDOWN_GRACE_MS).then(() => false),
  ]);

  if (!drained) {
    // Hand unfinished jobs back immediately instead of making them wait out the
    // visibility timeout.
    log.warn('grace period over, releasing unfinished jobs', { count: active.size });
    await Promise.allSettled([...active.values()].map(job => db.releaseJob(job, 'Worker shut down mid-job', 0)));
  }

  healthServer.close();
  await db.close().catch(() => {});
  log.info('bye', stats);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Health endpoint (Docker healthcheck, load balancer, curl)
// ---------------------------------------------------------------------------

const healthServer = http.createServer((req, res) => {
  if (req.url !== '/health') {
    res.writeHead(404).end();
    return;
  }
  // Healthy = Piston verified, and the poll loop is alive (or we're busy running jobs).
  const pollAgeMs = Date.now() - stats.lastPollAt;
  const loopAlive = inFlight.size > 0 || pollAgeMs < (config.POLL_SECONDS + 30) * 1000;
  const healthy = !stopping && pistonReady && loopAlive;
  res.writeHead(healthy ? 200 : 503, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ healthy, stopping, pistonReady, inFlight: inFlight.size, ...stats }));
});

healthServer.listen(config.HEALTH_PORT, () => log.info('health endpoint listening', { port: config.HEALTH_PORT }));

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', err => log.error('unhandled rejection', { err }));

run().catch(err => {
  log.error('fatal', { err });
  process.exit(1);
});
