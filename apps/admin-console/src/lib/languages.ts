// Keep in sync with worker/src/languages.ts and the CHECK constraints in the schema.
export const LANGUAGES = ['javascript', 'typescript', 'python', 'java', 'csharp'] as const
export type Language = (typeof LANGUAGES)[number]

export const LANGUAGE_INFO: Record<Language, { label: string; monaco: string; runtime: string }> = {
  javascript: { label: 'JavaScript', monaco: 'javascript', runtime: 'Node.js 20' },
  typescript: { label: 'TypeScript', monaco: 'typescript', runtime: 'Node.js 20 (types stripped, not checked)' },
  python: { label: 'Python', monaco: 'python', runtime: 'Python 3.12' },
  java: { label: 'Java', monaco: 'java', runtime: 'Java 15 (class must be named Main)' },
  csharp: { label: 'C#', monaco: 'csharp', runtime: 'Mono 6.12' },
}

/** Database columns are plain text - narrow them before indexing LANGUAGE_INFO. */
export function isLanguage(value: string): value is Language {
  return (LANGUAGES as readonly string[]).includes(value)
}

export function languageLabel(value: string): string {
  return isLanguage(value) ? LANGUAGE_INFO[value].label : value
}

/** Generic stdin/stdout templates used when a problem has no starter code for a language. */
export const DEFAULT_TEMPLATES: Record<Language, string> = {
  javascript: `const input = require('fs').readFileSync(0, 'utf8');
const lines = input.trim().split('\\n');

// Write your solution here
console.log(lines[0]);
`,
  typescript: `declare const require: any;

const input: string = require('fs').readFileSync(0, 'utf8');
const lines = input.trim().split('\\n');

// Write your solution here
console.log(lines[0]);
`,
  python: `import sys


def main() -> None:
    data = sys.stdin.read().split('\\n')
    # Write your solution here
    print(data[0])


main()
`,
  java: `import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) throws IOException {
        BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
        String line = reader.readLine();
        // Write your solution here
        System.out.println(line);
    }
}
`,
  csharp: `using System;

public class Program
{
    public static void Main()
    {
        string line = Console.ReadLine();
        // Write your solution here
        Console.WriteLine(line);
    }
}
`,
}
