import { CompassIcon } from 'lucide-react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'

export function NotFoundPage() {
  return (
    <EmptyState
      icon={CompassIcon}
      title="Page not found"
      description="There's nothing at this address."
      action={
        <Button asChild variant="outline">
          <Link to="/">Go to contests</Link>
        </Button>
      }
    />
  )
}
