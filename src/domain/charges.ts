/**
 * Charges générales (hors achats de marchandises) et résultat financier.
 *
 * Une charge ponctuelle compte à sa date. Une charge mensuelle (ou annuelle) compte à chaque
 * échéance : même jour du mois (ou même jour de l'année) que sa date de départ, ramené au
 * dernier jour du mois si besoin, jusqu'à sa date de fin éventuelle. Une ligne sans montant
 * (« à renseigner ») ne compte pas.
 *
 * Résultat = Ventes − (Achats + Charges) ; taux de résultat = Résultat ÷ Ventes × 100.
 */
import { addDays, monthBounds } from '@/lib/dates'
import { resolvePeriod, revenueTtc, type SummaryRow } from './dashboard'
import { sumCents, type Cents } from './money'
import { purchasesTotal, type Purchase } from './purchases'

export type ChargePeriodicity = 'once' | 'monthly' | 'yearly'

export const PERIODICITY_LABELS: Record<ChargePeriodicity, string> = {
  once: 'Ponctuelle',
  monthly: 'Mensuelle',
  yearly: 'Annuelle',
}

export type Charge = {
  id: string
  label: string
  category: string
  amount_cents: Cents | null
  periodicity: ChargePeriodicity
  start_date: string
  end_date: string | null
  note: string | null
  sort_order: number
}

/** Catégories proposées (l'utilisateur peut en saisir d'autres). */
export const DEFAULT_CHARGE_CATEGORIES = [
  'Frais bancaires',
  'Énergie',
  'Local',
  'Téléphone',
  'Assurances',
  'Communication',
  'Autre',
] as const

/** Échéance d'un mois donné (« AAAA-MM ») pour un jour de départ, ramenée au dernier jour du mois. */
function dueDateInMonth(month: string, day: number): string {
  const { last } = monthBounds(month)
  const lastDay = Number(last.slice(8, 10))
  return `${month}-${String(Math.min(day, lastDay)).padStart(2, '0')}`
}

/** Dates des échéances d'une charge comprises dans [from, to] (bornes incluses). */
export function occurrenceDates(charge: Pick<Charge, 'periodicity' | 'start_date' | 'end_date'>, from: string, to: string): string[] {
  const last = charge.end_date !== null && charge.end_date < to ? charge.end_date : to
  const first = charge.start_date > from ? charge.start_date : from
  if (first > last) return []
  if (charge.periodicity === 'once') return charge.start_date >= from ? [charge.start_date] : []

  const day = Number(charge.start_date.slice(8, 10))
  const out: string[] = []
  if (charge.periodicity === 'monthly') {
    let y = Number(first.slice(0, 4))
    let m = Number(first.slice(5, 7))
    for (;;) {
      const month = `${y}-${String(m).padStart(2, '0')}`
      if (`${month}-01` > last) break
      const due = dueDateInMonth(month, day)
      if (due >= first && due <= last) out.push(due)
      m += 1
      if (m > 12) {
        m = 1
        y += 1
      }
    }
    return out
  }

  // Annuelle : même mois et même jour chaque année.
  const startMonth = charge.start_date.slice(5, 7)
  for (let y = Number(first.slice(0, 4)); y <= Number(last.slice(0, 4)); y++) {
    const due = dueDateInMonth(`${y}-${startMonth}`, day)
    if (due >= first && due <= last) out.push(due)
  }
  return out
}

/** Montant d'une charge sur une période (montant × nombre d'échéances ; 0 si montant vide). */
export function chargeAmountInPeriod(charge: Charge, from: string, to: string): Cents {
  if (charge.amount_cents === null) return 0
  return charge.amount_cents * occurrenceDates(charge, from, to).length
}

/** Total des charges sur une période. */
export function chargesTotal(charges: readonly Charge[], from: string, to: string): Cents {
  return sumCents(charges.map((c) => chargeAmountInPeriod(c, from, to)))
}

/** Total par catégorie sur une période (catégories sans montant exclues), du plus gros au plus petit. */
export function chargesByCategory(charges: readonly Charge[], from: string, to: string): Array<{ category: string; cents: Cents }> {
  const totals = new Map<string, Cents>()
  for (const c of charges) {
    const cents = chargeAmountInPeriod(c, from, to)
    if (cents > 0) totals.set(c.category, (totals.get(c.category) ?? 0) + cents)
  }
  return [...totals.entries()].map(([category, cents]) => ({ category, cents })).sort((a, b) => b.cents - a.cents)
}

/** Une charge est « concernée » par une période si au moins une échéance y tombe. */
export const chargeInPeriod = (charge: Charge, from: string, to: string) => occurrenceDates(charge, from, to).length > 0

// Périodes ---------------------------------------------------------------------------------

export type ChargesPeriodKind = 'day' | 'week' | 'month' | 'year' | 'custom'

/** Bornes d'une période, arrêtées à aujourd'hui comme le tableau de bord (comparaison avec des ventes réelles). */
export function resolveChargesPeriod(
  kind: ChargesPeriodKind,
  ref: string,
  today: string,
  custom?: { from: string; to: string },
): { from: string; to: string } {
  if (kind === 'year') {
    const year = ref.slice(0, 4)
    const end = `${year}-12-31`
    return { from: `${year}-01-01`, to: end < today ? end : today }
  }
  const p = resolvePeriod(kind, ref, today, custom)
  return { from: p.from, to: p.to }
}

/** Début de période suivante/précédente pour la navigation (jour, semaine, mois, année). */
export function shiftChargesRef(kind: Exclude<ChargesPeriodKind, 'custom'>, ref: string, direction: 1 | -1): string {
  switch (kind) {
    case 'day':
      return addDays(ref, direction)
    case 'week':
      return addDays(ref, 7 * direction)
    case 'month': {
      const [y, m] = ref.split('-').map(Number) as [number, number]
      const d = new Date(Date.UTC(y, m - 1 + direction, 1))
      return d.toISOString().slice(0, 10)
    }
    case 'year':
      return `${Number(ref.slice(0, 4)) + direction}-01-01`
  }
}

// Résultat financier -------------------------------------------------------------------------

export type FinancialSummary = {
  sales: Cents
  purchases: Cents
  charges: Cents
  /** Dépenses totales = Achats + Charges. */
  expenses: Cents
  /** Résultat = Ventes − Dépenses totales. */
  result: Cents
  /** Taux de résultat en % (une décimale) ; null si aucune vente. */
  resultRate: number | null
}

export function financialSummary(input: { sales: Cents; purchases: Cents; charges: Cents }): FinancialSummary {
  const expenses = input.purchases + input.charges
  const result = input.sales - expenses
  return {
    ...input,
    expenses,
    result,
    resultRate: input.sales > 0 ? Math.round((result / input.sales) * 1000) / 10 : null,
  }
}

/** Résultat d'une période à partir des ventes journalières, des achats et des charges. */
export function periodFinance(
  data: {
    summaries: readonly Pick<SummaryRow, 'service_date' | 'revenue_ttc_cents' | 'sale_adjustments_cents'>[]
    purchases: readonly Pick<Purchase, 'purchase_date' | 'total_ttc_cents' | 'cancelled_at'>[]
    charges: readonly Charge[]
  },
  from: string,
  to: string,
): FinancialSummary {
  return financialSummary({
    sales: revenueTtc(data.summaries, from, to),
    purchases: purchasesTotal(data.purchases, from, to),
    charges: chargesTotal(data.charges, from, to),
  })
}
