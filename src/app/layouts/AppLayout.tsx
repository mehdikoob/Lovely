import { useEffect, type ReactNode } from 'react'
import { NavLink, Outlet, useNavigation } from 'react-router'
import { startOutbox } from '@/features/entry/outbox'
import { ROUTES } from '@/app/routes'
import { Button, ChargesIcon, Logo, cn } from '@/components/ui'
import { useAuth } from '@/features/auth/AuthContext'

const NAV: ReadonlyArray<{ to: string; label: string; end: boolean; icon?: ReactNode }> = [
  { to: ROUTES.home, label: 'Tableau de bord', end: true },
  { to: ROUTES.entry, label: 'Saisie', end: false },
  { to: ROUTES.closing, label: 'Clôture', end: false },
  { to: ROUTES.days, label: 'Journées', end: false },
  { to: ROUTES.purchases, label: 'Achats', end: false },
  { to: ROUTES.charges, label: 'Charges', end: false, icon: <ChargesIcon /> },
  { to: ROUTES.stock, label: 'Stock', end: false },
  { to: ROUTES.exports, label: 'Exports', end: false },
  { to: ROUTES.catalog, label: 'Catalogue', end: false },
  { to: ROUTES.settings, label: 'Paramètres', end: false },
]

export function AppLayout() {
  const { profile, session, signOut } = useAuth()
  const navigation = useNavigation()

  // Envoi des commandes en attente, quelle que soit la page ouverte.
  useEffect(() => startOutbox(), [])
  const name = profile?.display_name || session?.user.email || ''

  return (
    <div className="flex min-h-dvh flex-col">
      {/* Bandeau blanc pleine largeur : logo, compte, navigation */}
      <div className="border-b border-border bg-bg">
        <div className="mx-auto max-w-6xl px-4">
          <header className="flex items-center justify-between gap-3 py-3">
            <Logo className="h-10" />
            <div className="flex min-w-0 items-center gap-2">
              <span className="hidden truncate text-sm text-muted sm:inline">{name}</span>
              <Button variant="secondary" size="md" onClick={() => void signOut()}>
                Déconnexion
              </Button>
            </div>
          </header>

          <nav aria-label="Navigation principale" className="-mx-4 overflow-x-auto px-4">
            <ul className="flex gap-1">
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-12 items-center gap-1.5 whitespace-nowrap border-b-[3px] px-4 font-display text-lg uppercase tracking-wide',
                        isActive ? 'border-primary text-primary' : 'border-transparent text-text hover:text-primary',
                      )
                    }
                  >
                    {item.icon}
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>

      <main
        className={cn(
          'mx-auto w-full max-w-6xl flex-1 px-4 pb-8 pt-6 transition-opacity duration-100',
          navigation.state === 'loading' && 'opacity-60',
        )}
      >
        <Outlet />
      </main>
    </div>
  )
}
