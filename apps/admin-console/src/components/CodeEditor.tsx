import Editor, { type BeforeMount } from '@monaco-editor/react'
import { Skeleton } from '@/components/ui/skeleton'
import { usePrefersDark } from '@/hooks/use-prefers-dark'
import { isLanguage, LANGUAGE_INFO } from '@/lib/languages'

// Monaco's TypeScript service type-checks JS/TS like an IDE would. Solutions run as plain
// scripts on Node without @types/node, so `require('fs')` etc. would be flagged as errors.
// Turn off the semantic (type) checks but keep syntax errors - those are genuinely useful.
const configureMonaco: BeforeMount = monaco => {
  const options = { noSemanticValidation: true, noSyntaxValidation: false }
  monaco.typescript.typescriptDefaults.setDiagnosticsOptions(options)
  monaco.typescript.javascriptDefaults.setDiagnosticsOptions(options)
}

interface CodeEditorProps {
  /** One of LANGUAGES (anything else is shown as plain text). */
  language: string
  value: string
  onChange?: (value: string) => void
  readOnly?: boolean
  height?: number | string
  /**
   * Monaco keeps one model (text + undo history) per path. Give each logical document its own
   * path, e.g. `starter/python`, so switching tabs doesn't mix up their contents.
   */
  path?: string
}

/**
 * Monaco editor wrapper. Import this only from lazily loaded routes - Monaco itself is fetched
 * from a CDN on first use by @monaco-editor/react's loader.
 */
export function CodeEditor({ language, value, onChange, readOnly = false, height = 360, path }: CodeEditorProps) {
  const dark = usePrefersDark()
  return (
    <div className="overflow-hidden rounded-lg border">
      <Editor
        height={height}
        path={path}
        language={isLanguage(language) ? LANGUAGE_INFO[language].monaco : 'plaintext'}
        value={value}
        onChange={next => onChange?.(next ?? '')}
        theme={dark ? 'vs-dark' : 'light'}
        beforeMount={configureMonaco}
        loading={<Skeleton className="size-full rounded-none" />}
        options={{
          readOnly,
          minimap: { enabled: false },
          fontSize: 13,
          scrollBeyondLastLine: false,
          automaticLayout: true,
          tabSize: 4,
          renderLineHighlight: readOnly ? 'none' : 'line',
        }}
      />
    </div>
  )
}
