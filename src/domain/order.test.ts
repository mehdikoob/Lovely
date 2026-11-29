import { describe, expect, it } from 'vitest'
import {
  computeLineTotals,
  discountFromPercent,
  formatOrderNumber,
  orderLinesForSave,
  computeLines,
  resolvePayments,
  summarizeOrder,
  type DraftLine, parsePercentInput, percentDiscountBp, percentDiscountName } from './order'

let n = 0
const id = () => `id-${++n}`

function line(overrides: Partial<DraftLine> = {}): DraftLine {
  return {
    id: id(),
    parent_line_id: null,
    line_type: 'sale',
    product_id: 'p-crispy',
    variant_id: null,
    variant_name: null,
    offer_id: null,
    product_name: 'Crispy',
    quantity: 1,
    is_menu: false,
    unit_price_cents: 650,
    menu_supplement_cents: 300,
    vat_rate_bp: 0,
    ...overrides,
  }
}

describe('computeLineTotals', () => {
  it('vente simple et en menu', () => {
    expect(computeLineTotals(line({ quantity: 2 }))).toEqual({
      total_ttc_cents: 1300,
      total_ht_cents: 1300,
      total_vat_cents: 0,
      catalog_value_cents: 1300,
    })
    expect(computeLineTotals(line({ is_menu: true })).total_ttc_cents).toBe(950)
  })

  it('offert et annulation : CA nul, valeur catalogue conservée', () => {
    expect(computeLineTotals(line({ line_type: 'free', is_menu: true }))).toMatchObject({
      total_ttc_cents: 0,
      catalog_value_cents: 950,
    })
    expect(computeLineTotals(line({ line_type: 'cancellation' }))).toMatchObject({
      total_ttc_cents: 0,
      catalog_value_cents: 650,
    })
  })

  it('remise : montant négatif, sans valeur catalogue', () => {
    expect(
      computeLineTotals(line({ line_type: 'discount', product_name: 'Remise', unit_price_cents: 150, product_id: null })),
    ).toEqual({ total_ttc_cents: -150, total_ht_cents: -150, total_vat_cents: 0, catalog_value_cents: 0 })
  })

  it('ventile la TVA quand un taux est défini (régime assujetti)', () => {
    const t = computeLineTotals(line({ unit_price_cents: 1000, menu_supplement_cents: 0, vat_rate_bp: 1000 }))
    expect(t).toMatchObject({ total_ttc_cents: 1000, total_ht_cents: 909, total_vat_cents: 91 })
  })

  it('refuse une quantité invalide', () => {
    expect(() => computeLineTotals(line({ quantity: 0 }))).toThrow()
    expect(() => computeLineTotals(line({ quantity: 1.5 }))).toThrow()
  })
})

describe('summarizeOrder', () => {
  const crispyMenu = line({ is_menu: true })
  const cheddar = line({ parent_line_id: crispyMenu.id, product_name: 'Cheddar', unit_price_cents: 50, menu_supplement_cents: 0 })
  const offert = line({ line_type: 'free', product_name: 'Canette', unit_price_cents: 200, menu_supplement_cents: 0 })
  const remise = line({ line_type: 'discount', product_name: 'Remise', product_id: null, unit_price_cents: 100 })

  it('additionne ventes, remises et offerts', () => {
    expect(summarizeOrder([crispyMenu, cheddar, offert, remise])).toEqual({
      total_cents: 950 + 50 - 100,
      sales_cents: 1000,
      discount_cents: 100,
      free_value_cents: 200,
      cancelled_value_cents: 0,
      item_count: 2,
    })
  })

  it('une commande annulée ne compte pas dans le CA', () => {
    const s = summarizeOrder([crispyMenu, cheddar], 'cancelled')
    expect(s.total_cents).toBe(0)
    expect(s.cancelled_value_cents).toBe(1000)
  })
})

describe('discountFromPercent', () => {
  it('calcule et arrondit au centime, sans dépasser la base', () => {
    expect(discountFromPercent(1000, 1000)).toBe(100)
    expect(discountFromPercent(999, 1000)).toBe(100)
    expect(discountFromPercent(650, 15000)).toBe(650)
    expect(discountFromPercent(650, 0)).toBe(0)
  })
})

describe('resolvePayments', () => {
  const single = (pm: string | null) => ({ kind: 'single' as const, payment_method_id: pm })

  it('aucun paiement pour une commande annulée ou à 0 €', () => {
    expect(resolvePayments(950, 'cancelled', single('pm-cash'), id)).toEqual({ ok: true, payments: [] })
    expect(resolvePayments(0, 'served', single(null), id)).toEqual({ ok: true, payments: [] })
  })

  it('paiement simple : tout le total sur le moyen choisi', () => {
    const r = resolvePayments(950, 'served', single('pm-cb'), id)
    expect(r.ok && r.payments).toMatchObject([{ payment_method_id: 'pm-cb', amount_cents: 950 }])
    expect(resolvePayments(950, 'served', single(null), id).ok).toBe(false)
  })

  it('paiement réparti : la somme doit égaler le total', () => {
    const split = (a: number, b: number) => ({
      kind: 'split' as const,
      payments: [
        { id: 'a', payment_method_id: 'pm-cash', amount_cents: a },
        { id: 'b', payment_method_id: 'pm-ticket', amount_cents: b },
      ],
    })
    expect(resolvePayments(950, 'served', split(450, 500), id).ok).toBe(true)
    const missing = resolvePayments(950, 'served', split(400, 500), id)
    expect(missing).toEqual({ ok: false, error: 'Il manque 0,50 € dans la répartition.' })
    const extra = resolvePayments(950, 'served', split(500, 500), id)
    expect(extra.ok).toBe(false)
    const zeros = resolvePayments(950, 'served', split(950, 0), id)
    expect(zeros.ok && zeros.payments).toHaveLength(1)
  })
})

describe('orderLinesForSave', () => {
  it('place les lignes principales avant les suppléments', () => {
    const main = line()
    const supp = line({ parent_line_id: main.id })
    const ordered = orderLinesForSave(computeLines([supp, main]))
    expect(ordered.map((l) => l.id)).toEqual([main.id, supp.id])
  })
})

describe('formatOrderNumber', () => {
  it('affiche le numéro attribué par la base, ou un repère en attente', () => {
    expect(formatOrderNumber('100042')).toBe('#100042')
    expect(formatOrderNumber('010001')).toBe('#010001')
    expect(formatOrderNumber(null)).toBe('#…')
  })
})

describe('remises en pourcentage (5 %, 10 %, libre)', () => {
  it('nom de ligne et taux relu depuis le nom', () => {
    expect(percentDiscountName(500)).toBe('Remise fidélité 5 %')
    expect(percentDiscountName(1000)).toBe('Remise 10 %')
    expect(percentDiscountName(750)).toBe('Remise 7,5 %')
    expect(percentDiscountBp('Remise fidélité 5 %')).toBe(500)
    expect(percentDiscountBp('Remise 10 %')).toBe(1000)
    expect(percentDiscountBp('Remise 7,5 %')).toBe(750)
    expect(percentDiscountBp('Remise')).toBeNull()
    expect(percentDiscountBp('Remise 0 %')).toBeNull()
  })
  it('saisie libre', () => {
    expect(parsePercentInput('15')).toBe(1500)
    expect(parsePercentInput(' 7,5 % ')).toBe(750)
    expect(parsePercentInput('100')).toBe(10000)
    expect(parsePercentInput('0')).toBeNull()
    expect(parsePercentInput('120')).toBeNull()
    expect(parsePercentInput('abc')).toBeNull()
    expect(parsePercentInput('-5')).toBeNull()
  })
})
