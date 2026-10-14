import { useState } from 'react'
import { Alert, BrushStroke, Button, Card } from '@/components/ui'
import { STOCK_SCOPE_LABELS, consumptionByRule, stockLevel, type StockRule } from '@/domain/stock'
import { formatDate } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useCatalog } from '@/features/catalog/useCatalog'
import type { CatalogData } from '@/services/catalog.service'
import type { StockData, StockItem } from '@/services/stock.service'
import { MovementDialog, RuleDialog } from './StockDialogs'
import { useDeleteStockRule, useStock } from './useStock'

/** « 3 canettes », « 1 pain », « -2 bouteilles ». */
export function unitsLabel(n: number, unit: string): string {
  return `${n.toLocaleString('fr-FR')} ${Math.abs(n) > 1 ? `${unit}s` : unit}`
}

export function ruleTargetLabel(rule: Pick<StockRule, 'category_id' | 'product_id'>, catalog: CatalogData | undefined): string {
  if (rule.product_id) return catalog?.products.find((p) => p.id === rule.product_id)?.name ?? 'Produit'
  const name = catalog?.categories.find((c) => c.id === rule.category_id)?.name ?? 'Catégorie'
  return `Catégorie ${name}`
}

type Dialog =
  | { type: 'inventory' | 'adjustment'; item: StockItem }
  | { type: 'rule'; item: StockItem }
  | null

/** Stock des seuls articles suivis : dernier inventaire + achats − sorties automatiques ± ajustements. */
export function StockPage() {
  const stock = useStock()
  const catalog = useCatalog()
  const [dialog, setDialog] = useState<Dialog>(null)

  if (stock.isError) return <Alert tone="danger">{errorMessage(stock.error)}</Alert>
  if (!stock.data) return <p className="text-muted">Chargement…</p>

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden">
        <BrushStroke className="-left-6 top-1 h-14 w-[80%]" />
        <h1 className="relative text-4xl sm:text-5xl">Stock</h1>
        <p className="relative pt-1 text-sm text-muted">
          Suivi volontairement limité aux pains burger, canettes, bouteilles et emballages. Les ventes retirent le stock
          automatiquement selon les règles de chaque article ; les achats liés à un article l'alimentent.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {stock.data.items.map((item) => (
          <StockCard key={item.id} item={item} data={stock.data} catalog={catalog.data} onOpen={(type) => setDialog({ type, item })} />
        ))}
      </div>

      {dialog && (dialog.type === 'rule' ? (
        <RuleDialog item={dialog.item} catalog={catalog.data} onClose={() => setDialog(null)} />
      ) : (
        <MovementDialog kind={dialog.type} item={dialog.item} onClose={() => setDialog(null)} />
      ))}
    </div>
  )
}

function StockCard({
  item,
  data,
  catalog,
  onOpen,
}: {
  item: StockItem
  data: StockData
  catalog: CatalogData | undefined
  onOpen: (type: 'inventory' | 'adjustment' | 'rule') => void
}) {
  const level = stockLevel({ itemId: item.id, ...data })
  const rules = data.rules.filter((r) => r.stock_item_id === item.id)
  const usage = level.inventory
    ? consumptionByRule(data.sales.filter((s) => s.service_date >= level.inventory!.movement_date), data.rules, item.id)
    : []
  const remove = useDeleteStockRule()
  const unit = item.unit_label

  return (
    <Card className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-2xl">{item.name}</h2>
        {level.current !== null && (
          <p className={`tabular font-display text-4xl ${level.current < 0 ? 'text-primary' : 'text-amount'}`}>
            {level.current.toLocaleString('fr-FR')}
          </p>
        )}
      </div>

      {level.inventory === null ? (
        <Alert tone="info">Saisis un inventaire de départ (quantité comptée) pour démarrer le suivi de cet article.</Alert>
      ) : (
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm tabular">
          <dt className="text-muted">Inventaire du {formatDate(level.inventory.movement_date)}</dt>
          <dd className="text-right">{unitsLabel(level.inventory.quantity, unit)}</dd>
          <dt className="text-muted">+ Achats</dt>
          <dd className="text-right">{level.purchased.toLocaleString('fr-FR')}</dd>
          <dt className="text-muted">− Sorties (ventes)</dt>
          <dd className="text-right">{level.consumed.toLocaleString('fr-FR')}</dd>
          <dt className="text-muted">± Ajustements</dt>
          <dd className="text-right">{level.adjusted > 0 ? `+${level.adjusted}` : level.adjusted}</dd>
          <dt className="font-semibold">Stock théorique</dt>
          <dd className="text-right font-semibold">{unitsLabel(level.current ?? 0, unit)}</dd>
        </dl>
      )}
      {level.current !== null && level.current < 0 && (
        <Alert tone="danger">Stock négatif : un achat n'est sans doute pas lié à cet article, ou l'inventaire est à refaire.</Alert>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant={level.inventory ? 'secondary' : 'primary'} size="md" onClick={() => onOpen('inventory')}>
          Inventaire
        </Button>
        <Button variant="secondary" size="md" disabled={!level.inventory} onClick={() => onOpen('adjustment')}>
          Ajustement ±
        </Button>
      </div>

      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg">Règles de sortie</h3>
          <Button variant="secondary" size="md" onClick={() => onOpen('rule')}>
            + Règle
          </Button>
        </div>
        {rules.length === 0 ? (
          <p className="text-sm text-muted">Aucune règle : les ventes ne retirent rien de cet article pour l'instant.</p>
        ) : (
          <ul className="divide-y divide-border rounded-card border border-border bg-bg text-sm">
            {rules.map((r) => {
              const used = usage.find((u) => u.rule.id === r.id)
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span>
                    <span className="font-medium">{ruleTargetLabel(r, catalog)}</span>
                    <span className="text-muted"> · {STOCK_SCOPE_LABELS[r.applies_to].toLocaleLowerCase('fr')} → {unitsLabel(r.units, unit)}</span>
                    {used && <span className="block text-xs text-muted tabular">depuis l'inventaire : {used.soldQuantity} vendu(s) = −{used.units}</span>}
                  </span>
                  <button
                    type="button"
                    className="min-h-10 rounded-card px-2 text-sm text-muted underline hover:text-primary disabled:opacity-40"
                    disabled={remove.isPending}
                    onClick={() => {
                      if (window.confirm(`Retirer la règle « ${ruleTargetLabel(r, catalog)} » ?`)) remove.mutate(r.id)
                    }}
                  >
                    Retirer
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {remove.isError && <Alert tone="danger">{errorMessage(remove.error)}</Alert>}
      </div>
    </Card>
  )
}
