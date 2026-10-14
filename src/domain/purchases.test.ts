import { describe, expect, it } from 'vitest'
import {
  costByProduct,
  csvUnitCost,
  formatUnitCost,
  knownSuppliers,
  sortPurchases,
  totalSpent,
  unitCostLabel,
  unitCostTenThousandths,
  type Purchase,
} from './purchases'
import { purchaseSchema } from './schemas/purchases'

const purchase = (over: Partial<Purchase>): Purchase => ({
  id: crypto.randomUUID(),
  purchase_date: '2026-10-14',
  product_name: 'Pain burger',
  supplier: null,
  total_ttc_cents: 199,
  quantity: 6,
  note: null,
  cancelled_at: null,
  created_at: '2026-10-14T10:00:00Z',
  stock_item_id: null,
  ...over,
})

describe('prix unitaire', () => {
  it('divise le prix TTC du lot par la quantité, au dix-millième d’euro', () => {
    expect(unitCostTenThousandths(199, 6)).toBe(3317)
    expect(unitCostTenThousandths(1560, 24)).toBe(6500)
    expect(unitCostTenThousandths(100, 3)).toBe(3333)
  })

  it('affiche de 2 à 4 décimales', () => {
    expect(unitCostLabel(199, 6)).toBe('0,3317 €')
    expect(unitCostLabel(1560, 24)).toBe('0,65 €')
    expect(formatUnitCost(125_000)).toBe('12,50 €')
    expect(formatUnitCost(12_345_678)).toBe('1 234,5678 €')
  })

  it('format CSV à 4 décimales fixes', () => {
    expect(csvUnitCost(3317)).toBe('0,3317')
    expect(csvUnitCost(6500)).toBe('0,6500')
    expect(csvUnitCost(125_000)).toBe('12,5000')
  })

  it('refuse une quantité nulle ou décimale', () => {
    expect(() => unitCostTenThousandths(199, 0)).toThrow()
    expect(() => unitCostTenThousandths(199, 1.5)).toThrow()
  })
})

describe('suivi des achats', () => {
  const list = [
    purchase({ product_name: 'Coca 33 cl', total_ttc_cents: 1560, quantity: 24, purchase_date: '2026-10-01', supplier: 'Metro' }),
    purchase({ product_name: 'coca 33 CL ', total_ttc_cents: 800, quantity: 10, purchase_date: '2026-10-10', supplier: 'Promocash' }),
    purchase({ product_name: 'Pain burger', total_ttc_cents: 199, quantity: 6 }),
    purchase({ product_name: 'Coca 33 cl', total_ttc_cents: 9999, quantity: 1, cancelled_at: '2026-10-11T00:00:00Z' }),
  ]

  it('total dépensé hors achats annulés', () => {
    expect(totalSpent(list)).toBe(1560 + 800 + 199)
  })

  it('trie du plus récent au plus ancien', () => {
    expect(sortPurchases(list).map((p) => p.purchase_date)).toEqual(['2026-10-14', '2026-10-14', '2026-10-10', '2026-10-01'])
  })

  it('regroupe par article (casse, accents, espaces ignorés) avec dernier prix et moyenne pondérée', () => {
    const [coca, pain] = costByProduct(list)
    expect(coca).toMatchObject({
      name: 'coca 33 CL',
      purchaseCount: 2,
      totalQuantity: 34,
      totalCents: 2360,
      lastUnit: 8000,
      averageUnit: 6941, // 23,60 € / 34
      lastDate: '2026-10-10',
      lastSupplier: 'Promocash',
    })
    expect(pain).toMatchObject({ name: 'Pain burger', lastUnit: 3317, averageUnit: 3317 })
  })

  it('liste les fournisseurs sans doublon', () => {
    expect(knownSuppliers(list)).toEqual(['Metro', 'Promocash'])
  })
})

describe('formulaire d’achat', () => {
  const base = { purchase_date: '2026-10-14', product_name: ' Pack Coca ', supplier: '', total: '15,60', quantity: '24', note: '' }

  it('convertit le prix et la quantité', () => {
    const r = purchaseSchema.safeParse(base)
    expect(r.success && r.data).toMatchObject({ product_name: 'Pack Coca', total: 1560, quantity: 24 })
  })

  it('refuse un prix nul, une quantité décimale ou vide', () => {
    expect(purchaseSchema.safeParse({ ...base, total: '0' }).success).toBe(false)
    expect(purchaseSchema.safeParse({ ...base, quantity: '2,5' }).success).toBe(false)
    expect(purchaseSchema.safeParse({ ...base, quantity: '' }).success).toBe(false)
    expect(purchaseSchema.safeParse({ ...base, product_name: '  ' }).success).toBe(false)
  })
})

describe('export CSV des achats', () => {
  it('une ligne par achat, triée par date, avec le prix unitaire à 4 décimales', async () => {
    const { purchasesExport } = await import('./exports')
    const table = purchasesExport([
      purchase({ purchase_date: '2026-10-14', product_name: 'Pain burger', total_ttc_cents: 199, quantity: 6 }),
      purchase({ purchase_date: '2026-10-02', product_name: 'Coca', supplier: 'Metro', total_ttc_cents: 1560, quantity: 24, cancelled_at: '2026-10-03T00:00:00Z' }),
    ])
    expect(table.headers).toHaveLength(8)
    expect(table.rows).toEqual([
      ['02/10/2026', 'Coca', 'Metro', '15,60', 24, '0,6500', 'Annulé', ''],
      ['14/10/2026', 'Pain burger', '', '1,99', 6, '0,3317', '', ''],
    ])
  })
})
