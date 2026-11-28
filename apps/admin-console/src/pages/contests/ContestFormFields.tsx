import { FormField } from '@/components/FormField'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { ContestFormValues } from '@/lib/contests'
import { LOCAL_TIME_ZONE } from '@/lib/format'
import type { FieldErrors } from '@/lib/form'

interface ContestFormFieldsProps {
  values: ContestFormValues
  errors: FieldErrors
  onChange: (patch: Partial<ContestFormValues>) => void
}

/** Title, description and time window - shared by "New contest" and the Settings tab. */
export function ContestFormFields({ values, errors, onChange }: ContestFormFieldsProps) {
  return (
    <div className="grid gap-4">
      <FormField label="Title" htmlFor="contest-title" error={errors.title}>
        <Input
          id="contest-title"
          value={values.title}
          maxLength={200}
          onChange={e => onChange({ title: e.target.value })}
          aria-invalid={!!errors.title}
        />
      </FormField>

      <FormField
        label="Description"
        htmlFor="contest-description"
        error={errors.description}
        hint="Shown to participants on the contest page: rules, prizes, how scoring works."
      >
        <Textarea
          id="contest-description"
          rows={4}
          value={values.description}
          onChange={e => onChange({ description: e.target.value })}
          aria-invalid={!!errors.description}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Starts" htmlFor="contest-starts" error={errors.starts_at} hint={`Your time zone (${LOCAL_TIME_ZONE})`}>
          <Input
            id="contest-starts"
            type="datetime-local"
            value={values.starts_at}
            onChange={e => onChange({ starts_at: e.target.value })}
            aria-invalid={!!errors.starts_at}
          />
        </FormField>
        <FormField label="Ends" htmlFor="contest-ends" error={errors.ends_at}>
          <Input
            id="contest-ends"
            type="datetime-local"
            value={values.ends_at}
            onChange={e => onChange({ ends_at: e.target.value })}
            aria-invalid={!!errors.ends_at}
          />
        </FormField>
      </div>
    </div>
  )
}
