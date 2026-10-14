import { useMemo, useState } from 'react'
import { Alert, Amount, Badge, BrushStroke, Button, Card, Switch, cn } from '@/components/ui'
import { moveItem, sortByOrder } from '@/domain/catalog'
import { formatEuros } from '@/domain/money'
import { CHANNEL_LABELS, PRODUCT_KIND_LABELS, type PlatformChannel } from '@/domain/schemas/catalog'
import { errorMessage } from '@/lib/errors'
import { matchesSearch } from '@/lib/text'
import { updateSortOrders, type CatalogData, type Category, type Product } from '@/services/catalog.service'
import { CategoryDialog } from './CategoryDialog'
import { OffersPanel } from './OffersPanel'
import { ProductDialog } from './ProductDialog'
import { useCatalog, useCatalogMutation } from './useCatalog'

type Tab = 'products' | 'offers'
type Editing =
  | { type: 'category'; category: Category | null }
  | { type: 'product'; product: Product | null; categoryId: string }
  | null

export function CatalogPage() {
  const [tab, setTab] = useState<Tab>('products')

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden">
        <BrushStroke className="-left-6 top-1 h-14 w-[90%]" />
        <h1 className="relative text-4xl sm:text-5xl">Catalogue</h1>
      </section>

      <div role="tablist" aria-label="Catalogue" className="grid grid-cols-2 gap-2 sm:inline-grid sm:w-auto">
        {(
          [
            ['products', 'Produits'],
            ['offers', 'Offres'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              'min-h-12 rounded-card border px-6 font-display text-lg uppercase tracking-wide',
              tab === key ? 'border-primary bg-primary text-on-primary' : 'border-border text-muted hover:text-text',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'products' ? <ProductsPanel /> : <OffersPanel />}
    </div>
  )
}

function ProductsPanel() {
  const { data, isPending, isError, error } = useCatalog()
  const [search, setSearch] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [reordering, setReordering] = useState(false)
  const [editing, setEditing] = useState<Editing>(null)

  const reorder = useCatalogMutation(
    (v: { table: 'categories' | 'products'; rows: Array<{ id: string; sort_order: number }> }) =>
      updateSortOrders(v.table, v.rows),
  )

  // En mode réorganisation, tout est affiché : l'ordre se calcule sur la liste complète.
  const sections = useMemo(
    () => (data ? buildSections(data, reordering ? '' : search, showInactive || reordering) : []),
    [data, search, showInactive, reordering],
  )

  if (isPending) return <p className="text-muted">Chargement du catalogue…</p>
  if (isError) return <Alert tone="danger">{errorMessage(error)}</Alert>

  const visibleCategories = sections.map((s) => s.category)

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <input
          type="search"
          placeholder="Rechercher un produit…"
          aria-label="Rechercher un produit"
          value={search}
          disabled={reordering}
          onChange={(e) => setSearch(e.target.value)}
          className="block w-full min-h-touch rounded-card border border-border bg-bg px-4 text-lg focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <div className="grid gap-x-6 sm:grid-cols-2">
          <Switch label="Afficher les éléments désactivés" checked={showInactive} onChange={setShowInactive} />
          <Switch label="Mode réorganisation" checked={reordering} onChange={setReordering} />
        </div>
        <Button variant="secondary" size="md" className="w-full sm:w-auto" onClick={() => setEditing({ type: 'category', category: null })}>
          + Catégorie
        </Button>
      </Card>

      {reorder.isError && <Alert tone="danger">{errorMessage(reorder.error)}</Alert>}
      {sections.length === 0 && <p className="text-muted">Aucun résultat.</p>}

      {sections.map(({ category, products, supplementNames }) => (
        <Card key={category.id} className={cn('space-y-3', !category.active && 'opacity-60')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-2xl">{category.name}</h2>
              {!category.active && <Badge>Désactivée</Badge>}
            </div>
            <div className="flex gap-2">
              {reordering ? (
                <MoveButtons
                  disabled={reorder.isPending}
                  onMove={(dir) =>
                    reorder.mutate({ table: 'categories', rows: moveItem(visibleCategories, category.id, dir) })
                  }
                />
              ) : (
                <>
                  <Button variant="ghost" size="md" onClick={() => setEditing({ type: 'category', category })}>
                    Modifier
                  </Button>
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => setEditing({ type: 'product', product: null, categoryId: category.id })}
                  >
                    + Produit
                  </Button>
                </>
              )}
            </div>
          </div>
          {supplementNames.length > 0 && (
            <p className="text-sm text-muted">Suppléments : {supplementNames.join(', ')}</p>
          )}

          {products.length === 0 ? (
            <p className="text-sm text-muted">Aucun produit.</p>
          ) : (
            <ul className="divide-y divide-border">
              {products.map(({ product, subtitle, platforms }) => (
                <li key={product.id} className="flex items-center gap-3 py-1">
                  <button
                    type="button"
                    disabled={reordering}
                    onClick={() => setEditing({ type: 'product', product, categoryId: category.id })}
                    className="flex min-h-touch flex-1 items-center justify-between gap-3 rounded-card px-2 text-left hover:bg-card-hover disabled:hover:bg-transparent"
                  >
                    <span className="min-w-0">
                      <span className={cn('block font-medium', !product.active && 'text-muted line-through')}>
                        {product.name}
                      </span>
                      {subtitle && <span className="block truncate text-sm text-muted">{subtitle}</span>}
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        {product.kind !== 'item' && <Badge>{PRODUCT_KIND_LABELS[product.kind]}</Badge>}
                        {product.menu_supplement_cents !== null && (
                          <Badge tone="accent">
                            <span className="tabular">
                              {product.menu_label ?? 'Menu'} +{formatEuros(product.menu_supplement_cents)}
                            </span>
                          </Badge>
                        )}
                        {platforms.map((p) => (
                          <Badge key={p}>{CHANNEL_LABELS[p]}</Badge>
                        ))}
                        {!product.active && <Badge tone="danger">Désactivé</Badge>}
                      </span>
                    </span>
                    <Amount cents={product.price_cents} className="text-xl" muted={!product.active} />
                  </button>
                  {reordering && (
                    <MoveButtons
                      disabled={reorder.isPending}
                      onMove={(dir) =>
                        reorder.mutate({
                          table: 'products',
                          rows: moveItem(
                            products.map((p) => p.product),
                            product.id,
                            dir,
                          ),
                        })
                      }
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}

      {editing?.type === 'category' && data && (
        <CategoryDialog data={data} category={editing.category} onClose={() => setEditing(null)} />
      )}
      {editing?.type === 'product' && data && (
        <ProductDialog
          data={data}
          product={editing.product}
          defaultCategoryId={editing.categoryId}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function MoveButtons({ onMove, disabled }: { onMove: (direction: -1 | 1) => void; disabled: boolean }) {
  return (
    <div className="flex gap-1">
      <Button variant="secondary" size="md" aria-label="Monter" disabled={disabled} onClick={() => onMove(-1)}>
        ↑
      </Button>
      <Button variant="secondary" size="md" aria-label="Descendre" disabled={disabled} onClick={() => onMove(1)}>
        ↓
      </Button>
    </div>
  )
}

// Construction de l'affichage ------------------------------------------------------------

type ProductRow = { product: Product; subtitle: string | null; platforms: PlatformChannel[] }
type Section = { category: Category; products: ProductRow[]; supplementNames: string[] }

function buildSections(data: CatalogData, search: string, showInactive: boolean): Section[] {
  const productsById = new Map(data.products.map((p) => [p.id, p]))
  const searching = search.trim() !== ''

  return sortByOrder(data.categories)
    .filter((c) => showInactive || c.active)
    .map((category) => {
      const products = sortByOrder(data.products.filter((p) => p.category_id === category.id))
        .filter((p) => showInactive || p.active)
        .filter((p) => matchesSearch(p.name, search))
        .map((product) => ({
          product,
          subtitle: productSubtitle(product, data),
          platforms: data.channelPrices
            .filter((cp) => cp.product_id === product.id)
            .map((cp) => cp.channel)
            .filter((c): c is PlatformChannel => c === 'uber_eats' || c === 'deliveroo'),
        }))
      const supplementNames = data.categorySupplements
        .filter((cs) => cs.category_id === category.id)
        .map((cs) => productsById.get(cs.product_id)?.name)
        .filter((n): n is string => !!n)
      return { category, products, supplementNames }
    })
    .filter((s) => !searching || s.products.length > 0)
}

function productSubtitle(product: Product, data: CatalogData): string | null {
  if (product.kind === 'formula') {
    return data.formulas.find((f) => f.product_id === product.id)?.description || null
  }
  const variants = data.variants.filter((v) => v.product_id === product.id && v.active)
  if (variants.length === 0) return null
  return variants.length <= 3
    ? variants.map((v) => v.name).join(', ')
    : `${variants.length} variantes : ${variants
        .slice(0, 3)
        .map((v) => v.name)
        .join(', ')}…`
}
