import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'

interface StatementEditorProps {
  value: string
  onChange: (value: string) => void
  error?: string
}

/** Markdown source on "Write", rendered exactly like participants will see it on "Preview". */
export function StatementEditor({ value, onChange, error }: StatementEditorProps) {
  return (
    <Tabs defaultValue="write">
      <TabsList>
        <TabsTrigger value="write">Write</TabsTrigger>
        <TabsTrigger value="preview">Preview</TabsTrigger>
      </TabsList>
      <TabsContent value="write" className="grid gap-1.5">
        <Textarea
          id="problem-statement"
          value={value}
          onChange={e => onChange(e.target.value)}
          rows={18}
          className="font-mono text-sm"
          aria-invalid={!!error}
          placeholder="Describe the task, the input and output format, constraints and an example."
        />
        {error ? (
          <p className="text-xs text-destructive">{error}</p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Markdown with GitHub extensions (tables, task lists, fenced code). Sample tests are shown to participants
            automatically - no need to copy them here.
          </p>
        )}
      </TabsContent>
      <TabsContent value="preview">
        <div className="min-h-40 rounded-lg border p-4">
          {value.trim() ? (
            <div className="prose prose-sm max-w-none dark:prose-invert">
              <Markdown remarkPlugins={[remarkGfm]}>{value}</Markdown>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground italic">Nothing to preview yet.</p>
          )}
        </div>
      </TabsContent>
    </Tabs>
  )
}
