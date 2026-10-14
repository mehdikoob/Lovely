import { cn } from './cn'

/** Logo O'81 — uniquement en en-tête et écran de connexion (spec §13). */
export function Logo({ className }: { className?: string }) {
  return (
    <img
      src="/logo-o81-dark.png"
      alt="O'81"
      className={cn('h-10 w-auto select-none', className)}
      draggable={false}
    />
  )
}
