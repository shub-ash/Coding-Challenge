import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { LANGUAGE_INFO, type Language } from '@/lib/languages'
import { CodeEditor } from './code-editor'

export function EditorPanel({
  languages,
  language,
  onLanguageChange,
  code,
  onCodeChange,
  canReset,
  onReset,
}: {
  languages: Language[]
  language: Language
  onLanguageChange: (language: Language) => void
  code: string
  onCodeChange: (code: string) => void
  /** false while the editor still holds the untouched starter code */
  canReset: boolean
  onReset: () => void
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-3 border-b px-3">
        <Select value={language} onValueChange={value => onLanguageChange(value as Language)}>
          <SelectTrigger size="sm" className="w-36" aria-label="Language">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {languages.map(option => (
              <SelectItem key={option} value={option}>
                {LANGUAGE_INFO[option].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="truncate text-xs text-muted-foreground">{LANGUAGE_INFO[language].runtime}</span>
        <ResetButton languageLabel={LANGUAGE_INFO[language].label} disabled={!canReset} onReset={onReset} />
      </div>

      <div className="min-h-0 flex-1">
        <CodeEditor language={language} value={code} onChange={onCodeChange} />
      </div>
    </div>
  )
}

function ResetButton({ languageLabel, disabled, onReset }: { languageLabel: string; disabled: boolean; onReset: () => void }) {
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="ml-auto" disabled={disabled}>
          <RotateCcw />
          Reset
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reset to starter code?</DialogTitle>
          <DialogDescription>
            Your {languageLabel} code for this problem will be replaced with the starter code. Code you submitted stays
            available in the Submissions tab.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button
            variant="destructive"
            onClick={() => {
              onReset()
              setOpen(false)
            }}
          >
            Reset code
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
