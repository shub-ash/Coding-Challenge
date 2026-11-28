import Editor, { type BeforeMount } from '@monaco-editor/react'
import { Loader2 } from 'lucide-react'
import { usePrefersDark } from '@/hooks/use-prefers-dark'
import { LANGUAGE_INFO, type Language } from '@/lib/languages'

// Note: @monaco-editor/react loads Monaco itself from the jsDelivr CDN on first use, so
// it never ends up in our bundle (and this whole route is lazy-loaded anyway).

/**
 * The browser has no Node.js type definitions, so TypeScript would flag `require('fs')`,
 * `process`, etc. as errors. Turn type checking off but keep syntax errors.
 */
const configureMonaco: BeforeMount = monaco => {
  const diagnostics = { noSemanticValidation: true, noSyntaxValidation: false }
  monaco.typescript.typescriptDefaults.setDiagnosticsOptions(diagnostics)
  monaco.typescript.javascriptDefaults.setDiagnosticsOptions(diagnostics)
}

export function CodeEditor({
  language,
  value,
  onChange,
}: {
  language: Language
  value: string
  onChange: (value: string) => void
}) {
  const dark = usePrefersDark()

  return (
    <Editor
      language={LANGUAGE_INFO[language].monaco}
      value={value}
      onChange={next => onChange(next ?? '')}
      theme={dark ? 'vs-dark' : 'light'}
      beforeMount={configureMonaco}
      loading={<Loader2 className="size-5 animate-spin text-muted-foreground" />}
      options={{
        automaticLayout: true, // follow the resizable panels
        fixedOverflowWidgets: true,
        fontSize: 14,
        minimap: { enabled: false },
        padding: { top: 12, bottom: 12 },
        scrollBeyondLastLine: false,
        tabSize: 4,
      }}
    />
  )
}
