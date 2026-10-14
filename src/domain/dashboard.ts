/**
 * Dashboard (spec §11) : périodes, totaux, comparaisons, répartitions, classements, alertes.
 * Les vues SQL fournissent des sommes par journée ; ce module les agrège sur une période.
 */
import { addDays, addMonths, monthBounds } from '@/lib/dates'
import type { Cents } from './money'
import { CHANNEL_LABELS, type Channel } from './order'
import { reconcile, type ClosingCounts, type PaymentKind, type ReconciliationSettings } from './reconciliation'

// Périodes ------------------------------------------------------------------------------------

export type PeriodKind = 'day' | 'week' | 'month' | 'custom'

export type Period = {
  kind: PeriodKind
  from: string
  to: string
  /** Période de comparaison, de même durée (« à date » pour la semaine et le mois en cours). */
  prevFrom: string
  prevTo: string
}

function dayCount(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1
}

const minDate = (a: string, b: string) => (a < b ? a : b)

export function resolvePeriod(
  kind: PeriodKind,
  ref: string,
  today: string,
  custom?: { from: string; to: string },
): Period {
  switch (kind) {
    case 'day':
      return { kind, from: ref, to: ref, prevFrom: addDays(ref, -1), prevTo: addDays(ref, -1) }

    case 'week': {
      const weekday = new Date(`${ref}T12:00:00Z`).getUTCDay() // 0 = dimanche
      const from = addDays(ref, -((weekday + 6) % 7)) // lundi
      const to = minDate(addDays(from, 6), today)
      const prevFrom = addDays(from, -7)
      return { kind, from, to, prevFrom, prevTo: addDays(prevFrom, dayCount(from, to) - 1) }
    }

    case 'month': {
      const { first, last } = monthBounds(ref.slice(0, 7))
      const to = minDate(last, today)
      const prev = monthBounds(addMonths(ref.slice(0, 7), -1))
      return {
        kind,
        from: first,
        to,
        prevFrom: prev.first,
        prevTo: minDate(addDays(prev.first, dayCount(first, to) - 1), prev.last),
      }
    }

    case 'custom': {
      const a = custom?.from ?? ref
      const b = custom?.to ?? ref
      const from = minDate(a, b)
      const to = minDate(a < b ? b : a, today)
      const prevTo = addDays(from, -1)
      return { kind, from, to, prevFrom: addDays(prevTo, -(dayCount(from, to) - 1)), prevTo }
    }
  }
}

/** Liste des dates d'une période (bornes incluses). */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

// Lignes des vues (sous-ensemble utile ; les sommes peuvent être nulles) ---------------------------

type N = number | null
export type SummaryRow = {
  service_date: string | null
  revenue_ttc_cents: N
  sale_adjustments_cents: N
  order_count: N
  free_value_cents: N
  discount_cents: N
  cancelled_value_cents: N
}
export type VatRow = { service_date: string | null; revenue_ht_cents: N; vat_cents: N }
export type OrderSalesRow = {
  service_date: string | null
  channel: Channel | null
  entry_mode: 'order' | 'batch' | null
  order_count: N
  revenue_ttc_cents: N
}
export type PaymentRow = {
  service_date: string | null
  payment_method_name: string | null
  payment_method_kind: PaymentKind | null
  total_cents: N
}
export type ProductRow = {
  service_date: string | null
  product_id: string | null
  product_name: string | null
  category_name: string | null
  line_type: 'sale' | 'free' | 'promo' | 'cancellation' | 'discount' | null
  quantity: N
  revenue_ttc_cents: N
}

const n = (v: N | undefined): number => Number(v ?? 0)
const within = (from: string, to: string) => (row: { service_date: string | null }) =>
  row.service_date !== null && row.service_date >= from && row.service_date <= to

// Totaux ------------------------------------------------------------------------------------------

export type Totals = {
  revenue_ttc_cents: Cents
  revenue_ht_cents: Cents
  vat_cents: Cents
  order_count: number
  /** CA moyen par commande (hors saisies par lot), null sans commande. */
  average_basket_cents: Cents | null
  free_value_cents: Cents
  discount_cents: Cents
  cancelled_value_cents: Cents
}

/** CA TTC d'une période (ventes + ajustements de CA) : même définition partout (tableau de bord, résultat). */
export function revenueTtc(
  summaries: readonly Pick<SummaryRow, 'service_date' | 'revenue_ttc_cents' | 'sale_adjustments_cents'>[],
  from: string,
  to: string,
): Cents {
  return summaries.filter(within(from, to)).reduce((acc, r) => acc + n(r.revenue_ttc_cents) + n(r.sale_adjustments_cents), 0)
}

export function computeTotals(
  data: { summaries: readonly SummaryRow[]; vat: readonly VatRow[]; orderSales: readonly OrderSalesRow[] },
  from: string,
  to: string,
): Totals {
  const s = data.summaries.filter(within(from, to))
  const v = data.vat.filter(within(from, to))
  const orders = data.orderSales.filter(within(from, to)).filter((o) => o.entry_mode === 'order')
  const sum = <T>(rows: readonly T[], f: (r: T) => number) => rows.reduce((acc, r) => acc + f(r), 0)

  const orderCount = sum(orders, (o) => n(o.order_count))
  const orderRevenue = sum(orders, (o) => n(o.revenue_ttc_cents))

  return {
    revenue_ttc_cents: revenueTtc(data.summaries, from, to),
    revenue_ht_cents: sum(v, (r) => n(r.revenue_ht_cents)),
    vat_cents: sum(v, (r) => n(r.vat_cents)),
    order_count: orderCount,
    average_basket_cents: orderCount > 0 ? Math.round(orderRevenue / orderCount) : null,
    free_value_cents: sum(s, (r) => n(r.free_value_cents)),
    discount_cents: sum(s, (r) => n(r.discount_cents)),
    cancelled_value_cents: sum(s, (r) => n(r.cancelled_value_cents)),
  }
}

/** Variation en % (une décimale) ; null si la période de comparaison est nulle. */
export function variation(current: number, previous: number | null): number | null {
  if (previous === null || previous === 0) return null
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10
}

// Séries et répartitions -----------------------------------------------------------------------------

export function dailyRevenue(summaries: readonly SummaryRow[], from: string, to: string): Array<{ date: string; cents: Cents }> {
  const byDate = new Map<string, number>()
  for (const r of summaries.filter(within(from, to))) {
    byDate.set(r.service_date!, (byDate.get(r.service_date!) ?? 0) + n(r.revenue_ttc_cents) + n(r.sale_adjustments_cents))
  }
  return datesBetween(from, to).map((date) => ({ date, cents: byDate.get(date) ?? 0 }))
}

export type Share = { label: string; cents: Cents; share: number }

function toShares(map: Map<string, number>): Share[] {
  const total = [...map.values()].reduce((a, b) => a + b, 0)
  return [...map.entries()]
    .filter(([, cents]) => cents !== 0)
    .map(([label, cents]) => ({ label, cents, share: total > 0 ? cents / total : 0 }))
    .sort((a, b) => b.cents - a.cents || a.label.localeCompare(b.label, 'fr'))
}

export function paymentBreakdown(rows: readonly PaymentRow[], from: string, to: string): Share[] {
  const map = new Map<string, number>()
  for (const r of rows.filter(within(from, to))) {
    const label = r.payment_method_name ?? 'Autre'
    map.set(label, (map.get(label) ?? 0) + n(r.total_cents))
  }
  return toShares(map)
}

export function channelBreakdown(rows: readonly OrderSalesRow[], from: string, to: string): Share[] {
  const map = new Map<string, number>()
  for (const r of rows.filter(within(from, to))) {
    const label = CHANNEL_LABELS[r.channel ?? 'other']
    map.set(label, (map.get(label) ?? 0) + n(r.revenue_ttc_cents))
  }
  return toShares(map)
}

// Classements --------------------------------------------------------------------------------------

export type Ranked = { label: string; quantity: number; cents: Cents }

const SOLD = new Set(['sale', 'promo'])

function rank(map: Map<string, Ranked>, limit: number): Ranked[] {
  return [...map.values()]
    .sort((a, b) => b.cents - a.cents || b.quantity - a.quantity || a.label.localeCompare(b.label, 'fr'))
    .slice(0, limit)
}

export function topProducts(rows: readonly ProductRow[], from: string, to: string, limit = 10): Ranked[] {
  const map = new Map<string, Ranked>()
  for (const r of rows.filter(within(from, to)).filter((r) => SOLD.has(r.line_type ?? ''))) {
    const label = r.product_name ?? '—'
    const key = r.product_id ?? `nom:${label}`
    const item = map.get(key) ?? { label, quantity: 0, cents: 0 }
    item.quantity += n(r.quantity)
    item.cents += n(r.revenue_ttc_cents)
    map.set(key, item)
  }
  return rank(map, limit)
}

export function topCategories(rows: readonly ProductRow[], from: string, to: string, limit = 10): Ranked[] {
  const map = new Map<string, Ranked>()
  for (const r of rows.filter(within(from, to)).filter((r) => SOLD.has(r.line_type ?? ''))) {
    const label = r.category_name ?? (r.line_type === 'promo' ? 'Offres promo' : 'Sans catégorie')
    const item = map.get(label) ?? { label, quantity: 0, cents: 0 }
    item.quantity += n(r.quantity)
    item.cents += n(r.revenue_ttc_cents)
    map.set(label, item)
  }
  return rank(map, limit)
}

// Alertes ------------------------------------------------------------------------------------------

export type DayRow = ClosingCounts & { service_date: string; status: 'draft' | 'validated' | 'locked' }

export type Alerts = {
  /** Journées passées restées en brouillon. */
  unvalidated: string[]
  /** Journées passées sans aucune saisie (fermeture ou oubli). */
  missing: string[]
  /** Journées dont un écart dépasse le seuil. */
  discrepancies: Array<{ date: string; worst_cents: Cents }>
}

export function computeAlerts(
  input: {
    days: readonly DayRow[]
    summaries: readonly SummaryRow[]
    payments: readonly PaymentRow[]
    settings: ReconciliationSettings
    /** Première journée jamais saisie : avant elle, l'outil n'était pas utilisé (pas d'alerte « non saisie »). */
    firstServiceDate: string | null
  },
  from: string,
  to: string,
  today: string,
): Alerts {
  const lastPast = minDate(to, addDays(today, -1))
  const byDate = new Map(input.days.map((d) => [d.service_date, d]))
  const alerts: Alerts = { unvalidated: [], missing: [], discrepancies: [] }

  if (from <= lastPast) {
    for (const date of datesBetween(from, lastPast)) {
      const day = byDate.get(date)
      if (!day) {
        if (input.firstServiceDate !== null && date > input.firstServiceDate) alerts.missing.push(date)
      }
      else if (day.status === 'draft') alerts.unvalidated.push(date)
    }
  }

  for (const day of input.days.filter((d) => d.service_date >= from && d.service_date <= to)) {
    const summary = input.summaries.find((s) => s.service_date === day.service_date)
    const recon = reconcile(
      n(summary?.revenue_ttc_cents) + n(summary?.sale_adjustments_cents),
      input.payments
        .filter((p) => p.service_date === day.service_date)
        .map((p) => ({ kind: p.payment_method_kind ?? 'other', total_cents: n(p.total_cents) })),
      day,
      input.settings,
    )
    const exceeding = recon.lines.filter((l) => l.exceeds)
    if (exceeding.length > 0) {
      const worst = exceeding.reduce((w, l) => (Math.abs(l.diff!) > Math.abs(w) ? l.diff! : w), 0)
      alerts.discrepancies.push({ date: day.service_date, worst_cents: worst })
    }
  }
  alerts.discrepancies.sort((a, b) => b.date.localeCompare(a.date))
  alerts.unvalidated.reverse()
  alerts.missing.reverse()
  return alerts
}
