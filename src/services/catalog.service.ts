import type { PlatformChannel, ProductKind, FormulaItemType } from '@/domain/schemas/catalog'
import type { Tables } from '@/types/database'
import { unwrap } from './result'
import { supabase } from './supabase'

export type Category = Tables<'categories'>
export type Product = Tables<'products'>
export type ProductVariant = Tables<'product_variants'>
export type Formula = Tables<'formulas'>
export type FormulaItem = Tables<'formula_items'>
export type ProductChannelPrice = Tables<'product_channel_prices'>
export type CategorySupplement = Tables<'category_supplements'>
export type Offer = Tables<'offers'>
export type PriceHistoryEntry = Tables<'price_history'>

export type CatalogData = {
  categories: Category[]
  products: Product[]
  variants: ProductVariant[]
  formulas: Formula[]
  formulaItems: FormulaItem[]
  channelPrices: ProductChannelPrice[]
  categorySupplements: CategorySupplement[]
}

// Lecture ------------------------------------------------------------------------------

export async function fetchCatalog(): Promise<CatalogData> {
  const [categories, products, variants, formulas, formulaItems, channelPrices, categorySupplements] =
    await Promise.all([
      supabase.from('categories').select('*').order('sort_order'),
      supabase.from('products').select('*').order('sort_order'),
      supabase.from('product_variants').select('*').order('sort_order'),
      supabase.from('formulas').select('*'),
      supabase.from('formula_items').select('*').order('sort_order'),
      supabase.from('product_channel_prices').select('*'),
      supabase.from('category_supplements').select('*').order('sort_order'),
    ])
  return {
    categories: unwrap(categories),
    products: unwrap(products),
    variants: unwrap(variants),
    formulas: unwrap(formulas),
    formulaItems: unwrap(formulaItems),
    channelPrices: unwrap(channelPrices),
    categorySupplements: unwrap(categorySupplements),
  }
}

export async function fetchPriceHistory(productId: string): Promise<PriceHistoryEntry[]> {
  return unwrap(
    await supabase
      .from('price_history')
      .select('*')
      .eq('product_id', productId)
      .order('valid_from', { ascending: false })
      .limit(50),
  )
}

export async function fetchOffers(): Promise<Offer[]> {
  return unwrap(await supabase.from('offers').select('*').order('starts_on', { ascending: false }))
}

// Ordre d'affichage -----------------------------------------------------------------------

export async function updateSortOrders(
  table: 'categories' | 'products' | 'product_variants',
  rows: ReadonlyArray<{ id: string; sort_order: number }>,
): Promise<void> {
  const results = await Promise.all(
    rows.map((r) => supabase.from(table).update({ sort_order: r.sort_order }).eq('id', r.id)),
  )
  for (const r of results) if (r.error) throw r.error
}

// Catégories --------------------------------------------------------------------------------

export type CategoryInput = {
  id: string
  isNew: boolean
  name: string
  active: boolean
  sort_order: number
  supplementIds: string[]
}

export async function saveCategory(input: CategoryInput, currentSupplementIds: readonly string[]): Promise<void> {
  const row = { name: input.name, active: input.active }
  if (input.isNew) {
    unwrap(await supabase.from('categories').insert({ id: input.id, ...row, sort_order: input.sort_order }))
  } else {
    unwrap(await supabase.from('categories').update(row).eq('id', input.id))
  }

  const toAdd = input.supplementIds.filter((id) => !currentSupplementIds.includes(id))
  const toRemove = currentSupplementIds.filter((id) => !input.supplementIds.includes(id))
  if (toRemove.length > 0) {
    unwrap(
      await supabase
        .from('category_supplements')
        .delete()
        .eq('category_id', input.id)
        .in('product_id', toRemove),
    )
  }
  if (toAdd.length > 0) {
    unwrap(
      await supabase.from('category_supplements').insert(
        toAdd.map((productId, i) => ({
          id: crypto.randomUUID(),
          category_id: input.id,
          product_id: productId,
          sort_order: currentSupplementIds.length + i + 1,
        })),
      ),
    )
  }
}

export async function setCategoryActive(id: string, active: boolean): Promise<void> {
  unwrap(await supabase.from('categories').update({ active }).eq('id', id))
}

// Produits ----------------------------------------------------------------------------------

export type ProductInput = {
  id: string
  isNew: boolean
  category_id: string
  name: string
  kind: ProductKind
  price_cents: number
  menu_supplement_cents: number | null
  menu_label: string | null
  active: boolean
  sort_order: number
  variants: Array<{ id: string; name: string; active: boolean; isNew: boolean; sort_order: number }>
  formula: {
    description: string
    items: Array<{ id: string; label: string; quantity: number; item_type: FormulaItemType; sort_order: number }>
  } | null
  channelPrices: Record<PlatformChannel, { price_cents: number; menu_supplement_cents: number | null } | null>
}

/**
 * Enregistre un produit et ses dépendances (variantes, composition, prix par canal).
 * Les variantes existantes ne sont jamais supprimées : on les désactive.
 */
export async function saveProduct(input: ProductInput, existingChannels: readonly PlatformChannel[]): Promise<void> {
  const row = {
    category_id: input.category_id,
    name: input.name,
    kind: input.kind,
    price_cents: input.price_cents,
    menu_supplement_cents: input.menu_supplement_cents,
    menu_label: input.menu_label,
    active: input.active,
  }
  if (input.isNew) {
    unwrap(await supabase.from('products').insert({ id: input.id, ...row, sort_order: input.sort_order }))
  } else {
    unwrap(await supabase.from('products').update(row).eq('id', input.id))
  }

  // Variantes
  const newVariants = input.variants.filter((v) => v.isNew)
  if (newVariants.length > 0) {
    unwrap(
      await supabase.from('product_variants').insert(
        newVariants.map((v) => ({ id: v.id, product_id: input.id, name: v.name, active: v.active, sort_order: v.sort_order })),
      ),
    )
  }
  const updates = await Promise.all(
    input.variants
      .filter((v) => !v.isNew)
      .map((v) =>
        supabase.from('product_variants').update({ name: v.name, active: v.active, sort_order: v.sort_order }).eq('id', v.id),
      ),
  )
  for (const u of updates) if (u.error) throw u.error

  // Composition de la formule (description + éléments remplacés en bloc)
  if (input.kind === 'formula' && input.formula) {
    const formula = unwrap(
      await supabase
        .from('formulas')
        .upsert({ product_id: input.id, description: input.formula.description }, { onConflict: 'product_id' })
        .select('id')
        .single(),
    )
    unwrap(await supabase.from('formula_items').delete().eq('formula_id', formula.id))
    if (input.formula.items.length > 0) {
      unwrap(
        await supabase
          .from('formula_items')
          .insert(input.formula.items.map((item) => ({ ...item, formula_id: formula.id }))),
      )
    }
  }

  // Prix par canal
  for (const channel of Object.keys(input.channelPrices) as PlatformChannel[]) {
    const price = input.channelPrices[channel]
    if (price) {
      unwrap(
        await supabase
          .from('product_channel_prices')
          .upsert({ product_id: input.id, channel, ...price }, { onConflict: 'product_id,channel' }),
      )
    } else if (existingChannels.includes(channel)) {
      unwrap(await supabase.from('product_channel_prices').delete().eq('product_id', input.id).eq('channel', channel))
    }
  }
}

export async function setProductActive(id: string, active: boolean): Promise<void> {
  unwrap(await supabase.from('products').update({ active }).eq('id', id))
}

// Offres --------------------------------------------------------------------------------------

export type OfferInput = {
  id: string
  isNew: boolean
  name: string
  description: string
  condition: string
  price_cents: number
  starts_on: string
  ends_on: string
  active: boolean
}

export async function saveOffer({ id, isNew, ...fields }: OfferInput): Promise<void> {
  if (isNew) unwrap(await supabase.from('offers').insert({ id, ...fields }))
  else unwrap(await supabase.from('offers').update(fields).eq('id', id))
}
