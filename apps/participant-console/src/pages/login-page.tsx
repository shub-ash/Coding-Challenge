import { Loader2 } from 'lucide-react'
import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { AuthCard } from '@/components/auth-card'
import { FormField } from '@/components/form-field'
import { Spinner } from '@/components/states'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/supabase'
import { useAuth } from '@/stores/auth'

const loginSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
})

type LoginValues = z.infer<typeof loginSchema>

export default function LoginPage() {
  const ready = useAuth(s => s.ready)
  const signedIn = useAuth(s => s.session !== null)
  const signIn = useAuth(s => s.signIn)
  const location = useLocation()

  const [values, setValues] = useState<LoginValues>({ email: '', password: '' })
  const [errors, setErrors] = useState<Partial<Record<keyof LoginValues, string[]>>>({})
  const [submitting, setSubmitting] = useState(false)

  if (!ready) return <Spinner className="h-svh" />
  if (signedIn) {
    // Signed in (now or already): continue to the page that sent us here.
    const from = (location.state as { from?: string } | null)?.from ?? '/'
    return <Navigate to={from} replace />
  }

  const update = (field: keyof LoginValues) => (event: ChangeEvent<HTMLInputElement>) =>
    setValues(v => ({ ...v, [field]: event.target.value }))

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = loginSchema.safeParse(values)
    if (!parsed.success) {
      setErrors(z.flattenError(parsed.error).fieldErrors)
      return
    }
    setErrors({})
    setSubmitting(true)
    try {
      await signIn(parsed.data.email, parsed.data.password)
      // The auth store receives the new session and this page redirects.
    } catch (error) {
      toast.error(errorMessage(error))
      setSubmitting(false)
    }
  }

  return (
    <AuthCard
      title="Sign in"
      description="Welcome back - sign in to join contests and submit code."
      footer={
        <>
          New here?&nbsp;
          <Link to="/signup" className="font-medium text-foreground underline-offset-4 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          autoFocus
          value={values.email}
          onChange={update('email')}
          error={errors.email?.[0]}
        />
        <FormField
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          value={values.password}
          onChange={update('password')}
          error={errors.password?.[0]}
        />
        <Button type="submit" size="lg" disabled={submitting} className="mt-2">
          {submitting && <Loader2 className="animate-spin" />}
          Sign in
        </Button>
      </form>
    </AuthCard>
  )
}
