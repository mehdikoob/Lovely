import { describe, expect, it } from 'vitest'
import {
  backupRange,
  buildBackupExport,
  monthLabel,
  monthRange,
  monthsEnding,
  parisToday,
  previousMonth,
} from '../../supabase/functions/_shared/monthlyExport'

describe('sauvegarde : période', () => {
  it('mois précédent', () => {
    expect(previousMonth('2026-12-05')).toBe('2026-11')
    expect(previousMonth('2027-01-05')).toBe('2026-12')
  })
  it('bornes et libellé', () => {
    expect(monthRange('2026-02')).toEqual({ first: '2026-02-01', last: '2026-02-28' })
    expect(monthRange('2028-02').last).toBe('2028-02-29')
    expect(monthLabel('2026-10')).toBe('octobre 2026')
  })
  it('date de Paris', () => {
    expect(parisToday(new Date('2026-12-04T23:30:00Z'))).toBe('2026-12-05')
  })
  it('12 derniers mois, à cheval sur deux années', () => {
    expect(monthsEnding('2027-02', 3)).toEqual(['2026-12', '2027-01', '2027-02'])
    const r = backupRange('2026-11')
    expect(r.months).toHaveLength(12)
    expect(r.first).toBe('2025-12-01')
    expect(r.last).toBe('2026-11-30')
  })
})

describe('sauvegarde : contenu', () => {
  const data = {
    days: [
      { id: 'd1', service_date: '2026-10-14', status: 'validated' },
      { id: 'd2', service_date: '2026-10-31', status: 'draft' },
      { id: 'd3', service_date: '2026-11-02', status: 'draft' },
    ],
    orders: [
      { id: 'o2', sales_day_id: 'd1', entry_mode: 'order' as const, service_mode: 'delivery', status: 'served', order_number: '100002', created_at: '2026-10-14T19:00:00Z', note: null },
      { id: 'o1', sales_day_id: 'd1', entry_mode: 'order' as const, service_mode: 'takeaway', status: 'served', order_number: '100001', created_at: '2026-10-14T18:00:00Z', note: 'sans oignon' },
      // Commande du 31 octobre saisie en retard, le 8 novembre
      { id: 'late', sales_day_id: 'd2', entry_mode: 'order' as const, service_mode: 'takeaway', status: 'served', order_number: '100003', created_at: '2026-11-08T10:00:00Z', note: null },
      { id: 'x', sales_day_id: 'd2', entry_mode: 'order' as const, service_mode: 'takeaway', status: 'cancelled', order_number: '100004', created_at: '2026-10-31T18:00:00Z', note: null },
      { id: 'b1', sales_day_id: 'd3', entry_mode: 'batch' as const, service_mode: 'takeaway', status: 'served', order_number: null, created_at: '2026-11-02T20:00:00Z', note: null },
    ],
    lines: [
      { order_id: 'o1', parent_line_id: null, line_type: 'sale', product_name: 'Crispy', variant_name: null, is_menu: true, quantity: 2, total_ttc_cents: 1980, created_at: '1' },
      { order_id: 'o1', parent_line_id: 'p', line_type: 'sale', product_name: 'Fromage', variant_name: null, is_menu: false, quantity: 1, total_ttc_cents: 100, created_at: '2' },
      { order_id: 'o1', parent_line_id: null, line_type: 'discount', product_name: 'Remise fidélité 5 %', variant_name: null, is_menu: false, quantity: 1, total_ttc_cents: -104, created_at: '3' },
      { order_id: 'o2', parent_line_id: null, line_type: 'sale', product_name: 'Tira', variant_name: 'Speculoos', is_menu: false, quantity: 1, total_ttc_cents: 350, created_at: '1' },
      { order_id: 'late', parent_line_id: null, line_type: 'sale', product_name: 'Spicy', variant_name: null, is_menu: false, quantity: 1, total_ttc_cents: 650, created_at: '1' },
      { order_id: 'x', parent_line_id: null, line_type: 'sale', product_name: 'Crispy', variant_name: null, is_menu: false, quantity: 1, total_ttc_cents: 650, created_at: '1' },
      { order_id: 'b1', parent_line_id: null, line_type: 'sale', product_name: 'Tenders', variant_name: null, is_menu: false, quantity: 3, total_ttc_cents: 1500, created_at: '1' },
    ],
    payments: [
      { sales_day_id: 'd1', order_id: 'o1', method: 'Espèces', amount_cents: 1976 },
      { sales_day_id: 'd1', order_id: 'o2', method: 'Carte', amount_cents: 350 },
      { sales_day_id: 'd2', order_id: 'late', method: 'Carte', amount_cents: 650 },
      { sales_day_id: 'd3', order_id: null, method: 'Carte', amount_cents: 1500 },
    ],
  }
  const ex = buildBackupExport('2026-11', data)
  const sheet = (name: string) => ex.sheets.find((s) => s.name === name)!.rows

  it('onglets : Récap, un par mois saisi, Produits, Journées', () => {
    expect(ex.sheets.map((s) => s.name)).toEqual(['Récap', 'Octobre 2026', 'Novembre 2026', 'Produits', 'Journées'])
  })
  it('Récap : une ligne par mois, saisies en retard comprises, annulées exclues', () => {
    const rows = sheet('Récap')
    expect(rows[0]).toEqual(['Mois', 'Commandes', 'Ventes (€)', 'Carte (€)', 'Espèces (€)'])
    expect(rows[1]).toEqual(['Octobre 2026', 3, 29.76, 10, 19.76])
    expect(rows[2]).toEqual(['Novembre 2026', 0, 15, 15, 0])
    expect(rows.at(-1)).toEqual(['TOTAL', 3, 44.76, 25, 19.76])
    expect(ex.perMonth).toEqual([
      { month: '2026-10', orderCount: 3, totalCents: 2976 },
      { month: '2026-11', orderCount: 0, totalCents: 1500 },
    ])
  })
  it('onglet du mois : date de saisie visible (repère les saisies en retard)', () => {
    const rows = sheet('Octobre 2026')
    expect(rows[0]!.slice(0, 3)).toEqual(['Date', 'N°', 'Saisie le'])
    expect(rows[1]!.slice(0, 3)).toEqual(['14/10/2026', '#100001', '14/10/2026 20:00'])
    expect(rows[1]![6]).toBe('2× Crispy (menu)')
    const late = rows.find((r) => r[1] === '#100003')!
    expect(late.slice(0, 3)).toEqual(['31/10/2026', '#100003', '08/11/2026 11:00'])
    expect(rows.find((r) => r[1] === '#100004')![5]).toBe('Annulée')
  })
  it('Produits et Journées sur toute la période', () => {
    expect(sheet('Produits')).toContainEqual(['14/10/2026', '#100001', 'Remise fidélité 5 %', '', 'non', 'Remise', 'non', 1, -1.04])
    expect(sheet('Journées')).toContainEqual(['02/11/2026', 0, 15, 15, 0])
  })
})
