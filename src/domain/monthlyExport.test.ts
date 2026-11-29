import { describe, expect, it } from 'vitest'
import { buildMonthlyExport, monthLabel, monthRange, parisToday, previousMonth } from '../../supabase/functions/_shared/monthlyExport'

describe('sauvegarde mensuelle : période', () => {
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
})

describe('sauvegarde mensuelle : contenu', () => {
  const data = {
    days: [
      { id: 'd1', service_date: '2026-10-14', status: 'validated' },
      { id: 'd2', service_date: '2026-10-15', status: 'draft' },
    ],
    orders: [
      { id: 'o2', sales_day_id: 'd1', entry_mode: 'order' as const, service_mode: 'delivery', status: 'served', order_number: '100002', created_at: '2026-10-14T19:00:00Z', note: null },
      { id: 'o1', sales_day_id: 'd1', entry_mode: 'order' as const, service_mode: 'takeaway', status: 'served', order_number: '100001', created_at: '2026-10-14T18:00:00Z', note: 'sans oignon' },
      { id: 'b1', sales_day_id: 'd2', entry_mode: 'batch' as const, service_mode: 'takeaway', status: 'served', order_number: null, created_at: '2026-10-15T20:00:00Z', note: null },
      { id: 'x', sales_day_id: 'd2', entry_mode: 'order' as const, service_mode: 'takeaway', status: 'cancelled', order_number: '100003', created_at: '2026-10-15T18:00:00Z', note: null },
    ],
    lines: [
      { order_id: 'o1', parent_line_id: null, line_type: 'sale', product_name: 'Crispy', variant_name: null, is_menu: true, quantity: 2, total_ttc_cents: 1980, created_at: '1' },
      { order_id: 'o1', parent_line_id: 'p', line_type: 'sale', product_name: 'Fromage', variant_name: null, is_menu: false, quantity: 1, total_ttc_cents: 100, created_at: '2' },
      { order_id: 'o1', parent_line_id: null, line_type: 'discount', product_name: 'Remise Fidélité', variant_name: null, is_menu: false, quantity: 1, total_ttc_cents: -104, created_at: '3' },
      { order_id: 'o2', parent_line_id: null, line_type: 'sale', product_name: 'Tira', variant_name: 'Speculoos', is_menu: false, quantity: 1, total_ttc_cents: 350, created_at: '1' },
      { order_id: 'b1', parent_line_id: null, line_type: 'sale', product_name: 'Tenders', variant_name: null, is_menu: false, quantity: 3, total_ttc_cents: 1500, created_at: '1' },
      { order_id: 'x', parent_line_id: null, line_type: 'sale', product_name: 'Crispy', variant_name: null, is_menu: false, quantity: 1, total_ttc_cents: 650, created_at: '1' },
    ],
    payments: [
      { sales_day_id: 'd1', order_id: 'o1', method: 'Espèces', amount_cents: 1976 },
      { sales_day_id: 'd1', order_id: 'o2', method: 'Carte', amount_cents: 350 },
      { sales_day_id: 'd2', order_id: null, method: 'Carte', amount_cents: 1500 },
    ],
  }
  const ex = buildMonthlyExport('2026-10', data)
  const sheet = (name: string) => ex.sheets.find((s) => s.name === name)!.rows

  it('totaux : commandes servies, lots compris, annulées exclues', () => {
    expect(ex.orderCount).toBe(2)
    expect(ex.totalCents).toBe(1976 + 350 + 1500)
  })
  it('feuille Commandes : triée par date et heure, détail et paiements par moyen', () => {
    const rows = sheet('Commandes')
    expect(rows[0]).toEqual(['Date', 'N°', 'Heure', 'Saisie', 'Mode', 'Statut', 'Détail', 'Total (€)', 'Carte (€)', 'Espèces (€)', 'Note'])
    expect(rows[1]!.slice(0, 2)).toEqual(['14/10/2026', '#100001'])
    expect(rows[1]![6]).toBe('2× Crispy (menu)')
    expect(rows[1]![7]).toBe(19.76)
    expect(rows[1]![9]).toBe(19.76)
    expect(rows[1]![10]).toBe('sans oignon')
    expect(rows[2]![6]).toBe('Tira – Speculoos')
    expect(rows.find((r) => r[1] === '#100003')![5]).toBe('Annulée')
  })
  it('feuille Produits : suppléments et remises visibles', () => {
    const rows = sheet('Produits')
    expect(rows).toContainEqual(['14/10/2026', '#100001', 'Fromage', '', 'non', 'Vente', 'oui', 1, 1])
    expect(rows).toContainEqual(['14/10/2026', '#100001', 'Remise Fidélité', '', 'non', 'Remise', 'non', 1, -1.04])
  })
  it('feuille Journées : encaissements des lots compris et ligne TOTAL', () => {
    const rows = sheet('Journées')
    expect(rows[2]).toEqual(['15/10/2026', 0, 15, 15, 0])
    expect(rows.at(-1)).toEqual(['TOTAL', 2, 38.26, 18.5, 19.76])
  })
})
