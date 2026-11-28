import { PlayIcon, TriangleAlertIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { CodeEditor } from '@/components/CodeEditor'
import { SubmissionResults } from '@/components/SubmissionResults'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useSubmission } from '@/hooks/use-submission'
import { formatDuration, msBetween } from '@/lib/format'
import { DEFAULT_TEMPLATES, isLanguage, LANGUAGE_INFO, type Language } from '@/lib/languages'
import { isFinal } from '@/lib/status'
import { errorMessage, supabase, type Problem } from '@/lib/supabase'

interface ValidatePanelProps {
  /** The SAVED problem - the judge only ever sees what is stored in the database. */
  problem: Problem
  hasUnsavedChanges: boolean
}

/**
 * Submit a reference solution against every test (samples + hidden) - the same path a
 * participant's submission takes: submit_code() -> queue -> worker -> verdict via Realtime.
 * Admins bypass the contest window / join / rate-limit checks, so this works on drafts.
 */
export function ValidatePanel({ problem, hasUnsavedChanges }: ValidatePanelProps) {
  const languages = problem.allowed_languages.filter(isLanguage)
  const starterCode = problem.starter_code as Partial<Record<Language, string>>
  const [selected, setSelected] = useState<Language | undefined>(languages[0])
  const language = selected && languages.includes(selected) ? selected : languages[0]
  const [sources, setSources] = useState<Partial<Record<Language, string>>>({})
  const [submissionId, setSubmissionId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const submission = useSubmission(submissionId)
  const judging = submitting || (submissionId !== null && (!submission || !isFinal(submission.status)))

  if (!language) return null
  // Start from the starter code (or the generic template) so there's something to edit.
  const source = sources[language] ?? starterCode[language] ?? DEFAULT_TEMPLATES[language]

  async function runAllTests() {
    if (!language) return
    setSubmitting(true)
    const { data, error } = await supabase.rpc('submit_code', {
      p_problem_id: problem.id,
      p_language: language,
      p_source_code: source,
      p_kind: 'submit',
    })
    setSubmitting(false)
    if (error) {
      toast.error(errorMessage(error))
      return
    }
    setSubmissionId(data)
  }

  return (
    <Card id="validate">
      <CardHeader>
        <CardTitle>Validate with a reference solution</CardTitle>
        <CardDescription>
          Paste a correct solution and run it against all tests before going live. If it isn't accepted, the tests
          (or the solution) need another look. Validation runs show up under Submissions as yours.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {hasUnsavedChanges && (
          <Alert>
            <TriangleAlertIcon />
            <AlertDescription>
              You have unsaved changes on this page. The judge uses the saved problem and test cases - save first.
            </AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Select value={language} onValueChange={value => setSelected(value as Language)}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {languages.map(lang => (
                <SelectItem key={lang} value={lang}>
                  {LANGUAGE_INFO[lang].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-xs text-muted-foreground">{LANGUAGE_INFO[language].runtime}</span>
          <Button className="ml-auto" onClick={() => void runAllTests()} disabled={judging}>
            <PlayIcon /> {judging ? 'Judging…' : 'Run against all tests'}
          </Button>
        </div>

        <CodeEditor
          path={`validate/${problem.id}/${language}`}
          language={language}
          value={source}
          onChange={code => setSources(s => ({ ...s, [language]: code }))}
          height={300}
        />

        {submissionId && !submission && <p className="text-sm text-muted-foreground">Submitting…</p>}
        {submission && (
          <div className="grid gap-3 rounded-lg border p-4">
            <SubmissionResults submission={submission} />
            {isFinal(submission.status) && (
              <p className="text-xs text-muted-foreground">
                Waited {formatDuration(msBetween(submission.created_at, submission.started_at))} in the queue, judged in{' '}
                {formatDuration(msBetween(submission.started_at, submission.finished_at))}
                {submission.attempts > 1 && ` (${submission.attempts} attempts)`}. Hidden tests are reported as “Test
                1”, “Test 2”… matching the labels in the list above.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
