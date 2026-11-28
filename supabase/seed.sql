-- =============================================================================
-- LOCAL DEVELOPMENT SEED (runs on `supabase db reset`; never runs in production)
--
--   admin@example.com / password123   (admin console)
--   alice@example.com / password123   (participant, already joined the demo contest)
--   bob@example.com   / password123   (participant, not joined yet)
-- =============================================================================

-- Let the local worker log in as the least-privilege judge role.
alter role judge_worker with login password 'judge_worker_local_password';

-- ---------------------------------------------------------------------------
-- Users (GoTrue expects the token columns to be '' rather than NULL)
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt('password123', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('display_name', u.display_name), now(), now(),
  '', '', '', ''
from (values
  ('a0000000-0000-4000-8000-000000000001'::uuid, 'admin@example.com', 'Admin'),
  ('a0000000-0000-4000-8000-000000000002'::uuid, 'alice@example.com', 'Alice'),
  ('a0000000-0000-4000-8000-000000000003'::uuid, 'bob@example.com',   'Bob')
) as u (id, email, display_name);

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.email in ('admin@example.com', 'alice@example.com', 'bob@example.com');

-- Profiles are created by the on_auth_user_created trigger; promote the admin.
update public.profiles set is_admin = true where id = 'a0000000-0000-4000-8000-000000000001';

-- ---------------------------------------------------------------------------
-- Contests: one live, one upcoming, one draft
-- ---------------------------------------------------------------------------
insert into public.contests (id, title, description, starts_at, ends_at, is_published, created_by) values
  ('c0000000-0000-4000-8000-000000000001', 'Team Event Warm-up',
   'A short warm-up round. Solve both problems as fast as you can - the leaderboard ranks by problems solved, then by who finished first.',
   now() - interval '10 minutes', now() + interval '7 days', true, 'a0000000-0000-4000-8000-000000000001'),
  ('c0000000-0000-4000-8000-000000000002', 'Main Event',
   'The main challenge. Problems unlock when the contest starts.',
   now() + interval '2 days', now() + interval '2 days 2 hours', true, 'a0000000-0000-4000-8000-000000000001'),
  ('c0000000-0000-4000-8000-000000000003', 'Draft: Next Quarter',
   'Not published yet - only admins can see this.',
   now() + interval '30 days', now() + interval '30 days 2 hours', false, 'a0000000-0000-4000-8000-000000000001');

insert into public.contest_participants (contest_id, user_id) values
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002');

-- ---------------------------------------------------------------------------
-- Problem 1: Sum of Two Numbers
-- ---------------------------------------------------------------------------
insert into public.problems (id, contest_id, title, position, time_limit_ms, memory_limit_mb, statement, starter_code) values (
  'b0000000-0000-4000-8000-000000000001',
  'c0000000-0000-4000-8000-000000000001',
  'Sum of Two Numbers', 1, 2000, 256,
  $md$Read two integers **a** and **b** and print their sum.

### Input
A single line containing two space-separated integers `a` and `b`.

### Output
Print `a + b`.

### Constraints
- `-2·10^9 <= a, b <= 2·10^9`

> Watch out: the answer may not fit in a 32-bit integer.
$md$,
  jsonb_build_object(
    'javascript', $code$const input = require('fs').readFileSync(0, 'utf8').trim();
const [a, b] = input.split(/\s+/).map(Number);

// TODO: print the sum
console.log(a + b);
$code$,
    'typescript', $code$declare const require: any;

const input: string = require('fs').readFileSync(0, 'utf8').trim();
const [a, b] = input.split(/\s+/).map(Number);

// TODO: print the sum
console.log(a + b);
$code$,
    'python', $code$import sys


def main() -> None:
    a, b = map(int, sys.stdin.read().split())
    # TODO: print the sum
    print(a + b)


main()
$code$,
    'java', $code$import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) throws IOException {
        BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
        StringTokenizer st = new StringTokenizer(reader.readLine());
        long a = Long.parseLong(st.nextToken());
        long b = Long.parseLong(st.nextToken());
        // TODO: print the sum
        System.out.println(a + b);
    }
}
$code$,
    'csharp', $code$using System;

public class Program
{
    public static void Main()
    {
        var parts = Console.ReadLine().Split(' ', StringSplitOptions.RemoveEmptyEntries);
        long a = long.Parse(parts[0]);
        long b = long.Parse(parts[1]);
        // TODO: print the sum
        Console.WriteLine(a + b);
    }
}
$code$
  )
);

insert into public.test_cases (problem_id, position, is_sample, input, expected_output) values
  ('b0000000-0000-4000-8000-000000000001', 1, true,  E'2 3\n',                       E'5\n'),
  ('b0000000-0000-4000-8000-000000000001', 2, true,  E'-4 10\n',                     E'6\n'),
  ('b0000000-0000-4000-8000-000000000001', 3, false, E'0 0\n',                       E'0\n'),
  ('b0000000-0000-4000-8000-000000000001', 4, false, E'2000000000 2000000000\n',     E'4000000000\n'),   -- overflows a 32-bit int
  ('b0000000-0000-4000-8000-000000000001', 5, false, E'-2000000000 -2000000000\n',   E'-4000000000\n'),
  ('b0000000-0000-4000-8000-000000000001', 6, false, E'   7    8   \n',              E'15\n');           -- messy whitespace

-- ---------------------------------------------------------------------------
-- Problem 2: Palindrome Check
-- ---------------------------------------------------------------------------
insert into public.problems (id, contest_id, title, position, time_limit_ms, memory_limit_mb, statement, starter_code) values (
  'b0000000-0000-4000-8000-000000000002',
  'c0000000-0000-4000-8000-000000000001',
  'Palindrome Check', 2, 2000, 256,
  $md$Given a line of text, decide whether it is a palindrome **considering only letters and digits** and **ignoring case**.

### Input
A single line of text (1 to 100 000 characters).

### Output
Print `YES` if it is a palindrome, otherwise `NO`.

### Example
`A man, a plan, a canal: Panama` → `YES`
$md$,
  jsonb_build_object(
    'javascript', $code$const line = require('fs').readFileSync(0, 'utf8').split('\n')[0];

// TODO: decide whether `line` is a palindrome
console.log('NO');
$code$,
    'typescript', $code$declare const require: any;

const line: string = require('fs').readFileSync(0, 'utf8').split('\n')[0];

// TODO: decide whether `line` is a palindrome
console.log('NO');
$code$,
    'python', $code$import sys


def main() -> None:
    line = sys.stdin.readline().rstrip('\n')
    # TODO: decide whether `line` is a palindrome
    print("NO")


main()
$code$,
    'java', $code$import java.io.*;

public class Main {
    public static void main(String[] args) throws IOException {
        BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
        String line = reader.readLine();
        // TODO: decide whether `line` is a palindrome
        System.out.println("NO");
    }
}
$code$,
    'csharp', $code$using System;

public class Program
{
    public static void Main()
    {
        string line = Console.ReadLine();
        // TODO: decide whether `line` is a palindrome
        Console.WriteLine("NO");
    }
}
$code$
  )
);

insert into public.test_cases (problem_id, position, is_sample, input, expected_output) values
  ('b0000000-0000-4000-8000-000000000002', 1, true,  E'A man, a plan, a canal: Panama\n', E'YES\n'),
  ('b0000000-0000-4000-8000-000000000002', 2, true,  E'race a car\n',                     E'NO\n'),
  ('b0000000-0000-4000-8000-000000000002', 3, false, E'a\n',                              E'YES\n'),
  ('b0000000-0000-4000-8000-000000000002', 4, false, E'!!\n',                             E'YES\n'),  -- nothing alphanumeric
  ('b0000000-0000-4000-8000-000000000002', 5, false, E'No lemon, no melon\n',             E'YES\n'),
  ('b0000000-0000-4000-8000-000000000002', 6, false, E'0P\n',                             E'NO\n'),   -- digits vs letters
  ('b0000000-0000-4000-8000-000000000002', 7, false, E'Was it a car or a cat I saw?\n',   E'YES\n');

-- Problems for the upcoming contest (hidden from participants until it starts)
insert into public.problems (contest_id, title, position, statement) values
  ('c0000000-0000-4000-8000-000000000002', 'Mystery Problem', 1, 'Revealed when the contest starts.');
