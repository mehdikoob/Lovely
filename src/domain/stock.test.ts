import { describe, expect, it } from 'vitest'
import {
  consumptionByRule,
  inventoryGap,
  salesNeededFrom,
  stockLevel,
  totalConsumption,
  unitsForSale,
  type StockMovement,
  type StockRule,
  type StockSale,
} from './stock'

// Catalogue simplifié
const CAT = { offre: 'c-offre', burgers: 'c-burgers', crousty: 'c-crousty', salades: 'c-salades', solo: 'c-solo', duo: 'c-duo', family: 'c-family', boissons: 'c-boissons', perso: 'c-perso' }
const PROD = { express5: 'p-express5', express6: 'p-express6', express8: 'p-express8', crispy: 'p-crispy', crousty: 'p-crousty', salade: 'p-salade', solo: 'p-solo', duo: 'p-duo', family: 'p-family', canette: 'p-canette', bouteille: 'p-bouteille', eau: 'p-eau' }
const CANS = 'i-cans'
const BOTTLES = 'i-bottles'

let n = 0
const rule = (stock_item_id: string, target: { category_id?: string; product_id?: string }, applies_to: StockRule['applies_to'], units: number): StockRule => ({
  id: `r${++n}`,
  stock_item_id,
  category_id: target.category_id ?? null,
  product_id: target.product_id ?? null,
  applies_to,
  units,
})

// Tableau de correspondance du gérant (14/10/2026)
const RULES: StockRule[] = [
  rule(CANS, { category_id: CAT.burgers }, 'menu', 1),
  rule(CANS, { category_id: CAT.crousty }, 'menu', 1),
  rule(CANS, { category_id: CAT.salades }, 'menu', 1),
  rule(CANS, { category_id: CAT.solo }, 'all', 1),
  rule(CANS, { category_id: CAT.duo }, 'all', 2),
  rule(CANS, { product_id: PROD.canette }, 'all', 1),
  rule(CANS, { product_id: PROD.express5 }, 'all', 1),
  rule(CANS, { product_id: PROD.express6 }, 'all', 1),
  rule(CANS, { product_id: PROD.express8 }, 'all', 1),
  rule(BOTTLES, { category_id: CAT.family }, 'all', 1),
  rule(BOTTLES, { product_id: PROD.bouteille }, 'all', 1),
]

const sale = (product_id: string, category_id: string, quantity: number, is_menu = false, over: Partial<StockSale> = {}): StockSale => ({
  service_date: '2026-10-14',
  product_id,
  category_id,
  is_menu,
  line_type: 'sale',
  quantity,
  ...over,
})

describe('sorties automatiques', () => {
  it('menu burger : 1 canette ; burger seul : rien', () => {
    expect(unitsForSale(sale(PROD.crispy, CAT.burgers, 3, true), RULES, CANS)).toBe(3)
    expect(unitsForSale(sale(PROD.crispy, CAT.burgers, 3, false), RULES, CANS)).toBe(0)
  })

  it('crousty et salade avec boisson : 1 canette', () => {
    expect(unitsForSale(sale(PROD.crousty, CAT.crousty, 2, true), RULES, CANS)).toBe(2)
    expect(unitsForSale(sale(PROD.salade, CAT.salades, 1, true), RULES, CANS)).toBe(1)
    expect(unitsForSale(sale(PROD.salade, CAT.salades, 1, false), RULES, CANS)).toBe(0)
  })

  it('bucket duo : 2 canettes par bucket', () => {
    expect(unitsForSale(sale(PROD.duo, CAT.duo, 3), RULES, CANS)).toBe(6)
  })

  it('bouteilles : bucket family et bouteille à l’unité', () => {
    const sales = [sale(PROD.family, CAT.family, 2), sale(PROD.bouteille, CAT.boissons, 1)]
    expect(totalConsumption(sales, RULES, BOTTLES)).toBe(3)
    expect(totalConsumption(sales, RULES, CANS)).toBe(0)
  })

  it('formules Express 5 €, 6 € et 8 € : 1 canette chacune', () => {
    expect(unitsForSale(sale(PROD.express5, CAT.offre, 1), RULES, CANS)).toBe(1)
    expect(unitsForSale(sale(PROD.express6, CAT.offre, 1), RULES, CANS)).toBe(1)
    expect(unitsForSale(sale(PROD.express8, CAT.offre, 1), RULES, CANS)).toBe(1)
    expect(unitsForSale(sale(PROD.express5, CAT.offre, 3), RULES, CANS)).toBe(3)
    expect(totalConsumption([sale(PROD.express6, CAT.offre, 2), sale(PROD.express8, CAT.offre, 1)], RULES, CANS)).toBe(3)
    expect(totalConsumption([sale(PROD.express5, CAT.offre, 4)], RULES, BOTTLES)).toBe(0)
  })

  it('toujours : 1 Bucket Duo = 2 canettes, 1 Bucket Family = 1 bouteille', () => {
    expect(unitsForSale(sale(PROD.duo, CAT.duo, 1), RULES, CANS)).toBe(2)
    expect(unitsForSale(sale(PROD.family, CAT.family, 1), RULES, BOTTLES)).toBe(1)
    expect(unitsForSale(sale(PROD.family, CAT.family, 1), RULES, CANS)).toBe(0)
  })

  it('une boisson sans règle (eau) ne sort rien', () => {
    expect(unitsForSale(sale(PROD.eau, CAT.boissons, 5), RULES, CANS)).toBe(0)
  })

  it('exemple de la journée : -12 canettes et -3 bouteilles', () => {
    const day = [
      sale(PROD.crispy, CAT.burgers, 5, true),
      sale(PROD.duo, CAT.duo, 2),
      sale(PROD.solo, CAT.solo, 3),
      sale(PROD.family, CAT.family, 1),
      sale(PROD.bouteille, CAT.boissons, 2),
    ]
    expect(totalConsumption(day, RULES, CANS)).toBe(12)
    expect(totalConsumption(day, RULES, BOTTLES)).toBe(3)
  })

  it('offerts et offres promo sortent du stock, pas les annulations', () => {
    expect(unitsForSale(sale(PROD.canette, CAT.boissons, 2, false, { line_type: 'free' }), RULES, CANS)).toBe(2)
    expect(unitsForSale(sale(PROD.canette, CAT.boissons, 2, false, { line_type: 'promo' }), RULES, CANS)).toBe(2)
    expect(unitsForSale(sale(PROD.canette, CAT.boissons, 2, false, { line_type: 'cancellation' }), RULES, CANS)).toBe(0)
  })

  it('une règle produit remplace la règle de sa catégorie', () => {
    const rules = [...RULES, rule(CANS, { product_id: PROD.duo }, 'all', 3)]
    expect(unitsForSale(sale(PROD.duo, CAT.duo, 1), rules, CANS)).toBe(3)
  })

  it('détail par règle', () => {
    const usage = consumptionByRule([sale(PROD.crispy, CAT.burgers, 5, true), sale(PROD.duo, CAT.duo, 2)], RULES, CANS)
    expect(usage.map((u) => [u.rule.category_id, u.soldQuantity, u.units])).toEqual([
      [CAT.burgers, 5, 5],
      [CAT.duo, 2, 4],
    ])
  })
})

describe('niveau de stock', () => {
  const mv = (over: Partial<StockMovement>): StockMovement => ({
    id: crypto.randomUUID(),
    stock_item_id: CANS,
    movement_date: '2026-10-10',
    kind: 'inventory',
    quantity: 100,
    reason: null,
    created_at: '2026-10-10T08:00:00Z',
    ...over,
  })

  it('inventaire + achats − sorties ± ajustements', () => {
    const level = stockLevel({
      itemId: CANS,
      movements: [
        mv({ movement_date: '2026-10-01', quantity: 999, created_at: '2026-10-01T08:00:00Z' }), // ancien inventaire ignoré
        mv({}),
        mv({ kind: 'adjustment', quantity: -2, reason: 'Casse', movement_date: '2026-10-12', created_at: '2026-10-12T20:00:00Z' }),
        mv({ kind: 'adjustment', quantity: 50, reason: 'Avant inventaire', movement_date: '2026-10-09', created_at: '2026-10-09T20:00:00Z' }),
      ],
      purchases: [
        { stock_item_id: CANS, purchase_date: '2026-10-11', quantity: 24, cancelled_at: null },
        { stock_item_id: CANS, purchase_date: '2026-10-11', quantity: 24, cancelled_at: '2026-10-11T12:00:00Z' },
        { stock_item_id: CANS, purchase_date: '2026-10-05', quantity: 24, cancelled_at: null },
        { stock_item_id: BOTTLES, purchase_date: '2026-10-11', quantity: 6, cancelled_at: null },
      ],
      sales: [
        sale(PROD.crispy, CAT.burgers, 5, true, { service_date: '2026-10-10' }),
        sale(PROD.duo, CAT.duo, 2, false, { service_date: '2026-10-13' }),
        sale(PROD.crispy, CAT.burgers, 9, true, { service_date: '2026-10-09' }),
      ],
      rules: RULES,
    })
    expect(level).toMatchObject({ purchased: 24, consumed: 9, adjusted: -2, current: 100 + 24 - 9 - 2 })
  })

  it('sans inventaire, le stock part de 0 : achats − sorties', () => {
    const level = stockLevel({
      itemId: BOTTLES,
      movements: [],
      purchases: [{ stock_item_id: BOTTLES, purchase_date: '2026-10-11', quantity: 12, cancelled_at: null }],
      sales: [sale(PROD.family, CAT.family, 2, false, { service_date: '2026-10-12' })],
      rules: RULES,
    })
    expect(level).toMatchObject({ inventory: null, purchased: 12, consumed: 2, current: 10 })
  })

  it('ventes nécessaires depuis l’avant-dernier inventaire de chaque article ; sinon depuis le début', () => {
    const movements = [
      mv({ movement_date: '2026-10-10' }), mv({ movement_date: '2026-10-14', created_at: '2026-10-14T08:00:00Z' }),
      mv({ stock_item_id: BOTTLES, movement_date: '2026-10-03' }), mv({ stock_item_id: BOTTLES, movement_date: '2026-10-12', created_at: '2026-10-12T08:00:00Z' }),
    ]
    expect(salesNeededFrom(movements, [CANS, BOTTLES])).toBe('2026-10-03')
    expect(salesNeededFrom(movements.slice(0, 3), [CANS, BOTTLES])).toBeNull()
    expect(salesNeededFrom([], [CANS])).toBeNull()
  })
})

describe('écart d’inventaire', () => {
  const inv = (date: string, quantity: number, item = CANS, time = '08:00:00'): StockMovement => ({
    id: crypto.randomUUID(),
    stock_item_id: item,
    movement_date: date,
    kind: 'inventory',
    quantity,
    reason: null,
    created_at: `${date}T${time}Z`,
  })

  // Canettes : 30 comptées le 10/10, +24 achetées, 25 vendues jusqu'au 13/10 → 29 théoriques ; 27 comptées le 14/10.
  const data = {
    itemId: CANS,
    movements: [inv('2026-10-10', 30), inv('2026-10-14', 27)],
    purchases: [{ stock_item_id: CANS, purchase_date: '2026-10-11', quantity: 24, cancelled_at: null }],
    sales: [
      sale(PROD.crispy, CAT.burgers, 20, true, { service_date: '2026-10-10' }),
      sale(PROD.canette, CAT.boissons, 5, false, { service_date: '2026-10-13' }),
      sale(PROD.canette, CAT.boissons, 4, false, { service_date: '2026-10-14' }), // après le dernier inventaire
    ],
    rules: RULES,
  }

  it('Théorique 29, Réel 27, Écart -2 (manque)', () => {
    const g = inventoryGap(data)
    expect(g).toMatchObject({ theoretical: 29, real: 27, gap: -2, flows: { purchased: 24, consumed: 25, adjusted: 0 } })
  })

  it('les ventes du jour du dernier inventaire n’entrent pas dans l’écart, mais dans le stock estimé', () => {
    expect(inventoryGap(data).estimatedNow.current).toBe(27 - 4)
  })

  it('écart positif (surplus) et nul', () => {
    expect(inventoryGap({ ...data, movements: [inv('2026-10-10', 30), inv('2026-10-14', 32)] }).gap).toBe(3)
    expect(inventoryGap({ ...data, movements: [inv('2026-10-10', 30), inv('2026-10-14', 29)] }).gap).toBe(0)
  })

  it('un ajustement entre deux inventaires entre dans le théorique', () => {
    const adj: StockMovement = { ...inv('2026-10-12', -2), kind: 'adjustment', reason: 'Casse' }
    expect(inventoryGap({ ...data, movements: [...data.movements, adj] })).toMatchObject({ theoretical: 27, gap: 0 })
  })

  it('premier inventaire : écart calculé depuis un stock de départ à 0', () => {
    // 0 + 24 achetées − 25 vendues avant le 14/10 = −1 théorique ; 27 comptées → +28 (stock déjà présent avant le suivi).
    expect(inventoryGap({ ...data, movements: [inv('2026-10-14', 27)] })).toMatchObject({ previous: null, theoretical: -1, real: 27, gap: 28 })
  })

  it('exemple du gérant : 42 théoriques, 39 comptées → écart -3', () => {
    const g = inventoryGap({
      itemId: CANS,
      movements: [inv('2026-10-15', 39)],
      purchases: [{ stock_item_id: CANS, purchase_date: '2026-10-01', quantity: 60, cancelled_at: null }],
      sales: [sale(PROD.canette, CAT.boissons, 18, false, { service_date: '2026-10-10' })],
      rules: RULES,
    })
    expect(g).toMatchObject({ theoretical: 42, real: 39, gap: -3 })
  })

  it('sans inventaire : théorique calculé aujourd’hui, réel et écart à faire', () => {
    expect(inventoryGap({ ...data, movements: [] })).toMatchObject({ latest: null, theoretical: 24 - 29, real: null, gap: null })
  })

  it('les ventes utiles remontent à l’avant-dernier inventaire', () => {
    expect(salesNeededFrom([inv('2026-10-10', 30), inv('2026-10-14', 27)], [CANS])).toBe('2026-10-10')
  })
})
