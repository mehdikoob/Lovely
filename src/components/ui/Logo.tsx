import { cn } from './cn'

/** Logo losange LovelyFood81 — uniquement en en-tête et écran de connexion (spec §13). */
export function Logo({ className }: { className?: string }) {
  return (
    <img
      src="/logo-lovelyfood81-dark.png"
      alt="LovelyFood81"
      className={cn('h-10 w-auto select-none', className)}
      draggable={false}
    />
  )
}
