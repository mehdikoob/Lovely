import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as authService from '@/services/auth.service'
import type { Session } from '@/services/auth.service'
import { AuthContext, type AuthContextValue } from './AuthContext'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [isPasswordRecovery, setPasswordRecovery] = useState(false)

  useEffect(() => {
    let mounted = true
    authService
      .getSession()
      .then((s) => mounted && setSession(s))
      .catch(() => mounted && setSession(null))

    // Pas d'appel Supabase dans ce callback (risque de blocage côté supabase-js).
    const unsubscribe = authService.onAuthChange((event, s) => {
      setSession(s)
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)
      if (event === 'SIGNED_OUT') {
        setPasswordRecovery(false)
        queryClient.clear()
      }
    })
    return () => {
      mounted = false
      unsubscribe()
    }
  }, [queryClient])

  const userId = session?.user.id
  const profileQuery = useQuery({
    queryKey: ['auth', 'profile', userId],
    queryFn: () => authService.fetchMyProfile(userId!),
    enabled: !!userId,
    staleTime: 5 * 60_000,
  })

  const signOut = useCallback(() => authService.signOut(), [])
  const endPasswordRecovery = useCallback(() => setPasswordRecovery(false), [])

  const value = useMemo<AuthContextValue>(() => {
    let status: AuthContextValue['status']
    if (session === undefined) status = 'loading'
    else if (session === null) status = 'signed_out'
    else if (profileQuery.isPending) status = 'loading'
    else status = 'signed_in'

    return {
      status,
      session: session ?? null,
      profile: profileQuery.data ?? null,
      isPasswordRecovery,
      endPasswordRecovery,
      signOut,
    }
  }, [session, profileQuery.isPending, profileQuery.data, isPasswordRecovery, endPasswordRecovery, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
