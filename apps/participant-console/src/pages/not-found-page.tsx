import { SearchX } from 'lucide-react'
import { Link } from 'react-router'
import { Page } from '@/components/page'
import { EmptyState } from '@/components/states'
import { Button } from '@/components/ui/button'

export default function NotFoundPage() {
  return (
    <Page>
      <EmptyState icon={SearchX} title="Page not found">
        <span>That link doesn't lead anywhere.</span>
        <Button asChild variant="outline">
          <Link to="/">Back to contests</Link>
        </Button>
      </EmptyState>
    </Page>
  )
}
