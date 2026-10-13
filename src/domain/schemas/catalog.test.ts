import { describe, expect, it } from 'vitest'
import { categorySchema, offerSchema, productSchema, type ProductForm } from './catalog'
import { pathErrors } from './common'

const CAT = '7b0e4c1e-2f6a-4b8e-9a51-0c7d1f2e3a4b'
const V1 = '1b0e4c1e-2f6a-4b8e-9a51-0c7d1f2e3a4b'
const V2 = '2b0e4c1e-2f6a-4b8e-9a51-0c7d1f2e3a4b'

const off = { enabled: false, price: '', menu_supplement: '' }

function product(overrides: Partial<ProductForm> = {}): ProductForm {
  return {
    name: 'Crispy',
    category_id: CAT,
    kind: 'item',
    price: '6,50',
    active: true,
    has_menu: true,
    menu_supplement: '3,00',
    menu_label: 'Frites + boisson',
    variants: [],
    formula_description: '',
    formula_items: [],
    channel_prices: { uber_eats: off, deliveroo: off },
    ...overrides,
  }
}

describe('productSchema', () => {
  it('convertit les montants en centimes', () => {
    const r = productSchema.parse(product())
    expect(r.price).toBe(650)
    expect(r.menu_supplement_cents).toBe(300)
    expect(r.menu_label).toBe('Frites + boisson')
    expect(r.channel_prices).toEqual({ uber_eats: null, deliveroo: null })
  })

  it("ignore le supplément menu si l'option est désactivée", () => {
    const r = productSchema.parse(product({ has_menu: false, menu_supplement: 'n/a' }))
    expect(r.menu_supplement_cents).toBeNull()
    expect(r.menu_label).toBeNull()
  })

  it('exige un supplément si le menu est activé', () => {
    const r = productSchema.safeParse(product({ menu_supplement: '' }))
    expect(r.success).toBe(false)
    if (!r.success) expect(pathErrors(r.error).menu_supplement).toMatch(/requis/)
  })

  it('refuse un prix invalide ou négatif', () => {
    for (const price of ['', 'abc', '-1', '6,505']) {
      const r = productSchema.safeParse(product({ price }))
      expect(r.success).toBe(false)
    }
  })

  it('refuse des variantes en double (casse ignorée)', () => {
    const r = productSchema.safeParse(
      product({
        variants: [
          { id: V1, name: 'Coca Zéro', active: true, isNew: false },
          { id: V2, name: 'coca zéro', active: true, isNew: true },
        ],
      }),
    )
    expect(r.success).toBe(false)
    if (!r.success) expect(pathErrors(r.error)['variants.1.name']).toBe('Variante en double')
  })

  it('exige une composition pour une formule et convertit les quantités', () => {
    const empty = productSchema.safeParse(product({ kind: 'formula', has_menu: false }))
    expect(empty.success).toBe(false)

    const ok = productSchema.parse(
      product({
        kind: 'formula',
        has_menu: false,
        formula_items: [{ id: V1, label: 'crispy', quantity: '7', item_type: 'bouchee' }],
      }),
    )
    expect(ok.formula_items[0]?.quantity).toBe(7)

    const bad = productSchema.safeParse(
      product({ kind: 'formula', formula_items: [{ id: V1, label: 'crispy', quantity: '0', item_type: 'bouchee' }] }),
    )
    expect(bad.success).toBe(false)
  })

  it('gère un prix spécifique par canal', () => {
    const r = productSchema.parse(
      product({
        channel_prices: {
          uber_eats: { enabled: true, price: '7,90', menu_supplement: '' },
          deliveroo: off,
        },
      }),
    )
    expect(r.channel_prices.uber_eats).toEqual({ price_cents: 790, menu_supplement_cents: null })

    const bad = productSchema.safeParse(
      product({ channel_prices: { uber_eats: { enabled: true, price: 'x', menu_supplement: '' }, deliveroo: off } }),
    )
    expect(bad.success).toBe(false)
    if (!bad.success) expect(pathErrors(bad.error)['channel_prices.uber_eats.price']).toMatch(/invalide/)
  })
})

describe('categorySchema', () => {
  it('exige un nom', () => {
    expect(categorySchema.safeParse({ name: '  ', active: true, supplementIds: [] }).success).toBe(false)
    expect(categorySchema.parse({ name: ' Burgers ', active: true, supplementIds: [] }).name).toBe('Burgers')
  })
})

describe('offerSchema', () => {
  const offer = {
    name: 'Bouchées +1 €',
    description: '',
    condition: 'Pour tout menu',
    price: '1,00',
    starts_on: '2026-10-13',
    ends_on: '2026-12-31',
    active: false,
  }

  it('accepte une offre valide', () => {
    expect(offerSchema.parse(offer).price).toBe(100)
  })

  it('refuse une fin avant le début', () => {
    const r = offerSchema.safeParse({ ...offer, ends_on: '2026-10-01' })
    expect(r.success).toBe(false)
    if (!r.success) expect(pathErrors(r.error).ends_on).toMatch(/fin/)
  })
})
