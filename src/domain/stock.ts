/**
 * Suivi de stock volontairement simple : seuls quelques articles (pains burger, canettes,
 * bouteilles, emballages) sont suivis.
 *
 * Stock = dernier inventaire + achats − sorties automatiques ± ajustements, en comptant tout
 * ce qui est daté du jour de l'inventaire ou après (inventaire = compté avant le service
 * et avant de ranger les achats du jour).
 *
 * Sorties automatiques : chaque produit vendu retire `units` × quantité selon les règles de
 * correspondance (catégorie ou produit ; en menu, seul ou toujours). Pour un même article de
 * stock, les règles d'un produit remplacent celles de sa catégorie.
 */
import type { LineType } from './order'

export type StockRuleScope = 'all' | 'menu' | 'single'

export const STOCK_SCOPE_LABELS: Record<StockRuleScope, string> = {
  all: 'Toujours',
  menu: 'En menu',
  single: 'Seul (hors menu)',
}

export type StockRule = {
  id: string
  stock_item_id: string
  category_id: string | null
  product_id: string | null
  applies_to: StockRuleScope
  units: number
}

/** Quantités vendues (somme par jour, produit, menu ou non, type de ligne). */
export type StockSale = {
  service_date: string
  product_id: string
  category_id: string | null
  is_menu: boolean
  line_type: LineType
  quantity: number
}

/** Produits réellement sortis : ventes, offerts et offres promo. Une annulation ne sort rien. */
export const CONSUMING_LINE_TYPES: readonly LineType[] = ['sale', 'free', 'promo']

const scopeMatches = (scope: StockRuleScope, isMenu: boolean) =>
  scope === 'all' || (scope === 'menu' ? isMenu : !isMenu)

/** Règles qui s'appliquent à une vente pour un article de stock (règles produit prioritaires). */
export function matchingRules(sale: Pick<StockSale, 'product_id' | 'category_id' | 'is_menu'>, rules: readonly StockRule[], itemId: string): StockRule[] {
  const forItem = rules.filter((r) => r.stock_item_id === itemId)
  const productRules = forItem.filter((r) => r.product_id === sale.product_id)
  const candidates = productRules.length > 0 ? productRules : forItem.filter((r) => r.category_id !== null && r.category_id === sale.category_id)
  return candidates.filter((r) => scopeMatches(r.applies_to, sale.is_menu))
}

/** Unités d'un article retirées par une ligne de ventes (0 si aucune règle ou ligne non consommatrice). */
export function unitsForSale(sale: StockSale, rules: readonly StockRule[], itemId: string): number {
  if (!CONSUMING_LINE_TYPES.includes(sale.line_type)) return 0
  return matchingRules(sale, rules, itemId).reduce((s, r) => s + r.units * sale.quantity, 0)
}

export type RuleUsage = { rule: StockRule; soldQuantity: number; units: number }

/** Détail des sorties d'un article par règle (pour expliquer le calcul). */
export function consumptionByRule(sales: readonly StockSale[], rules: readonly StockRule[], itemId: string): RuleUsage[] {
  const usage = new Map<string, RuleUsage>()
  for (const sale of sales) {
    if (!CONSUMING_LINE_TYPES.includes(sale.line_type)) continue
    for (const rule of matchingRules(sale, rules, itemId)) {
      const u = usage.get(rule.id) ?? { rule, soldQuantity: 0, units: 0 }
      u.soldQuantity += sale.quantity
      u.units += rule.units * sale.quantity
      usage.set(rule.id, u)
    }
  }
  return [...usage.values()]
}

export function totalConsumption(sales: readonly StockSale[], rules: readonly StockRule[], itemId: string): number {
  return sales.reduce((s, sale) => s + unitsForSale(sale, rules, itemId), 0)
}

export type StockMovement = {
  id: string
  stock_item_id: string
  movement_date: string
  kind: 'inventory' | 'adjustment'
  quantity: number
  reason: string | null
  created_at: string
}

export type StockPurchase = { stock_item_id: string | null; purchase_date: string; quantity: number; cancelled_at: string | null }

/** Dernier inventaire d'un article (date, puis heure de saisie). */
export function latestInventory(movements: readonly StockMovement[], itemId: string): StockMovement | null {
  return (
    movements
      .filter((m) => m.stock_item_id === itemId && m.kind === 'inventory')
      .sort((a, b) => b.movement_date.localeCompare(a.movement_date) || b.created_at.localeCompare(a.created_at))[0] ?? null
  )
}

export type StockLevel = {
  /** null tant qu'aucun inventaire de départ n'a été saisi. */
  inventory: StockMovement | null
  purchased: number
  consumed: number
  adjusted: number
  current: number | null
}

export function stockLevel(input: {
  itemId: string
  movements: readonly StockMovement[]
  purchases: readonly StockPurchase[]
  sales: readonly StockSale[]
  rules: readonly StockRule[]
}): StockLevel {
  const { itemId } = input
  const inventory = latestInventory(input.movements, itemId)
  if (!inventory) return { inventory: null, purchased: 0, consumed: 0, adjusted: 0, current: null }
  const from = inventory.movement_date
  const purchased = input.purchases
    .filter((p) => p.stock_item_id === itemId && p.cancelled_at === null && p.purchase_date >= from)
    .reduce((s, p) => s + p.quantity, 0)
  const consumed = totalConsumption(input.sales.filter((s) => s.service_date >= from), input.rules, itemId)
  // Ajustements postérieurs à l'inventaire (même jour : seulement ceux saisis après lui).
  const adjusted = input.movements
    .filter(
      (m) =>
        m.stock_item_id === itemId &&
        m.kind === 'adjustment' &&
        (m.movement_date > from || (m.movement_date === from && m.created_at > inventory.created_at)),
    )
    .reduce((s, m) => s + m.quantity, 0)
  return { inventory, purchased, consumed, adjusted, current: inventory.quantity + purchased - consumed + adjusted }
}

/** Date la plus ancienne dont les ventes sont utiles (dernier inventaire le plus ancien). */
export function salesNeededFrom(movements: readonly StockMovement[], itemIds: readonly string[]): string | null {
  const dates = itemIds.map((id) => latestInventory(movements, id)?.movement_date).filter((d): d is string => !!d)
  return dates.length === 0 ? null : dates.sort()[0]!
}
