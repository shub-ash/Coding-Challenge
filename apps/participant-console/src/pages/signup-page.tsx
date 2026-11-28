import { Loader2, MailCheck } from 'lucide-react'
import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { AuthCard } from '@/components/auth-card'
import { FormField } from '@/components/form-field'
import { Spinner } from '@/components/states'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/supabase'
import { useAuth } from '@/stores/auth'

// Mirrors the database (profiles.display_name is 1-50 chars) and Supabase Auth's
// minimum_password_length (supabase/config.jsonc).
const signupSchema = z.object({
  displayName: z.string().trim().min(1, 'Enter a display name').max(50, 'Keep it under 50 characters'),
  email: z.email('Enter a valid email address'),
  password: z.string().min(6, 'Use at least 6 characters'),
})

type SignupValues = z.infer<typeof signupSchema>

export default function SignupPage() {
  const ready = useAuth(s => s.ready)
  const signedIn = useAuth(s => s.session !== null)
  const signUp = useAuth(s => s.signUp)

  const [values, setValues] = useState<SignupValues>({ displayName: '', email: '', password: '' })
  const [errors, setErrors] = useState<Partial<Record<keyof SignupValues, string[]>>>({})
  const [submitting, setSubmitting] = useState(false)
  const [checkEmail, setCheckEmail] = useState(false)

  if (!ready) return <Spinner className="h-svh" />
  if (signedIn) return <Navigate to="/" replace />

  if (checkEmail) {
    return (
      <AuthCard title="Check your inbox" description={`We sent a confirmation link to ${values.email}.`}>
        <div className="flex flex-col items-center gap-4 text-center text-sm text-muted-foreground">
          <MailCheck className="size-10" />
          <p>Confirm your email address, then sign in to start competing.</p>
          <Button asChild variant="outline" className="w-full">
            <Link to="/login">Back to sign in</Link>
          </Button>
        </div>
      </AuthCard>
    )
  }

  const update = (field: keyof SignupValues) => (event: ChangeEvent<HTMLInputElement>) =>
    setValues(v => ({ ...v, [field]: event.target.value }))

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = signupSchema.safeParse(values)
    if (!parsed.success) {
      setErrors(z.flattenError(parsed.error).fieldErrors)
      return
    }
    setErrors({})
    setSubmitting(true)
    try {
      const { needsEmailConfirmation } = await signUp(parsed.data.email, parsed.data.password, parsed.data.displayName)
      // Otherwise we're signed in straight away and the redirect above kicks in.
      if (needsEmailConfirmation) setCheckEmail(true)
    } catch (error) {
      toast.error(errorMessage(error))
      setSubmitting(false)
    }
  }

  return (
    <AuthCard
      title="Create an account"
      description="Your display name is shown on the leaderboard."
      footer={
        <>
          Already have an account?&nbsp;
          <Link to="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormField
          id="displayName"
          label="Display name"
          autoComplete="nickname"
          autoFocus
          maxLength={50}
          value={values.displayName}
          onChange={update('displayName')}
          error={errors.displayName?.[0]}
        />
        <FormField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={update('email')}
          error={errors.email?.[0]}
        />
        <FormField
          id="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          value={values.password}
          onChange={update('password')}
          error={errors.password?.[0]}
        />
        <Button type="submit" size="lg" disabled={submitting} className="mt-2">
          {submitting && <Loader2 className="animate-spin" />}
          Create account
        </Button>
      </form>
    </AuthCard>
  )
}
