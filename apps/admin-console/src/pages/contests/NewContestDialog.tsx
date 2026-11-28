import { PlusIcon } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { contestFormSchema, toContestRow, type ContestFormValues } from '@/lib/contests'
import { toDatetimeLocal } from '@/lib/format'
import { fieldErrors, type FieldErrors } from '@/lib/form'
import { errorMessage, supabase } from '@/lib/supabase'
import { ContestFormFields } from './ContestFormFields'

/** Sensible defaults: tomorrow at 10:00, two hours long. */
function defaultValues(): ContestFormValues {
  const start = new Date()
  start.setDate(start.getDate() + 1)
  start.setHours(10, 0, 0, 0)
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000)
  return { title: '', description: '', starts_at: toDatetimeLocal(start.toISOString()), ends_at: toDatetimeLocal(end.toISOString()) }
}

export function NewContestDialog() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [values, setValues] = useState(defaultValues)
  const [published, setPublished] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (next) {
      setValues(defaultValues())
      setPublished(false)
      setErrors({})
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsed = contestFormSchema.safeParse(values)
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setSaving(true)
    const { data, error } = await supabase
      .from('contests')
      .insert({ ...toContestRow(parsed.data), is_published: published })
      .select('id')
      .single()
    setSaving(false)
    if (error) {
      toast.error(errorMessage(error))
      return
    }
    toast.success('Contest created - now add some problems')
    setOpen(false)
    navigate(`/contests/${data.id}?tab=problems`)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <PlusIcon />
          New contest
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>New contest</DialogTitle>
            <DialogDescription>You can change everything later in the contest's settings.</DialogDescription>
          </DialogHeader>

          <ContestFormFields values={values} errors={errors} onChange={patch => setValues(v => ({ ...v, ...patch }))} />

          <div className="flex items-start gap-3 rounded-lg border p-3">
            <Switch id="contest-published" checked={published} onCheckedChange={setPublished} />
            <div className="grid gap-1">
              <Label htmlFor="contest-published">Published</Label>
              <p className="text-xs text-muted-foreground">
                Participants only see published contests. Leave this off while you prepare problems.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Creating…' : 'Create contest'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
