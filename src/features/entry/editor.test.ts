import { describe, expect, it } from 'vitest'
import type { Category, Offer, Product, ProductChannelPrice } from '@/services/catalog.service'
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
  removeLine,
  setChannel,
  setLineType,
  setQuantity,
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
const uberPrice = { id: 'cp', product_id: 'p-crispy', channel: 'uber_eats', price_cents: 790, menu_supplement_cents: null } as ProductChannelPrice

const ctx: PricingContext = {
  regime: 'franchise',
  productsById: new Map([
    [crispy.id, crispy],
    [cheddar.id, cheddar],
  ]),
  categoriesById: new Map([[category.id, category]]),
  channelPrices: [uberPrice],
  vatRatesById: new Map(),
}
const platforms = [{ channel: 'uber_eats' as const, payment_method_id: 'pm-uber' }]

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

  it('applique le prix Uber Eats au changement de canal, et le paiement de la plateforme', () => {
    let s = addProduct(emptyEditor(newId, 'pm-cash'), crispy, ctx, newId)
    s = toggleMenu(s, s.lines[0]!.id)
    s = setChannel(s, 'uber_eats', ctx)
    expect(s.service_mode).toBe('delivery')
    expect(s.lines[0]).toMatchObject({ unit_price_cents: 790, menu_supplement_cents: 300 })
    const r = buildPayload(s, platforms, newId)
    expect(r.ok && r.payload.payments).toMatchObject([{ payment_method_id: 'pm-uber', amount_cents: 1090 }])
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
    const r = buildPayload(s, platforms, newId)
    expect(r.ok && r.payload.payments[0]?.amount_cents).toBe(675)
  })

  it('une remise ne dépasse pas les ventes', () => {
    const s = addDiscount(addProduct(emptyEditor(newId, null), crispy, ctx, newId), { kind: 'amount', cents: 5000 }, newId)
    expect(s.lines[1]?.unit_price_cents).toBe(650)
  })

  it('refuse une commande vide ou sans moyen de paiement', () => {
    expect(buildPayload(emptyEditor(newId, 'pm-cash'), platforms, newId)).toEqual({ ok: false, error: 'La commande est vide.' })
    const s = addProduct(emptyEditor(newId, null), crispy, ctx, newId)
    expect(buildPayload(s, platforms, newId).ok).toBe(false)
  })

  it('bloque si un taux de TVA manque en régime assujetti', () => {
    const s = addProduct(emptyEditor(newId, 'pm-cash'), crispy, { ...ctx, regime: 'assujetti' }, newId)
    const r = buildPayload(s, platforms, newId)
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
    expect(batchFromOrder({ ...r.payload, createdAt: '' })).toEqual({ 'p-crispy': { single: 3, menu: 2 } })
    expect(buildBatchPayload('b', 'direct', {}, ctx, newId)).toEqual({ ok: false, error: 'Le lot est vide.' })
  })

  it('duplique une commande avec de nouveaux identifiants cohérents', () => {
    let s = addProduct(emptyEditor(newId, 'pm-cash'), crispy, ctx, newId)
    s = addSupplement(s, s.lines[0]!.id, cheddar, ctx, newId)
    const r = buildPayload(s, platforms, newId)
    if (!r.ok) throw new Error(r.error)
    const order = { ...r.payload, createdAt: '2026-10-13T18:00:00Z' }

    const edited = editorFromOrder(order)
    expect(edited).toMatchObject({ isExisting: true, orderId: s.orderId })

    const copy = duplicateOrder(order, newId)
    expect(copy.isExisting).toBe(false)
    expect(copy.orderId).not.toBe(s.orderId)
    expect(copy.lines[0]!.id).not.toBe(s.lines[0]!.id)
    expect(copy.lines[1]!.parent_line_id).toBe(copy.lines[0]!.id)
  })
})
