import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Alert, Amount, Badge, BrushStroke, Button, Card, Segmented, cn } from '@/components/ui'
import { costByProduct, formatUnitCost, monthlyTotals, totalSpent, unitCostLabel, type Purchase } from '@/domain/purchases'
import { formatEuros } from '@/domain/money'
import { formatDate, formatMonth, todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { matchesSearch } from '@/lib/text'
import { ProductsPanel } from './ProductsPanel'
import { PurchaseDialog } from './PurchaseDialog'
import { usePurchases } from './usePurchases'

type View = 'achats' | 'produits' | 'couts'

const VIEWS = [
  { value: 'achats', label: 'Liste des achats' },
  { value: 'produits', label: 'Mes produits' },
  { value: 'couts', label: 'Coût par article' },
] as const

const MONTH_SHORT = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.']

/**
 * Achats de marchandises, en vision annuelle : cumul de l'année en premier, mois en information
 * secondaire (filtre facultatif), liste des achats et coût unitaire réel par article.
 */
export function PurchasesPage() {
  const [params, setParams] = useSearchParams()
  const today = todayIso()
  const currentYear = today.slice(0, 4)
  const rawYear = params.get('annee') ?? ''
  const year = /^\d{4}$/.test(rawYear) && rawYear <= currentYear ? rawYear : currentYear
  const rawMonth = params.get('mois') ?? ''
  const month = /^(0[1-9]|1[0-2])$/.test(rawMonth) ? rawMonth : null // filtre facultatif « MM »
  const update = (next: { year?: string; month?: string | null }) => {
    const y = next.year ?? year
    const m = next.month === undefined ? month : next.month
    const q: Record<string, string> = {}
    if (y !== currentYear) q.annee = y
    if (m) q.mois = m
    setParams(q, { replace: true })
  }

  const purchases = usePurchases()
  const [view, setView] = useState<View>('achats')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Purchase | 'new' | null>(null)

  const all = purchases.data ?? []
  const yearList = useMemo(() => all.filter((p) => p.purchase_date.slice(0, 4) === year), [all, year])
  const months = useMemo(() => monthlyTotals(all, year), [all, year])
  const periodList = month ? yearList.filter((p) => p.purchase_date.slice(5, 7) === month) : yearList
  const visible = periodList.filter((p) => matchesSearch(`${p.product_name} ${p.supplier ?? ''}`, search))
  const costs = useMemo(() => costByProduct(all), [all])
  const visibleCosts = costs.filter((c) => matchesSearch(`${c.name} ${c.lastSupplier ?? ''}`, search))
  const thisMonth = year === currentYear ? (months[Number(today.slice(5, 7)) - 1] ?? 0) : null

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

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="md" aria-label="Année précédente" onClick={() => update({ year: String(Number(year) - 1), month: null })}>
            ‹
          </Button>
          <p className="min-w-24 text-center font-display text-xl uppercase tracking-wide">{year}</p>
          <Button
            variant="secondary"
            size="md"
            aria-label="Année suivante"
            disabled={year >= currentYear}
            onClick={() => update({ year: String(Number(year) + 1), month: null })}
          >
            ›
          </Button>
          <div className="ml-auto text-right">
            <p className="text-sm text-muted">Cumul des achats {year}</p>
            <Amount cents={totalSpent(yearList)} className="text-4xl" />
            {thisMonth !== null && (
              <p className="text-sm text-muted tabular">
                dont {formatMonth(today.slice(0, 7))} : {formatEuros(thisMonth)}
              </p>
            )}
          </div>
        </div>
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 lg:grid-cols-12" role="group" aria-label="Filtrer par mois">
          {months.map((cents, i) => {
            const m = String(i + 1).padStart(2, '0')
            const selected = month === m
            return (
              <button
                key={m}
                type="button"
                aria-pressed={selected}
                onClick={() => update({ month: selected ? null : m })}
                className={cn(
                  'rounded-card border px-2 py-1.5 text-left',
                  selected ? 'border-primary bg-primary text-on-primary' : 'border-border bg-bg hover:bg-card-hover',
                )}
              >
                <span className={cn('block text-xs', selected ? 'text-on-primary' : 'text-muted')}>{MONTH_SHORT[i]}</span>
                <span className="block tabular text-sm font-semibold">{cents > 0 ? formatEuros(cents) : '—'}</span>
              </button>
            )
          })}
        </div>
        <p className="text-sm text-muted">
          {month ? `${formatMonth(`${year}-${month}`)} : ` : ''}
          {periodList.filter((p) => !p.cancelled_at).length} achat(s) · montants TTC payés
          {month && (
            <>
              {' · '}
              <button type="button" className="underline underline-offset-2" onClick={() => update({ month: null })}>
                toute l'année
              </button>
            </>
          )}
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

      {view === 'produits' ? (
        <ProductsPanel search={search} />
      ) : view === 'achats' ? (
        visible.length === 0 ? (
          <Card>
            <p className="text-muted">
              {periodList.length === 0 ? `Aucun achat enregistré ${month ? 'ce mois-là' : 'cette année'}.` : 'Aucun achat ne correspond à la recherche.'}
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
