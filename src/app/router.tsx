import { createBrowserRouter } from 'react-router'
import { AuthRoot } from '@/features/auth/AuthRoot'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { PublicOnly, RequireManager } from '@/features/auth/guards'
import { AppLayout } from './layouts/AppLayout'
import { NotFoundPage } from './NotFoundPage'
import { ROUTES } from './routes'

export const router = createBrowserRouter([
  {
    element: <AuthRoot />,
    children: [
      { path: ROUTES.login, element: <PublicOnly><LoginPage /></PublicOnly> },
      { path: ROUTES.forgotPassword, element: <PublicOnly><ForgotPasswordPage /></PublicOnly> },
      { path: ROUTES.resetPassword, element: <ResetPasswordPage /> },
      {
        element: <RequireManager><AppLayout /></RequireManager>,
        children: [
          {
            index: true,
            lazy: async () => ({ Component: (await import('@/features/dashboard/DashboardPage')).DashboardPage }),
          },
          {
            path: ROUTES.entry,
            lazy: async () => ({ Component: (await import('@/features/entry/EntryPage')).EntryPage }),
          },
          {
            path: ROUTES.closing,
            lazy: async () => ({ Component: (await import('@/features/closing/ClosingPage')).ClosingPage }),
          },
          {
            path: ROUTES.days,
            lazy: async () => ({ Component: (await import('@/features/closing/DaysPage')).DaysPage }),
          },
          {
            path: ROUTES.payouts,
            lazy: async () => ({ Component: (await import('@/features/payouts/PayoutsPage')).PayoutsPage }),
          },
          {
            path: ROUTES.purchases,
            lazy: async () => ({ Component: (await import('@/features/purchases/PurchasesPage')).PurchasesPage }),
          },
          {
            path: ROUTES.stock,
            lazy: async () => ({ Component: (await import('@/features/stock/StockPage')).StockPage }),
          },
          {
            path: ROUTES.exports,
            lazy: async () => ({ Component: (await import('@/features/exports/ExportsPage')).ExportsPage }),
          },
          {
            path: ROUTES.catalog,
            lazy: async () => ({ Component: (await import('@/features/catalog/CatalogPage')).CatalogPage }),
          },
          {
            path: ROUTES.settings,
            lazy: async () => ({ Component: (await import('@/features/settings/SettingsPage')).SettingsPage }),
          },
          {
            path: ROUTES.audit,
            lazy: async () => ({ Component: (await import('@/features/audit/AuditPage')).AuditPage }),
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])
