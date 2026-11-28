import { ShieldXIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/stores/auth'

/** Signed in, but profiles.is_admin is false. */
export function NotAuthorizedPage() {
  const email = useAuth(s => s.session?.user.email)
  const signOut = useAuth(s => s.signOut)

  return (
    <div className="grid min-h-svh place-items-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <ShieldXIcon className="mb-2 size-8 text-destructive" />
          <CardTitle className="text-lg">Not authorized</CardTitle>
          <CardDescription>
            This console is for organisers. You're signed in as <strong>{email}</strong>, which isn't an organiser
            account. If you're taking part in the event, use the participant site instead.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => void signOut()}>
            Sign out
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
