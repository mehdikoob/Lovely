import { Amount } from '@/components/ui'
import { formatEuros } from '@/domain/money'
import { CHANNEL_LABELS, type PlatformChannel } from '@/domain/schemas/catalog'
import { formatDateTime } from '@/lib/dates'
import { usePriceHistory } from './useCatalog'

/** Historique daté des prix d'un produit (lecture seule, alimenté par la base). */
export function PriceHistory({ productId }: { productId: string }) {
  const { data, isPending, isError } = usePriceHistory(productId)

  if (isPending) return <p className="text-sm text-muted">Chargement…</p>
  if (isError) return <p className="text-sm text-primary">Historique indisponible.</p>
  if (data.length === 0) return <p className="text-sm text-muted">Aucun historique.</p>

  return (
    <ul className="divide-y divide-border rounded-card border border-border">
      {data.map((entry) => (
        <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
          <span className="text-muted tabular">
            {formatDateTime(entry.valid_from)}
            {entry.channel && entry.channel in CHANNEL_LABELS && (
              <span className="ml-2 text-text">· {CHANNEL_LABELS[entry.channel as PlatformChannel]}</span>
            )}
          </span>
          <span className="flex items-center gap-3">
            <Amount cents={entry.price_cents} />
            {entry.menu_supplement_cents !== null && (
              <span className="text-muted tabular">menu +{formatEuros(entry.menu_supplement_cents)}</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  )
}
