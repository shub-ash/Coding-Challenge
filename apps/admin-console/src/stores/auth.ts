import type { Session } from '@supabase/supabase-js'
import { create } from 'zustand'
import { supabase, type Profile } from '@/lib/supabase'

interface AuthState {
  session: Session | null
  profile: Profile | null
  /**
   * false until we know who is signed in AND have loaded their profile (is_admin).
   * Guards wait for it to avoid flicker: e.g. right after sign-in the session exists but
   * the profile is still loading - without this we'd flash "Not authorized".
   */
  ready: boolean
  init: () => () => void
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

async function loadProfile(userId: string): Promise<Profile | null> {
  const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  return data
}

// Note: there is intentionally no sign-up here. Organisers are regular accounts that were
// promoted with SQL (profiles.is_admin = true) - see docs/DEPLOYMENT.md.
export const useAuth = create<AuthState>((set, get) => ({
  session: null,
  profile: null,
  ready: false,

  init: () => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const userChanged = session?.user.id !== get().session?.user.id
      set(userChanged ? { session, ready: false } : { session })
      // Don't await inside the callback (supabase-js deadlock caveat) - defer instead.
      setTimeout(async () => {
        set({ profile: session ? await loadProfile(session.user.id) : null, ready: true })
      }, 0)
    })
    return () => data.subscription.unsubscribe()
  },

  signIn: async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  },

  signOut: async () => {
    await supabase.auth.signOut()
    set({ session: null, profile: null })
  },
}))
