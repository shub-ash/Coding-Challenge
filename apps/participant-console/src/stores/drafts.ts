import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Language } from '@/lib/languages'

/**
 * Editor drafts, saved to localStorage so a refresh, a language switch or a closed tab
 * never loses work. A missing draft means "use the starter code".
 */
interface DraftsState {
  /** Editor contents keyed by draftKey(problemId, language). */
  code: Record<string, string>
  /** Language last picked for each problem. */
  languageByProblem: Record<string, Language>
  /** Language last picked anywhere - the default for problems you haven't opened yet. */
  lastLanguage: Language | null

  setCode: (problemId: string, language: Language, code: string) => void
  /** Drop the draft so the editor falls back to the starter code. */
  clearCode: (problemId: string, language: Language) => void
  setLanguage: (problemId: string, language: Language) => void
}

export const draftKey = (problemId: string, language: Language) => `${problemId}:${language}`

export const useDrafts = create<DraftsState>()(
  persist(
    set => ({
      code: {},
      languageByProblem: {},
      lastLanguage: null,

      setCode: (problemId, language, code) =>
        set(state => ({ code: { ...state.code, [draftKey(problemId, language)]: code } })),

      clearCode: (problemId, language) =>
        set(state => {
          const code = { ...state.code }
          delete code[draftKey(problemId, language)]
          return { code }
        }),

      setLanguage: (problemId, language) =>
        set(state => ({
          languageByProblem: { ...state.languageByProblem, [problemId]: language },
          lastLanguage: language,
        })),
    }),
    { name: 'code-challenge:drafts', version: 1 },
  ),
)
