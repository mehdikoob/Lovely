/**
 * Suivi de stock volontairement simple : seuls quelques articles (pains burger, canettes,
 * bouteilles, emballages) sont suivis.
 *
 * Stock théorique = inventaire précédent + achats − sorties automatiques ± ajustements, en comptant
 * tout ce qui est daté du jour de l'inventaire ou après (inventaire = compté avant le service
 * et avant de ranger les achats du jour). Écart = stock réel (dernier inventaire) − théorique.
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
  /** Dernier inventaire ; null sans inventaire (départ à 0). */
  inventory: StockMovement | null
  purchased: number
  consumed: number
  adjusted: number
  current: number
}

type StockData = {
  itemId: string
  movements: readonly StockMovement[]
  purchases: readonly StockPurchase[]
  sales: readonly StockSale[]
  rules: readonly StockRule[]
}

/** Inventaires d'un article, du plus récent au plus ancien. */
function inventories(movements: readonly StockMovement[], itemId: string): StockMovement[] {
  return movements
    .filter((m) => m.stock_item_id === itemId && m.kind === 'inventory')
    .sort((a, b) => b.movement_date.localeCompare(a.movement_date) || b.created_at.localeCompare(a.created_at))
}

/** Un mouvement daté se place-t-il après un inventaire ? (même jour : selon l'heure de saisie). */
const afterInventory = (m: Pick<StockMovement, 'movement_date' | 'created_at'>, inv: StockMovement) =>
  m.movement_date > inv.movement_date || (m.movement_date === inv.movement_date && m.created_at > inv.created_at)

export type StockFlows = { purchased: number; consumed: number; adjusted: number }

/**
 * Entrées et sorties entre un inventaire et le suivant (ou jusqu'à aujourd'hui si `end` est null).
 * Un inventaire est compté avant le service : les achats et ventes de son jour sont après lui.
 */
function flowsBetween(data: StockData, start: StockMovement, end: StockMovement | null): StockFlows {
  const { itemId } = data
  const inWindow = (date: string) => date >= start.movement_date && (end === null || date < end.movement_date)
  const purchased = data.purchases
    .filter((p) => p.stock_item_id === itemId && p.cancelled_at === null && inWindow(p.purchase_date))
    .reduce((s, p) => s + p.quantity, 0)
  const consumed = totalConsumption(data.sales.filter((sale) => inWindow(sale.service_date)), data.rules, itemId)
  const adjusted = data.movements
    .filter(
      (m) =>
        m.stock_item_id === itemId &&
        m.kind === 'adjustment' &&
        afterInventory(m, start) &&
        (end === null || !afterInventory(m, end)),
    )
    .reduce((s, m) => s + m.quantity, 0)
  return { purchased, consumed, adjusted }
}

/** Point de départ quand aucun inventaire ne précède : stock 0 avant toute saisie (tous les mouvements comptent). */
function zeroStart(itemId: string): StockMovement {
  return { id: 'depart', stock_item_id: itemId, movement_date: '0000-01-01', kind: 'inventory', quantity: 0, reason: null, created_at: '' }
}

/** Stock estimé aujourd'hui : dernier inventaire (ou 0 sans inventaire) + entrées − sorties ± ajustements depuis. */
export function stockLevel(input: StockData): StockLevel {
  const inventory = latestInventory(input.movements, input.itemId)
  const f = flowsBetween(input, inventory ?? zeroStart(input.itemId), null)
  return { inventory, ...f, current: (inventory?.quantity ?? 0) + f.purchased - f.consumed + f.adjusted }
}

export type InventoryGap = {
  /** Dernier inventaire : le stock réel. null s'il n'y en a encore aucun. */
  latest: StockMovement | null
  /** Inventaire précédent : stock de départ du théorique. null = départ à 0 (aucun inventaire avant). */
  previous: StockMovement | null
  /** Entrées et sorties retenues pour le théorique. */
  flows: StockFlows
  /**
   * Stock théorique = stock de départ + entrées − sorties ± ajustements :
   * au jour du dernier inventaire s'il y en a un (pour l'écart), sinon aujourd'hui.
   */
  theoretical: number
  real: number | null
  /** Écart = réel − théorique (négatif : manque ; positif : surplus). */
  gap: number | null
  /** Stock estimé aujourd'hui, depuis le dernier inventaire (pour le détail). */
  estimatedNow: StockLevel
}

/** Écart du dernier inventaire : combien le système pensait qu'il restait, combien il y en avait vraiment. */
export function inventoryGap(input: StockData): InventoryGap {
  const [latest = null, previous = null] = inventories(input.movements, input.itemId)
  const estimatedNow = stockLevel(input)
  const start = previous ?? zeroStart(input.itemId)
  const flows = flowsBetween(input, start, latest)
  const theoretical = start.quantity + flows.purchased - flows.consumed + flows.adjusted
  if (!latest) return { latest, previous, flows, theoretical, real: null, gap: null, estimatedNow }
  return { latest, previous, flows, theoretical, real: latest.quantity, gap: latest.quantity - theoretical, estimatedNow }
}

/**
 * Date la plus ancienne dont les ventes et achats sont utiles : l'avant-dernier inventaire de chaque
 * article ; null = depuis le début (un article sans inventaire précédent part de 0).
 */
export function salesNeededFrom(movements: readonly StockMovement[], itemIds: readonly string[]): string | null {
  const dates = itemIds.map((id) => inventories(movements, id)[1]?.movement_date ?? null)
  if (dates.length === 0 || dates.some((d) => d === null)) return null
  return (dates as string[]).sort()[0]!
}
