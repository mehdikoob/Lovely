import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigation } from 'react-router'
import { startOutbox } from '@/features/entry/outbox'
import { ROUTES } from '@/app/routes'
import { Button, ChargesIcon, Logo, cn } from '@/components/ui'
import { useAuth } from '@/features/auth/AuthContext'

type NavItem = { to: string; label: string; end: boolean; icon?: ReactNode }

/** Pages du quotidien, toujours visibles. */
const NAV: ReadonlyArray<NavItem> = [
  { to: ROUTES.home, label: 'Tableau de bord', end: true },
  { to: ROUTES.entry, label: 'Saisie', end: false },
  { to: ROUTES.closing, label: 'Clôture', end: false },
  { to: ROUTES.days, label: 'Journées', end: false },
  { to: ROUTES.purchases, label: 'Achats', end: false },
  { to: ROUTES.charges, label: 'Charges', end: false, icon: <ChargesIcon /> },
  { to: ROUTES.stock, label: 'Stock', end: false },
]

/** Pages plus rares, regroupées sous « Plus ». */
const MORE: ReadonlyArray<NavItem> = [
  { to: ROUTES.invoices, label: 'Factures', end: false },
  { to: ROUTES.exports, label: 'Exports', end: false },
  { to: ROUTES.fiscalYears, label: 'Exercices', end: false },
  { to: ROUTES.catalog, label: 'Catalogue', end: false },
  { to: ROUTES.settings, label: 'Paramètres', end: false },
]

const navItemClass = (isActive: boolean) =>
  cn(
    'flex min-h-12 items-center gap-1.5 whitespace-nowrap border-b-[3px] px-3 font-display text-lg uppercase tracking-wide',
    isActive ? 'border-primary text-primary' : 'border-transparent text-text hover:text-primary',
  )

/** Menu déroulant « Plus » : affiche le nom de la page ouverte quand elle en fait partie. */
function MoreMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLLIElement>(null)
  const { pathname } = useLocation()
  const current = MORE.find((i) => pathname === i.to || pathname.startsWith(`${i.to}/`))

  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  return (
    <li ref={ref} className="relative">
      <button type="button" aria-expanded={open} aria-haspopup="true" className={navItemClass(!!current)} onClick={() => setOpen((o) => !o)}>
        {current ? current.label : 'Plus'}
        <span aria-hidden="true" className="text-sm">
          ▾
        </span>
      </button>
      {open && (
        <ul className="absolute left-0 z-20 mt-1 min-w-48 md:left-auto md:right-0 rounded-card border border-border bg-bg py-1 shadow-lg">
          {MORE.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-12 items-center px-4 font-display text-lg uppercase tracking-wide',
                    isActive ? 'text-primary' : 'text-text hover:bg-card hover:text-primary',
                  )
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

export function AppLayout() {
  const { signOut } = useAuth()
  const navigation = useNavigation()

  // Envoi des commandes en attente, quelle que soit la page ouverte.
  useEffect(() => startOutbox(), [])

  return (
    <div className="flex min-h-dvh flex-col">
      {/* Bandeau blanc pleine largeur : logo, compte, navigation */}
      <div className="border-b border-border bg-bg print:hidden">
        <div className="mx-auto max-w-6xl px-4">
          <header className="flex items-center justify-between gap-3 py-3">
            <Logo className="h-10" />
            <div className="flex min-w-0 items-center gap-2">
              <Button variant="secondary" size="md" onClick={() => void signOut()}>
                Déconnexion
              </Button>
            </div>
          </header>

          <nav aria-label="Navigation principale" className="-mx-3">
            <ul className="flex flex-wrap">
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end} className={({ isActive }) => navItemClass(isActive)}>
                    {item.icon}
                    {item.label}
                  </NavLink>
                </li>
              ))}
              <MoreMenu />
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
