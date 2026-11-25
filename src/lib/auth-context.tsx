'use client'

import { createContext, useContext, useEffect, useState, useMemo } from 'react'
import { createClient } from '@/lib/supabase/client'
import { User, Session } from '@supabase/supabase-js'

type UserRole = 'hiring_manager' | 'people_ops_admin'

interface Profile {
  id: string
  email: string
  full_name: string | null
  role: UserRole
}

interface AuthContextType {
  user: User | null
  profile: Profile | null
  session: Session | null
  isLoading: boolean
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  // Memoize the Supabase client to prevent recreation on every render
  const supabase = useMemo(() => createClient(), [])

  const fetchProfile = async (userId: string) => {
    try {
      // Add timeout wrapper to prevent hanging forever
      const timeoutPromise = new Promise<null>((resolve) => 
        setTimeout(() => resolve(null), 5000)
      )
      
      const queryPromise = supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()
      
      const result = await Promise.race([queryPromise, timeoutPromise])
      
      // Timeout occurred
      if (result === null) {
        console.warn('Profile fetch timed out')
        setProfile(null)
        return
      }

      const { data, error } = result

      if (error) {
        // PGRST116 = no rows found
        if (error.code !== 'PGRST116') {
          console.error('Profile fetch error:', error.message)
        }
        setProfile(null)
        return
      }
      
      if (data) {
        setProfile(data as Profile)
      } else {
        setProfile(null)
      }
    } catch (error) {
      console.error('Error fetching profile:', error)
      setProfile(null)
    }
  }

  const refreshProfile = async () => {
    if (user) {
      await fetchProfile(user.id)
    }
  }

  const signOut = async () => {
    // Call API to clear server-side cookies
    try {
      await fetch('/api/auth/signout', { method: 'POST' })
    } catch (e) {
      console.error('Signout API error:', e)
    }
    // Also clear client-side state
    await supabase.auth.signOut()
    setUser(null)
    setProfile(null)
    setSession(null)
  }

  useEffect(() => {
    // Helper to add timeout to any promise
    const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T | null> => {
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))
      return Promise.race([promise, timeout])
    }

    // Simplified auth initialization - single source of truth
    const initAuth = async () => {
      try {
        // First, hydrate from local session (fast; does not require a network call).
        // Add timeout to prevent hanging forever if Supabase client has issues.
        const sessionResult = await withTimeout(supabase.auth.getSession(), 3000)
        
        // If getSession timed out, there might be stale localStorage data
        // Try to recover by signing out to clear state
        if (sessionResult === null) {
          console.warn('Auth: getSession timed out, clearing stale state')
          try {
            await supabase.auth.signOut()
          } catch {
            // Ignore errors during cleanup
          }
          setIsLoading(false)
          return
        }

        if (sessionResult?.data?.session) {
          const currentSession = sessionResult.data.session
          setSession(currentSession)
          setUser(currentSession.user ?? null)
          
          // Fetch profile in background - don't block UI
          if (currentSession.user) {
            fetchProfile(currentSession.user.id).catch(console.error)
          }
        }

        // Unblock UI ASAP
        setIsLoading(false)

        // Validate with the Supabase server in the background (non-blocking)
        void (async () => {
          try {
            const userResult = await withTimeout(supabase.auth.getUser(), 5000)
            const validatedUser = userResult?.data?.user

            if (validatedUser) {
              setUser(validatedUser)
              if (!sessionResult?.data?.session) {
                // If we didn't have a local session but the server says we're logged in,
                // fetch the session for token access and proceed normally.
                const refreshedSession = await withTimeout(supabase.auth.getSession(), 3000)
                if (refreshedSession?.data?.session) {
                  setSession(refreshedSession.data.session)
                }
              }
              await fetchProfile(validatedUser.id)
            } else if (sessionResult?.data?.session) {
              // Local session exists but server says no user; clear out stale state.
              setUser(null)
              setProfile(null)
              setSession(null)
            }
          } catch (error) {
            console.error('Auth validation error:', error)
          }
        })()
      } catch (error) {
        console.error('Auth initialization error:', error)
      } finally {
        // Always set loading to false (safe even if already set above).
        setIsLoading(false)
      }
    }

    initAuth()

    // Listen for auth changes (login, logout, token refresh)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, newSession) => {
        // Skip initial session - initAuth handles this
        if (event === 'INITIAL_SESSION') {
          return
        }
        
        // Update state based on auth event
        setSession(newSession)
        setUser(newSession?.user ?? null)

        if (newSession?.user) {
          fetchProfile(newSession.user.id).catch(console.error)
        } else {
          setProfile(null)
        }

        setIsLoading(false)
      }
    )

    return () => subscription.unsubscribe()
  }, [supabase])

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        session,
        isLoading,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
