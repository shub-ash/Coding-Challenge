import { z } from 'zod'

// Fail fast (and loudly) if the app was built without its configuration.
const schema = z.object({
  VITE_SUPABASE_URL: z.url(),
  // Supabase "publishable" key (sb_publishable_...) or legacy anon key. Safe to ship to
  // browsers: Row Level Security decides what it can do.
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
})

const parsed = schema.safeParse(import.meta.env)
if (!parsed.success) {
  throw new Error(
    `Missing/invalid environment variables:\n${parsed.error.issues.map(i => `  ${i.path.join('.')}: ${i.message}`).join('\n')}\nCopy .env.example to .env.local.`,
  )
}

export const env = parsed.data
