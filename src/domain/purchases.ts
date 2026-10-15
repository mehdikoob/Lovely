/**
 * Achats de marchandises : suivis en TTC, saisis à la main.
 * Le prix unitaire n'est jamais saisi ni stocké : il se déduit toujours du lot
 * (prix TTC du lot ÷ quantité), avec une précision au dix-millième d'euro.
 */
import { normalizeText } from '@/lib/text'
import { assertCents, sumCents, type Cents } from './money'

export type Purchase = {
  id: string
  purchase_date: string
  product_name: string
  supplier: string | null
  total_ttc_cents: Cents
  quantity: number
  note: string | null
  cancelled_at: string | null
  created_at: string
  /** Article de stock alimenté par cet achat (quantité du lot = unités entrées). */
  stock_item_id: string | null
}

/** Coût unitaire en dix-millièmes d'euro (1 € = 10 000) : 199 c / 6 → 3 317. */
export function unitCostTenThousandths(totalCents: Cents, quantity: number): number {
  assertCents(totalCents)
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error(`Quantité invalide : ${quantity}`)
  return Math.round((totalCents * 100) / quantity)
}

const unitFormatter = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })

/** 3 317 → « 0,3317 € » ; 6 500 → « 0,65 € » (2 à 4 décimales). */
export function formatUnitCost(tenThousandths: number): string {
  return `${formatUnitAmount(tenThousandths)} €`
}

/** 3 317 → « 0,3317 » : prix unitaire sans symbole (case de saisie). */
export function formatUnitAmount(tenThousandths: number): string {
  return unitFormatter.format(tenThousandths / 10_000).replace(/[  ]/g, ' ')
}

/** Prix unitaire d'un lot, prêt à afficher : 199 c pour 6 → « 0,3317 € ». */
export function unitCostLabel(totalCents: Cents, quantity: number): string {
  return formatUnitCost(unitCostTenThousandths(totalCents, quantity))
}

/** Valeur CSV du prix unitaire : « 0,3317 » (4 décimales fixes, virgule). */
export function csvUnitCost(tenThousandths: number): string {
  const sign = tenThousandths < 0 ? '-' : ''
  const abs = Math.abs(tenThousandths)
  return `${sign}${Math.floor(abs / 10_000)},${String(abs % 10_000).padStart(4, '0')}`
}

export const isActivePurchase = (p: Pick<Purchase, 'cancelled_at'>) => p.cancelled_at === null

/** Total dépensé (achats annulés exclus). */
export function totalSpent(purchases: readonly Purchase[]): Cents {
  return sumCents(purchases.filter(isActivePurchase).map((p) => p.total_ttc_cents))
}

/** Achats payés sur une période (date d'achat incluse, achats annulés exclus). */
export function purchasesTotal(
  purchases: readonly Pick<Purchase, 'purchase_date' | 'total_ttc_cents' | 'cancelled_at'>[],
  from: string,
  to: string,
): Cents {
  return sumCents(
    purchases.filter((p) => isActivePurchase(p) && p.purchase_date >= from && p.purchase_date <= to).map((p) => p.total_ttc_cents),
  )
}

/** Tri d'affichage : plus récent d'abord (date d'achat, puis heure de saisie). */
export function sortPurchases(purchases: readonly Purchase[]): Purchase[] {
  return [...purchases].sort(
    (a, b) => b.purchase_date.localeCompare(a.purchase_date) || b.created_at.localeCompare(a.created_at),
  )
}

export type ProductCost = {
  key: string
  name: string
  purchaseCount: number
  totalQuantity: number
  totalCents: Cents
  /** Coût unitaire moyen pondéré (total ÷ quantité totale), en dix-millièmes d'euro. */
  averageUnit: number
  /** Coût unitaire du dernier achat, en dix-millièmes d'euro. */
  lastUnit: number
  lastDate: string
  lastSupplier: string | null
}

/**
 * Coût réel par article : regroupe les achats non annulés par nom (casse et accents ignorés),
 * avec le dernier prix unitaire payé et la moyenne pondérée par les quantités.
 */
export function costByProduct(purchases: readonly Purchase[]): ProductCost[] {
  const groups = new Map<string, Purchase[]>()
  for (const p of sortPurchases(purchases.filter(isActivePurchase))) {
    const key = normalizeText(p.product_name)
    groups.set(key, [...(groups.get(key) ?? []), p])
  }
  return [...groups.entries()]
    .map(([key, list]) => {
      const last = list[0]!
      const totalCents = sumCents(list.map((p) => p.total_ttc_cents))
      const totalQuantity = list.reduce((s, p) => s + p.quantity, 0)
      return {
        key,
        name: last.product_name.trim(),
        purchaseCount: list.length,
        totalQuantity,
        totalCents,
        averageUnit: unitCostTenThousandths(totalCents, totalQuantity),
        lastUnit: unitCostTenThousandths(last.total_ttc_cents, last.quantity),
        lastDate: last.purchase_date,
        lastSupplier: last.supplier,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
}

/** Noms déjà utilisés (suggestions de saisie), dans leur dernière écriture. */
export function knownProductNames(purchases: readonly Purchase[]): string[] {
  return costByProduct(purchases).map((c) => c.name)
}

export function knownSuppliers(purchases: readonly Purchase[]): string[] {
  const seen = new Map<string, string>()
  for (const p of sortPurchases(purchases)) {
    const s = p.supplier?.trim()
    if (s && !seen.has(normalizeText(s))) seen.set(normalizeText(s), s)
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'fr'))
}

// Saisie : prix unitaire × quantité ---------------------------------------------------------------

/** Total TTC d'un achat saisi au prix unitaire : 1,79 € × 24 = 42,96 €. */
export function purchaseTotal(unitCents: Cents, quantity: number): Cents {
  assertCents(unitCents)
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error(`Quantité invalide : ${quantity}`)
  return unitCents * quantity
}

/**
 * Prix unitaire à pré-remplir pour modifier un achat. `exact` = faux quand le total enregistré
 * ne tombe pas juste au centime (ancien achat saisi au total : 11,99 € pour 24) : on garde alors
 * le total tel quel tant que le prix ou la quantité ne sont pas modifiés.
 */
export function unitPriceFromTotal(totalCents: Cents, quantity: number): { unitCents: Cents; exact: boolean } {
  return { unitCents: Math.round(totalCents / quantity), exact: totalCents % quantity === 0 }
}

// Regroupement du stock par type ------------------------------------------------------------------

const STOCK_KEYWORDS: ReadonlyArray<{ item: string; words: readonly string[] }> = [
  { item: 'canettes', words: ['canette', 'cannette', 'canettes', 'cannettes'] },
  { item: 'bouteilles', words: ['bouteille', 'bouteilles'] },
  { item: 'pains burger', words: ['pain', 'pains', 'bun', 'buns'] },
  { item: 'emballages', words: ['emballage', 'emballages', 'barquette', 'barquettes', 'sachet', 'sachets', 'boite', 'boites', 'sac', 'sacs'] },
]

/**
 * Article de stock proposé pour un achat, quelle que soit la marque : d'abord le dernier achat
 * du même produit, sinon un mot du nom (« Bouteille 7Up » → Bouteilles, « Canette Coca » → Canettes).
 */
export function suggestStockItem(
  productName: string,
  items: ReadonlyArray<{ id: string; name: string }>,
  history: ReadonlyArray<Pick<Purchase, 'product_name' | 'stock_item_id' | 'purchase_date' | 'created_at'>>,
): string | null {
  const key = normalizeText(productName)
  if (key === '') return null
  const previous = [...history]
    .filter((p) => normalizeText(p.product_name) === key && p.stock_item_id !== null)
    .sort((a, b) => b.purchase_date.localeCompare(a.purchase_date) || b.created_at.localeCompare(a.created_at))[0]
  if (previous && items.some((i) => i.id === previous.stock_item_id)) return previous.stock_item_id
  const words = key.split(/[^a-z0-9]+/)
  for (const { item, words: keys } of STOCK_KEYWORDS) {
    if (keys.some((k) => words.includes(k))) return items.find((i) => normalizeText(i.name) === item)?.id ?? null
  }
  return null
}

// Vision annuelle -----------------------------------------------------------------------------------

/** Total payé par mois d'une année (achats annulés exclus) : 12 montants, janvier en premier. */
export function monthlyTotals(purchases: readonly Pick<Purchase, 'purchase_date' | 'total_ttc_cents' | 'cancelled_at'>[], year: string): Cents[] {
  const totals = Array.from({ length: 12 }, () => 0)
  for (const p of purchases) {
    if (p.cancelled_at !== null || p.purchase_date.slice(0, 4) !== year) continue
    totals[Number(p.purchase_date.slice(5, 7)) - 1]! += p.total_ttc_cents
  }
  return totals
}

// Produits habituels (« Mes produits ») ------------------------------------------------------

export type PurchasePreset = {
  id: string
  name: string
  /** Prix TTC unitaire habituel (celui du dernier achat, ou saisi dans « Mes produits »). */
  unitCents: Cents
  stockItemId: string | null
  supplier: string | null
}

export type PurchaseProductRow = {
  id: string
  name: string
  unit_price_cents: Cents
  stock_item_id: string | null
  supplier: string | null
  active: boolean
}

/** Produits proposés dans « Produit habituel » : les produits actifs de « Mes produits », par nom. */
export function presetsFromProducts(products: readonly PurchaseProductRow[]): PurchasePreset[] {
  return products
    .filter((p) => p.active)
    .map((p) => ({ id: p.id, name: p.name.trim(), unitCents: p.unit_price_cents, stockItemId: p.stock_item_id, supplier: p.supplier }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
}

/** Produit habituel correspondant à un nom saisi (casse et accents ignorés), ou null. */
export function findPreset<T extends { name: string }>(presets: readonly T[], name: string): T | null {
  const key = normalizeText(name)
  return key === '' ? null : (presets.find((p) => normalizeText(p.name) === key) ?? null)
}

export type ProductUpsert =
  | { kind: 'insert'; name: string; unit_price_cents: Cents; stock_item_id: string | null; supplier: string | null }
  | { kind: 'update'; id: string; unit_price_cents: Cents; stock_item_id: string | null; supplier: string | null; active: true }

/**
 * Ce qu'un achat apprend à « Mes produits » : le produit de même nom (casse et accents ignorés) prend
 * le prix unitaire, le stock et le fournisseur de cet achat (et redevient actif) ; sinon il est créé.
 * Le fournisseur connu est gardé si l'achat n'en indique pas.
 */
export function learnFromPurchase(
  products: readonly PurchaseProductRow[],
  purchase: { product_name: string; total_ttc_cents: Cents; quantity: number; stock_item_id: string | null; supplier: string | null },
): ProductUpsert {
  const unit = Math.max(1, unitPriceFromTotal(purchase.total_ttc_cents, purchase.quantity).unitCents)
  const existing = findPreset(products, purchase.product_name)
  if (existing) {
    return {
      kind: 'update',
      id: existing.id,
      unit_price_cents: unit,
      stock_item_id: purchase.stock_item_id,
      supplier: purchase.supplier ?? existing.supplier,
      active: true,
    }
  }
  return { kind: 'insert', name: purchase.product_name.trim(), unit_price_cents: unit, stock_item_id: purchase.stock_item_id, supplier: purchase.supplier }
}

// Saisie « comme sur le ticket » ------------------------------------------------------------------

/** Case remplie par le gérant : prix à l'unité, ou total de la ligne du ticket. */
export type PriceSource = 'unit' | 'total'

/** Total payé : prix unitaire × quantité, ou total de la ligne tel qu'écrit sur le ticket. */
export function totalFromPrice(source: PriceSource, priceCents: Cents, quantity: number): Cents {
  return source === 'unit' ? purchaseTotal(priceCents, quantity) : priceCents
}

/**
 * Texte de l'autre case, calculée : le total (« 17,90 ») si on a saisi le prix unitaire,
 * le prix unitaire (« 0,5413 », 2 à 4 décimales) si on a saisi le total.
 */
export function linkedPriceText(source: PriceSource, priceCents: Cents, quantity: number): string {
  if (source === 'unit') {
    const total = purchaseTotal(priceCents, quantity)
    return `${Math.floor(total / 100)},${String(total % 100).padStart(2, '0')}`
  }
  return formatUnitAmount(unitCostTenThousandths(priceCents, quantity))
}
