import { describe, expect, it } from 'vitest'
import {
  canReopen,
  closedThrough,
  closingDateError,
  fiscalReport,
  fiscalReportCsv,
  nextFiscalStart,
  suggestedClosingDate,
  closableFrom,
  type FiscalYear,
} from './fiscal'

const fy = (id: string, start: string, end: string, reopened = false): FiscalYear => ({
  id,
  start_date: start,
  end_date: end,
  closed_at: '2026-01-05T10:00:00Z',
  reopened_at: reopened ? '2026-02-01T10:00:00Z' : null,
})

describe('exercices', () => {
  const years = [fy('a', '2025-01-01', '2025-12-31'), fy('b', '2026-01-01', '2026-06-30', true)]

  it('dernier jour clôturé : ignore les exercices rouverts', () => {
    expect(closedThrough(years)).toBe('2025-12-31')
    expect(closedThrough([])).toBeNull()
  })
  it('début du prochain exercice', () => {
    expect(nextFiscalStart(years, '2024-10-13', '2026-11-14')).toEqual({ start: '2026-01-01', isFirst: false })
    expect(nextFiscalStart([], '2026-10-13', '2026-11-14')).toEqual({ start: '2026-10-13', isFirst: true })
    expect(nextFiscalStart([], null, '2026-11-14')).toEqual({ start: '2026-01-01', isFirst: true })
  })
  it('date proposée : 31 décembre', () => {
    // Premier exercice commencé en octobre 2026 : fin au 31/12/2026, clôturable dès le 01/01/2027
    expect(suggestedClosingDate('2026-10-13', '2026-11-14')).toBe('2026-12-31')
    expect(closableFrom('2026-12-31')).toBe('2027-01-01')
    // En janvier : le 31/12 qui vient de passer
    expect(suggestedClosingDate('2026-10-13', '2027-01-05')).toBe('2026-12-31')
    // Exercice suivant (commence le 01/01/2027), plusieurs années plus tard : dernier 31/12 passé
    expect(suggestedClosingDate('2027-01-01', '2029-03-01')).toBe('2028-12-31')
  })
  it('contrôle de la date', () => {
    expect(closingDateError('2026-10-13', '2026-11-14', '2026-11-14')).toMatch(/au plus tard hier/)
    expect(closingDateError('2026-10-13', '2026-10-01', '2026-11-14')).toMatch(/suivre le début/)
    expect(closingDateError('2026-10-13', '', '2026-11-14')).toMatch(/Choisis/)
    expect(closingDateError('2026-10-13', '2026-10-31', '2026-11-14')).toBeNull()
  })
  it('seul le dernier exercice clôturé se rouvre', () => {
    const two = [fy('a', '2025-01-01', '2025-06-30'), fy('b', '2025-07-01', '2025-12-31')]
    expect(canReopen(two[1]!, two)).toBe(true)
    expect(canReopen(two[0]!, two)).toBe(false)
    expect(canReopen(years[1]!, years)).toBe(false)
  })
})

describe('bilan', () => {
  const data = {
    summaries: [
      { service_date: '2026-10-14', revenue_ttc_cents: 10000, sale_adjustments_cents: 0, order_count: 10 },
      { service_date: '2026-10-15', revenue_ttc_cents: 5000, sale_adjustments_cents: -500, order_count: 4 },
      { service_date: '2026-11-01', revenue_ttc_cents: 9999, sale_adjustments_cents: 0, order_count: 9 },
    ],
    purchases: [
      { purchase_date: '2026-10-14', total_ttc_cents: 2000, cancelled_at: null },
      { purchase_date: '2026-11-02', total_ttc_cents: 999, cancelled_at: null },
    ],
    charges: [
      {
        id: 'c',
        label: 'Loyer',
        category: 'Loyer',
        amount_cents: 1000,
        periodicity: 'monthly' as const,
        start_date: '2026-10-01',
        end_date: null,
        note: null,
        sort_order: 0,
      },
    ],
    payments: [
      { service_date: '2026-10-14', payment_method_name: 'Espèces', total_cents: 4000 },
      { service_date: '2026-10-14', payment_method_name: 'Carte', total_cents: 6000 },
      { service_date: '2026-10-15', payment_method_name: 'Carte', total_cents: 4500 },
      { service_date: '2026-11-01', payment_method_name: 'Carte', total_cents: 9999 },
    ],
  }

  it('additionne uniquement la période', () => {
    const r = fiscalReport(data, '2026-10-01', '2026-10-31')
    expect(r.finance).toMatchObject({ sales: 14500, purchases: 2000, charges: 1000, expenses: 3000, result: 11500 })
    expect(r.serviceDays).toBe(2)
    expect(r.orderCount).toBe(14)
    expect(r.paymentsByMethod).toEqual([
      { name: 'Carte', cents: 10500 },
      { name: 'Espèces', cents: 4000 },
    ])
    expect(r.chargesByCategory).toEqual([{ category: 'Loyer', cents: 1000 }])
  })

  it('CSV avec mention de franchise', () => {
    const csv = fiscalReportCsv(fiscalReport(data, '2026-10-01', '2026-10-31'), true)
    expect(csv.rows[0]).toEqual(['Exercice', '01/10/2026 au 31/10/2026'])
    expect(csv.rows).toContainEqual(['Résultat', '115,00'])
    expect(csv.rows.at(-1)).toEqual(['Mention', 'TVA non applicable, art. 293 B du CGI'])
  })
})
