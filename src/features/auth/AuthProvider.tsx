import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { canUseApp } from '@/domain/access'
import { jwtSessionInfo } from '@/domain/mfa'
import * as authService from '@/services/auth.service'
import type { Session } from '@/services/auth.service'
import { AuthContext, type AuthContextValue, type MfaState } from './AuthContext'
import { clearTrustedDeviceToken, readTrustedDeviceToken } from './trustedDevice'

/** Double authentification : déjà satisfaite, appareil de confiance, code à saisir ou téléphone à inscrire. */
async function resolveMfa(userId: string): Promise<MfaState> {
  if (await authService.mfaSatisfied()) return 'ok'
  const token = readTrustedDeviceToken(userId)
  if (token) {
    if (await authService.resumeTrustedDevice(token)) return 'ok'
    clearTrustedDeviceToken(userId)
  }
  return (await authService.verifiedTotpFactorId()) ? 'challenge' : 'enroll'
}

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

  // Recalculé à chaque nouvelle session ou changement de niveau (code validé), pas à chaque rafraîchissement du jeton.
  const jwt = session ? jwtSessionInfo(session.access_token) : null
  const needsMfa = !!userId && canUseApp(profileQuery.data)
  const mfaQuery = useQuery({
    queryKey: ['auth', 'mfa', userId, jwt?.sessionId, jwt?.aal],
    queryFn: () => resolveMfa(userId!),
    enabled: needsMfa,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  })
  const refreshMfa = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['auth', 'mfa'] }),
    [queryClient],
  )

  const signOut = useCallback(() => authService.signOut(), [])
  const endPasswordRecovery = useCallback(() => setPasswordRecovery(false), [])

  const value = useMemo<AuthContextValue>(() => {
    let status: AuthContextValue['status']
    if (session === undefined) status = 'loading'
    else if (session === null) status = 'signed_out'
    else if (profileQuery.isPending) status = 'loading'
    else if (needsMfa && mfaQuery.isPending) status = 'loading'
    else status = 'signed_in'

    return {
      status,
      session: session ?? null,
      profile: profileQuery.data ?? null,
      mfa: needsMfa ? (mfaQuery.data ?? (mfaQuery.isError ? 'error' : null)) : null,
      refreshMfa,
      isPasswordRecovery,
      endPasswordRecovery,
      signOut,
    }
  }, [
    session,
    profileQuery.isPending,
    profileQuery.data,
    needsMfa,
    mfaQuery.isPending,
    mfaQuery.data,
    mfaQuery.isError,
    refreshMfa,
    isPasswordRecovery,
    endPasswordRecovery,
    signOut,
  ])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
