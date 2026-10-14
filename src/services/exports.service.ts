import type { Tables } from '@/types/database'
import { unwrap } from './result'
import { supabase } from './supabase'

const PAGE = 1000

/** Lit toutes les lignes d'une requête par pages de 1 000 (limite de l'API Supabase). */
async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = []
  for (let start = 0; ; start += PAGE) {
    const rows = unwrap(await page(start, start + PAGE - 1))
    out.push(...rows)
    if (rows.length < PAGE) return out
  }
}

type OrderLineExport = Pick<
  Tables<'order_lines'>,
  | 'id'
  | 'parent_line_id'
  | 'line_type'
  | 'product_name'
  | 'variant_name'
  | 'quantity'
  | 'is_menu'
  | 'unit_price_cents'
  | 'menu_supplement_cents'
  | 'vat_rate_bp'
  | 'total_ttc_cents'
  | 'total_ht_cents'
  | 'total_vat_cents'
  | 'catalog_value_cents'
>

export type ExportOrderRow = Pick<
  Tables<'orders'>,
  'id' | 'created_at' | 'entry_mode' | 'service_mode' | 'channel' | 'status' | 'note'
> & { sales_days: { service_date: string }; order_lines: OrderLineExport[] }

export type ExportData = {
  orders: ExportOrderRow[]
  days: Tables<'sales_days'>[]
  summaries: Tables<'v_day_summary'>[]
  vat: Tables<'v_vat_by_rate'>[]
  payments: Tables<'v_day_payments'>[]
  adjustments: Array<Tables<'adjustments'> & { sales_days: { service_date: string } }>
  payouts: Array<Tables<'platform_payouts'> & { platforms: { name: string } | null }>
  purchases: Tables<'purchases'>[]
  paymentMethods: Tables<'payment_methods'>[]
  profileNames: Map<string, string>
  settings: Tables<'settings'>
}

/** Toutes les données comptables d'une période (bornes incluses). */
export async function fetchExportData(from: string, to: string): Promise<ExportData> {
  const [orders, days, summaries, vat, payments, adjustments, payouts, purchases, paymentMethods, profiles, settings] =
    await Promise.all([
      fetchAll<ExportOrderRow>((a, b) =>
        supabase
          .from('orders')
          .select(
            'id, created_at, entry_mode, service_mode, channel, status, note, sales_days!inner(service_date), order_lines(id, parent_line_id, line_type, product_name, variant_name, quantity, is_menu, unit_price_cents, menu_supplement_cents, vat_rate_bp, total_ttc_cents, total_ht_cents, total_vat_cents, catalog_value_cents)',
          )
          .gte('sales_days.service_date', from)
          .lte('sales_days.service_date', to)
          .order('id')
          .range(a, b)
          .overrideTypes<ExportOrderRow[], { merge: false }>(),
      ),
      fetchAll((a, b) =>
        supabase.from('sales_days').select('*').gte('service_date', from).lte('service_date', to).order('service_date').range(a, b),
      ),
      fetchAll((a, b) =>
        supabase.from('v_day_summary').select('*').gte('service_date', from).lte('service_date', to).order('service_date').range(a, b),
      ),
      fetchAll((a, b) =>
        supabase
          .from('v_vat_by_rate')
          .select('*')
          .gte('service_date', from)
          .lte('service_date', to)
          .order('service_date')
          .order('vat_rate_bp')
          .range(a, b),
      ),
      fetchAll((a, b) =>
        supabase
          .from('v_day_payments')
          .select('*')
          .gte('service_date', from)
          .lte('service_date', to)
          .order('service_date')
          .order('payment_method_id')
          .range(a, b),
      ),
      fetchAll((a, b) =>
        supabase
          .from('adjustments')
          .select('*, sales_days!inner(service_date)')
          .gte('sales_days.service_date', from)
          .lte('sales_days.service_date', to)
          .order('created_at')
          .range(a, b)
          .overrideTypes<Array<Tables<'adjustments'> & { sales_days: { service_date: string } }>, { merge: false }>(),
      ),
      fetchAll((a, b) =>
        supabase
          .from('platform_payouts')
          .select('*, platforms(name)')
          .lte('period_start', to)
          .gte('period_end', from)
          .order('period_start')
          .range(a, b),
      ),
      fetchAll((a, b) =>
        supabase
          .from('purchases')
          .select('*')
          .gte('purchase_date', from)
          .lte('purchase_date', to)
          .order('purchase_date')
          .order('created_at')
          .range(a, b),
      ),
      supabase.from('payment_methods').select('*').order('sort_order'),
      supabase.from('profiles').select('id, display_name'),
      supabase.from('settings').select('*').single(),
    ])

  return {
    orders,
    days,
    summaries,
    vat,
    payments,
    adjustments,
    payouts,
    purchases,
    paymentMethods: unwrap(paymentMethods),
    profileNames: new Map(unwrap(profiles).map((p) => [p.id, p.display_name])),
    settings: unwrap(settings),
  }
}

/** Première journée jamais saisie (export de tout l'historique). */
export async function fetchFirstServiceDate(): Promise<string | null> {
  const row = unwrap(await supabase.from('sales_days').select('service_date').order('service_date').limit(1).maybeSingle())
  return row?.service_date ?? null
}
