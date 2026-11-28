import { lazy, useEffect } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { RequireAdmin } from '@/components/layout/RequireAdmin'
import { Toaster } from '@/components/ui/sonner'
import { usePrefersDark } from '@/hooks/use-prefers-dark'
import { ContestDetailPage } from '@/pages/contest/ContestDetailPage'
import { ContestsPage } from '@/pages/contests/ContestsPage'
import { LoginPage } from '@/pages/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { SystemPage } from '@/pages/SystemPage'
import { useAuth } from '@/stores/auth'

// Pages that use the Monaco editor are split into their own chunks and loaded on demand
// (the <Suspense> boundary is in AppLayout).
const ProblemEditorPage = lazy(() => import('@/pages/problem/ProblemEditorPage'))
const SubmissionsPage = lazy(() => import('@/pages/submissions/SubmissionsPage'))

export default function App() {
  const init = useAuth(s => s.init)
  useEffect(() => init(), [init])

  // Dark mode follows the operating system (index.html sets the initial class to avoid a flash).
  const dark = usePrefersDark()
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAdmin />}>
          <Route index element={<ContestsPage />} />
          <Route path="contests/:contestId" element={<ContestDetailPage />} />
          <Route path="contests/:contestId/problems/:problemId" element={<ProblemEditorPage />} />
          <Route path="submissions" element={<SubmissionsPage />} />
          <Route path="system" element={<SystemPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
      <Toaster richColors />
    </BrowserRouter>
  )
}
