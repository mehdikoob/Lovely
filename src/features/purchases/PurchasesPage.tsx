import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Alert, Amount, Badge, BrushStroke, Button, Card, Segmented, cn } from '@/components/ui'
import { costByProduct, formatUnitCost, totalSpent, unitCostLabel, type Purchase } from '@/domain/purchases'
import { addMonths, formatDate, formatMonth, monthBounds, todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { matchesSearch } from '@/lib/text'
import { PurchaseDialog } from './PurchaseDialog'
import { usePurchases } from './usePurchases'

type View = 'achats' | 'couts'

const VIEWS = [
  { value: 'achats', label: 'Achats du mois' },
  { value: 'couts', label: 'Coût par article' },
] as const

/** Achats de marchandises : saisie, liste mensuelle et coût unitaire réel par article. */
export function PurchasesPage() {
  const [params, setParams] = useSearchParams()
  const currentMonth = todayIso().slice(0, 7)
  const raw = params.get('mois') ?? ''
  const month = /^\d{4}-\d{2}$/.test(raw) && raw <= currentMonth ? raw : currentMonth
  const setMonth = (m: string) => setParams(m === currentMonth ? {} : { mois: m }, { replace: true })

  const purchases = usePurchases()
  const [view, setView] = useState<View>('achats')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Purchase | 'new' | null>(null)

  const all = purchases.data ?? []
  const { first, last } = monthBounds(month)
  const monthList = useMemo(
    () => all.filter((p) => p.purchase_date >= first && p.purchase_date <= last),
    [all, first, last],
  )
  const visible = monthList.filter((p) => matchesSearch(`${p.product_name} ${p.supplier ?? ''}`, search))
  const costs = useMemo(() => costByProduct(all), [all])
  const visibleCosts = costs.filter((c) => matchesSearch(`${c.name} ${c.lastSupplier ?? ''}`, search))

  if (purchases.isError) return <Alert tone="danger">{errorMessage(purchases.error)}</Alert>
  if (!purchases.data) return <p className="text-muted">Chargement…</p>

  return (
    <div className="space-y-5">
      <section className="relative flex flex-wrap items-end justify-between gap-3 overflow-hidden">
        <BrushStroke className="-left-6 top-1 h-14 w-[80%]" />
        <h1 className="relative text-4xl sm:text-5xl">Achats</h1>
        <Button className="relative" onClick={() => setEditing('new')}>
          + Nouvel achat
        </Button>
      </section>

      <Card className="space-y-3">
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="md" aria-label="Mois précédent" onClick={() => setMonth(addMonths(month, -1))}>
            ‹
          </Button>
          <p className="min-w-40 text-center font-display text-xl uppercase tracking-wide">{formatMonth(month)}</p>
          <Button
            variant="secondary"
            size="md"
            aria-label="Mois suivant"
            disabled={month >= currentMonth}
            onClick={() => setMonth(addMonths(month, 1))}
          >
            ›
          </Button>
          <Amount cents={totalSpent(monthList)} className="ml-auto text-3xl" />
        </div>
        <p className="text-sm text-muted">
          {monthList.filter((p) => !p.cancelled_at).length} achat(s) · montants TTC payés
        </p>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="Affichage" value={view} options={VIEWS} onChange={setView} />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher un article ou un fournisseur…"
          aria-label="Rechercher"
          className="min-h-12 min-w-0 flex-1 rounded-card border border-border bg-bg px-4 focus:outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      {view === 'achats' ? (
        visible.length === 0 ? (
          <Card>
            <p className="text-muted">
              {monthList.length === 0 ? 'Aucun achat enregistré ce mois-ci.' : 'Aucun achat ne correspond à la recherche.'}
            </p>
          </Card>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card shadow-card">
            {visible.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setEditing(p)}
                  className={cn(
                    'flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4 text-left hover:bg-card-hover',
                    p.cancelled_at && 'opacity-60',
                  )}
                >
                  <span className="min-w-0">
                    <span className={cn('block font-display text-xl uppercase tracking-wide', p.cancelled_at && 'line-through')}>
                      {p.product_name}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
                      <span className="tabular">{formatDate(p.purchase_date)}</span>
                      {p.supplier && <span>· {p.supplier}</span>}
                      {p.stock_item_id && !p.cancelled_at && <Badge tone="accent">Stock +{p.quantity}</Badge>}
                      {p.cancelled_at && <Badge tone="danger">Annulé</Badge>}
                    </span>
                  </span>
                  <span className="text-right">
                    <Amount cents={p.total_ttc_cents} className="block text-lg" muted={!!p.cancelled_at} />
                    <span className="tabular text-sm text-muted">
                      {p.quantity} × {unitCostLabel(p.total_ttc_cents, p.quantity)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : visibleCosts.length === 0 ? (
        <Card>
          <p className="text-muted">{costs.length === 0 ? 'Aucun achat enregistré pour l\'instant.' : 'Aucun article ne correspond à la recherche.'}</p>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-card border border-border bg-card shadow-card">
          <table className="w-full min-w-[36rem] text-left tabular">
            <thead className="border-b border-border text-sm text-muted">
              <tr>
                <th className="p-3 font-medium">Article</th>
                <th className="p-3 text-right font-medium">Dernier prix unitaire</th>
                <th className="p-3 text-right font-medium">Moyenne</th>
                <th className="p-3 text-right font-medium">Quantité achetée</th>
                <th className="p-3 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleCosts.map((c) => (
                <tr key={c.key}>
                  <td className="p-3">
                    <span className="block font-display text-lg uppercase tracking-wide">{c.name}</span>
                    <span className="text-sm text-muted">
                      {formatDate(c.lastDate)}
                      {c.lastSupplier && ` · ${c.lastSupplier}`} · {c.purchaseCount} achat(s)
                    </span>
                  </td>
                  <td className="p-3 text-right font-semibold text-amount">{formatUnitCost(c.lastUnit)}</td>
                  <td className="p-3 text-right">{formatUnitCost(c.averageUnit)}</td>
                  <td className="p-3 text-right">{c.totalQuantity}</td>
                  <td className="p-3 text-right">
                    <Amount cents={c.totalCents} muted />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-border p-3 text-xs text-muted">
            Tous les achats non annulés, toutes périodes confondues. Moyenne = total payé ÷ quantité totale.
          </p>
        </div>
      )}

      {editing && (
        <PurchaseDialog
          purchase={editing === 'new' ? null : editing}
          history={all}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
