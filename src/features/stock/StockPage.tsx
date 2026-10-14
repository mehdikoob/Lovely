import { Fragment, useState } from 'react'
import { Alert, BrushStroke, Button, Card, cn } from '@/components/ui'
import { STOCK_SCOPE_LABELS, inventoryGap, type InventoryGap, type StockRule } from '@/domain/stock'
import { formatDate } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useCatalog } from '@/features/catalog/useCatalog'
import type { CatalogData } from '@/services/catalog.service'
import type { StockData, StockItem } from '@/services/stock.service'
import { InventoryDialog, MovementDialog, RuleDialog } from './StockDialogs'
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

const signed = (n: number) => (n > 0 ? `+${n.toLocaleString('fr-FR')}` : n.toLocaleString('fr-FR'))

type Dialog = { type: 'inventory' } | { type: 'adjustment' | 'rule'; item: StockItem } | null

/**
 * Écarts de stock, en un coup d'œil : théorique (calculé), réel (dernier inventaire), écart.
 * Le détail (inventaire précédent → entrées → sorties) n'apparaît que sur demande.
 */
export function StockPage() {
  const stock = useStock()
  const catalog = useCatalog()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [openId, setOpenId] = useState<string | null>(null)

  if (stock.isError) return <Alert tone="danger">{errorMessage(stock.error)}</Alert>
  if (!stock.data) return <p className="text-muted">Chargement…</p>
  const data = stock.data

  return (
    <div className="space-y-5">
      <section className="relative flex flex-wrap items-end justify-between gap-3 overflow-hidden">
        <BrushStroke className="-left-6 top-1 h-14 w-[80%]" />
        <h1 className="relative text-4xl sm:text-5xl">Stock</h1>
        <Button className="relative" onClick={() => setDialog({ type: 'inventory' })}>
          Saisir l'inventaire
        </Button>
      </section>

      <Card className="space-y-3 p-0 sm:p-0">
        <table className="w-full text-left tabular">
          <thead className="border-b border-border text-sm text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Produit</th>
              <th className="px-2 py-3 text-right font-medium">Théorique</th>
              <th className="px-2 py-3 text-right font-medium">Réel</th>
              <th className="px-4 py-3 text-right font-medium">Écart</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.items.map((item) => {
              const gap = inventoryGap({ itemId: item.id, ...data })
              const open = openId === item.id
              return (
                <Fragment key={item.id}>
                  <tr
                    className="cursor-pointer hover:bg-card-hover"
                    onClick={() => setOpenId(open ? null : item.id)}
                    aria-expanded={open}
                  >
                    <td className="px-4 py-3">
                      <span className="block font-display text-lg uppercase tracking-wide">{item.name}</span>
                      <span className="text-xs text-muted">
                        {gap.latest ? `inventaire du ${formatDate(gap.latest.movement_date)}` : 'aucun inventaire'} ·{' '}
                        <span className="underline underline-offset-2">{open ? 'masquer' : 'voir détail'}</span>
                      </span>
                    </td>
                    <td className="px-2 py-3 text-right text-lg">{gap.theoretical}</td>
                    <td className="px-2 py-3 text-right text-lg">{gap.real ?? '—'}</td>
                    <td className="px-4 py-3 text-right">
                      <GapValue gap={gap} />
                    </td>
                  </tr>
                  {open && (
                    <tr>
                      <td colSpan={4} className="bg-bg px-4 py-4">
                        <Detail item={item} gap={gap} data={data} catalog={catalog.data} onOpen={(type) => setDialog({ type, item })} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
        <p className="px-4 pb-4 text-xs text-muted">
          Écart = réel − théorique · 0 : stock correct · négatif : manque · positif : surplus.
        </p>
      </Card>

      {dialog?.type === 'inventory' && <InventoryDialog items={data.items} onClose={() => setDialog(null)} />}
      {dialog?.type === 'adjustment' && <MovementDialog kind="adjustment" item={dialog.item} onClose={() => setDialog(null)} />}
      {dialog?.type === 'rule' && <RuleDialog item={dialog.item} catalog={catalog.data} onClose={() => setDialog(null)} />}
    </div>
  )
}

function GapValue({ gap }: { gap: InventoryGap }) {
  if (gap.gap === null) return <span className="text-sm text-muted">inventaire à faire</span>
  return (
    <span
      className={cn(
        'font-display text-3xl',
        gap.gap === 0 ? 'text-success' : gap.gap < 0 ? 'text-primary' : 'text-text',
      )}
    >
      {signed(gap.gap)}
    </span>
  )
}

/** Détail facultatif : inventaire précédent → entrées → sorties → théorique, stock estimé, actions et règles. */
function Detail({
  item,
  gap,
  data,
  catalog,
  onOpen,
}: {
  item: StockItem
  gap: InventoryGap
  data: StockData
  catalog: CatalogData | undefined
  onOpen: (type: 'adjustment' | 'rule') => void
}) {
  const remove = useDeleteStockRule()
  const rules = data.rules.filter((r) => r.stock_item_id === item.id)
  const unit = item.unit_label

  return (
    <div className="space-y-4 text-sm">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>
          {gap.previous ? (
            <>
              Stock précédent ({formatDate(gap.previous.movement_date)}) <strong>{gap.previous.quantity}</strong>
            </>
          ) : (
            <>
              Stock de départ <strong>0</strong>
            </>
          )}
        </span>
        <span className="text-muted">→</span>
        <span>
          Entrées <strong>+{gap.flows.purchased}</strong>
        </span>
        <span className="text-muted">→</span>
        <span>
          Sorties <strong>−{gap.flows.consumed}</strong>
        </span>
        {gap.flows.adjusted !== 0 && (
          <>
            <span className="text-muted">→</span>
            <span>
              Ajustements <strong>{signed(gap.flows.adjusted)}</strong>
            </span>
          </>
        )}
        <span className="text-muted">→</span>
        <span>
          Théorique <strong>{gap.theoretical}</strong>
          {gap.latest ? ` au ${formatDate(gap.latest.movement_date)}` : " aujourd'hui"}
        </span>
      </p>
      {!gap.previous && (
        <p className="text-muted">
          Aucun inventaire précédent : le calcul part de 0. Si tu avais déjà du stock avant de lier tes achats, l'écart du
          premier inventaire le fera apparaître ; les suivants seront précis.
        </p>
      )}
      {gap.latest && (
        <p className="text-muted">
          Depuis l'inventaire du {formatDate(gap.latest.movement_date)} : stock estimé aujourd'hui{' '}
          <strong className="text-text">{unitsLabel(gap.estimatedNow.current, unit)}</strong>.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="md" onClick={() => onOpen('adjustment')}>
          Ajustement ±
        </Button>
        <Button variant="secondary" size="md" onClick={() => onOpen('rule')}>
          + Règle de sortie
        </Button>
      </div>

      {rules.length > 0 && (
        <ul className="divide-y divide-border rounded-card border border-border bg-card">
          {rules.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <span>
                <span className="font-medium">{ruleTargetLabel(r, catalog)}</span>
                <span className="text-muted"> · {STOCK_SCOPE_LABELS[r.applies_to].toLocaleLowerCase('fr')} → {unitsLabel(r.units, unit)}</span>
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
          ))}
        </ul>
      )}
      {remove.isError && <Alert tone="danger">{errorMessage(remove.error)}</Alert>}
    </div>
  )
}
