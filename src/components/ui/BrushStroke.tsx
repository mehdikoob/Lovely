import { cn } from './cn'

/**
 * Trait de pinceau framboise décoratif, à placer en fond de section (spec §13).
 * Purement décoratif : faible opacité, ignoré par les lecteurs d'écran.
 */
export function BrushStroke({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 600 80"
      preserveAspectRatio="none"
      className={cn('pointer-events-none absolute text-primary opacity-10', className)}
    >
      <path
        fill="currentColor"
        d="M8 46c38-14 92-24 160-27 70-3 120 4 196-2 74-6 140-14 214-6 12 1 18 9 8 14-30 13-96 9-160 14-82 6-146 18-232 16-66-1-118-4-170 1-14 1-28-4-16-10z"
      />
      <path
        fill="currentColor"
        opacity="0.6"
        d="M40 58c60-4 140-6 210-4 60 2 120-4 190-6 30-1 34 6 6 9-64 7-140 8-208 9-70 1-130 3-198-1-10-1-10-6 0-7z"
      />
    </svg>
  )
}
