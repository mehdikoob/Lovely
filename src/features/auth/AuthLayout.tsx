import type { ReactNode } from 'react'
import { BrushStroke, Card, Logo } from '@/components/ui'

/** Mise en page des écrans d'authentification : logo + carte centrée. */
export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-8">
        <div className="relative flex justify-center">
          <BrushStroke className="left-1/2 top-1/2 h-20 w-[120%] -translate-x-1/2 -translate-y-1/2" />
          <Logo className="relative h-28" />
        </div>
        <Card className="space-y-6 p-6">
          <h1 className="text-3xl">{title}</h1>
          {children}
        </Card>
        <p className="text-center text-xs text-muted">Outil de suivi interne. Ce n'est pas une caisse enregistreuse.</p>
      </div>
    </main>
  )
}
