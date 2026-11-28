import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppLayout } from '@/components/layout/app-layout'
import { Spinner } from '@/components/states'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useSystemTheme } from '@/hooks/use-prefers-dark'
import ContestPage from '@/pages/contest-page'
import ContestsPage from '@/pages/contests-page'
import LeaderboardPage from '@/pages/leaderboard-page'
import LoginPage from '@/pages/login-page'
import NotFoundPage from '@/pages/not-found-page'
import SignupPage from '@/pages/signup-page'
import { useAuth } from '@/stores/auth'

// The workspace pulls in Monaco and the markdown renderer - load it only when needed.
const ProblemWorkspacePage = lazy(() => import('@/pages/workspace/problem-workspace-page'))

export default function App() {
  const init = useAuth(s => s.init)
  useEffect(() => init(), [init])
  useSystemTheme()

  return (
    <BrowserRouter>
      <TooltipProvider delayDuration={300}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />

          {/* Everything below requires a signed-in user (AppLayout redirects to /login). */}
          <Route element={<AppLayout />}>
            <Route index element={<ContestsPage />} />
            <Route path="contests/:contestId" element={<ContestPage />} />
            <Route path="contests/:contestId/leaderboard" element={<LeaderboardPage />} />
            <Route
              path="contests/:contestId/problems/:problemId"
              element={
                <Suspense fallback={<Spinner />}>
                  <ProblemWorkspacePage />
                </Suspense>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
        <Toaster richColors closeButton />
      </TooltipProvider>
    </BrowserRouter>
  )
}
