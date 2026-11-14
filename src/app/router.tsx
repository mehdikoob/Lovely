import { createBrowserRouter } from 'react-router'
import { AuthRoot } from '@/features/auth/AuthRoot'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { PublicOnly, RequireManager } from '@/features/auth/guards'
import { AppLayout } from './layouts/AppLayout'
import { NotFoundPage } from './NotFoundPage'
import { RouteError } from './RouteError'
import { ROUTES } from './routes'

export const router = createBrowserRouter([
  {
    element: <AuthRoot />,
    errorElement: <RouteError />,
    children: [
      { path: ROUTES.login, element: <PublicOnly><LoginPage /></PublicOnly> },
      { path: ROUTES.forgotPassword, element: <PublicOnly><ForgotPasswordPage /></PublicOnly> },
      { path: ROUTES.resetPassword, element: <ResetPasswordPage /> },
      {
        element: <RequireManager><AppLayout /></RequireManager>,
        errorElement: <RouteError />,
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
            path: ROUTES.purchases,
            lazy: async () => ({ Component: (await import('@/features/purchases/PurchasesPage')).PurchasesPage }),
          },
          {
            path: ROUTES.charges,
            lazy: async () => ({ Component: (await import('@/features/charges/ChargesPage')).ChargesPage }),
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
            path: ROUTES.invoices,
            lazy: async () => ({ Component: (await import('@/features/invoices/InvoicesPage')).InvoicesPage }),
          },
          {
            path: ROUTES.fiscalYears,
            lazy: async () => ({ Component: (await import('@/features/fiscal/FiscalYearsPage')).FiscalYearsPage }),
          },
          {
            path: ROUTES.catalog,
            lazy: async () => ({ Component: (await import('@/features/catalog/CatalogPage')).CatalogPage }),
          },
          {
            path: ROUTES.settings,
            lazy: async () => ({ Component: (await import('@/features/settings/SettingsPage')).SettingsPage }),
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])
