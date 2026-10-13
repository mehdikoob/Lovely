/**
 * Règles d'accès à l'application (V1 : gérant uniquement).
 * Miroir côté interface de private.is_admin() : la vraie protection reste la RLS.
 */
export type AccessProfile = {
  role: 'admin' | 'employee'
  active: boolean
}

export function canUseApp(profile: AccessProfile | null | undefined): boolean {
  return profile?.active === true && profile.role === 'admin'
}
