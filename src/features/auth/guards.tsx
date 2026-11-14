import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { ROUTES } from '@/app/routes'
import { canUseApp } from '@/domain/access'
import { FullScreenLoader } from '@/components/ui'
import { AccessDeniedPage } from './AccessDeniedPage'
import { useAuth } from './AuthContext'
import { MfaPage } from './MfaPage'

/** Pages privées : session + profil gérant actif obligatoires. */
export function RequireManager({ children }: { children: ReactNode }) {
  const { status, profile, mfa, isPasswordRecovery } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <FullScreenLoader />
  if (status === 'signed_out') {
    return <Navigate to={ROUTES.login} replace state={{ from: location.pathname + location.search }} />
  }
  if (isPasswordRecovery) return <Navigate to={ROUTES.resetPassword} replace />
  if (!canUseApp(profile)) return <AccessDeniedPage />
  if (mfa !== 'ok') return <MfaPage />
  return children
}

/** Pages publiques (connexion) : redirige vers l'app si déjà connecté. */
export function PublicOnly({ children }: { children: ReactNode }) {
  const { status, isPasswordRecovery } = useAuth()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from

  if (status === 'loading') return <FullScreenLoader />
  if (status === 'signed_in' && !isPasswordRecovery) return <Navigate to={from ?? ROUTES.home} replace />
  return children
}
