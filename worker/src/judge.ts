import { outputsMatch, truncate } from './compare.ts';
import { LANGUAGE_SPECS, type Language, type LanguageSpec } from './languages.ts';
import type { Executor, PistonResult } from './piston.ts';
import { PistonError } from './piston.ts';

export type Verdict =
  | 'accepted'
  | 'wrong_answer'
  | 'time_limit_exceeded'
  | 'memory_limit_exceeded'
  | 'runtime_error'
  | 'compilation_error'
  | 'internal_error';

export interface TestCase {
  id: string;
  input: string;
  expected_output: string;
  is_sample: boolean;
}

export interface Job {
  msgId: string;
  attempt: number;
  submissionId: string;
  kind: 'run' | 'submit';
  language: Language;
  sourceCode: string;
  customInput: string | null;
  timeLimitMs: number;
  memoryLimitMb: number;
  tests: TestCase[];
}

/** What the participant sees per test. Hidden tests carry no input/output at all. */
export interface TestResult {
  index: number;
  label: string;
  status: Verdict;
  hidden: boolean;
  time_ms: number | null;
  memory_kb: number | null;
  message?: string;
  input?: string;
  expected_output?: string | null;
  stdout?: string;
  stderr?: string;
}

export interface JudgeOutcome {
  status: Verdict;
  passedCount: number;
  totalCount: number;
  results: TestResult[];
  compileOutput: string | null;
  maxTimeMs: number | null;
  maxMemoryKb: number | null;
}

interface Case {
  label: string;
  input: string;
  /** null = custom input: no expected output, we only report what happened. */
  expected: string | null;
  hidden: boolean;
}

const VISIBLE_OUTPUT_CHARS = 4_000;
const COMPILE_TIMEOUT_MS = 10_000;

function buildCases(job: Job): Case[] {
  const cases: Case[] = [];
  let sample = 0;
  let hidden = 0;
  for (const t of job.tests) {
    if (t.is_sample) cases.push({ label: `Sample ${++sample}`, input: t.input, expected: t.expected_output, hidden: false });
    else cases.push({ label: `Test ${++hidden}`, input: t.input, expected: t.expected_output, hidden: true });
  }
  if (job.kind === 'run' && (job.customInput !== null || cases.length === 0)) {
    cases.push({ label: 'Custom input', input: job.customInput ?? '', expected: null, hidden: false });
  }
  return cases;
}

interface Classified {
  status: Verdict;
  message?: string;
  compileOutput?: string;
}

/** Turn one Piston response into a verdict. Exported for unit tests. */
export function classify(res: PistonResult, spec: LanguageSpec, expected: string | null, memoryLimitBytes: number): Classified {
  const compile = res.compile;
  if (compile && (compile.code !== 0 || compile.status !== null)) {
    const output = (compile.stderr || compile.stdout || compile.message || 'Compilation failed').trim();
    return { status: 'compilation_error', compileOutput: output };
  }

  const run = res.run;
  if (spec.isCompileErrorInRun && run.code !== 0 && spec.isCompileErrorInRun(run.stderr)) {
    return { status: 'compilation_error', compileOutput: run.stderr.trim() };
  }

  switch (run.status) {
    case 'TO':
      return { status: 'time_limit_exceeded', message: run.message ?? 'Time limit exceeded' };
    case 'OL':
    case 'EL':
      return { status: 'runtime_error', message: 'Output limit exceeded' };
    case 'XX':
      // Piston itself failed - not the participant's fault. Retry on another attempt.
      throw new PistonError(`Piston internal error: ${run.message ?? 'unknown'}`, true);
  }

  const crashed = run.status === 'RE' || run.status === 'SG' || run.code !== 0 || run.signal !== null;
  if (crashed) {
    // The kernel's OOM killer just sends SIGKILL; the only tell is memory at the ceiling.
    if (run.memory !== undefined && run.memory >= memoryLimitBytes * 0.95) {
      return { status: 'memory_limit_exceeded', message: 'Memory limit exceeded' };
    }
    return { status: 'runtime_error', message: run.message ?? `Exited with code ${run.code ?? run.signal}` };
  }

  if (expected === null) return { status: 'accepted' };
  return outputsMatch(run.stdout, expected) ? { status: 'accepted' } : { status: 'wrong_answer' };
}

/**
 * Judge a job.
 *  - submit: every test, stopping at the first failure (fail fast - saves CPU, and the
 *            participant only needs the first failure).
 *  - run:    every sample (+ custom input) so the participant sees all of them.
 * Throws PistonError for infrastructure problems; the caller decides retry vs give up.
 */
export interface JudgeOptions {
  /** See TIME_LIMIT_SCALE in config.ts. */
  timeLimitScale?: number;
}

export async function judge(job: Job, executor: Executor, options: JudgeOptions = {}): Promise<JudgeOutcome> {
  const spec = LANGUAGE_SPECS[job.language];
  const cases = buildCases(job);
  const totalCount = cases.length;

  if (job.kind === 'submit' && totalCount === 0) {
    return {
      status: 'internal_error',
      passedCount: 0,
      totalCount: 0,
      results: [],
      compileOutput: 'This problem has no test cases yet. Please tell the organisers.',
      maxTimeMs: null,
      maxMemoryKb: null,
    };
  }

  const prepared = spec.prepare
    ? spec.prepare(job.sourceCode)
    : ({ ok: true, fileName: spec.fileName, content: job.sourceCode } as const);

  if (!prepared.ok) {
    return { status: 'compilation_error', passedCount: 0, totalCount, results: [], compileOutput: prepared.compileOutput, maxTimeMs: null, maxMemoryKb: null };
  }

  const timeLimit = Math.round((job.timeLimitMs * spec.timeMultiplier + spec.startupAllowanceMs) * (options.timeLimitScale ?? 1));
  // Wall-clock is the real limit. CPU time gets 2x headroom because multi-threaded runtimes
  // (JVM JIT + GC threads, Mono) burn more CPU-ms than wall-ms; a single-threaded busy loop
  // is still stopped by the wall-clock limit.
  const cpuTimeLimit = timeLimit * 2;
  const memoryLimitBytes = (job.memoryLimitMb + spec.memoryAllowanceMb) * 1024 * 1024;

  const results: TestResult[] = [];
  let passedCount = 0;
  let overall: Verdict = 'accepted';
  let compileOutput: string | null = null;
  let maxTimeMs: number | null = null;
  let maxMemoryKb: number | null = null;

  for (const [i, c] of cases.entries()) {
    const res = await executor.execute({
      language: spec.runtime,
      version: spec.version,
      files: [{ name: prepared.fileName, content: prepared.content }],
      stdin: c.input,
      compile_timeout: COMPILE_TIMEOUT_MS,
      compile_cpu_time: COMPILE_TIMEOUT_MS,
      run_timeout: timeLimit,
      run_cpu_time: cpuTimeLimit,
      run_memory_limit: memoryLimitBytes,
    });

    const verdict = classify(res, spec, c.expected, memoryLimitBytes);

    if (verdict.status === 'compilation_error') {
      // Same source for every test - no point running the rest.
      return {
        status: 'compilation_error',
        passedCount: 0,
        totalCount,
        results: [],
        compileOutput: truncate(verdict.compileOutput ?? '', 16_000),
        maxTimeMs: null,
        maxMemoryKb: null,
      };
    }

    const timeMs = res.run.wall_time ?? null;
    const memoryKb = res.run.memory !== undefined ? Math.round(res.run.memory / 1024) : null;
    if (timeMs !== null) maxTimeMs = Math.max(maxTimeMs ?? 0, timeMs);
    if (memoryKb !== null) maxMemoryKb = Math.max(maxMemoryKb ?? 0, memoryKb);

    const result: TestResult = {
      index: i + 1,
      label: c.label,
      status: verdict.status,
      hidden: c.hidden,
      time_ms: timeMs,
      memory_kb: memoryKb,
    };
    if (verdict.message) result.message = verdict.message;
    // Never echo hidden test data back - not even stdout/stderr, or a participant could
    // print the input and reconstruct the hidden tests.
    if (!c.hidden) {
      result.input = truncate(c.input, VISIBLE_OUTPUT_CHARS);
      result.expected_output = c.expected === null ? null : truncate(c.expected, VISIBLE_OUTPUT_CHARS);
      result.stdout = truncate(res.run.stdout, VISIBLE_OUTPUT_CHARS);
      result.stderr = truncate(res.run.stderr, VISIBLE_OUTPUT_CHARS);
    }
    results.push(result);

    if (verdict.status === 'accepted') {
      passedCount++;
    } else {
      if (overall === 'accepted') overall = verdict.status;
      if (job.kind === 'submit') break;
    }
  }

  return { status: overall, passedCount, totalCount, results, compileOutput, maxTimeMs, maxMemoryKb };
}
