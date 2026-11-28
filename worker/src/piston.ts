// Minimal client for Piston's v2 API (https://github.com/engineer-man/piston).

export interface PistonStage {
  stdout: string;
  stderr: string;
  output: string;
  code: number | null;
  signal: string | null;
  /** Human readable reason, e.g. "Time limit exceeded (wall clock)". */
  message: string | null;
  /** RE = runtime error, SG = signal, TO = timeout, OL/EL = stdout/stderr limit, XX = internal. */
  status: 'RE' | 'SG' | 'TO' | 'OL' | 'EL' | 'XX' | null;
  cpu_time?: number;
  wall_time?: number;
  /** bytes */
  memory?: number;
}

export interface PistonResult {
  language: string;
  version: string;
  run: PistonStage;
  compile?: PistonStage;
}

export interface ExecuteRequest {
  language: string;
  version: string;
  files: Array<{ name: string; content: string }>;
  stdin: string;
  compile_timeout?: number;
  run_timeout?: number;
  compile_cpu_time?: number;
  run_cpu_time?: number;
  run_memory_limit?: number;
}

export interface PistonRuntime {
  language: string;
  version: string;
  aliases: string[];
  runtime?: string;
}

/**
 * retryable = the problem is ours (Piston down/restarting/overloaded), so the job should
 * go back on the queue. Non-retryable = the request itself is bad; retrying won't help.
 */
export class PistonError extends Error {
  readonly retryable: boolean;
  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = 'PistonError';
    this.retryable = retryable;
  }
}

export interface Executor {
  execute(req: ExecuteRequest): Promise<PistonResult>;
}

export class PistonClient implements Executor {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async execute(req: ExecuteRequest): Promise<PistonResult> {
    // Generous HTTP timeout: Piston enforces the real limits; this only guards against hangs.
    const httpTimeout = (req.compile_timeout ?? 10_000) + (req.run_timeout ?? 3_000) + 15_000;
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/api/v2/execute`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(req),
        signal: AbortSignal.timeout(httpTimeout),
      });
    } catch (err) {
      throw new PistonError(`Piston unreachable: ${(err as Error).message}`, true);
    }

    const text = await res.text();
    if (res.status >= 500 || res.status === 429) {
      throw new PistonError(`Piston error ${res.status}: ${text.slice(0, 500)}`, true);
    }
    if (!res.ok) {
      let message = text;
      try {
        message = (JSON.parse(text) as { message?: string }).message ?? text;
      } catch {
        // keep raw text
      }
      throw new PistonError(`Piston rejected the request (${res.status}): ${message.slice(0, 500)}`, false);
    }
    return JSON.parse(text) as PistonResult;
  }

  async runtimes(): Promise<PistonRuntime[]> {
    const res = await fetch(`${this.baseUrl}/api/v2/runtimes`, { signal: AbortSignal.timeout(5_000) });
    if (!res.ok) throw new Error(`GET /runtimes returned ${res.status}`);
    return (await res.json()) as PistonRuntime[];
  }
}
