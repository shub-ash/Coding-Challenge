import { Loader2, Play, Send, Terminal } from 'lucide-react'
import { Kbd } from '@/components/kbd'
import { EmptyState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { MOD_KEY } from '@/hooks/use-run-shortcuts'
import type { Submission } from '@/lib/supabase'
import { SubmissionResult } from './submission-result'

interface ResultsPanelProps {
  /** The submission to show (the one just made, or the latest). */
  submission: Submission | null
  /** A submission id is known but its row hasn't loaded yet. */
  loading: boolean
  /** Run/Submit are disabled while a submission is being sent or judged. */
  pending: boolean
  /** The contest is over: Submit is closed, Run still works for practice. */
  contestEnded: boolean
  customInputEnabled: boolean
  onCustomInputEnabledChange: (enabled: boolean) => void
  customInput: string
  onCustomInputChange: (value: string) => void
  onRun: () => void
  onSubmit: () => void
  copyDisabled: boolean
}

export function ResultsPanel(props: ResultsPanelProps) {
  const { submission, loading, customInputEnabled } = props

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ActionBar {...props} />

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
        {customInputEnabled && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="custom-input" className="text-xs text-muted-foreground">
              Custom input (stdin) - added as an extra test when you Run. Submit ignores it.
            </Label>
            <Textarea
              id="custom-input"
              value={props.customInput}
              onChange={event => props.onCustomInputChange(event.target.value)}
              spellCheck={false}
              placeholder="Type the input your program should read…"
              className="max-h-48 min-h-20 font-mono text-xs md:text-xs"
            />
          </div>
        )}

        {submission ? (
          <SubmissionResult submission={submission} copyDisabled={props.copyDisabled} />
        ) : loading ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : (
          <EmptyState icon={Terminal} title="Run your code to see results here" className="border-none py-6">
            <span>
              <strong className="font-medium text-foreground">Run</strong> checks the sample tests (and your custom input).{' '}
              <strong className="font-medium text-foreground">Submit</strong> judges every test and counts for the leaderboard.
            </span>
            <span className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1">
                <Kbd>{MOD_KEY}</Kbd> <Kbd>Enter</Kbd> run
              </span>
              <span className="inline-flex items-center gap-1">
                <Kbd>{MOD_KEY}</Kbd> <Kbd>Shift</Kbd> <Kbd>Enter</Kbd> submit
              </span>
            </span>
          </EmptyState>
        )}
      </div>
    </div>
  )
}

function ActionBar({ pending, contestEnded, customInputEnabled, onCustomInputEnabledChange, onRun, onSubmit }: ResultsPanelProps) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-3 border-b px-3">
      <span className="text-sm font-medium">Results</span>

      <div className="ml-auto flex items-center gap-2">
        <Switch id="custom-input-toggle" size="sm" checked={customInputEnabled} onCheckedChange={onCustomInputEnabledChange} />
        <Label htmlFor="custom-input-toggle" className="mr-2 text-xs font-normal text-muted-foreground">
          Custom input
        </Label>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="sm" variant="outline" onClick={onRun} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Play />}
              Run
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Run the sample tests ({MOD_KEY} + Enter)
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          {/* A disabled button gets no pointer events, so the tooltip hangs off a wrapper. */}
          <TooltipTrigger asChild>
            <span tabIndex={contestEnded ? 0 : -1} className="inline-flex">
              <Button size="sm" onClick={onSubmit} disabled={pending || contestEnded}>
                <Send />
                Submit
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>
            {contestEnded
              ? 'The contest has ended - submissions are closed. Use Run to practise.'
              : `Judge against all tests (${MOD_KEY} + Shift + Enter)`}
          </TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}
