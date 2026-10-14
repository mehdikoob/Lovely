import { useMemo, useState } from 'react'
import { Alert, Amount, Button, Segmented, Stepper } from '@/components/ui'
import { resolveChannelPrice, sortByOrder } from '@/domain/catalog'
import { formatEuros } from '@/domain/money'
import { CHANNEL_LABELS, type Channel } from '@/domain/order'
import type { DayOrderView } from '@/domain/sync'
import { matchesSearch } from '@/lib/text'
import type { CatalogData } from '@/services/catalog.service'
import { batchFromOrder, buildBatchPayload, type BatchQuantities, type PricingContext } from './editor'

type Props = {
  catalog: CatalogData
  ctx: PricingContext
  orders: DayOrderView[]
  /** Canaux proposés (plateformes actives uniquement). */
  channels: Channel[]
  readOnly: boolean
  onSave: (payload: Extract<ReturnType<typeof buildBatchPayload>, { ok: true }>['payload']) => Promise<void>
}

const newId = () => crypto.randomUUID()

/** Saisie par lot : quantités totales vendues par produit pour la journée, par canal. */
export function BatchEditor({ catalog, ctx, orders, channels, readOnly, onSave }: Props) {
  const [channel, setChannel] = useState<Channel>('direct')
  const existing = orders.find((o) => o.order.entry_mode === 'batch' && o.order.channel === channel)

  return (
    <BatchForm
      // Un formulaire par canal, initialisé avec le lot déjà enregistré pour ce canal.
      key={channel}
      catalog={catalog}
      ctx={ctx}
      channel={channel}
      onChannelChange={setChannel}
      channels={channels}
      existing={existing}
      readOnly={readOnly}
      onSave={onSave}
    />
  )
}

type FormProps = Omit<Props, 'orders'> & {
  channel: Channel
  onChannelChange: (c: Channel) => void
  existing: DayOrderView | undefined
}

function BatchForm({ catalog, ctx, channel, channels, onChannelChange, existing, readOnly, onSave }: FormProps) {
  const [quantities, setQuantities] = useState<BatchQuantities>(() => batchFromOrder(existing))
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [orderId] = useState(() => existing?.order.id ?? newId())

  const sections = useMemo(() => {
    const sellable = catalog.products.filter((p) => p.active && p.kind !== 'supplement' && matchesSearch(p.name, search))
    return sortByOrder(catalog.categories.filter((c) => c.active))
      .map((category) => ({ category, products: sortByOrder(sellable.filter((p) => p.category_id === category.id)) }))
      .filter((s) => s.products.length > 0)
  }, [catalog, search])

  const preview = buildBatchPayload(orderId, channel, quantities, ctx, newId)
  const total = preview.ok ? preview.payload.lines.reduce((s, l) => s + l.total_ttc_cents, 0) : 0

  function set(productId: string, field: 'single' | 'menu', value: number) {
    setSaved(false)
    setQuantities((q) => ({ ...q, [productId]: { single: 0, menu: 0, ...q[productId], [field]: value } }))
  }

  async function save() {
    const r = buildBatchPayload(orderId, channel, quantities, ctx, newId)
    if (!r.ok) {
      setError(r.error)
      return
    }
    setError(null)
    await onSave(r.payload)
    setSaved(true)
  }

  return (
    <div className="space-y-4">
      <Segmented<Channel>
        label="Canal du lot"
        value={channel}
        options={channels.map((c) => ({ value: c, label: CHANNEL_LABELS[c] }))}
        onChange={onChannelChange}
      />
      <p className="text-sm text-muted">
        Quantités totales vendues sur la journée ({CHANNEL_LABELS[channel]}). Les paiements se répartissent à la clôture.
      </p>
      <input
        type="search"
        placeholder="Rechercher…"
        aria-label="Rechercher un produit"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="block w-full min-h-touch rounded-card border border-border bg-bg px-4 text-lg focus:outline-none focus:ring-2 focus:ring-primary"
      />

      {sections.map(({ category, products }) => (
        <section key={category.id} className="space-y-1">
          <h3 className="text-lg text-amount">{category.name}</h3>
          <ul className="divide-y divide-border rounded-card border border-border bg-card">
            {products.map((product) => {
              const q = quantities[product.id] ?? { single: 0, menu: 0 }
              const price = resolveChannelPrice(
                product,
                channel,
                ctx.channelPrices.filter((cp) => cp.product_id === product.id),
              )
              return (
                <li key={product.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <span className="min-w-0">
                    <span className="block font-display text-lg uppercase tracking-wide">{product.name}</span>
                    <span className="tabular text-sm text-muted">{formatEuros(price.price_cents)}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-4">
                    <Stepper label={`${product.name} seul`} value={q.single} disabled={readOnly} onChange={(v) => set(product.id, 'single', v)} />
                    {price.menu_supplement_cents !== null && (
                      <span className="flex items-center gap-2">
                        <span className="text-sm text-amount">{product.menu_label === 'Avec boisson' ? 'Avec boisson' : 'Menu'}</span>
                        <Stepper label={`${product.name} en menu`} value={q.menu} disabled={readOnly} onChange={(v) => set(product.id, 'menu', v)} />
                      </span>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      <div className="sticky bottom-0 -mx-4 space-y-2 border-t border-border bg-card/95 px-4 py-3 shadow-card backdrop-blur">
        {error && <Alert tone="danger">{error}</Alert>}
        {saved && <Alert tone="success">Lot enregistré.</Alert>}
        <div className="flex items-center justify-between gap-3">
          <Amount cents={total} className="text-3xl" />
          {!readOnly && (
            <Button onClick={() => void save()} disabled={!preview.ok}>
              {existing ? 'Mettre à jour le lot' : 'Enregistrer le lot'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
