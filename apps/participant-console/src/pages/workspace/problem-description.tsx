import { CircleCheck, Clock, MemoryStick } from 'lucide-react'
import { CodeBlock } from '@/components/code-block'
import { MarkdownContent } from '@/components/markdown'
import { Badge } from '@/components/ui/badge'
import type { Problem, TestCase } from '@/lib/supabase'

export function ProblemDescription({
  problem,
  samples,
  solved,
  copyDisabled,
}: {
  problem: Problem
  samples: TestCase[]
  solved: boolean
  copyDisabled: boolean
}) {
  return (
    <div className="flex flex-col gap-6 p-5">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">{problem.title}</h1>
          {solved && (
            <Badge variant="outline" className="border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <CircleCheck />
              Solved
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">
            <Clock />
            Time limit: {problem.time_limit_ms / 1000} s
          </Badge>
          <Badge variant="secondary">
            <MemoryStick />
            Memory limit: {problem.memory_limit_mb} MB
          </Badge>
        </div>
      </div>

      <MarkdownContent>{problem.statement}</MarkdownContent>

      {samples.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">Sample tests</h2>
          {samples.map((sample, index) => (
            <div key={sample.id} className="@container flex flex-col gap-2 rounded-lg border p-3">
              <p className="text-sm font-medium">Sample {index + 1}</p>
              <div className="grid gap-3 @md:grid-cols-2">
                <CodeBlock label="Input" text={sample.input} copyDisabled={copyDisabled} />
                <CodeBlock label="Expected output" text={sample.expected_output} copyDisabled={copyDisabled} />
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
