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
  const base = { purchase_date: '2026-10-14', product_name: ' Bouteille 7Up ', supplier: '', price_source: 'unit' as const, price: '1,79', quantity: '24', note: '' }

  it('prix unitaire × quantité : total calculé', () => {
    const r = purchaseSchema.safeParse(base)
    expect(r.success && r.data).toMatchObject({ product_name: 'Bouteille 7Up', price: 179, quantity: 24, total: 4296 })
  })

  it('total de la ligne saisi tel quel (pack de 24 canettes à 12,99 €)', () => {
    const r = purchaseSchema.safeParse({ ...base, price_source: 'total', price: '12,99' })
    expect(r.success && r.data).toMatchObject({ total: 1299, quantity: 24 })
  })

  it('refuse un prix nul, une quantité décimale ou vide', () => {
    expect(purchaseSchema.safeParse({ ...base, price: '0' }).success).toBe(false)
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

describe('saisie au prix unitaire', () => {
  it('Total TTC = prix unitaire × quantité (Bouteille 7Up : 1,79 € × 24 = 42,96 €)', async () => {
    const { purchaseTotal } = await import('./purchases')
    expect(purchaseTotal(179, 24)).toBe(4296)
    expect(() => purchaseTotal(179, 0)).toThrow()
  })

  it('prix unitaire d’un ancien achat : exact ou arrondi (total conservé)', async () => {
    const { unitPriceFromTotal } = await import('./purchases')
    expect(unitPriceFromTotal(4296, 24)).toEqual({ unitCents: 179, exact: true })
    expect(unitPriceFromTotal(1199, 24)).toEqual({ unitCents: 50, exact: false })
  })
})

describe('regroupement du stock par type', () => {
  const items = [
    { id: 'i-pain', name: 'Pains burger' },
    { id: 'i-can', name: 'Canettes' },
    { id: 'i-bout', name: 'Bouteilles' },
    { id: 'i-emb', name: 'Emballages' },
  ]

  it('par mot du nom, quelle que soit la marque', async () => {
    const { suggestStockItem } = await import('./purchases')
    expect(suggestStockItem('Bouteille 7Up', items, [])).toBe('i-bout')
    expect(suggestStockItem('Canette Coca 33 cl', items, [])).toBe('i-can')
    expect(suggestStockItem('Pains burger brioche', items, [])).toBe('i-pain')
    expect(suggestStockItem('Barquettes frites', items, [])).toBe('i-emb')
    expect(suggestStockItem('Steak haché', items, [])).toBeNull()
  })

  it('le dernier achat du même produit l’emporte', async () => {
    const { suggestStockItem } = await import('./purchases')
    const history = [
      purchase({ product_name: 'Coca', stock_item_id: 'i-can', purchase_date: '2026-10-12' }),
      purchase({ product_name: 'coca ', stock_item_id: null, purchase_date: '2026-10-13' }),
    ]
    expect(suggestStockItem('COCA', items, history)).toBe('i-can')
  })
})

describe('vision annuelle', () => {
  it('total par mois de l’année, annulés et autres années exclus', async () => {
    const { monthlyTotals } = await import('./purchases')
    const totals = monthlyTotals(
      [
        purchase({ purchase_date: '2026-10-12', total_ttc_cents: 1199 }),
        purchase({ purchase_date: '2026-10-15', total_ttc_cents: 1850 }),
        purchase({ purchase_date: '2026-01-03', total_ttc_cents: 500 }),
        purchase({ purchase_date: '2026-10-14', total_ttc_cents: 999, cancelled_at: '2026-10-14T00:00:00Z' }),
        purchase({ purchase_date: '2025-10-12', total_ttc_cents: 7000 }),
      ],
      '2026',
    )
    expect(totals[0]).toBe(500)
    expect(totals[9]).toBe(3049)
    expect(totals.reduce((a, b) => a + b, 0)).toBe(3549)
  })
})

describe('produits habituels (« Mes produits »)', () => {
  const products = [
    { id: 'pp-1', name: 'Coca Bouteille', unit_price_cents: 185, stock_item_id: 'i-bout', supplier: 'Metro', active: true },
    { id: 'pp-2', name: 'Dada', unit_price_cents: 66, stock_item_id: 'i-can', supplier: null, active: true },
    { id: 'pp-3', name: 'Ancien produit', unit_price_cents: 100, stock_item_id: null, supplier: null, active: false },
  ]

  it('liste déroulante : produits actifs, triés par nom', async () => {
    const { presetsFromProducts, findPreset } = await import('./purchases')
    const presets = presetsFromProducts(products)
    expect(presets.map((p) => p.name)).toEqual(['Coca Bouteille', 'Dada'])
    expect(findPreset(presets, ' coca BOUTEILLE')?.unitCents).toBe(185)
    expect(findPreset(presets, 'Fanta')).toBeNull()
  })

  it('un achat met à jour le prix du produit connu (fournisseur gardé s’il n’est pas indiqué)', async () => {
    const { learnFromPurchase } = await import('./purchases')
    expect(learnFromPurchase(products, { product_name: 'coca bouteille', total_ttc_cents: 2340, quantity: 12, stock_item_id: 'i-bout', supplier: null }))
      .toEqual({ kind: 'update', id: 'pp-1', unit_price_cents: 195, stock_item_id: 'i-bout', supplier: 'Metro', active: true })
  })

  it('un produit retiré redevient actif s’il est racheté ; un nouveau produit est créé', async () => {
    const { learnFromPurchase } = await import('./purchases')
    expect(learnFromPurchase(products, { product_name: 'Ancien produit', total_ttc_cents: 600, quantity: 6, stock_item_id: null, supplier: null }))
      .toMatchObject({ kind: 'update', id: 'pp-3', unit_price_cents: 100, active: true })
    expect(learnFromPurchase(products, { product_name: ' Pains burger ', total_ttc_cents: 1400, quantity: 28, stock_item_id: 'i-pain', supplier: 'Metro' }))
      .toEqual({ kind: 'insert', name: 'Pains burger', unit_price_cents: 50, stock_item_id: 'i-pain', supplier: 'Metro' })
  })
})

describe('saisie comme sur le ticket', () => {
  it('prix unitaire saisi : total calculé (10 bouteilles à 1,79 € = 17,90 €)', async () => {
    const { totalFromPrice, linkedPriceText } = await import('./purchases')
    expect(totalFromPrice('unit', 179, 10)).toBe(1790)
    expect(linkedPriceText('unit', 179, 10)).toBe('17,90')
  })

  it('total saisi : prix unitaire calculé (24 canettes pour 12,99 € = 0,5413 €)', async () => {
    const { totalFromPrice, linkedPriceText } = await import('./purchases')
    expect(totalFromPrice('total', 1299, 24)).toBe(1299)
    expect(linkedPriceText('total', 1299, 24)).toBe('0,5413')
    expect(linkedPriceText('total', 1560, 24)).toBe('0,65')
  })
})
