import { supabase } from './supabase'

/**
 * Create a Realtime channel with a unique name.
 *
 * `supabase.channel(name)` hands back the EXISTING channel when the name is already in use, and
 * removing a channel completes asynchronously. In development React StrictMode runs every effect
 * twice (subscribe -> cleanup -> subscribe), so a fixed name would return the channel that is
 * still being torn down. A random suffix sidesteps that.
 *
 * Always pair with `supabase.removeChannel(channel)` in the effect's cleanup.
 */
export function createChannel(name: string) {
  return supabase.channel(`${name}:${crypto.randomUUID()}`)
}
