import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'
import {
  FRANCHISE_MENTION,
  adjustmentsExport,
  dailySummaryExport,
  franchiseVariant,
  paymentsExport,
  payoutsExport,
  salesDetailExport,
  vatExport,
  type ExportLine,
  type ExportOrder,
} from './exports'

const line = (overrides: Partial<ExportLine>): ExportLine => ({
  id: 'l1',
  parent_line_id: null,
  line_type: 'sale',
  product_name: 'Crispy',
  variant_name: null,
  quantity: 1,
  is_menu: false,
  unit_price_cents: 650,
  menu_supplement_cents: 300,
  vat_rate_bp: 0,
  total_ttc_cents: 650,
  total_ht_cents: 650,
  total_vat_cents: 0,
  catalog_value_cents: 650,
  ...overrides,
})

const order = (overrides: Partial<ExportOrder>): ExportOrder => ({
  id: 'o1',
  service_date: '2026-10-13',
  created_at: '2026-10-13T17:37:00Z',
  entry_mode: 'order',
  service_mode: 'takeaway',
  channel: 'direct',
  status: 'served',
  note: null,
  lines: [line({})],
  ...overrides,
})

describe('salesDetailExport', () => {
  it('une ligne par article, numérotée par journée, suppléments rattachés', () => {
    const t = salesDetailExport([
      order({
        id: 'o2',
        created_at: '2026-10-13T18:00:00Z',
        lines: [
          line({ id: 's', parent_line_id: 'm', product_name: 'Cheddar', unit_price_cents: 50, total_ttc_cents: 50, total_ht_cents: 50, catalog_value_cents: 50 }),
          line({ id: 'm', is_menu: true, total_ttc_cents: 950, total_ht_cents: 950, catalog_value_cents: 950 }),
        ],
      }),
      order({}),
      order({ id: 'b', entry_mode: 'batch', created_at: '2026-10-13T20:00:00Z', lines: [line({ quantity: 3, total_ttc_cents: 1950, total_ht_cents: 1950 })] }),
      order({ id: 'old', service_date: '2026-10-12', created_at: '2026-10-12T12:00:00Z' }),
    ])
    expect(t.headers).toHaveLength(21)
    expect(t.rows.map((r) => [r[0], r[1], r[2], r[8], r[10], r[11], r[14], r[18]])).toEqual([
      ['12/10/2026', '1', '14:00', 'Crispy', '', 'non', '0,00', '6,50'],
      ['13/10/2026', '1', '19:37', 'Crispy', '', 'non', '0,00', '6,50'],
      ['13/10/2026', '2', '20:00', 'Crispy', '', 'oui', '3,00', '9,50'],
      ['13/10/2026', '2', '20:00', 'Cheddar', 'Crispy', 'non', '0,00', '0,50'],
      ['13/10/2026', 'Lot', '', 'Crispy', '', 'non', '0,00', '19,50'],
    ])
  })

  it('une commande annulée sort à 0 € de CA mais garde sa valeur catalogue', () => {
    const t = salesDetailExport([order({ status: 'cancelled' })])
    expect(t.rows[0]?.[6]).toBe('Annulée')
    expect(t.rows[0]?.[18]).toBe('0,00')
    expect(t.rows[0]?.[19]).toBe('6,50')
  })
})

describe('dailySummaryExport', () => {
  it('synthèse par journée avec encaissements par moyen et écarts', () => {
    const t = dailySummaryExport({
      days: [
        {
          service_date: '2026-10-13',
          status: 'validated',
          closing_comment: 'RAS',
          cash_float_start_cents: 10000,
          cash_float_end_cents: 10000,
          cash_counted_cents: 10600,
          card_terminal_cents: null,
          meal_voucher_cents: null,
          z_ticket_cents: null,
        },
      ],
      summaries: [
        {
          service_date: '2026-10-13',
          order_count: 1,
          revenue_ttc_cents: 650,
          sale_adjustments_cents: 0,
          free_value_cents: 0,
          discount_cents: 0,
          cancelled_value_cents: 0,
        },
      ],
      vat: [{ service_date: '2026-10-13', vat_rate_bp: 0, revenue_ttc_cents: 650, revenue_ht_cents: 650, vat_cents: 0 }],
      payments: [
        { service_date: '2026-10-13', payment_method_name: 'Espèces', payment_method_kind: 'cash', paid_cents: 650, adjustment_cents: 0, total_cents: 650 },
      ],
      methodNames: ['Espèces', 'CB'],
      settings: { cash_count_includes_float: true, discrepancy_threshold_cents: 500 },
    })
    const row = Object.fromEntries(t.headers.map((h, i) => [h, t.rows[0]?.[i]]))
    expect(row).toMatchObject({
      Date: '13/10/2026',
      Statut: 'Validée',
      'CA TTC': '6,50',
      'CA HT': '6,50',
      'Encaissé Espèces': '6,50',
      'Encaissé CB': '0,00',
      'Non réparti': '0,00',
      'Espèces comptées': '106,00',
      'Écart espèces': '-0,50',
      'Écart CB': '',
      Commentaire: 'RAS',
    })
  })
})

describe('vatExport', () => {
  it('détaille par jour et par taux, totalise, et porte la mention de franchise', () => {
    const t = vatExport(
      [
        { service_date: '2026-10-13', vat_rate_bp: 0, revenue_ttc_cents: 650, revenue_ht_cents: 650, vat_cents: 0 },
        { service_date: '2026-10-12', vat_rate_bp: 0, revenue_ttc_cents: 1000, revenue_ht_cents: 1000, vat_cents: 0 },
      ],
      true,
    )
    expect(t.rows).toEqual([
      ['12/10/2026', '0', '10,00', '0,00', '10,00'],
      ['13/10/2026', '0', '6,50', '0,00', '6,50'],
      ['Total période', '0', '16,50', '0,00', '16,50'],
      [FRANCHISE_MENTION],
    ])
    expect(vatExport([], false).rows).toEqual([])
  })
})

describe('franchiseVariant', () => {
  it('retire les colonnes de TVA des ventes et renomme le montant', () => {
    const t = franchiseVariant('ventes', salesDetailExport([order({})]))
    expect(t.headers).not.toContain('Total HT')
    expect(t.headers).not.toContain('TVA')
    expect(t.headers).not.toContain('Taux TVA (%)')
    expect(t.headers).toContain('Montant')
    expect(t.headers).toHaveLength(18)
    expect(t.rows[0]).toHaveLength(18)
    expect(t.rows[0]?.[t.headers.indexOf('Montant')]).toBe('6,50')
  })

  it('la synthèse en franchise porte la mention légale en dernière ligne', () => {
    const full = dailySummaryExport({
      days: [],
      summaries: [],
      vat: [],
      payments: [],
      methodNames: ['Espèces'],
      settings: { cash_count_includes_float: true, discrepancy_threshold_cents: 500 },
    })
    const t = franchiseVariant('synthese', full)
    expect(t.headers.slice(0, 4)).toEqual(['Date', 'Statut', 'Commandes', 'CA'])
    expect(t.rows).toEqual([[FRANCHISE_MENTION]])
  })

  it('ajustements sans HT ni TVA', () => {
    const t = franchiseVariant(
      'ajustements',
      adjustmentsExport([
        {
          service_date: '2026-10-13',
          created_at: '2026-10-14T08:00:00Z',
          kind: 'sale',
          amount_cents: -250,
          amount_ht_cents: -250,
          amount_vat_cents: 0,
          vat_rate_bp: 0,
          payment_method_name: null,
          reason: 'Oubli',
          author_name: null,
        },
      ]),
    )
    expect(t.headers).toEqual(['Journée', 'Saisi le', 'Type', 'Moyen de paiement', 'Montant', 'Motif', 'Auteur'])
    expect(t.rows[0]).toEqual(['13/10/2026', '14/10/2026 10:00', 'Correction de CA', '', '-2,50', 'Oubli', ''])
  })
})

describe('autres exports', () => {
  it('paiements, ajustements et versements', () => {
    expect(
      paymentsExport([
        { service_date: '2026-10-13', payment_method_name: 'CB', payment_method_kind: 'card', paid_cents: 1000, adjustment_cents: -200, total_cents: 800 },
      ]).rows,
    ).toEqual([['13/10/2026', 'CB', 'Carte', '10,00', '-2,00', '8,00']])

    expect(
      adjustmentsExport([
        {
          service_date: '2026-10-13',
          created_at: '2026-10-14T08:00:00Z',
          kind: 'sale',
          amount_cents: -250,
          amount_ht_cents: -250,
          amount_vat_cents: 0,
          vat_rate_bp: 0,
          payment_method_name: null,
          reason: 'Erreur; saisie',
          author_name: 'lovelyfood',
        },
      ]).rows,
    ).toEqual([['13/10/2026', '14/10/2026 10:00', 'Correction de CA', '', '-2,50', '0', '0,00', '-2,50', 'Erreur; saisie', 'lovelyfood']])

    expect(
      payoutsExport([
        {
          platform_name: 'Uber Eats',
          period_start: '2026-10-01',
          period_end: '2026-10-07',
          expected_cents: 7000,
          received_cents: 6950,
          received_on: '2026-10-14',
          status: 'discrepancy',
          note: null,
        },
      ]).rows,
    ).toEqual([['Uber Eats', '01/10/2026', '07/10/2026', '70,00', '69,50', '14/10/2026', '-0,50', 'Écart', '']])
  })

  it('le motif contenant un point-virgule est correctement échappé dans le fichier', () => {
    const csv = toCsv(
      adjustmentsExport([
        {
          service_date: '2026-10-13',
          created_at: '2026-10-14T08:00:00Z',
          kind: 'payment',
          amount_cents: 500,
          amount_ht_cents: null,
          amount_vat_cents: null,
          vat_rate_bp: 0,
          payment_method_name: 'CB',
          reason: 'Erreur; moyen',
          author_name: null,
        },
      ]),
    )
    expect(csv).toContain(';"Erreur; moyen";')
  })
})
