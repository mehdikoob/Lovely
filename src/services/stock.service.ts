import { salesNeededFrom, type StockRuleScope, type StockSale } from '@/domain/stock'
import type { Tables } from '@/types/database'
import { fetchAll, unwrap } from './result'
import { supabase } from './supabase'

export type StockItem = Tables<'stock_items'>
export type StockRuleRow = Tables<'stock_rules'>
export type StockMovementRow = Tables<'stock_movements'>
export type StockPurchaseRow = Pick<Tables<'purchases'>, 'stock_item_id' | 'purchase_date' | 'quantity' | 'cancelled_at'>

export type StockData = {
  items: StockItem[]
  rules: StockRuleRow[]
  movements: StockMovementRow[]
  purchases: StockPurchaseRow[]
  sales: StockSale[]
}

/** Articles suivis, règles, inventaires/ajustements, achats et ventes depuis le plus ancien inventaire utile. */
export async function fetchStockData(): Promise<StockData> {
  const [items, rules, movements] = await Promise.all([
    supabase.from('stock_items').select('*').order('sort_order'),
    supabase.from('stock_rules').select('*').order('created_at'),
    supabase.from('stock_movements').select('*').order('movement_date').order('created_at'),
  ])
  const itemRows = unwrap(items).filter((i) => i.active)
  const movementRows = unwrap(movements)
  const from = salesNeededFrom(movementRows, itemRows.map((i) => i.id))
  if (from === null) {
    return { items: itemRows, rules: unwrap(rules), movements: movementRows, purchases: [], sales: [] }
  }

  const [purchases, sales] = await Promise.all([
    fetchAll((a, b) =>
      supabase
        .from('purchases')
        .select('stock_item_id, purchase_date, quantity, cancelled_at')
        .not('stock_item_id', 'is', null)
        .gte('purchase_date', from)
        .order('purchase_date')
        .range(a, b),
    ),
    fetchAll((a, b) =>
      supabase
        .from('v_stock_sales')
        .select('*')
        .gte('service_date', from)
        .order('service_date')
        .order('product_id')
        .order('is_menu')
        .order('line_type')
        .range(a, b),
    ),
  ])

  return {
    items: itemRows,
    rules: unwrap(rules),
    movements: movementRows,
    purchases,
    sales: sales.map((s) => ({
      service_date: s.service_date!,
      product_id: s.product_id!,
      category_id: s.category_id,
      is_menu: s.is_menu ?? false,
      line_type: s.line_type!,
      quantity: Number(s.quantity ?? 0),
    })),
  }
}

export type StockMovementInput = {
  stock_item_id: string
  movement_date: string
  kind: 'inventory' | 'adjustment'
  quantity: number
  reason: string | null
}

/** Inventaire ou ajustement : ajout seul. */
export async function addStockMovement(input: StockMovementInput): Promise<void> {
  unwrap(await supabase.from('stock_movements').insert({ id: crypto.randomUUID(), ...input }))
}

export type StockRuleInput = {
  stock_item_id: string
  category_id: string | null
  product_id: string | null
  applies_to: StockRuleScope
  units: number
}

export async function addStockRule(input: StockRuleInput): Promise<void> {
  unwrap(await supabase.from('stock_rules').insert({ id: crypto.randomUUID(), ...input }))
}

/** Retire une règle de correspondance (paramétrage, audité). */
export async function deleteStockRule(id: string): Promise<void> {
  unwrap(await supabase.from('stock_rules').delete().eq('id', id))
}

/** Articles suivis seulement (liaison d'un achat à un article de stock). */
export async function fetchStockItems(): Promise<StockItem[]> {
  return unwrap(await supabase.from('stock_items').select('*').eq('active', true).order('sort_order'))
}
