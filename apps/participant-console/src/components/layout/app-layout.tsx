import { useEffect } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { toast } from 'sonner'
import { Spinner } from '@/components/states'
import { useAuth } from '@/stores/auth'
import { AppHeader } from './app-header'

/**
 * Shell for every signed-in page: header on top, page below. The page area scrolls on its
 * own, so the problem workspace can fill exactly the remaining height.
 *
 * Signed-out visitors are sent to /login (remembering where they were going). We wait
 * for the initial session check (`ready`) so a signed-in user never sees a redirect flicker.
 */
export function AppLayout() {
  const ready = useAuth(s => s.ready)
  const signedIn = useAuth(s => s.session !== null)
  const location = useLocation()
  const isTestEnvironment = /^\/contests\/[^/]+\/problems\/[^/]+$/.test(location.pathname)

  useEffect(() => {
    if (isTestEnvironment || document.fullscreenElement !== document.documentElement) return
    void document.exitFullscreen().catch(() => {
      toast.error('Could not exit full screen. Press Esc to exit.')
    })
  }, [isTestEnvironment])

  if (!ready) return <Spinner className="h-svh" />
  if (!signedIn) return <Navigate to="/login" replace state={{ from: location.pathname }} />

  return (
    <div className="flex h-svh flex-col">
      <AppHeader />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  )
}
