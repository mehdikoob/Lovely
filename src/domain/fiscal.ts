/**
 * Exercices comptables : règles de clôture et bilan d'un exercice.
 * Le vrai verrou est en base (private.assert_date_open) ; ici, uniquement l'affichage et les calculs.
 */
import { addDays } from '@/lib/dates'
import { chargesByCategory, periodFinance, type Charge, type FinancialSummary } from './charges'
import { csvAmount, csvDate, type CsvTable } from './csv'
import type { SummaryRow } from './dashboard'
import { sumCents, type Cents } from './money'
import type { Purchase } from './purchases'

export type FiscalYear = {
  id: string
  start_date: string
  end_date: string
  closed_at: string
  reopened_at: string | null
}

/** Exercices encore clôturés (non rouverts), du plus récent au plus ancien. */
export function activeFiscalYears<T extends FiscalYear>(years: readonly T[]): T[] {
  return years.filter((y) => !y.reopened_at).sort((a, b) => b.end_date.localeCompare(a.end_date))
}

/** Dernier jour clôturé, ou null. */
export function closedThrough(years: readonly FiscalYear[]): string | null {
  return activeFiscalYears(years)[0]?.end_date ?? null
}

/**
 * Début du prochain exercice : lendemain de la dernière clôture ; sinon (premier exercice) le
 * premier jour de données connu, à défaut le 1er janvier de l'année de `today`.
 */
export function nextFiscalStart(years: readonly FiscalYear[], firstDataDate: string | null, today: string): { start: string; isFirst: boolean } {
  const closed = closedThrough(years)
  if (closed) return { start: addDays(closed, 1), isFirst: false }
  return { start: firstDataDate ?? `${today.slice(0, 4)}-01-01`, isFirst: true }
}

/**
 * Date de clôture proposée : 31 décembre (exercice calé sur l'année civile, choix du gérant).
 * Le dernier 31/12 déjà passé qui suit le début de l'exercice ; sinon le 31/12 de l'année du
 * début, pas encore clôturable (`closableFrom` indique alors le 1er janvier suivant).
 */
export function suggestedClosingDate(start: string, today: string): string {
  const lastPassed = `${Number(today.slice(0, 4)) - 1}-12-31`
  return lastPassed >= start ? lastPassed : `${start.slice(0, 4)}-12-31`
}

/** Premier jour où l'exercice se terminant le `end` peut être clôturé (lendemain). */
export function closableFrom(end: string): string {
  return addDays(end, 1)
}

/** Vérification avant d'appeler la base (mêmes règles que close_fiscal_year), en message français. */
export function closingDateError(start: string, end: string, today: string): string | null {
  if (!end) return 'Choisis la date de clôture.'
  if (end >= today) return 'La date de clôture doit être passée (au plus tard hier).'
  if (end < start) return "La date de clôture doit suivre le début de l'exercice."
  return null
}

/** Seul le dernier exercice clôturé peut être rouvert. */
export function canReopen(year: FiscalYear, years: readonly FiscalYear[]): boolean {
  return !year.reopened_at && year.end_date === closedThrough(years)
}

// Bilan ---------------------------------------------------------------------------------------

export type PaymentRow = { service_date: string | null; payment_method_name: string | null; total_cents: number | null }

export type FiscalReport = {
  start: string
  end: string
  finance: FinancialSummary
  /** Jours avec au moins une commande. */
  serviceDays: number
  orderCount: number
  chargesByCategory: Array<{ category: string; cents: Cents }>
  paymentsByMethod: Array<{ name: string; cents: Cents }>
}

export function fiscalReport(
  data: {
    summaries: readonly Pick<SummaryRow, 'service_date' | 'revenue_ttc_cents' | 'sale_adjustments_cents' | 'order_count'>[]
    purchases: readonly Pick<Purchase, 'purchase_date' | 'total_ttc_cents' | 'cancelled_at'>[]
    charges: readonly Charge[]
    payments: readonly PaymentRow[]
  },
  start: string,
  end: string,
): FiscalReport {
  const inPeriod = (d: string | null) => d !== null && d >= start && d <= end
  const summaries = data.summaries.filter((s) => inPeriod(s.service_date))
  const byMethod = new Map<string, Cents>()
  for (const p of data.payments) {
    if (!inPeriod(p.service_date) || !p.total_cents) continue
    const name = p.payment_method_name ?? 'Autre'
    byMethod.set(name, (byMethod.get(name) ?? 0) + p.total_cents)
  }
  return {
    start,
    end,
    finance: periodFinance(data, start, end),
    serviceDays: summaries.filter((s) => (s.order_count ?? 0) > 0).length,
    orderCount: sumCents(summaries.map((s) => s.order_count ?? 0)),
    chargesByCategory: chargesByCategory(data.charges, start, end),
    paymentsByMethod: [...byMethod].map(([name, cents]) => ({ name, cents })).sort((a, b) => b.cents - a.cents),
  }
}

/** Bilan au format CSV (une ligne par rubrique), pour le comptable. */
export function fiscalReportCsv(report: FiscalReport, franchiseNote: boolean): CsvTable {
  const f = report.finance
  const rows: CsvTable['rows'] = [
    ['Exercice', `${csvDate(report.start)} au ${csvDate(report.end)}`],
    ['Jours de service', report.serviceDays],
    ['Commandes', report.orderCount],
    ['Ventes', csvAmount(f.sales)],
    ...report.paymentsByMethod.map((p) => [`Encaissements : ${p.name}`, csvAmount(p.cents)]),
    ['Achats de marchandises', csvAmount(f.purchases)],
    ...report.chargesByCategory.map((c) => [`Charges : ${c.category}`, csvAmount(c.cents)]),
    ['Charges (total)', csvAmount(f.charges)],
    ['Dépenses totales', csvAmount(f.expenses)],
    ['Résultat', csvAmount(f.result)],
    ['Taux de résultat (%)', f.resultRate === null ? '' : String(f.resultRate).replace('.', ',')],
  ]
  if (franchiseNote) rows.push(['Mention', 'TVA non applicable, art. 293 B du CGI'])
  return { headers: ['Rubrique', 'Montant'], rows }
}
