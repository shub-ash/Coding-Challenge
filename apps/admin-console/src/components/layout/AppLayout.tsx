import { ActivityIcon, CodeXmlIcon, ListChecksIcon, TrophyIcon } from 'lucide-react'
import { Suspense } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { UserMenu } from './UserMenu'

const NAV_ITEMS = [
  // Contest detail and problem pages live under /contests/..., so they highlight "Contests".
  { to: '/', label: 'Contests', icon: TrophyIcon, matches: (path: string) => path === '/' || path.startsWith('/contests') },
  { to: '/submissions', label: 'Submissions', icon: ListChecksIcon, matches: (path: string) => path.startsWith('/submissions') },
  { to: '/system', label: 'System', icon: ActivityIcon, matches: (path: string) => path.startsWith('/system') },
]

/** Top navigation + page container for every signed-in admin page. */
export function AppLayout() {
  const { pathname } = useLocation()

  return (
    <div className="min-h-svh">
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2 font-heading font-semibold whitespace-nowrap">
            <CodeXmlIcon className="size-5" />
            <span>
              Code Challenge <span className="text-muted-foreground">· Admin</span>
            </span>
          </Link>
          <nav className="flex flex-1 items-center gap-1 overflow-x-auto">
            {NAV_ITEMS.map(({ to, label, icon: Icon, matches }) => (
              <Link
                key={to}
                to={to}
                aria-current={matches(pathname) ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                  matches(pathname) && 'bg-muted text-foreground',
                )}
              >
                <Icon className="size-4" />
                <span className="hidden sm:inline">{label}</span>
              </Link>
            ))}
          </nav>
          <UserMenu />
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Lazily loaded pages (the Monaco ones) show this while their code downloads. */}
        <Suspense fallback={<PageSkeleton />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}

function PageSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-64 w-full" />
    </div>
  )
}
