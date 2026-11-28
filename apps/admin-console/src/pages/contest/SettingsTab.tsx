import { EyeIcon, EyeOffIcon, Trash2Icon } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { contestFormSchema, toContestRow, type ContestFormValues } from '@/lib/contests'
import { toDatetimeLocal } from '@/lib/format'
import { fieldErrors, type FieldErrors } from '@/lib/form'
import { errorMessage, supabase, type Contest } from '@/lib/supabase'
import { ContestFormFields } from '../contests/ContestFormFields'

interface SettingsTabProps {
  contest: Contest
  onSaved: () => Promise<void>
}

export function SettingsTab({ contest, onSaved }: SettingsTabProps) {
  return (
    <div className="grid max-w-3xl gap-6">
      <DetailsCard contest={contest} onSaved={onSaved} />
      <VisibilityCard contest={contest} onSaved={onSaved} />
      <DangerZoneCard contest={contest} />
    </div>
  )
}

function DetailsCard({ contest, onSaved }: SettingsTabProps) {
  // The saved values, in form shape. Recomputed from props, so after a save + reload the form
  // compares equal again and the Save button disables itself.
  const saved: ContestFormValues = {
    title: contest.title,
    description: contest.description,
    starts_at: toDatetimeLocal(contest.starts_at),
    ends_at: toDatetimeLocal(contest.ends_at),
  }
  const [values, setValues] = useState(saved)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const dirty = JSON.stringify(values) !== JSON.stringify(saved)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsed = contestFormSchema.safeParse(values)
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setErrors({})
    setSaving(true)
    const { error } = await supabase.from('contests').update(toContestRow(parsed.data)).eq('id', contest.id)
    setSaving(false)
    if (error) {
      toast.error(errorMessage(error))
      return
    }
    toast.success('Contest saved')
    setValues(parsed.data) // e.g. the trimmed title
    await onSaved()
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} noValidate className="contents">
        <CardHeader>
          <CardTitle>Details</CardTitle>
          <CardDescription>
            Participants can join any time before the end; problems unlock at the start time.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ContestFormFields values={values} errors={errors} onChange={patch => setValues(v => ({ ...v, ...patch }))} />
        </CardContent>
        <CardFooter className="justify-end gap-2">
          {dirty && (
            <Button type="button" variant="ghost" onClick={() => setValues(saved)}>
              Discard changes
            </Button>
          )}
          <Button type="submit" disabled={!dirty || saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}

function VisibilityCard({ contest, onSaved }: SettingsTabProps) {
  const [saving, setSaving] = useState(false)

  async function togglePublished() {
    setSaving(true)
    const { error } = await supabase.from('contests').update({ is_published: !contest.is_published }).eq('id', contest.id)
    setSaving(false)
    if (error) {
      toast.error(errorMessage(error))
      return
    }
    toast.success(contest.is_published ? 'Contest unpublished' : 'Contest published')
    await onSaved()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Visibility</CardTitle>
        <CardDescription>
          {contest.is_published
            ? 'Published: participants can see this contest and join it until it ends.'
            : 'Draft: only organisers can see this contest. Publish it once problems and tests are validated.'}
        </CardDescription>
      </CardHeader>
      <CardFooter className="justify-end">
        <Button variant={contest.is_published ? 'outline' : 'default'} disabled={saving} onClick={togglePublished}>
          {contest.is_published ? <EyeOffIcon /> : <EyeIcon />}
          {contest.is_published ? 'Unpublish' : 'Publish'}
        </Button>
      </CardFooter>
    </Card>
  )
}

function DangerZoneCard({ contest }: { contest: Contest }) {
  const navigate = useNavigate()

  async function deleteContest() {
    const { error } = await supabase.from('contests').delete().eq('id', contest.id)
    if (error) throw error
    toast.success(`Deleted “${contest.title}”`)
    navigate('/')
  }

  return (
    <Card className="ring-destructive/30">
      <CardHeader>
        <CardTitle>Delete contest</CardTitle>
        <CardDescription>
          Permanently deletes the contest with all of its problems, test cases, participants, submissions and the
          leaderboard. This cannot be undone.
        </CardDescription>
      </CardHeader>
      <CardFooter className="justify-end">
        <ConfirmDialog
          trigger={
            <Button variant="destructive">
              <Trash2Icon /> Delete contest
            </Button>
          }
          title={`Delete “${contest.title}”?`}
          description="All problems, test cases, participants and submissions of this contest will be deleted permanently."
          confirmLabel="Delete contest"
          onConfirm={deleteContest}
        />
      </CardFooter>
    </Card>
  )
}
