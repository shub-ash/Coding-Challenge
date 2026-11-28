import { CodeXmlIcon } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { z } from 'zod'
import { FormField } from '@/components/FormField'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { fieldErrors, type FieldErrors } from '@/lib/form'
import { errorMessage } from '@/lib/supabase'
import { useAuth } from '@/stores/auth'

const loginSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
})

export function LoginPage() {
  const ready = useAuth(s => s.ready)
  const session = useAuth(s => s.session)
  const signIn = useAuth(s => s.signIn)
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [submitting, setSubmitting] = useState(false)

  // Already signed in (or just signed in and the profile has loaded): go where we were heading.
  if (ready && session) {
    const from = (location.state as { from?: string } | null)?.from ?? '/'
    return <Navigate to={from} replace />
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsed = loginSchema.safeParse({ email, password })
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setErrors({})
    setSubmitting(true)
    try {
      await signIn(parsed.data.email, parsed.data.password)
      // The auth store loads the profile next; the redirect above happens once it's ready.
    } catch (error) {
      setErrors({ form: errorMessage(error) })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="grid min-h-svh place-items-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <div className="mb-2 flex items-center gap-2 font-heading font-semibold">
            <CodeXmlIcon className="size-5" />
            Code Challenge <span className="text-muted-foreground">· Admin</span>
          </div>
          <CardTitle className="text-lg">Organiser sign in</CardTitle>
          <CardDescription>Manage contests, problems and test cases, and watch the judge at work.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
            <FormField label="Email" htmlFor="email" error={errors.email}>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={e => setEmail(e.target.value)}
                aria-invalid={!!errors.email}
              />
            </FormField>
            <FormField label="Password" htmlFor="password" error={errors.password}>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                aria-invalid={!!errors.password}
              />
            </FormField>
            {errors.form && <p className="text-sm text-destructive">{errors.form}</p>}
            <Button type="submit" size="lg" disabled={submitting || (!!session && !ready)}>
              {submitting || (session && !ready) ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
