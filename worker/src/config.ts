import os from 'node:os';
import { z } from 'zod';

const schema = z.object({
  /** Postgres connection string for the least-privilege `judge_worker` role. */
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  /** Piston runs next to the worker on the same droplet. */
  PISTON_URL: z.string().default('http://127.0.0.1:2000'),
  WORKER_ID: z.string().default(os.hostname()),
  /**
   * Jobs processed in parallel. Each job runs its tests one after another, so this is also
   * the number of concurrent Piston executions. ~1 per vCPU keeps timings fair: if we
   * oversubscribe the CPU, honest solutions start hitting time limits.
   */
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(64).default(Math.max(1, os.availableParallelism())),
  /** How long a claimed job stays invisible to other workers. Extended by heartbeats. */
  VISIBILITY_TIMEOUT_SECS: z.coerce.number().int().min(15).default(120),
  /** Long-poll duration when the queue is empty. */
  POLL_SECONDS: z.coerce.number().int().min(1).max(30).default(5),
  /** Deliveries before a job is declared poison and marked internal_error. */
  MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  /**
   * On SIGTERM, how long to let in-flight jobs finish. DigitalOcean autoscale pools send a
   * shutdown and destroy the droplet 60s later, so stay below that.
   */
  SHUTDOWN_GRACE_MS: z.coerce.number().int().min(0).default(45_000),
  /**
   * Multiplies every time limit. Keep 1 in production. Set ~3 when Piston runs under
   * x86 emulation (Apple Silicon laptops), which is 3-5x slower than a real x86 droplet.
   */
  TIME_LIMIT_SCALE: z.coerce.number().min(0.5).max(10).default(1),
  HEALTH_PORT: z.coerce.number().int().default(8080),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(i => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid worker configuration:\n${problems}`);
  }
  return parsed.data;
}
