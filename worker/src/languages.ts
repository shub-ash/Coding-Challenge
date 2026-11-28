import { transformSync } from 'esbuild';

export const LANGUAGES = ['javascript', 'typescript', 'python', 'java', 'csharp'] as const;
export type Language = (typeof LANGUAGES)[number];

export type PreparedSource =
  | { ok: true; fileName: string; content: string }
  | { ok: false; compileOutput: string };

export interface LanguageSpec {
  /** Piston runtime + exact version baked into piston/Dockerfile. */
  runtime: string;
  version: string;
  fileName: string;
  /**
   * Effective limit = problem limit * timeMultiplier + startupAllowanceMs.
   * Real judges do this too (HackerRank, SPOJ...): a JVM needs ~0.5s just to start and,
   * with Piston's single-file launcher, also compiles inside the run stage.
   */
  timeMultiplier: number;
  startupAllowanceMs: number;
  /** Extra memory for the runtime itself (JVM / Mono baseline is >100 MB). */
  memoryAllowanceMb: number;
  /** Optional source transform done once per submission, inside the (trusted) worker. */
  prepare?: (source: string) => PreparedSource;
  /** Languages whose compiler runs inside Piston's *run* stage. */
  isCompileErrorInRun?: (stderr: string) => boolean;
}

/**
 * TypeScript: Piston's typescript package runs `tsc` on EVERY execution (~2-5s each). A
 * submission with 10 tests would spend most of its time type-checking the same file 10
 * times. Instead we strip types once here with esbuild (~1 ms) and run the JS on Node.
 * Trade-off: type errors are not reported - only syntax errors. For a judge that grades
 * program output, that's the right call.
 *
 * Transforming untrusted source is safe: esbuild parses and prints code, it never runs it.
 */
function transpileTypeScript(source: string): PreparedSource {
  try {
    const result = transformSync(source, {
      loader: 'ts',
      format: 'cjs', // so `import fs from 'fs'` becomes require() and runs as a script
      target: 'node20',
      sourcefile: 'main.ts',
      logLevel: 'silent',
    });
    return { ok: true, fileName: 'main.js', content: result.code };
  } catch (err) {
    const errors = (err as { errors?: Array<{ text: string; location?: { line: number; column: number; lineText: string } | null }> }).errors;
    if (!errors?.length) throw err;
    const compileOutput = errors
      .map(e =>
        e.location
          ? `main.ts:${e.location.line}:${e.location.column + 1} - error: ${e.text}\n    ${e.location.lineText}`
          : `main.ts - error: ${e.text}`,
      )
      .join('\n');
    return { ok: false, compileOutput };
  }
}

export const LANGUAGE_SPECS: Record<Language, LanguageSpec> = {
  javascript: {
    runtime: 'javascript',
    version: '20.11.1',
    fileName: 'main.js',
    timeMultiplier: 1,
    startupAllowanceMs: 250,
    memoryAllowanceMb: 64,
  },
  typescript: {
    runtime: 'javascript',
    version: '20.11.1',
    fileName: 'main.js',
    timeMultiplier: 1,
    startupAllowanceMs: 250,
    memoryAllowanceMb: 64,
    prepare: transpileTypeScript,
  },
  python: {
    runtime: 'python',
    version: '3.12.0',
    fileName: 'main.py',
    timeMultiplier: 2,
    startupAllowanceMs: 200,
    memoryAllowanceMb: 0,
  },
  java: {
    runtime: 'java',
    version: '15.0.2',
    // Piston's java package uses the single-file source launcher (`java Main.java`),
    // so compilation happens inside the run stage and the class must be `Main`.
    fileName: 'Main.java',
    timeMultiplier: 2,
    startupAllowanceMs: 2000,
    memoryAllowanceMb: 192,
    isCompileErrorInRun: stderr => /error: compilation failed/.test(stderr),
  },
  csharp: {
    runtime: 'csharp', // Mono 6.12 (mcs compile stage + mono run stage)
    version: '6.12.0',
    fileName: 'Main.cs',
    timeMultiplier: 1.5,
    startupAllowanceMs: 500,
    memoryAllowanceMb: 64,
  },
};

export function isLanguage(value: string): value is Language {
  return (LANGUAGES as readonly string[]).includes(value);
}
