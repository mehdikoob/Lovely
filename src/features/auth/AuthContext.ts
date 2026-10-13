import { createContext, useContext } from 'react'
import type { Profile, Session } from '@/services/auth.service'

export type AuthStatus = 'loading' | 'signed_out' | 'signed_in'

export type AuthContextValue = {
  status: AuthStatus
  session: Session | null
  profile: Profile | null
  /** Vrai quand l'utilisateur arrive depuis un lien de réinitialisation de mot de passe. */
  isPasswordRecovery: boolean
  endPasswordRecovery: () => void
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>')
  return ctx
}
