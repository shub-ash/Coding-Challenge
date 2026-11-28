import type { Session } from '@supabase/supabase-js'
import { create } from 'zustand'
import { supabase, type Profile } from '@/lib/supabase'

interface AuthState {
  session: Session | null
  profile: Profile | null
  /** false until the initial session check has finished (avoid redirect flicker). */
  ready: boolean
  init: () => () => void
  signIn: (email: string, password: string) => Promise<void>
  /** Resolves to true when the project requires email confirmation before the first sign-in. */
  signUp: (email: string, password: string, displayName: string) => Promise<{ needsEmailConfirmation: boolean }>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

async function loadProfile(userId: string): Promise<Profile | null> {
  const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  return data
}

export const useAuth = create<AuthState>((set, get) => ({
  session: null,
  profile: null,
  ready: false,

  init: () => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      set({ session })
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

  signUp: async (email, password, displayName) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName }, emailRedirectTo: window.location.origin },
    })
    if (error) throw error
    // No session back means "confirm your email first" (auth.email.enable_confirmations).
    return { needsEmailConfirmation: data.session === null }
  },

  signOut: async () => {
    await supabase.auth.signOut()
    set({ session: null, profile: null })
  },

  refreshProfile: async () => {
    const userId = get().session?.user.id
    if (userId) set({ profile: await loadProfile(userId) })
  },
}))

/** The signed-in user's id ('' while signed out - only use inside <RequireAuth>). */
export const useUserId = () => useAuth(s => s.session?.user.id ?? '')
