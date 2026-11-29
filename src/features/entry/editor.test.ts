import { describe, expect, it } from 'vitest'
import type { Category, Offer, Product } from '@/services/catalog.service'
import {
  addDiscount,
  addOffer,
  addProduct,
  addSupplement,
  batchFromOrder,
  buildBatchPayload,
  buildPayload,
  duplicateOrder,
  editorFromOrder,
  emptyEditor,
  applyPercentDiscount,
  hasLoyaltyDiscount,
  percentDiscountOf,
  refreshLoyaltyDiscount,
  removeLine,
  setLineType,
  setQuantity,
  toggleLoyaltyDiscount,
  toggleMenu,
  type PricingContext,
} from './editor'

let n = 0
const newId = () => `id-${++n}`

const base = { created_at: '', updated_at: '', active: true, sort_order: 1, vat_dine_in_id: null, vat_takeaway_id: null, vat_delivery_id: null }
const category = { ...base, id: 'cat-burgers', name: 'Burgers' } as Category
const crispy = {
  ...base,
  id: 'p-crispy',
  category_id: 'cat-burgers',
  name: 'Crispy',
  kind: 'item',
  price_cents: 650,
  menu_supplement_cents: 300,
  menu_label: 'Frites + boisson',
} as Product
const cheddar = { ...crispy, id: 'p-cheddar', name: 'Cheddar', kind: 'supplement', price_cents: 50, menu_supplement_cents: null } as Product
const offer = { ...base, id: 'o-1', name: 'Bouchées +1 €', price_cents: 100, starts_on: '', ends_on: '', description: '', condition: '' } as Offer

const ctx: PricingContext = {
  regime: 'franchise',
  productsById: new Map([
    [crispy.id, crispy],
    [cheddar.id, cheddar],
  ]),
  categoriesById: new Map([[category.id, category]]),
  vatRatesById: new Map(),
}

describe('éditeur de commande', () => {
  it('ajoute un produit et incrémente au second appui', () => {
    let s = emptyEditor(newId, 'pm-cash')
    s = addProduct(s, crispy, ctx, newId)
    s = addProduct(s, crispy, ctx, newId)
    expect(s.lines).toHaveLength(1)
    expect(s.lines[0]).toMatchObject({ product_name: 'Crispy', quantity: 2, unit_price_cents: 650, menu_supplement_cents: 300 })
  })

  it("une ligne en menu n'est plus fusionnée avec un nouvel ajout", () => {
    let s = addProduct(emptyEditor(newId, 'pm-cash'), crispy, ctx, newId)
    s = toggleMenu(s, s.lines[0]!.id)
    s = addProduct(s, crispy, ctx, newId)
    expect(s.lines.map((l) => [l.quantity, l.is_menu])).toEqual([
      [1, true],
      [1, false],
    ])
  })

  it('rattache un supplément et le supprime avec sa ligne principale', () => {
    let s = addProduct(emptyEditor(newId, 'pm-cash'), crispy, ctx, newId)
    const mainId = s.lines[0]!.id
    s = addSupplement(s, mainId, cheddar, ctx, newId)
    expect(s.lines[1]).toMatchObject({ parent_line_id: mainId, product_name: 'Cheddar', unit_price_cents: 50 })
    expect(removeLine(s, mainId).lines).toEqual([])
  })

  it('un offert entraîne ses suppléments', () => {
    let s = addProduct(emptyEditor(newId, 'pm-cash'), crispy, ctx, newId)
    s = addSupplement(s, s.lines[0]!.id, cheddar, ctx, newId)
    s = setLineType(s, s.lines[0]!.id, 'free')
    expect(s.lines.map((l) => l.line_type)).toEqual(['free', 'free'])
  })

  it('ajoute une offre promo et une remise', () => {
    let s = addProduct(emptyEditor(newId, 'pm-cash'), crispy, ctx, newId)
    s = addOffer(s, offer, ctx, newId)
    s = addDiscount(s, { kind: 'percent', bp: 1000 }, newId)
    expect(s.lines.map((l) => [l.line_type, l.unit_price_cents])).toEqual([
      ['sale', 650],
      ['promo', 100],
      ['discount', 75],
    ])
    const r = buildPayload(s, newId)
    expect(r.ok && r.payload.payments[0]?.amount_cents).toBe(675)
  })

  it('Remise Fidélité : 5 % de la commande, recalculée à chaque modification, retirée au second appui', () => {
    let s = addProduct(emptyEditor(newId, 'pm-cash'), crispy, ctx, newId)
    s = toggleLoyaltyDiscount(s, newId)
    expect(hasLoyaltyDiscount(s)).toBe(true)
    expect(s.lines.map((l) => [l.line_type, l.product_name, l.unit_price_cents])).toEqual([
      ['sale', 'Crispy', 650],
      ['discount', 'Remise fidélité 5 %', 33],
    ])
    // Deux Crispy : 13,00 € → 0,65 € de remise
    s = refreshLoyaltyDiscount(setQuantity(s, s.lines[0]!.id, 2))
    expect(s.lines[1]?.unit_price_cents).toBe(65)
    const r = buildPayload(s, newId)
    expect(r.ok && r.payload.payments[0]?.amount_cents).toBe(1235)
    // Commande vidée : la remise disparaît
    expect(refreshLoyaltyDiscount(removeLine(s, s.lines[0]!.id)).lines).toEqual([])
    // Second appui : retirée
    expect(hasLoyaltyDiscount(toggleLoyaltyDiscount(s, newId))).toBe(false)
  })

  it('Remise 10 % ou libre : une seule remise à la fois, recalculée à chaque modification', () => {
    let s = addProduct(emptyEditor(newId, 'pm-cash'), crispy, ctx, newId)
    s = applyPercentDiscount(s, 1000, newId)
    expect(percentDiscountOf(s)).toBe(1000)
    expect(s.lines.map((l) => [l.line_type, l.product_name, l.unit_price_cents])).toEqual([
      ['sale', 'Crispy', 650],
      ['discount', 'Remise 10 %', 65],
    ])
    // Remise libre 15 % : remplace la 10 %
    s = applyPercentDiscount(s, 1500, newId)
    expect(s.lines.filter((l) => l.line_type === 'discount').map((l) => [l.product_name, l.unit_price_cents])).toEqual([['Remise 15 %', 98]])
    // Trois Crispy : 19,50 € → 2,93 € de remise
    s = refreshLoyaltyDiscount(setQuantity(s, s.lines[0]!.id, 3))
    expect(s.lines[1]?.unit_price_cents).toBe(293)
    expect(hasLoyaltyDiscount(s)).toBe(false)
    // Commande vide : rien à remiser
    expect(applyPercentDiscount(emptyEditor(newId, null), 1000, newId).lines).toEqual([])
  })

  it('une remise ne dépasse pas les ventes', () => {
    const s = addDiscount(addProduct(emptyEditor(newId, null), crispy, ctx, newId), { kind: 'amount', cents: 5000 }, newId)
    expect(s.lines[1]?.unit_price_cents).toBe(650)
  })

  it('refuse une commande vide ou sans moyen de paiement', () => {
    expect(buildPayload(emptyEditor(newId, 'pm-cash'), newId)).toEqual({ ok: false, error: 'La commande est vide.' })
    const s = addProduct(emptyEditor(newId, null), crispy, ctx, newId)
    expect(buildPayload(s, newId).ok).toBe(false)
  })

  it('bloque si un taux de TVA manque en régime assujetti', () => {
    const s = addProduct(emptyEditor(newId, 'pm-cash'), crispy, { ...ctx, regime: 'assujetti' }, newId)
    const r = buildPayload(s, newId)
    expect(r).toEqual({ ok: false, error: 'Taux de TVA non défini pour « Crispy » : à paramétrer.' })
  })

  it('quantité à 0 = suppression', () => {
    const s = addProduct(emptyEditor(newId, 'pm-cash'), crispy, ctx, newId)
    expect(setQuantity(s, s.lines[0]!.id, 0).lines).toEqual([])
  })

  it('construit un lot (seul / en menu) et le relit', () => {
    const r = buildBatchPayload('batch-1', 'direct', { 'p-crispy': { single: 3, menu: 2 }, 'p-inconnu': { single: 1, menu: 0 } }, ctx, newId)
    if (!r.ok) throw new Error(r.error)
    expect(r.payload.order).toMatchObject({ id: 'batch-1', entry_mode: 'batch', service_mode: 'takeaway' })
    expect(r.payload.payments).toEqual([])
    expect(r.payload.lines.map((l) => [l.quantity, l.is_menu, l.total_ttc_cents])).toEqual([
      [3, false, 1950],
      [2, true, 1900],
    ])
    expect(batchFromOrder({ ...r.payload, createdAt: '', orderNumber: null })).toEqual({ 'p-crispy': { single: 3, menu: 2 } })
    expect(buildBatchPayload('b', 'direct', {}, ctx, newId)).toEqual({ ok: false, error: 'Le lot est vide.' })
  })

  it('duplique une commande avec de nouveaux identifiants cohérents', () => {
    let s = addProduct(emptyEditor(newId, 'pm-cash'), crispy, ctx, newId)
    s = addSupplement(s, s.lines[0]!.id, cheddar, ctx, newId)
    const r = buildPayload(s, newId)
    if (!r.ok) throw new Error(r.error)
    const order = { ...r.payload, createdAt: '2026-10-13T18:00:00Z', orderNumber: '100001' }

    const edited = editorFromOrder(order)
    expect(edited).toMatchObject({ isExisting: true, orderId: s.orderId })

    const copy = duplicateOrder(order, newId)
    expect(copy.isExisting).toBe(false)
    expect(copy.orderId).not.toBe(s.orderId)
    expect(copy.lines[0]!.id).not.toBe(s.lines[0]!.id)
    expect(copy.lines[1]!.parent_line_id).toBe(copy.lines[0]!.id)
  })
})
