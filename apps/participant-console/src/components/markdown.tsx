import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cn } from '@/lib/utils'

/**
 * Renders problem statements. GitHub-flavoured markdown (tables, strikethrough...) styled
 * with the typography plugin. Raw HTML in the source is NOT rendered (react-markdown's
 * safe default), so authors can't inject scripts.
 */
export function MarkdownContent({ children, className }: { children: string; className?: string }) {
  return (
    <div
      className={cn(
        'prose prose-sm max-w-none dark:prose-invert prose-headings:font-semibold prose-pre:border prose-pre:bg-muted prose-pre:text-foreground',
        className,
      )}
    >
      <Markdown remarkPlugins={[remarkGfm]}>{children}</Markdown>
    </div>
  )
}
