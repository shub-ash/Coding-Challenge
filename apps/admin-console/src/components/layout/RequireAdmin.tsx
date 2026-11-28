import { Loader2Icon } from 'lucide-react'
import { Navigate, useLocation } from 'react-router'
import { NotAuthorizedPage } from '@/pages/NotAuthorizedPage'
import { useAuth } from '@/stores/auth'
import { AppLayout } from './AppLayout'

/**
 * Route guard for everything except /login.
 * RLS is the real security boundary - this only decides what to render.
 */
export function RequireAdmin() {
  const ready = useAuth(s => s.ready)
  const session = useAuth(s => s.session)
  const profile = useAuth(s => s.profile)
  const location = useLocation()

  if (!ready) return <FullPageSpinner />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (!profile?.is_admin) return <NotAuthorizedPage />
  return <AppLayout />
}

export function FullPageSpinner() {
  return (
    <div className="grid min-h-svh place-items-center">
      <Loader2Icon className="size-6 animate-spin text-muted-foreground" />
    </div>
  )
}
