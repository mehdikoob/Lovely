import { normalizeText } from '@/lib/text'
import { cn } from './cn'

type Kind = 'canette' | 'bouteille' | 'pain' | 'emballage' | 'autre'

/** Type d'icône d'après le nom de l'article de stock (« Canettes », « Pains burger »…). */
export function stockIconKind(name: string | null): Kind {
  const n = normalizeText(name ?? '')
  if (n.includes('canette')) return 'canette'
  if (n.includes('bouteille')) return 'bouteille'
  if (n.includes('pain')) return 'pain'
  if (n.includes('emballage')) return 'emballage'
  return 'autre'
}

/** Icônes simples au trait (couleur du texte) : canette, bouteille, pain burger, emballage, autre achat. */
export function StockIcon({ name, className }: { name: string | null; className?: string }) {
  const kind = stockIconKind(name)
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('h-10 w-10 shrink-0', className)}
    >
      {kind === 'canette' && (
        <>
          <path d="M16 9h16l2 4v24l-2 4H16l-2-4V13z" />
          <path d="M14 13h20M14 37h20" />
          <path d="M21 6h6" />
          <path d="M20 21h8M20 27h8" />
        </>
      )}
      {kind === 'bouteille' && (
        <>
          <path d="M20 4h8v3h-8z" />
          <path d="M20 7v6c0 2-4 4-4 8v20a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V21c0-4-4-6-4-8V7" />
          <path d="M16 25h16v9H16" />
        </>
      )}
      {kind === 'pain' && (
        <>
          <path d="M8 22c0-8 7-13 16-13s16 5 16 13z" />
          <path d="M18 15l1 1M25 13l1 1M31 16l1 1" />
          <path d="M7 27h34" />
          <path d="M9 32h30c0 4-3 7-7 7H16c-4 0-7-3-7-7z" />
        </>
      )}
      {kind === 'emballage' && (
        <>
          <path d="M8 16l16-8 16 8-16 8z" />
          <path d="M8 16v16l16 8 16-8V16" />
          <path d="M24 24v16" />
          <path d="M16 12l16 8" />
        </>
      )}
      {kind === 'autre' && (
        <>
          <path d="M10 14h28l-3 22a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3z" />
          <path d="M18 14v-2a6 6 0 0 1 12 0v2" />
          <path d="M20 26h8M24 22v8" />
        </>
      )}
    </svg>
  )
}
