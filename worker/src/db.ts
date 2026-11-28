import postgres from 'postgres';
import type { Job, JudgeOutcome, TestCase } from './judge.ts';
import { isLanguage } from './languages.ts';

/**
 * The worker's entire database surface: four functions in the `judge` schema.
 * It connects as `judge_worker`, which can't touch tables directly.
 */
export interface JudgeDb {
  claimJobs(maxJobs: number, visibilityTimeoutSecs: number, pollSeconds: number, maxAttempts: number): Promise<Job[]>;
  extendJob(msgId: string, visibilityTimeoutSecs: number): Promise<void>;
  completeJob(job: Job, outcome: JudgeOutcome): Promise<boolean>;
  releaseJob(job: Job, error: string, retryInSecs: number): Promise<void>;
  close(): Promise<void>;
}

interface ClaimRow {
  msg_id: string; // bigint arrives as string
  attempt: number;
  submission_id: string;
  kind: 'run' | 'submit';
  language: string;
  source_code: string;
  custom_input: string | null;
  time_limit_ms: number;
  memory_limit_mb: number;
  tests: TestCase[];
}

export function createJudgeDb(databaseUrl: string, poolSize: number): JudgeDb {
  const sql = postgres(databaseUrl, {
    max: poolSize,
    // Works through Supabase's pooler (Supavisor) in session or transaction mode.
    prepare: false,
    idle_timeout: 60,
    connect_timeout: 10,
    connection: { application_name: 'judge-worker' },
    onnotice: () => {},
  });

  return {
    async claimJobs(maxJobs, visibilityTimeoutSecs, pollSeconds, maxAttempts) {
      const rows = await sql<ClaimRow[]>`
        select * from judge.claim_jobs(${maxJobs}, ${visibilityTimeoutSecs}, ${pollSeconds}, ${maxAttempts})
      `;
      return rows.map(row => {
        if (!isLanguage(row.language)) throw new Error(`Unknown language ${row.language}`);
        return {
          msgId: String(row.msg_id),
          attempt: row.attempt,
          submissionId: row.submission_id,
          kind: row.kind,
          language: row.language,
          sourceCode: row.source_code,
          customInput: row.custom_input,
          timeLimitMs: row.time_limit_ms,
          memoryLimitMb: row.memory_limit_mb,
          tests: row.tests,
        } satisfies Job;
      });
    },

    async extendJob(msgId, visibilityTimeoutSecs) {
      await sql`select judge.extend_job(${msgId}::bigint, ${visibilityTimeoutSecs})`;
    },

    async completeJob(job, outcome) {
      const [row] = await sql<[{ updated: boolean }]>`
        select judge.complete_job(
          ${job.msgId}::bigint,
          ${job.submissionId}::uuid,
          ${outcome.status},
          ${outcome.passedCount},
          ${outcome.totalCount},
          ${sql.json(outcome.results as unknown as postgres.JSONValue)},
          ${outcome.compileOutput},
          ${outcome.maxTimeMs},
          ${outcome.maxMemoryKb}
        ) as updated
      `;
      return row?.updated ?? false;
    },

    async releaseJob(job, error, retryInSecs) {
      await sql`select judge.release_job(${job.msgId}::bigint, ${job.submissionId}::uuid, ${error}, ${retryInSecs})`;
    },

    async close() {
      await sql.end({ timeout: 5 });
    },
  };
}
