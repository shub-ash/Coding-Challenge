import { useState } from 'react'
import { CodeEditor } from '@/components/CodeEditor'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DEFAULT_TEMPLATES, LANGUAGE_INFO, type Language } from '@/lib/languages'

interface StarterCodeEditorProps {
  /** Used to give every (problem, language) its own Monaco model. */
  problemKey: string
  languages: Language[]
  value: Partial<Record<Language, string>>
  onChange: (language: Language, code: string) => void
}

/** One Monaco editor with a tab per allowed language. */
export function StarterCodeEditor({ problemKey, languages, value, onChange }: StarterCodeEditorProps) {
  const [selected, setSelected] = useState<Language | undefined>(languages[0])
  // If the selected language was just un-ticked, fall back to the first allowed one.
  const language = selected && languages.includes(selected) ? selected : languages[0]

  if (!language) {
    return <p className="text-sm text-muted-foreground">Allow at least one language to edit its starter code.</p>
  }

  const code = value[language] ?? ''

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={language} onValueChange={next => setSelected(next as Language)}>
          <TabsList>
            {languages.map(lang => (
              <TabsTrigger key={lang} value={lang}>
                {LANGUAGE_INFO[lang].label}
                {value[lang]?.trim() && <span className="size-1.5 rounded-full bg-emerald-500" title="Has starter code" />}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex gap-2">
          {code && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(language, '')}>
              Clear
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => onChange(language, DEFAULT_TEMPLATES[language])}>
            Insert default template
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Runtime: {LANGUAGE_INFO[language].runtime}.{' '}
        {code.trim() ? '' : 'Empty - participants will get the generic stdin/stdout template for this language.'}
      </p>
      <CodeEditor
        path={`starter/${problemKey}/${language}`}
        language={language}
        value={code}
        onChange={next => onChange(language, next)}
        height={320}
      />
    </div>
  )
}
