import type { ComputedLine, OrderPayload, PaymentLine } from '@/domain/order'
import { orderLinesForSave } from '@/domain/order'
import type { DayOrder } from '@/domain/sync'
import type { Tables } from '@/types/database'
import { unwrap } from './result'
import { supabase } from './supabase'

export type SalesDay = Tables<'sales_days'>
export type PaymentMethod = Tables<'payment_methods'>
export type Platform = Tables<'platforms'>
export type Settings = Tables<'settings'>
export type VatRate = Tables<'vat_rates'>

export type EntryReference = {
  settings: Settings
  paymentMethods: PaymentMethod[]
  platforms: Platform[]
  vatRates: VatRate[]
}

export type DayData = {
  day: SalesDay | null
  orders: DayOrder[]
}

/** Données de référence de la saisie : paramètres, moyens de paiement, plateformes, taux de TVA. */
export async function fetchEntryReference(): Promise<EntryReference> {
  const [settings, paymentMethods, platforms, vatRates] = await Promise.all([
    supabase.from('settings').select('*').single(),
    supabase.from('payment_methods').select('*').order('sort_order'),
    supabase.from('platforms').select('*'),
    supabase.from('vat_rates').select('*'),
  ])
  return {
    settings: unwrap(settings),
    paymentMethods: unwrap(paymentMethods),
    platforms: unwrap(platforms),
    vatRates: unwrap(vatRates),
  }
}

/** Journée et ses commandes (lignes + paiements). */
export async function fetchDay(serviceDate: string): Promise<DayData> {
  const day = unwrap(await supabase.from('sales_days').select('*').eq('service_date', serviceDate).maybeSingle())
  if (!day) return { day: null, orders: [] }

  const rows = unwrap(
    await supabase
      .from('orders')
      .select('*, order_lines(*), payments(*)')
      .eq('sales_day_id', day.id)
      .order('created_at'),
  )

  const orders: DayOrder[] = rows.map((row) => ({
    createdAt: row.created_at,
    order: {
      id: row.id,
      entry_mode: row.entry_mode,
      service_mode: row.service_mode,
      channel: row.channel,
      status: row.status,
      note: row.note,
    },
    lines: [...row.order_lines]
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.product_name.localeCompare(b.product_name, 'fr'))
      .map(
        (l): ComputedLine => ({
          id: l.id,
          parent_line_id: l.parent_line_id,
          line_type: l.line_type,
          product_id: l.product_id,
          variant_id: l.variant_id,
          variant_name: l.variant_name,
          offer_id: l.offer_id,
          product_name: l.product_name,
          quantity: l.quantity,
          is_menu: l.is_menu,
          unit_price_cents: l.unit_price_cents,
          menu_supplement_cents: l.menu_supplement_cents,
          vat_rate_bp: l.vat_rate_bp,
          total_ttc_cents: l.total_ttc_cents,
          total_ht_cents: l.total_ht_cents,
          total_vat_cents: l.total_vat_cents,
          catalog_value_cents: l.catalog_value_cents,
        }),
      ),
    payments: row.payments.map(
      (p): PaymentLine => ({ id: p.id, payment_method_id: p.payment_method_id, amount_cents: p.amount_cents }),
    ),
  }))

  return { day, orders }
}

/** Enregistre une commande complète en une transaction (idempotent : mêmes UUID → même résultat). */
export async function saveOrder(serviceDate: string, payload: OrderPayload): Promise<void> {
  unwrap(
    await supabase.rpc('save_order', {
      p_service_date: serviceDate,
      p_order: { ...payload.order, source: 'manual' },
      p_lines: orderLinesForSave(payload.lines),
      p_payments: payload.payments,
    }),
  )
}

export async function deleteOrder(orderId: string): Promise<void> {
  unwrap(await supabase.from('orders').delete().eq('id', orderId))
}
