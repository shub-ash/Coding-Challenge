import { CopyIcon, InfoIcon, PlusIcon, SaveIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useQuery } from '@/hooks/use-query'
import { errorMessage, supabase, type TestCase } from '@/lib/supabase'

const MAX_FIELD_BYTES = 1_048_576 // CHECK constraint on test_cases.input / expected_output

async function fetchTestCases(problemId: string) {
  const { data, error } = await supabase
    .from('test_cases')
    .select('*')
    .eq('problem_id', problemId)
    .order('position')
    .order('created_at')
  if (error) throw error
  // fetchedAt changes on every load - used as a React key to reset the editor after a save.
  return { rows: data, fetchedAt: Date.now() }
}

interface TestCasesSectionProps {
  problemId: string
  onDirtyChange: (dirty: boolean) => void
}

export function TestCasesSection({ problemId, onDirtyChange }: TestCasesSectionProps) {
  const { data, reload } = useQuery(() => fetchTestCases(problemId), [problemId])

  return (
    <Card id="test-cases">
      <CardHeader>
        <CardTitle>Test cases</CardTitle>
        <CardDescription>
          Each test feeds <em>input</em> to the program's stdin and compares stdout with the <em>expected output</em>.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <Alert>
          <InfoIcon />
          <AlertDescription>
            <ul className="list-disc space-y-1 pl-4">
              <li>
                <strong>Sample</strong> tests are shown to participants in the problem and used by their “Run” button.
              </li>
              <li>
                <strong>Hidden</strong> tests are only read by the judge. They never reach a participant's browser (the
                database refuses to return them), and results never include their input or output.
              </li>
              <li>
                Outputs are compared ignoring trailing whitespace on each line, trailing blank lines and Windows line
                endings. Leading spaces and blank lines in between still matter.
              </li>
              <li>
                A submission runs the samples first, then the hidden tests (each group in the order below), and stops
                at the first failing test.
              </li>
            </ul>
          </AlertDescription>
        </Alert>
        {data ? (
          <TestCaseList key={data.fetchedAt} problemId={problemId} saved={data.rows} onSaved={reload} onDirtyChange={onDirtyChange} />
        ) : (
          <Skeleton className="h-48 w-full" />
        )}
      </CardContent>
    </Card>
  )
}

/** An editable test case. `id` is missing for rows that haven't been saved yet. */
interface Draft {
  key: string
  id?: string
  input: string
  expected_output: string
  is_sample: boolean
}

const toDraft = (t: TestCase): Draft => ({ key: t.id, id: t.id, input: t.input, expected_output: t.expected_output, is_sample: t.is_sample })
const blankDraft = (is_sample: boolean): Draft => ({ key: crypto.randomUUID(), input: '', expected_output: '', is_sample })

/** Labels exactly as the judge names them in results: "Sample 1", "Sample 2", "Test 1", ... */
function judgeLabels(drafts: Draft[]): string[] {
  let samples = 0
  let hidden = 0
  return drafts.map(d => (d.is_sample ? `Sample ${++samples}` : `Test ${++hidden}`))
}

const byteLength = (text: string) => new TextEncoder().encode(text).length

interface TestCaseListProps {
  problemId: string
  saved: TestCase[]
  onSaved: () => Promise<void>
  onDirtyChange: (dirty: boolean) => void
}

function TestCaseList({ problemId, saved, onSaved, onDirtyChange }: TestCaseListProps) {
  const [drafts, setDrafts] = useState(() => saved.map(toDraft))
  const [saving, setSaving] = useState(false)
  const dirty = JSON.stringify(drafts) !== JSON.stringify(saved.map(toDraft))
  const labels = judgeLabels(drafts)
  const sampleCount = drafts.filter(d => d.is_sample).length

  useEffect(() => {
    onDirtyChange(dirty)
    return () => onDirtyChange(false)
  }, [dirty, onDirtyChange])

  const updateDraft = (key: string, patch: Partial<Draft>) =>
    setDrafts(list => list.map(d => (d.key === key ? { ...d, ...patch } : d)))

  const duplicate = (index: number) =>
    setDrafts(list => [...list.slice(0, index + 1), { ...list[index], key: crypto.randomUUID(), id: undefined }, ...list.slice(index + 1)])

  const remove = (key: string) => setDrafts(list => list.filter(d => d.key !== key))

  /** Delete removed rows, update changed ones, insert new ones. Positions follow the list order. */
  async function save() {
    if (drafts.some(d => byteLength(d.input) > MAX_FIELD_BYTES || byteLength(d.expected_output) > MAX_FIELD_BYTES)) {
      toast.error('Inputs and expected outputs are limited to 1 MB each')
      return
    }

    const savedById = new Map(saved.map(t => [t.id, t]))
    const removedIds = saved.filter(t => !drafts.some(d => d.id === t.id)).map(t => t.id)
    const rows = drafts.map((d, index) => ({
      id: d.id,
      row: { problem_id: problemId, position: index + 1, input: d.input, expected_output: d.expected_output, is_sample: d.is_sample },
    }))
    const added = rows.filter(({ id }) => !id).map(({ row }) => row)
    const changed = rows.flatMap(({ id, row }) => {
      const before = id ? savedById.get(id) : undefined
      if (!id || !before) return []
      const same =
        before.position === row.position &&
        before.input === row.input &&
        before.expected_output === row.expected_output &&
        before.is_sample === row.is_sample
      return same ? [] : [{ id, ...row }]
    })

    setSaving(true)
    try {
      if (removedIds.length > 0) {
        const { error } = await supabase.from('test_cases').delete().in('id', removedIds)
        if (error) throw error
      }
      if (changed.length > 0) {
        // Every row has an id, so upsert = "update these rows" in a single request.
        const { error } = await supabase.from('test_cases').upsert(changed)
        if (error) throw error
      }
      if (added.length > 0) {
        const { error } = await supabase.from('test_cases').insert(added)
        if (error) throw error
      }
      toast.success('Test cases saved')
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setSaving(false)
      // Reload either way: after a partial failure the list should show what is really stored.
      await onSaved()
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          <strong>{sampleCount}</strong> sample{sampleCount === 1 ? '' : 's'} ·{' '}
          <strong>{drafts.length - sampleCount}</strong> hidden
          {drafts.length > 0 && drafts.length === sampleCount && (
            <span className="ml-2 text-amber-700 dark:text-amber-400">
              (no hidden tests - participants can hard-code the answers)
            </span>
          )}
        </p>
        <div className="flex items-center gap-2">
          {dirty && <span className="text-sm text-muted-foreground">Unsaved changes</span>}
          {dirty && (
            <Button variant="ghost" onClick={() => setDrafts(saved.map(toDraft))}>
              Discard
            </Button>
          )}
          <Button onClick={() => void save()} disabled={!dirty || saving}>
            <SaveIcon /> {saving ? 'Saving…' : 'Save test cases'}
          </Button>
        </div>
      </div>

      {drafts.length === 0 && (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No test cases yet. Add one or two samples (explained in the statement) and several hidden tests, including
          edge cases.
        </p>
      )}

      {drafts.map((draft, index) => (
        <Card key={draft.key} size="sm" className="bg-muted/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              #{index + 1}
              <span className="text-xs font-normal text-muted-foreground">runs as “{labels[index]}”</span>
              {!draft.id && <span className="text-xs font-normal text-amber-700 dark:text-amber-400">new</span>}
            </CardTitle>
            <CardAction className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <Switch
                  id={`sample-${draft.key}`}
                  checked={draft.is_sample}
                  onCheckedChange={is_sample => updateDraft(draft.key, { is_sample })}
                />
                <Label htmlFor={`sample-${draft.key}`} className="font-normal">
                  Sample
                </Label>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label="Duplicate" title="Duplicate" onClick={() => duplicate(index)}>
                <CopyIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Delete"
                title="Delete"
                className="text-destructive"
                onClick={() => remove(draft.key)}
              >
                <Trash2Icon />
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`input-${draft.key}`}>Input (stdin)</Label>
              <Textarea
                id={`input-${draft.key}`}
                value={draft.input}
                onChange={e => updateDraft(draft.key, { input: e.target.value })}
                rows={5}
                spellCheck={false}
                className="bg-background font-mono text-xs"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`output-${draft.key}`}>Expected output (stdout)</Label>
              <Textarea
                id={`output-${draft.key}`}
                value={draft.expected_output}
                onChange={e => updateDraft(draft.key, { expected_output: e.target.value })}
                rows={5}
                spellCheck={false}
                className="bg-background font-mono text-xs"
              />
            </div>
          </CardContent>
        </Card>
      ))}

      <div className="flex gap-2">
        <Button variant="outline" onClick={() => setDrafts(list => [...list, blankDraft(true)])}>
          <PlusIcon /> Add sample
        </Button>
        <Button variant="outline" onClick={() => setDrafts(list => [...list, blankDraft(false)])}>
          <PlusIcon /> Add hidden test
        </Button>
      </div>
    </div>
  )
}
