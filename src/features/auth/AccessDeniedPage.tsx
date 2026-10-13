import { Alert, Button } from '@/components/ui'
import { useAuth } from './AuthContext'
import { AuthLayout } from './AuthLayout'

/** Compte connecté mais sans droit d'accès (employé, compte désactivé, profil introuvable). */
export function AccessDeniedPage() {
  const { signOut, session } = useAuth()

  return (
    <AuthLayout title="Accès refusé">
      <Alert tone="danger">
        Le compte {session?.user.email ? <strong>{session.user.email}</strong> : 'utilisé'} n'a pas accès à cet outil.
        Seul le gérant peut l'utiliser.
      </Alert>
      <Button variant="secondary" className="w-full" onClick={() => void signOut()}>
        Se déconnecter
      </Button>
    </AuthLayout>
  )
}
