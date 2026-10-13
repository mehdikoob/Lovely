import { describe, expect, it } from 'vitest'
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
  type SummaryRow,
} from './dashboard'

const TODAY = '2026-10-13' // mardi

describe('resolvePeriod', () => {
  it('jour : veille en comparaison', () => {
    expect(resolvePeriod('day', '2026-10-13', TODAY)).toMatchObject({
      from: '2026-10-13',
      to: '2026-10-13',
      prevFrom: '2026-10-12',
      prevTo: '2026-10-12',
    })
  })

  it('semaine en cours : du lundi à aujourd\'hui, comparée à la même portion de la semaine précédente', () => {
    expect(resolvePeriod('week', '2026-10-13', TODAY)).toMatchObject({
      from: '2026-10-12',
      to: '2026-10-13',
      prevFrom: '2026-10-05',
      prevTo: '2026-10-06',
    })
    // Semaine passée complète (dimanche comme date de référence)
    expect(resolvePeriod('week', '2026-10-11', TODAY)).toMatchObject({
      from: '2026-10-05',
      to: '2026-10-11',
      prevFrom: '2026-09-28',
      prevTo: '2026-10-04',
    })
  })

  it('mois en cours « à date », et mois complet borné à la fin du mois précédent', () => {
    expect(resolvePeriod('month', '2026-10-13', TODAY)).toMatchObject({
      from: '2026-10-01',
      to: '2026-10-13',
      prevFrom: '2026-09-01',
      prevTo: '2026-09-13',
    })
    expect(resolvePeriod('month', '2026-03-31', TODAY)).toMatchObject({
      from: '2026-03-01',
      to: '2026-03-31',
      prevFrom: '2026-02-01',
      prevTo: '2026-02-28',
    })
  })

  it('période libre : remise dans l\'ordre, bornée à aujourd\'hui, comparée à la période qui précède', () => {
    expect(resolvePeriod('custom', TODAY, TODAY, { from: '2026-10-10', to: '2026-10-01' })).toMatchObject({
      from: '2026-10-01',
      to: '2026-10-10',
      prevFrom: '2026-09-21',
      prevTo: '2026-09-30',
    })
    expect(resolvePeriod('custom', TODAY, TODAY, { from: '2026-10-10', to: '2026-12-01' }).to).toBe(TODAY)
  })
})

const summary = (date: string, revenue: number, orders: number, extra: Partial<SummaryRow> = {}): SummaryRow => ({
  service_date: date,
  revenue_ttc_cents: revenue,
  sale_adjustments_cents: 0,
  order_count: orders,
  free_value_cents: 0,
  discount_cents: 0,
  cancelled_value_cents: 0,
  ...extra,
})

describe('computeTotals', () => {
  const data = {
    summaries: [
      summary('2026-10-12', 10000, 4, { sale_adjustments_cents: -500, free_value_cents: 200 }),
      summary('2026-10-13', 6000, 2, { discount_cents: 100 }),
      summary('2026-09-30', 99999, 9),
    ],
    vat: [
      { service_date: '2026-10-12', revenue_ht_cents: 9500, vat_cents: 0 },
      { service_date: '2026-10-13', revenue_ht_cents: 6000, vat_cents: 0 },
    ],
    orderSales: [
      { service_date: '2026-10-12', channel: 'direct' as const, entry_mode: 'order' as const, order_count: 4, revenue_ttc_cents: 8000 },
      { service_date: '2026-10-12', channel: 'direct' as const, entry_mode: 'batch' as const, order_count: 1, revenue_ttc_cents: 2000 },
      { service_date: '2026-10-13', channel: 'direct' as const, entry_mode: 'order' as const, order_count: 2, revenue_ttc_cents: 6000 },
    ],
  }

  it('additionne la période (ajustements inclus) et calcule le panier moyen hors lots', () => {
    expect(computeTotals(data, '2026-10-12', '2026-10-13')).toEqual({
      revenue_ttc_cents: 15500,
      revenue_ht_cents: 15500,
      vat_cents: 0,
      order_count: 6,
      average_basket_cents: 2333, // 14 000 / 6
      free_value_cents: 200,
      discount_cents: 100,
      cancelled_value_cents: 0,
    })
  })

  it('panier moyen null sans commande', () => {
    expect(computeTotals(data, '2026-08-01', '2026-08-31').average_basket_cents).toBeNull()
  })
})

describe('variation', () => {
  it('calcule le % d\'évolution, null si pas de base de comparaison', () => {
    expect(variation(15000, 10000)).toBe(50)
    expect(variation(9000, 12000)).toBe(-25)
    expect(variation(1000, 3000)).toBe(-66.7)
    expect(variation(1000, 0)).toBeNull()
    expect(variation(1000, null)).toBeNull()
  })
})

describe('séries et répartitions', () => {
  it('complète les jours sans vente', () => {
    expect(dailyRevenue([summary('2026-10-12', 1000, 1)], '2026-10-11', '2026-10-13')).toEqual([
      { date: '2026-10-11', cents: 0 },
      { date: '2026-10-12', cents: 1000 },
      { date: '2026-10-13', cents: 0 },
    ])
  })

  it('répartit par moyen de paiement et par canal, triés, avec la part', () => {
    const payments = [
      { service_date: '2026-10-12', payment_method_name: 'CB', payment_method_kind: 'card' as const, total_cents: 3000 },
      { service_date: '2026-10-13', payment_method_name: 'Espèces', payment_method_kind: 'cash' as const, total_cents: 1000 },
      { service_date: '2026-10-13', payment_method_name: 'CB', payment_method_kind: 'card' as const, total_cents: 1000 },
      { service_date: '2026-10-13', payment_method_name: 'Autre', payment_method_kind: 'other' as const, total_cents: 0 },
    ]
    expect(paymentBreakdown(payments, '2026-10-12', '2026-10-13')).toEqual([
      { label: 'CB', cents: 4000, share: 0.8 },
      { label: 'Espèces', cents: 1000, share: 0.2 },
    ])
    expect(
      channelBreakdown(
        [{ service_date: '2026-10-13', channel: 'uber_eats', entry_mode: 'order', order_count: 1, revenue_ttc_cents: 500 }],
        '2026-10-13',
        '2026-10-13',
      ),
    ).toEqual([{ label: 'Uber Eats', cents: 500, share: 1 }])
  })
})

describe('classements', () => {
  const rows = [
    { service_date: '2026-10-12', product_id: 'p1', product_name: 'Crispy', category_name: 'Burgers', line_type: 'sale' as const, quantity: 3, revenue_ttc_cents: 1950 },
    { service_date: '2026-10-13', product_id: 'p1', product_name: 'Crispy', category_name: 'Burgers', line_type: 'sale' as const, quantity: 2, revenue_ttc_cents: 1900 },
    { service_date: '2026-10-13', product_id: 'p2', product_name: 'Solo Crispy', category_name: 'Bucket Solo', line_type: 'sale' as const, quantity: 4, revenue_ttc_cents: 4000 },
    { service_date: '2026-10-13', product_id: 'p1', product_name: 'Crispy', category_name: 'Burgers', line_type: 'free' as const, quantity: 9, revenue_ttc_cents: 0 },
    { service_date: '2026-10-13', product_id: null, product_name: 'Bouchées +1 €', category_name: null, line_type: 'promo' as const, quantity: 2, revenue_ttc_cents: 200 },
  ]

  it('classe les produits vendus (offerts exclus) par CA', () => {
    expect(topProducts(rows, '2026-10-12', '2026-10-13')).toEqual([
      { label: 'Solo Crispy', quantity: 4, cents: 4000 },
      { label: 'Crispy', quantity: 5, cents: 3850 },
      { label: 'Bouchées +1 €', quantity: 2, cents: 200 },
    ])
    expect(topProducts(rows, '2026-10-12', '2026-10-13', 1)).toHaveLength(1)
  })

  it('classe les catégories, les offres à part', () => {
    expect(topCategories(rows, '2026-10-12', '2026-10-13').map((c) => [c.label, c.cents])).toEqual([
      ['Bucket Solo', 4000],
      ['Burgers', 3850],
      ['Offres promo', 200],
    ])
  })
})

describe('computeAlerts', () => {
  const counts = {
    cash_float_start_cents: 0,
    cash_float_end_cents: null,
    cash_counted_cents: null,
    card_terminal_cents: null,
    meal_voucher_cents: null,
    z_ticket_cents: null,
  }
  const days: DayRow[] = [
    { ...counts, service_date: '2026-10-10', status: 'validated', cash_counted_cents: 3000 }, // attendu 5 000 → -20 €
    { ...counts, service_date: '2026-10-11', status: 'draft' },
    { ...counts, service_date: '2026-10-13', status: 'draft' }, // aujourd'hui : pas d'alerte de validation
  ]

  it('signale journées non validées, non saisies (après la première saisie) et écarts au-delà du seuil', () => {
    const alerts = computeAlerts(
      {
        days,
        summaries: [summary('2026-10-10', 5000, 2)],
        payments: [{ service_date: '2026-10-10', payment_method_name: 'Espèces', payment_method_kind: 'cash', total_cents: 5000 }],
        settings: { cash_count_includes_float: true, discrepancy_threshold_cents: 500 },
        firstServiceDate: '2026-10-08',
      },
      '2026-10-07',
      '2026-10-13',
      TODAY,
    )
    expect(alerts).toEqual({
      unvalidated: ['2026-10-11'],
      missing: ['2026-10-12', '2026-10-09'],
      discrepancies: [{ date: '2026-10-10', worst_cents: -2000 }],
    })
  })

  it('aucune alerte de journée pour une période limitée à aujourd\'hui', () => {
    const alerts = computeAlerts(
      {
        days: [],
        summaries: [],
        payments: [],
        settings: { cash_count_includes_float: true, discrepancy_threshold_cents: 500 },
        firstServiceDate: null,
      },
      TODAY,
      TODAY,
      TODAY,
    )
    expect(alerts).toEqual({ unvalidated: [], missing: [], discrepancies: [] })
  })
})
