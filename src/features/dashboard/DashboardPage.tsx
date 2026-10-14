import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ROUTES } from '@/app/routes'
import { Alert, Amount, BrushStroke, Button, Card, Segmented, cn } from '@/components/ui'
import {
  channelBreakdown,
  computeAlerts,
  computeTotals,
  dailyRevenue,
  paymentBreakdown,
  resolvePeriod,
  topCategories,
  topProducts,
  variation,
  type DayRow,
  type PeriodKind,
} from '@/domain/dashboard'
import { formatEuros } from '@/domain/money'
import type { PaymentKind } from '@/domain/reconciliation'
import { addDays, addMonths, formatDate, formatLongDay, formatMonth, todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useEntryReference } from '@/features/entry/useEntry'
import { BarList, DailyRevenueChart, rankedItems, shareItems } from './charts'
import { useDashboardData } from './useDashboard'

const ISO = /^\d{4}-\d{2}-\d{2}$/
const KINDS: PeriodKind[] = ['day', 'week', 'month', 'custom']

/** Période lue dans l'URL : ?p=jour|semaine|mois|periode&d=…&du=…&au=… */
function usePeriodParams(today: string) {
  const [params, setParams] = useSearchParams()
  const names: Record<PeriodKind, string> = { day: 'jour', week: 'semaine', month: 'mois', custom: 'periode' }
  const kind = KINDS.find((k) => names[k] === params.get('p')) ?? 'month'
  const valid = (v: string | null) => (v && ISO.test(v) && v <= today ? v : null)
  const ref = valid(params.get('d')) ?? today
  const from = valid(params.get('du')) ?? addDays(today, -6)
  const to = valid(params.get('au')) ?? today

  const update = (next: { kind?: PeriodKind; ref?: string; from?: string; to?: string }) => {
    const k = next.kind ?? kind
    const p: Record<string, string> = { p: names[k] }
    if (k === 'custom') {
      p.du = next.from ?? from
      p.au = next.to ?? to
    } else if ((next.ref ?? ref) !== today) {
      p.d = next.ref ?? ref
    }
    setParams(p, { replace: true })
  }
  return { kind, ref, from, to, update }
}

function stepRef(kind: PeriodKind, ref: string, dir: -1 | 1): string {
  if (kind === 'day') return addDays(ref, dir)
  if (kind === 'week') return addDays(ref, 7 * dir)
  return `${addMonths(ref.slice(0, 7), dir)}-01`
}

function periodTitle(kind: PeriodKind, from: string, to: string): string {
  if (kind === 'day') return formatLongDay(from)
  if (kind === 'month') return formatMonth(from.slice(0, 7))
  return `du ${formatDate(from)} au ${formatDate(to)}`
}

export function DashboardPage() {
  const today = todayIso()
  const { kind, ref, from: customFrom, to: customTo, update } = usePeriodParams(today)
  const period = resolvePeriod(kind, ref, today, { from: customFrom, to: customTo })
  const data = useDashboardData(period.prevFrom, period.to)
  const reference = useEntryReference()

  const nextRef = stepRef(kind, ref, 1)
  const canGoNext = kind !== 'custom' && resolvePeriod(kind, nextRef, today).from <= today

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden">
        <BrushStroke className="-left-6 top-1 h-14 w-[80%]" />
        <h1 className="relative text-4xl sm:text-5xl">Tableau de bord</h1>
      </section>

      {/* Filtres : une seule ligne au-dessus des graphiques */}
      <Card className="space-y-3">
        <Segmented<PeriodKind>
          label="Période"
          value={kind}
          options={[
            { value: 'day', label: 'Jour' },
            { value: 'week', label: 'Semaine' },
            { value: 'month', label: 'Mois' },
            { value: 'custom', label: 'Période' },
          ]}
          onChange={(k) => update({ kind: k })}
        />
        {kind === 'custom' ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Début de période"
              value={customFrom}
              max={today}
              onChange={(e) => e.target.value && update({ from: e.target.value })}
              className="tabular min-h-12 rounded-card border border-border bg-bg px-3 focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <span className="text-muted">au</span>
            <input
              type="date"
              aria-label="Fin de période"
              value={customTo}
              max={today}
              onChange={(e) => e.target.value && update({ to: e.target.value })}
              className="tabular min-h-12 rounded-card border border-border bg-bg px-3 focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="md" aria-label="Période précédente" onClick={() => update({ ref: stepRef(kind, ref, -1) })}>
              ‹
            </Button>
            <p className="min-w-0 flex-1 text-center font-display text-lg uppercase tracking-wide first-letter:uppercase">
              {periodTitle(kind, period.from, period.to)}
            </p>
            <Button
              variant="secondary"
              size="md"
              aria-label="Période suivante"
              disabled={!canGoNext}
              onClick={() => update({ ref: nextRef > today ? today : nextRef })}
            >
              ›
            </Button>
          </div>
        )}
        <p className="text-xs text-muted tabular">
          {kind !== 'day' && kind !== 'custom' && period.to === today && `Jusqu'à aujourd'hui · `}
          Comparé au {period.prevFrom === period.prevTo ? formatDate(period.prevFrom) : `${formatDate(period.prevFrom)} → ${formatDate(period.prevTo)}`}
        </p>
      </Card>

      {(data.isError || reference.isError) && <Alert tone="danger">{errorMessage(data.error ?? reference.error)}</Alert>}
      {!data.data || !reference.data ? (
        <p className="text-muted">Chargement…</p>
      ) : (
        <DashboardContent
          data={data.data}
          period={period}
          today={today}
          settings={reference.data.settings}
          hasActivePlatform={reference.data.platforms.some((p) => p.active)}
          stale={data.isPlaceholderData}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------

type ContentProps = {
  data: NonNullable<ReturnType<typeof useDashboardData>['data']>
  period: ReturnType<typeof resolvePeriod>
  today: string
  settings: { vat_regime: 'franchise' | 'assujetti'; cash_count_includes_float: boolean; discrepancy_threshold_cents: number }
  hasActivePlatform: boolean
  stale: boolean
}

function DashboardContent({ data, period, today, settings, hasActivePlatform, stale }: ContentProps) {
  const current = computeTotals(data, period.from, period.to)
  const previous = computeTotals(data, period.prevFrom, period.prevTo)
  const payments = data.payments.map((p) => ({ ...p, payment_method_kind: p.payment_method_kind as PaymentKind | null }))
  const days: DayRow[] = data.days.map((d) => ({ ...d }))
  const alerts = computeAlerts(
    { days, summaries: data.summaries, payments, settings, firstServiceDate: data.firstServiceDate },
    period.from,
    period.to,
    today,
  )
  const byPayment = paymentBreakdown(payments, period.from, period.to)
  const byChannel = channelBreakdown(data.orderSales, period.from, period.to)
  const franchise = settings.vat_regime === 'franchise'
  const alertCount = alerts.unvalidated.length + alerts.discrepancies.length + alerts.missing.length

  return (
    <div className={cn('space-y-5 transition-opacity duration-100', stale && 'opacity-60')}>
      {/* Indicateurs clés */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="sm:col-span-2 lg:col-span-2">
          <p className="text-sm text-muted">Chiffre d'affaires{franchise ? '' : ' TTC'}</p>
          <Amount cents={current.revenue_ttc_cents} className="block text-5xl leading-tight" />
          <Delta current={current.revenue_ttc_cents} previous={previous.revenue_ttc_cents} money />
          {!franchise && (
            <p className="mt-1 text-sm text-muted tabular">
              HT {formatEuros(current.revenue_ht_cents)} · TVA {formatEuros(current.vat_cents)}
            </p>
          )}
        </Card>
        <Card>
          <p className="text-sm text-muted">Commandes</p>
          <p className="tabular text-4xl font-semibold text-amount">{current.order_count}</p>
          <Delta current={current.order_count} previous={previous.order_count} />
        </Card>
        <Card>
          <p className="text-sm text-muted">Panier moyen</p>
          {current.average_basket_cents === null ? (
            <p className="text-4xl text-muted">—</p>
          ) : (
            <Amount cents={current.average_basket_cents} className="block text-4xl" />
          )}
          {current.average_basket_cents !== null && (
            <Delta current={current.average_basket_cents} previous={previous.average_basket_cents} money />
          )}
        </Card>
      </div>

      {/* Alertes */}
      {(alertCount > 0 || data.pendingPayoutsCents > 0) && (
        <Card className="space-y-3 border-primary/50">
          <h2 className="text-2xl">Alertes</h2>
          <ul className="space-y-2 text-sm">
            {alerts.discrepancies.map((a) => (
              <AlertItem key={`d-${a.date}`} to={`${ROUTES.closing}?date=${a.date}`}>
                Écart de caisse de {a.worst_cents > 0 ? '+' : ''}
                {formatEuros(a.worst_cents)} le {formatDate(a.date)} (seuil {formatEuros(settings.discrepancy_threshold_cents)})
              </AlertItem>
            ))}
            {alerts.unvalidated.map((d) => (
              <AlertItem key={`u-${d}`} to={`${ROUTES.closing}?date=${d}`}>
                Journée du {formatDate(d)} non validée
              </AlertItem>
            ))}
            {alerts.missing.length > 0 && (
              <li className="flex items-start gap-2">
                <span aria-hidden="true" className="text-amount">●</span>
                <span>
                  <span className="font-medium">Aucune saisie</span> le{' '}
                  {alerts.missing.slice(0, 6).map((d, i) => (
                    <span key={d}>
                      {i > 0 && ', '}
                      <Link to={`${ROUTES.entry}?date=${d}`} className="underline underline-offset-2 hover:text-text">
                        {formatDate(d).slice(0, 5)}
                      </Link>
                    </span>
                  ))}
                  {alerts.missing.length > 6 && ` et ${alerts.missing.length - 6} autre(s)`}
                  <span className="text-muted"> (jour de fermeture ou oubli)</span>
                </span>
              </li>
            )}
            {data.pendingPayoutsCents > 0 && (
              <AlertItem to={ROUTES.payouts} tone="accent">
                {formatEuros(data.pendingPayoutsCents)} de versements plateformes en attente
              </AlertItem>
            )}
          </ul>
        </Card>
      )}

      {period.from !== period.to && (
        <Card className="space-y-3">
          <h2 className="text-2xl">CA par jour</h2>
          <DailyRevenueChart series={dailyRevenue(data.summaries, period.from, period.to)} />
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-2xl">Par moyen de paiement</h2>
          <BarList items={shareItems(byPayment)} empty="Aucun paiement sur la période." />
          {current.revenue_ttc_cents - byPayment.reduce((s, p) => s + p.cents, 0) > 0 && (
            <p className="text-xs text-muted">
              {formatEuros(current.revenue_ttc_cents - byPayment.reduce((s, p) => s + p.cents, 0))} non répartis (lots sans
              répartition à la clôture).
            </p>
          )}
        </Card>
        <Card className="space-y-3">
          <h2 className="text-2xl">Par canal</h2>
          <BarList items={shareItems(byChannel)} empty="Aucune vente sur la période." />
          {!hasActivePlatform && <p className="text-xs text-muted">Aucune plateforme de livraison active.</p>}
        </Card>
        <Card className="space-y-3">
          <h2 className="text-2xl">Top produits</h2>
          <BarList items={rankedItems(topProducts(data.products, period.from, period.to, 10))} empty="Aucune vente sur la période." />
        </Card>
        <Card className="space-y-3">
          <h2 className="text-2xl">Top catégories</h2>
          <BarList items={rankedItems(topCategories(data.products, period.from, period.to, 10))} empty="Aucune vente sur la période." />
        </Card>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <SmallTile label="Offerts (valeur)" cents={current.free_value_cents} previous={previous.free_value_cents} />
        <SmallTile label="Remises" cents={current.discount_cents} previous={previous.discount_cents} />
        <SmallTile label="Annulations (valeur)" cents={current.cancelled_value_cents} previous={previous.cancelled_value_cents} />
      </div>
    </div>
  )
}

/** Évolution par rapport à la période de comparaison (flèche + texte, jamais la couleur seule). */
function Delta({ current, previous, money }: { current: number; previous: number | null; money?: boolean }) {
  const pct = variation(current, previous)
  if (previous === null) return null
  const prevText = money ? formatEuros(previous) : String(previous)
  if (pct === null) return <p className="mt-1 text-xs text-muted tabular">période précédente : {prevText}</p>
  const up = pct > 0
  return (
    <p className={cn('mt-1 text-sm tabular', pct === 0 ? 'text-muted' : up ? 'text-success' : 'text-primary')}>
      <span aria-hidden="true">{pct === 0 ? '=' : up ? '▲' : '▼'}</span> {up ? '+' : ''}
      {pct.toLocaleString('fr-FR')} % <span className="text-muted">vs {prevText}</span>
    </p>
  )
}

function SmallTile({ label, cents, previous }: { label: string; cents: number; previous: number }) {
  return (
    <Card>
      <p className="text-sm text-muted">{label}</p>
      <Amount cents={cents} className="block text-2xl" />
      <p className="mt-1 text-xs text-muted tabular">période précédente : {formatEuros(previous)}</p>
    </Card>
  )
}

function AlertItem({ to, children, tone = 'danger' }: { to: string; children: ReactNode; tone?: 'danger' | 'accent' }) {
  return (
    <li className="flex items-start gap-2">
      <span aria-hidden="true" className={tone === 'danger' ? 'text-primary' : 'text-amount'}>
        ⚠
      </span>
      <Link to={to} className="underline-offset-2 hover:underline">
        {children}
      </Link>
    </li>
  )
}
