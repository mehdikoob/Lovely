import { describe, expect, it } from 'vitest'
import {
  chargeAmountInPeriod,
  chargesByCategory,
  chargesTotal,
  financialSummary,
  occurrenceDates,
  periodFinance,
  resolveChargesPeriod,
  shiftChargesRef,
  type Charge,
} from './charges'

const charge = (over: Partial<Charge>): Charge => ({
  id: crypto.randomUUID(),
  label: 'Loyer',
  category: 'Local',
  amount_cents: 150_000,
  periodicity: 'monthly',
  start_date: '2026-10-01',
  end_date: null,
  note: null,
  sort_order: 0,
  ...over,
})

describe('échéances', () => {
  it('ponctuelle : une seule fois, à sa date', () => {
    const c = charge({ periodicity: 'once', start_date: '2026-10-05' })
    expect(occurrenceDates(c, '2026-10-01', '2026-10-31')).toEqual(['2026-10-05'])
    expect(occurrenceDates(c, '2026-10-06', '2026-10-31')).toEqual([])
  })

  it('mensuelle : chaque mois, au même jour, à partir de la date de départ', () => {
    const c = charge({ start_date: '2026-10-01' })
    expect(occurrenceDates(c, '2026-01-01', '2026-12-31')).toEqual(['2026-10-01', '2026-11-01', '2026-12-01'])
    expect(occurrenceDates(c, '2026-10-02', '2026-10-31')).toEqual([])
  })

  it('mensuelle le 31 : ramenée au dernier jour des mois courts', () => {
    const c = charge({ start_date: '2026-01-31' })
    expect(occurrenceDates(c, '2026-02-01', '2026-04-30')).toEqual(['2026-02-28', '2026-03-31', '2026-04-30'])
  })

  it('date de fin : plus d’échéance après', () => {
    const c = charge({ start_date: '2026-10-01', end_date: '2026-11-15' })
    expect(occurrenceDates(c, '2026-10-01', '2027-03-31')).toEqual(['2026-10-01', '2026-11-01'])
  })

  it('annuelle : une fois par an, même jour', () => {
    const c = charge({ periodicity: 'yearly', start_date: '2025-03-15' })
    expect(occurrenceDates(c, '2025-01-01', '2027-12-31')).toEqual(['2025-03-15', '2026-03-15', '2027-03-15'])
  })
})

describe('totaux', () => {
  const list = [
    charge({}), // loyer 1 500 € / mois
    charge({ label: 'Banque', category: 'Frais bancaires', periodicity: 'once', start_date: '2026-10-05', amount_cents: 4500 }),
    charge({ label: 'Frais bancaires 2', category: 'Frais bancaires', amount_cents: null }), // à renseigner
    charge({ label: 'Assurance', category: 'Assurances', periodicity: 'yearly', start_date: '2026-11-20', amount_cents: 60_000 }),
  ]

  it('loyer : 1 500 € pour chaque mois concerné', () => {
    expect(chargeAmountInPeriod(list[0]!, '2026-10-01', '2026-10-31')).toBe(150_000)
    expect(chargeAmountInPeriod(list[0]!, '2026-10-01', '2026-12-31')).toBe(450_000)
  })

  it('le total change avec la période ; les montants vides ne comptent pas', () => {
    expect(chargesTotal(list, '2026-10-01', '2026-10-31')).toBe(150_000 + 4500)
    expect(chargesTotal(list, '2026-11-01', '2026-11-30')).toBe(150_000 + 60_000)
    expect(chargesTotal(list, '2026-10-06', '2026-10-31')).toBe(0)
  })

  it('par catégorie', () => {
    expect(chargesByCategory(list, '2026-10-01', '2026-11-30')).toEqual([
      { category: 'Local', cents: 300_000 },
      { category: 'Assurances', cents: 60_000 },
      { category: 'Frais bancaires', cents: 4500 },
    ])
  })
})

describe('résultat financier', () => {
  it('Résultat = Ventes − (Achats + Charges), et taux de résultat', () => {
    expect(financialSummary({ sales: 2_500_000, purchases: 800_000, charges: 500_000 })).toEqual({
      sales: 2_500_000,
      purchases: 800_000,
      charges: 500_000,
      expenses: 1_300_000,
      result: 1_200_000,
      resultRate: 48,
    })
  })

  it('résultat négatif et taux absent sans ventes', () => {
    expect(financialSummary({ sales: 0, purchases: 1000, charges: 500 })).toMatchObject({ result: -1500, resultRate: null })
  })
})

describe('périodes', () => {
  const today = '2026-10-14'
  it('jour, semaine, mois et année arrêtés à aujourd’hui', () => {
    expect(resolveChargesPeriod('day', today, today)).toEqual({ from: today, to: today })
    expect(resolveChargesPeriod('week', today, today)).toEqual({ from: '2026-10-12', to: today })
    expect(resolveChargesPeriod('month', today, today)).toEqual({ from: '2026-10-01', to: today })
    expect(resolveChargesPeriod('year', today, today)).toEqual({ from: '2026-01-01', to: today })
    expect(resolveChargesPeriod('year', '2025-06-01', today)).toEqual({ from: '2025-01-01', to: '2025-12-31' })
  })

  it('navigation', () => {
    expect(shiftChargesRef('month', '2026-10-14', -1)).toBe('2026-09-01')
    expect(shiftChargesRef('year', '2026-10-14', -1)).toBe('2025-01-01')
    expect(shiftChargesRef('week', '2026-10-14', 1)).toBe('2026-10-21')
  })
})

describe('résultat de période', () => {
  it('assemble ventes (avec ajustements), achats non annulés et charges de la période', () => {
    const r = periodFinance(
      {
        summaries: [
          { service_date: '2026-10-01', revenue_ttc_cents: 1_000_000, sale_adjustments_cents: -500 },
          { service_date: '2026-10-14', revenue_ttc_cents: 1_500_500, sale_adjustments_cents: null },
          { service_date: '2026-09-30', revenue_ttc_cents: 999_999, sale_adjustments_cents: 0 },
        ],
        purchases: [
          { purchase_date: '2026-10-03', total_ttc_cents: 800_000, cancelled_at: null },
          { purchase_date: '2026-10-04', total_ttc_cents: 50_000, cancelled_at: '2026-10-04T10:00:00Z' },
        ],
        charges: [charge({ amount_cents: 500_000 })],
      },
      '2026-10-01',
      '2026-10-31',
    )
    expect(r).toMatchObject({ sales: 2_500_000, purchases: 800_000, charges: 500_000, expenses: 1_300_000, result: 1_200_000, resultRate: 48 })
  })
})
