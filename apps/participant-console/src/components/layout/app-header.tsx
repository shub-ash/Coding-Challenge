import { CodeXml, LogOut } from 'lucide-react'
import { Link, NavLink } from 'react-router'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { useAuth } from '@/stores/auth'

export function AppHeader() {
  return (
    <header className="flex h-14 shrink-0 items-center gap-6 border-b bg-background px-4">
      <Link to="/" className="flex items-center gap-2 font-semibold">
        <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <CodeXml className="size-4" />
        </span>
        Code Challenge
      </Link>

      <nav className="flex items-center gap-1 text-sm">
        <NavLink
          to="/"
          className={({ isActive }) =>
            cn('rounded-md px-2.5 py-1.5 text-muted-foreground hover:text-foreground', isActive && 'bg-muted text-foreground')
          }
        >
          Contests
        </NavLink>
      </nav>

      <div className="ml-auto">
        <UserMenu />
      </div>
    </header>
  )
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?'
}

function UserMenu() {
  const profile = useAuth(s => s.profile)
  const email = useAuth(s => s.session?.user.email ?? '')
  const signOut = useAuth(s => s.signOut)
  const name = profile?.display_name ?? email

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-9 gap-2 px-2">
          <Avatar size="sm">
            <AvatarFallback>{initials(name)}</AvatarFallback>
          </Avatar>
          <span className="max-w-40 truncate">{name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="flex flex-col">
          <span className="truncate text-foreground">{name}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">{email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
