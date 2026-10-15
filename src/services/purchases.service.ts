import type { Tables } from '@/types/database'
import type { ProductUpsert } from '@/domain/purchases'
import { unwrap } from './result'
import { supabase } from './supabase'

export type PurchaseRow = Tables<'purchases'>

/** Tous les achats (annulés compris), du plus récent au plus ancien. */
export async function fetchPurchases(): Promise<PurchaseRow[]> {
  return unwrap(
    await supabase
      .from('purchases')
      .select('*')
      .order('purchase_date', { ascending: false })
      .order('created_at', { ascending: false }),
  )
}

export type PurchaseInput = {
  id: string
  isNew: boolean
  purchase_date: string
  product_name: string
  supplier: string | null
  total_ttc_cents: number
  quantity: number
  note: string | null
  stock_item_id: string | null
}

export async function savePurchase({ id, isNew, ...fields }: PurchaseInput): Promise<void> {
  if (isNew) unwrap(await supabase.from('purchases').insert({ id, ...fields }))
  else unwrap(await supabase.from('purchases').update(fields).eq('id', id))
}

/** Annule (ou rétablit) un achat : jamais de suppression. */
export async function setPurchaseCancelled(id: string, cancelled: boolean): Promise<void> {
  unwrap(
    await supabase
      .from('purchases')
      .update({ cancelled_at: cancelled ? new Date().toISOString() : null })
      .eq('id', id),
  )
}

// « Mes produits » ------------------------------------------------------------------------------

export type PurchaseProduct = Tables<'purchase_products'>

/** Tous les produits habituels (retirés compris, pour pouvoir les réactiver), par nom. */
export async function fetchPurchaseProducts(): Promise<PurchaseProduct[]> {
  return unwrap(await supabase.from('purchase_products').select('*').order('name'))
}

export type PurchaseProductInput = {
  id: string
  isNew: boolean
  name: string
  unit_price_cents: number
  stock_item_id: string | null
  supplier: string | null
  active: boolean
}

export async function savePurchaseProduct({ id, isNew, ...fields }: PurchaseProductInput): Promise<void> {
  if (isNew) unwrap(await supabase.from('purchase_products').insert({ id, ...fields }))
  else unwrap(await supabase.from('purchase_products').update(fields).eq('id', id))
}

/** Applique ce qu'un achat apprend à « Mes produits » (voir learnFromPurchase). */
export async function applyProductUpsert(upsert: ProductUpsert): Promise<void> {
  if (upsert.kind === 'insert') {
    const { kind: _kind, ...fields } = upsert
    unwrap(await supabase.from('purchase_products').insert({ id: crypto.randomUUID(), ...fields }))
  } else {
    const { kind: _kind, id, ...fields } = upsert
    unwrap(await supabase.from('purchase_products').update(fields).eq('id', id))
  }
}
