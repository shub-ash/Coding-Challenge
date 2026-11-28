import { SaveIcon } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { FormField } from '@/components/FormField'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { fieldErrors, type FieldErrors } from '@/lib/form'
import { isLanguage, LANGUAGE_INFO, LANGUAGES, type Language } from '@/lib/languages'
import { errorMessage, supabase, type Problem } from '@/lib/supabase'
import { StarterCodeEditor } from './StarterCodeEditor'
import { StatementEditor } from './StatementEditor'

/** Form state. Numbers are kept as strings while editing (an input can be empty mid-typing). */
interface ProblemDraft {
  title: string
  position: string
  time_limit_ms: string
  memory_limit_mb: string
  allowed_languages: Language[]
  statement: string
  starter_code: Partial<Record<Language, string>>
}

// Mirrors the CHECK constraints on public.problems.
const problemSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200, 'At most 200 characters'),
  position: z.coerce.number().int('Whole numbers only'),
  time_limit_ms: z.coerce.number().int('Whole numbers only').min(100, 'At least 100 ms').max(10_000, 'At most 10,000 ms'),
  memory_limit_mb: z.coerce.number().int('Whole numbers only').min(32, 'At least 32 MB').max(1024, 'At most 1024 MB'),
  allowed_languages: z.array(z.enum(LANGUAGES)).min(1, 'Allow at least one language'),
  statement: z.string().max(50_000, 'At most 50,000 characters'),
  // Drop empty entries: no starter code means "use the default template".
  starter_code: z
    .record(z.string(), z.string())
    .transform(code => Object.fromEntries(Object.entries(code).filter(([, source]) => source.trim() !== ''))),
})

const NEW_STATEMENT = `Describe the task here.

## Input

What the program reads from **stdin**.

## Output

What the program must print to **stdout**.

## Constraints

- 1 ≤ n ≤ 10^5
`

function toDraft(problem: Problem | null, nextPosition: number): ProblemDraft {
  if (!problem) {
    return {
      title: '',
      position: String(nextPosition),
      time_limit_ms: '2000',
      memory_limit_mb: '256',
      allowed_languages: [...LANGUAGES],
      statement: NEW_STATEMENT,
      starter_code: {},
    }
  }
  return {
    title: problem.title,
    position: String(problem.position),
    time_limit_ms: String(problem.time_limit_ms),
    memory_limit_mb: String(problem.memory_limit_mb),
    allowed_languages: problem.allowed_languages.filter(isLanguage),
    statement: problem.statement,
    starter_code: problem.starter_code as Partial<Record<Language, string>>,
  }
}

interface ProblemFormProps {
  contestId: string
  /** null = creating a new problem. */
  problem: Problem | null
  nextPosition: number
  onSaved: () => void
  onDirtyChange: (dirty: boolean) => void
}

/** Details, statement and starter code - everything stored on the problems row. */
export function ProblemForm({ contestId, problem, nextPosition, onSaved, onDirtyChange }: ProblemFormProps) {
  const navigate = useNavigate()
  const [saved, setSaved] = useState(() => toDraft(problem, nextPosition))
  const [draft, setDraft] = useState(saved)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)

  // Tell the page (it warns before leaving, and the Validate panel warns about unsaved edits).
  useEffect(() => {
    onDirtyChange(dirty)
    return () => onDirtyChange(false)
  }, [dirty, onDirtyChange])

  const update = (patch: Partial<ProblemDraft>) => setDraft(d => ({ ...d, ...patch }))

  function toggleLanguage(language: Language, allowed: boolean) {
    const next = allowed ? [...draft.allowed_languages, language] : draft.allowed_languages.filter(l => l !== language)
    update({ allowed_languages: LANGUAGES.filter(l => next.includes(l)) }) // keep canonical order
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsed = problemSchema.safeParse(draft)
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      toast.error('Please fix the highlighted fields')
      return
    }
    setErrors({})
    setSaving(true)
    try {
      if (problem) {
        const { error } = await supabase.from('problems').update(parsed.data).eq('id', problem.id)
        if (error) throw error
        toast.success('Problem saved')
        setSaved(draft)
        onSaved()
      } else {
        const { data, error } = await supabase
          .from('problems')
          .insert({ ...parsed.data, contest_id: contestId })
          .select('id')
          .single()
        if (error) throw error
        toast.success('Problem created - now add test cases')
        // Same page, now in "edit" mode - which unlocks test cases and validation.
        navigate(`/contests/${contestId}/problems/${data.id}`, { replace: true })
      }
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
          <CardDescription>
            Limits apply per test case. Slower runtimes (Java, C#) automatically get extra start-up allowance from
            the judge.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
            <FormField label="Title" htmlFor="problem-title" error={errors.title}>
              <Input
                id="problem-title"
                value={draft.title}
                maxLength={200}
                onChange={e => update({ title: e.target.value })}
                aria-invalid={!!errors.title}
              />
            </FormField>
            <FormField label="Position" htmlFor="problem-position" error={errors.position} hint="Order in the contest">
              <Input
                id="problem-position"
                type="number"
                step={1}
                value={draft.position}
                onChange={e => update({ position: e.target.value })}
                aria-invalid={!!errors.position}
              />
            </FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Time limit (ms)" htmlFor="problem-time" error={errors.time_limit_ms} hint="100 – 10,000 ms">
              <Input
                id="problem-time"
                type="number"
                min={100}
                max={10_000}
                step={100}
                value={draft.time_limit_ms}
                onChange={e => update({ time_limit_ms: e.target.value })}
                aria-invalid={!!errors.time_limit_ms}
              />
            </FormField>
            <FormField label="Memory limit (MB)" htmlFor="problem-memory" error={errors.memory_limit_mb} hint="32 – 1024 MB">
              <Input
                id="problem-memory"
                type="number"
                min={32}
                max={1024}
                step={32}
                value={draft.memory_limit_mb}
                onChange={e => update({ memory_limit_mb: e.target.value })}
                aria-invalid={!!errors.memory_limit_mb}
              />
            </FormField>
          </div>
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">Allowed languages</legend>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {LANGUAGES.map(language => (
                <div key={language} className="flex items-center gap-2">
                  <Checkbox
                    id={`language-${language}`}
                    checked={draft.allowed_languages.includes(language)}
                    onCheckedChange={checked => toggleLanguage(language, checked === true)}
                  />
                  <Label htmlFor={`language-${language}`} className="font-normal">
                    {LANGUAGE_INFO[language].label}
                  </Label>
                </div>
              ))}
            </div>
            {errors.allowed_languages && <p className="text-xs text-destructive">{errors.allowed_languages}</p>}
          </fieldset>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Statement</CardTitle>
        </CardHeader>
        <CardContent>
          <StatementEditor value={draft.statement} onChange={statement => update({ statement })} error={errors.statement} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Starter code</CardTitle>
          <CardDescription>
            What participants see in the editor when they open the problem. Programs read stdin and write stdout.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <StarterCodeEditor
            problemKey={problem?.id ?? 'new'}
            languages={draft.allowed_languages}
            value={draft.starter_code}
            onChange={(language, code) => update({ starter_code: { ...draft.starter_code, [language]: code } })}
          />
        </CardContent>
      </Card>

      {/* Sticks to the bottom of the screen while any of the three cards above is visible. */}
      <div className="sticky bottom-4 z-10 flex justify-end">
        <div className="flex items-center gap-3 rounded-xl border bg-background/95 p-2 pl-4 shadow-lg backdrop-blur">
          <span className="text-sm text-muted-foreground">
            {problem ? (dirty ? 'Unsaved changes' : 'All changes saved') : 'New problem'}
          </span>
          {dirty && problem && (
            <Button type="button" variant="ghost" onClick={() => setDraft(saved)}>
              Discard
            </Button>
          )}
          <Button type="submit" disabled={saving || (!!problem && !dirty)}>
            <SaveIcon />
            {saving ? 'Saving…' : problem ? 'Save problem' : 'Create problem'}
          </Button>
        </div>
      </div>
    </form>
  )
}
