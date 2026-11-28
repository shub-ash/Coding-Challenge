#!/usr/bin/env node
// End-to-end smoke test: browser-equivalent API calls -> queue -> worker -> Piston -> verdict.
//
//   node scripts/smoke-test.mjs                       # against local `supabase start`
//   SUPABASE_URL=https://xyz.supabase.co SUPABASE_PUBLISHABLE_KEY=sb_publishable_... \
//   SMOKE_EMAIL=admin@yourco.com SMOKE_PASSWORD=... SMOKE_PROBLEM_ID=<uuid> node scripts/smoke-test.mjs
//
// Uses an admin account (admins bypass contest windows + rate limits) and the seeded
// "Sum of Two Numbers" problem unless SMOKE_PROBLEM_ID is given.

const URL_ = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
const EMAIL = process.env.SMOKE_EMAIL ?? 'admin@example.com';
const PASSWORD = process.env.SMOKE_PASSWORD ?? 'password123';
const PROBLEM_ID = process.env.SMOKE_PROBLEM_ID ?? 'b0000000-0000-4000-8000-000000000001';
const SKIP = new Set((process.env.SMOKE_SKIP ?? '').split(',').filter(Boolean)); // e.g. SMOKE_SKIP=csharp

const cases = [
  { name: 'python ok', language: 'python', expect: 'accepted', code: 'a, b = map(int, input().split())\nprint(a + b)\n' },
  { name: 'javascript ok', language: 'javascript', expect: 'accepted',
    code: "const [a, b] = require('fs').readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconsole.log(a + b);\n" },
  { name: 'typescript ok (ESM import + types)', language: 'typescript', expect: 'accepted',
    code: "import * as fs from 'fs';\nconst nums: number[] = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconsole.log(nums[0] + nums[1]);\n" },
  { name: 'java ok', language: 'java', expect: 'accepted',
    code: 'import java.util.*;\npublic class Main { public static void main(String[] a) { Scanner s = new Scanner(System.in); long x = s.nextLong(), y = s.nextLong(); System.out.println(x + y); } }\n' },
  { name: 'csharp ok', language: 'csharp', expect: 'accepted',
    code: 'using System;\npublic class Program { public static void Main() { var p = Console.ReadLine().Split(new[]{\' \'}, StringSplitOptions.RemoveEmptyEntries); Console.WriteLine(long.Parse(p[0]) + long.Parse(p[1])); } }\n' },
  { name: 'java int overflow (edge case)', language: 'java', expect: 'wrong_answer',
    code: 'import java.util.*;\npublic class Main { public static void main(String[] a) { Scanner s = new Scanner(System.in); int x = s.nextInt(), y = s.nextInt(); System.out.println(x + y); } }\n' },
  { name: 'wrong answer', language: 'python', expect: 'wrong_answer', code: 'a, b = map(int, input().split())\nprint(a - b)\n' },
  { name: 'time limit', language: 'python', expect: 'time_limit_exceeded', code: 'while True:\n    pass\n' },
  { name: 'runtime error', language: 'python', expect: 'runtime_error', code: 'raise Exception("boom")\n' },
  { name: 'memory limit', language: 'python', expect: 'memory_limit_exceeded', code: 'x = [0] * (10 ** 9)\n' },
  { name: 'compile error (java)', language: 'java', expect: 'compilation_error', code: 'public class Main { void oops( }\n' },
  { name: 'compile error (typescript)', language: 'typescript', expect: 'compilation_error', code: 'const x: = 1;\n' },
  { name: 'no network in sandbox', language: 'python', expect: 'runtime_error',
    code: 'import urllib.request\nprint(urllib.request.urlopen("http://example.com", timeout=3).status)\n' },
  { name: 'run with custom input', language: 'python', kind: 'run', customInput: '40 2\n', expect: 'accepted',
    code: 'a, b = map(int, input().split())\nprint(a + b)\n' },
].filter(c => !SKIP.has(c.language));

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${URL_}${path}`, {
    method,
    headers: { apikey: KEY, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text}`);
  return data;
}

const { access_token: token } = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: EMAIL, password: PASSWORD } });
console.log(`Signed in as ${EMAIL}. Submitting ${cases.length} jobs...\n`);

const started = Date.now();
for (const c of cases) {
  c.id = await api('/rest/v1/rpc/submit_code', {
    method: 'POST', token,
    body: { p_problem_id: PROBLEM_ID, p_language: c.language, p_source_code: c.code, p_kind: c.kind ?? 'submit', p_custom_input: c.customInput ?? null },
  });
}

const pending = new Map(cases.map(c => [c.id, c]));
const deadline = Date.now() + 5 * 60_000;
while (pending.size && Date.now() < deadline) {
  await new Promise(r => setTimeout(r, 1500));
  const ids = [...pending.keys()].join(',');
  const rows = await api(`/rest/v1/submissions?id=in.(${ids})&select=id,status,passed_count,total_count,max_time_ms,results,compile_output`, { token });
  for (const row of rows) {
    if (row.status === 'queued' || row.status === 'running') continue;
    const c = pending.get(row.id);
    pending.delete(row.id);
    const pass = row.status === c.expect;
    c.pass = pass;
    const detail = row.status === 'accepted' || row.status === 'wrong_answer' ? `${row.passed_count}/${row.total_count} tests, max ${row.max_time_ms ?? '-'}ms` : '';
    const extra = !pass ? `\n      compile_output: ${row.compile_output?.slice(0, 200)}\n      last result: ${JSON.stringify(row.results.at(-1))?.slice(0, 300)}` : '';
    console.log(`${pass ? '✔' : '✘'} ${c.name.padEnd(38)} ${row.status.padEnd(22)} ${detail}${extra}`);
  }
}

for (const c of pending.values()) console.log(`✘ ${c.name.padEnd(38)} still pending after 5 minutes`);
const failed = cases.filter(c => !c.pass).length;
console.log(`\n${cases.length - failed}/${cases.length} passed in ${((Date.now() - started) / 1000).toFixed(1)}s`);
process.exit(failed ? 1 : 0);
