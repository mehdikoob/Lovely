import { useMemo, useState } from 'react'
import { cn } from '@/components/ui'
import { OFFERS_CATEGORY_NAME, pickerRows, sortByOrder } from '@/domain/catalog'
import { formatEuros } from '@/domain/money'
import { matchesSearch } from '@/lib/text'
import type { CatalogData, Offer, Product } from '@/services/catalog.service'

const OFFERS_TAB = '__offers__'

type Props = {
  catalog: CatalogData
  offers: readonly Offer[]
  disabled?: boolean
  onPickProduct: (product: Product) => void
  onPickOffer: (offer: Offer) => void
}

/** Grille de saisie : catégories, recherche rapide, gros boutons produits. */
export function ProductPicker({ catalog, offers, disabled, onPickProduct, onPickOffer }: Props) {
  const [search, setSearch] = useState('')

  const sections = useMemo(() => {
    const sellable = catalog.products.filter((p) => p.active && p.kind !== 'supplement')
    return sortByOrder(catalog.categories.filter((c) => c.active))
      .map((category) => ({ category, products: sortByOrder(sellable.filter((p) => p.category_id === category.id)) }))
      .filter((s) => s.products.length > 0)
  }, [catalog])

  // Les offres temporaires en cours s'affichent dans l'onglet « Offre » (ou un onglet dédié s'il n'existe pas).
  const offersCategory = sections.find((s) => s.category.name === OFFERS_CATEGORY_NAME)?.category ?? null
  const offersTab = offersCategory?.id ?? OFFERS_TAB

  const [tab, setTab] = useState<string>(() => pickerRows(sections.map((s) => s.category))[0]?.[0]?.id ?? OFFERS_TAB)
  const searching = search.trim() !== ''

  const visibleProducts = searching
    ? sections.flatMap((s) => s.products).filter((p) => matchesSearch(p.name, search))
    : (sections.find((s) => s.category.id === tab)?.products ?? [])
  const visibleOffers = searching ? offers.filter((o) => matchesSearch(o.name, search)) : tab === offersTab ? offers : []

  // Trois lignes fixes d'onglets (picker_row), chacune pouvant passer à la ligne si l'écran est étroit.
  const label = (name: string, isOffers: boolean) => (isOffers && offers.length > 0 ? `${name} (${offers.length})` : name)
  const rows = pickerRows(sections.map((s) => s.category)).map((row) =>
    row.map((c) => ({ id: c.id, label: label(c.name, c.id === offersTab) })),
  )
  if (!offersCategory && offers.length > 0) rows.push([{ id: OFFERS_TAB, label: `Offres (${offers.length})` }])

  return (
    <div className="space-y-3">
      <input
        type="search"
        placeholder="Rechercher…"
        aria-label="Rechercher un produit"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="block w-full min-h-touch rounded-card border border-border bg-bg px-4 text-lg focus:outline-none focus:ring-2 focus:ring-primary"
      />

      {!searching && (
        <div role="tablist" aria-label="Catégories" className="space-y-1.5">
          {rows.map((row, i) => (
            <div key={i} className="flex flex-wrap gap-1.5" data-picker-row={i + 1}>
              {row.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  type="button"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    'min-h-12 whitespace-nowrap rounded-full border px-5 font-display uppercase tracking-wide',
                    tab === t.id
                      ? 'border-primary bg-primary text-on-primary'
                      : 'border-border bg-card text-text hover:bg-card-hover',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {visibleProducts.map((product) => (
          <button
            key={product.id}
            type="button"
            disabled={disabled}
            onClick={() => onPickProduct(product)}
            className="flex min-h-24 flex-col justify-start gap-1 rounded-card border border-border bg-card p-3 text-left hover:bg-card-hover active:scale-[0.98] disabled:opacity-40"
          >
            <span className="font-display text-xl uppercase leading-tight tracking-wide">{product.name}</span>
            <span className="tabular text-base font-semibold text-amount">{formatEuros(product.price_cents)}</span>
          </button>
        ))}
        {visibleOffers.map((offer) => (
          <button
            key={offer.id}
            type="button"
            disabled={disabled}
            onClick={() => onPickOffer(offer)}
            className="flex min-h-24 flex-col justify-start gap-1 rounded-card border border-primary/40 bg-primary-soft p-3 text-left hover:border-primary active:scale-[0.98] disabled:opacity-40"
          >
            <span className="font-display text-xl uppercase leading-tight tracking-wide">{offer.name}</span>
            <span className="tabular text-base font-semibold text-amount">{formatEuros(offer.price_cents)}</span>
          </button>
        ))}
        {visibleProducts.length === 0 && visibleOffers.length === 0 && (
          <p className="col-span-full py-6 text-center text-muted">Aucun produit.</p>
        )}
      </div>
    </div>
  )
}
