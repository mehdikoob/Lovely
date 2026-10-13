import { Outlet } from 'react-router'
import { AuthProvider } from './AuthProvider'

/** Racine des routes : fournit la session à toute l'application. */
export function AuthRoot() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  )
}
