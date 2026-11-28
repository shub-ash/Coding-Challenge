import { CheckCheckIcon, CircleDashedIcon, HourglassIcon, Loader2Icon, type LucideIcon } from 'lucide-react'
import { useEffect } from 'react'
import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useQuery } from '@/hooks/use-query'
import { formatDuration } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

const POLL_MS = 5000

async function fetchQueueStats() {
  const { data, error } = await supabase.rpc('queue_stats')
  if (error) throw error
  const [row] = data
  return {
    queued: row?.queued ?? 0,
    running: row?.running ?? 0,
    // null when nothing is queued (the generated type doesn't know it's nullable)
    oldestQueuedSecs: (row?.oldest_queued_secs as number | null | undefined) ?? null,
    judgedLast5Min: row?.judged_last_5_min ?? 0,
    fetchedAt: new Date(),
  }
}

/** Above these the "oldest queued" card turns amber / red. */
const WAIT_WARNING_SECS = 30
const WAIT_CRITICAL_SECS = 120

export function SystemPage() {
  const { data: stats, reload } = useQuery(fetchQueueStats, [])

  useEffect(() => {
    const timer = window.setInterval(() => void reload(), POLL_MS)
    return () => window.clearInterval(timer)
  }, [reload])

  const wait = stats?.oldestQueuedSecs ?? null
  const waitTone = wait === null || wait < WAIT_WARNING_SECS ? undefined : wait < WAIT_CRITICAL_SECS ? 'warning' : 'critical'

  return (
    <>
      <PageHeader
        title="System"
        description={
          stats
            ? `Judge queue health - refreshes every ${POLL_MS / 1000} s (last update ${stats.fetchedAt.toLocaleTimeString()}).`
            : 'Judge queue health'
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={CircleDashedIcon}
          label="Queued"
          value={stats?.queued}
          explanation="Submissions waiting for a free worker. Short spikes during a rush are normal; the queue should drain within seconds."
        />
        <StatCard
          icon={Loader2Icon}
          label="Running"
          value={stats?.running}
          explanation="Being judged right now. It tops out at workers × WORKER_CONCURRENCY - if it sits at that ceiling while “queued” grows, you are at capacity."
        />
        <StatCard
          icon={HourglassIcon}
          label="Oldest queued"
          value={stats ? (wait === null ? '—' : formatDuration(wait * 1000)) : undefined}
          tone={waitTone}
          explanation="How long the oldest waiting submission has waited - the key scaling signal. If it keeps growing, add workers (or raise their concurrency)."
        />
        <StatCard
          icon={CheckCheckIcon}
          label="Judged (last 5 min)"
          value={stats?.judgedLast5Min}
          explanation="Throughput: verdicts written in the last five minutes. If submissions arrive faster than this, the queue will keep growing."
        />
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>How a submission is judged</CardTitle>
          <CardDescription>The numbers above map onto this pipeline.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
            <li>
              The browser calls <code className="text-foreground">submit_code()</code>, which validates the request and,
              in one transaction, inserts the submission (<em>queued</em>) and a message into the Postgres queue (pgmq).
            </li>
            <li>
              A judge worker claims the message and marks the submission <em>running</em> (this is where “queue wait”
              ends). If the worker dies, the message becomes visible again and another worker retries it (“attempts”).
            </li>
            <li>The worker runs the code against each test in a sandbox (Piston) and compares the outputs.</li>
            <li>
              It writes the verdict and per-test results; Realtime pushes the change to the participant's browser, and
              an accepted submit updates the leaderboard.
            </li>
          </ol>
        </CardContent>
      </Card>
    </>
  )
}

interface StatCardProps {
  icon: LucideIcon
  label: string
  /** undefined while loading */
  value: number | string | undefined
  explanation: string
  tone?: 'warning' | 'critical'
}

function StatCard({ icon: Icon, label, value, explanation, tone }: StatCardProps) {
  return (
    <Card
      className={cn(
        tone === 'warning' && 'ring-amber-500/50',
        tone === 'critical' && 'ring-red-500/60',
      )}
    >
      <CardHeader>
        <CardDescription className="flex items-center gap-2">
          <Icon className="size-4" />
          {label}
        </CardDescription>
        {value === undefined ? (
          <Skeleton className="h-9 w-20" />
        ) : (
          <CardTitle
            className={cn(
              'text-3xl font-semibold tabular-nums',
              tone === 'warning' && 'text-amber-600 dark:text-amber-400',
              tone === 'critical' && 'text-red-600 dark:text-red-400',
            )}
          >
            {value}
          </CardTitle>
        )}
      </CardHeader>
      <CardContent>
        <p className="text-xs text-muted-foreground">{explanation}</p>
      </CardContent>
    </Card>
  )
}
