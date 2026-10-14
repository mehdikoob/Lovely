import { cn } from './cn'

/** Icône « Charges » : facture avec montant (trait simple, couleur du texte). */
export function ChargesIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('h-5 w-5 shrink-0', className)}
    >
      <path d="M6 2.5h12v19l-3-2-3 2-3-2-3 2z" />
      <path d="M9 7h6M9 11h6" />
      <path d="M9 15h3" />
    </svg>
  )
}
