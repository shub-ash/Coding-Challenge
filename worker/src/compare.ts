/**
 * Output comparison.
 *
 * Exact byte comparison is hostile: Windows line endings, a trailing space or a missing
 * final newline would fail a correct answer. Most judges normalise like this:
 *   - CRLF / CR -> LF
 *   - strip trailing whitespace on every line
 *   - ignore trailing blank lines
 * Leading whitespace and blank lines *between* lines still matter.
 */
export function normalizeOutput(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n+$/, '');
}

export function outputsMatch(actual: string, expected: string): boolean {
  return normalizeOutput(actual) === normalizeOutput(expected);
}

/** Truncate text that is stored in the database / shown in the UI. */
export function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n… (${text.length - maxChars} more characters truncated)`;
}
