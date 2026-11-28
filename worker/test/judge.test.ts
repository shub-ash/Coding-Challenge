import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeOutput, outputsMatch } from '../src/compare.ts';
import { classify, judge, type Job } from '../src/judge.ts';
import { LANGUAGE_SPECS } from '../src/languages.ts';
import type { ExecuteRequest, Executor, PistonResult, PistonStage } from '../src/piston.ts';

const ok = (stdout: string, extra: Partial<PistonStage> = {}): PistonStage => ({
  stdout, stderr: '', output: stdout, code: 0, signal: null, message: null, status: null, wall_time: 10, memory: 1024 * 1024, ...extra,
});
const result = (run: PistonStage, compile?: PistonStage): PistonResult => ({ language: 'python', version: '3.12.0', run, ...(compile ? { compile } : {}) });
const MB256 = 256 * 1024 * 1024;

describe('compare', () => {
  it('ignores trailing whitespace, CRLF and trailing newlines', () => {
    assert.ok(outputsMatch('5  \r\n\n\n', '5'));
    assert.ok(outputsMatch('a b\t\nc', 'a b\nc\n'));
  });
  it('still respects leading whitespace and inner blank lines', () => {
    assert.ok(!outputsMatch(' 5', '5'));
    assert.ok(!outputsMatch('a\n\nb', 'a\nb'));
    assert.equal(normalizeOutput('x\r\ny  \n'), 'x\ny');
  });
});

describe('classify', () => {
  const py = LANGUAGE_SPECS.python;
  it('accepts matching output', () => assert.equal(classify(result(ok('5\n')), py, '5', MB256).status, 'accepted'));
  it('flags wrong answers', () => assert.equal(classify(result(ok('6\n')), py, '5', MB256).status, 'wrong_answer'));
  it('maps Piston timeouts to TLE', () =>
    assert.equal(classify(result(ok('', { status: 'TO', signal: 'SIGKILL', code: null })), py, '5', MB256).status, 'time_limit_exceeded'));
  it('detects OOM kills by memory at the ceiling', () =>
    assert.equal(classify(result(ok('', { status: 'RE', code: 137, memory: MB256 - 1000 })), py, '5', MB256).status, 'memory_limit_exceeded'));
  it('reports crashes as runtime errors', () =>
    assert.equal(classify(result(ok('', { status: 'RE', code: 1, stderr: 'Traceback' })), py, '5', MB256).status, 'runtime_error'));
  it('reports compile stage failures', () => {
    const c = classify(result(ok(''), ok('', { code: 1, stderr: 'error CS1002: ; expected' })), LANGUAGE_SPECS.csharp, '5', MB256);
    assert.equal(c.status, 'compilation_error');
    assert.match(c.compileOutput ?? '', /CS1002/);
  });
  it('detects Java compile errors inside the run stage', () =>
    assert.equal(
      classify(result(ok('', { status: 'RE', code: 1, stderr: 'Main.java:1: error: ...\nerror: compilation failed\n' })), LANGUAGE_SPECS.java, '5', MB256).status,
      'compilation_error',
    ));
  it('treats custom input runs without errors as accepted', () =>
    assert.equal(classify(result(ok('anything')), py, null, MB256).status, 'accepted'));
});

class FakeExecutor implements Executor {
  calls: ExecuteRequest[] = [];
  private readonly answer: (stdin: string) => PistonResult;
  constructor(answer: (stdin: string) => PistonResult) {
    this.answer = answer;
  }
  async execute(req: ExecuteRequest) {
    this.calls.push(req);
    return this.answer(req.stdin);
  }
}

const baseJob = (overrides: Partial<Job> = {}): Job => ({
  msgId: '1', attempt: 1, submissionId: 's', kind: 'submit', language: 'python', sourceCode: 'print(1)', customInput: null,
  timeLimitMs: 1000, memoryLimitMb: 256,
  tests: [
    { id: 'a', input: '1', expected_output: '1', is_sample: true },
    { id: 'b', input: '2', expected_output: '2', is_sample: false },
    { id: 'c', input: '3', expected_output: '3', is_sample: false },
  ],
  ...overrides,
});

describe('judge', () => {
  it('accepts when every test passes', async () => {
    const out = await judge(baseJob(), new FakeExecutor(stdin => result(ok(stdin))));
    assert.equal(out.status, 'accepted');
    assert.equal(out.passedCount, 3);
  });

  it('stops at the first failing test on submit and hides hidden test data', async () => {
    const exec = new FakeExecutor(stdin => result(ok(stdin === '2' ? 'nope' : stdin)));
    const out = await judge(baseJob(), exec);
    assert.equal(out.status, 'wrong_answer');
    assert.equal(exec.calls.length, 2, 'test 3 must not run');
    const hidden = out.results[1]!;
    assert.equal(hidden.hidden, true);
    assert.equal(hidden.stdout, undefined);
    assert.equal(hidden.input, undefined);
  });

  it('runs only samples plus custom input for a run', async () => {
    const exec = new FakeExecutor(stdin => result(ok(stdin)));
    const out = await judge(baseJob({ kind: 'run', customInput: 'hello', tests: [{ id: 'a', input: '1', expected_output: '1', is_sample: true }] }), exec);
    assert.equal(exec.calls.length, 2);
    assert.equal(out.results[1]?.label, 'Custom input');
    assert.equal(out.results[1]?.stdout, 'hello');
  });

  it('applies the language time multiplier and memory allowance', async () => {
    const exec = new FakeExecutor(stdin => result(ok(stdin)));
    await judge(baseJob({ language: 'java' }), exec);
    assert.equal(exec.calls[0]?.run_timeout, 1000 * 2 + 2000);
    assert.equal(exec.calls[0]?.run_memory_limit, (256 + 192) * 1024 * 1024);
  });

  it('transpiles TypeScript once and runs it as JavaScript', async () => {
    const exec = new FakeExecutor(stdin => result(ok(stdin)));
    await judge(baseJob({ language: 'typescript', sourceCode: 'const x: number = 1;\nconsole.log(x);' }), exec);
    assert.equal(exec.calls[0]?.language, 'javascript');
    assert.doesNotMatch(exec.calls[0]?.files[0]?.content ?? '', /: number/);
  });

  it('reports TypeScript syntax errors as compilation errors without calling Piston', async () => {
    const exec = new FakeExecutor(stdin => result(ok(stdin)));
    const out = await judge(baseJob({ language: 'typescript', sourceCode: 'const x: = ;' }), exec);
    assert.equal(out.status, 'compilation_error');
    assert.match(out.compileOutput ?? '', /main\.ts:1/);
    assert.equal(exec.calls.length, 0);
  });
});
