import { DEFAULT_TEMPLATES, LANGUAGES, type Language } from './languages'
import type { Problem } from './supabase'

/** The problem's allowed languages, typed and in our standard display order. */
export function allowedLanguages(problem: Pick<Problem, 'allowed_languages'>): Language[] {
  return LANGUAGES.filter(language => problem.allowed_languages.includes(language))
}

/** Starter code set by the problem author, or our generic stdin/stdout template. */
export function starterCode(problem: Pick<Problem, 'starter_code'>, language: Language): string {
  // starter_code is a jsonb object: { "python": "...", "java": "..." }
  const code = (problem.starter_code as Record<string, unknown>)[language]
  return typeof code === 'string' && code.trim() !== '' ? code : DEFAULT_TEMPLATES[language]
}
