import type { Tables } from '@/types/database'
import { unwrap } from './result'
import { supabase } from './supabase'

export type DashboardData = {
  summaries: Tables<'v_day_summary'>[]
  vat: Tables<'v_vat_by_rate'>[]
  orderSales: Tables<'v_order_sales'>[]
  payments: Tables<'v_day_payments'>[]
  products: Tables<'v_product_sales'>[]
  days: Tables<'sales_days'>[]
  /** Achats et charges : résultat financier (Ventes − (Achats + Charges)). */
  purchases: Pick<Tables<'purchases'>, 'purchase_date' | 'total_ttc_cents' | 'cancelled_at'>[]
  charges: Tables<'charges'>[]
  /** Première journée jamais saisie (mise en service de l'outil). */
  firstServiceDate: string | null
}

/** Toutes les sommes journalières entre deux dates (période affichée + période de comparaison). */
export async function fetchDashboardData(from: string, to: string): Promise<DashboardData> {
  const range = <T extends { gte: (c: string, v: string) => T; lte: (c: string, v: string) => T }>(q: T) =>
    q.gte('service_date', from).lte('service_date', to)

  const [summaries, vat, orderSales, payments, products, days, purchases, charges, first] = await Promise.all([
    range(supabase.from('v_day_summary').select('*')),
    range(supabase.from('v_vat_by_rate').select('*')),
    range(supabase.from('v_order_sales').select('*')),
    range(supabase.from('v_day_payments').select('*')),
    range(supabase.from('v_product_sales').select('*')),
    range(supabase.from('sales_days').select('*')),
    supabase.from('purchases').select('purchase_date, total_ttc_cents, cancelled_at').gte('purchase_date', from).lte('purchase_date', to),
    supabase.from('charges').select('*'),
    supabase.from('sales_days').select('service_date').order('service_date').limit(1).maybeSingle(),
  ])

  return {
    summaries: unwrap(summaries),
    vat: unwrap(vat),
    orderSales: unwrap(orderSales),
    payments: unwrap(payments),
    products: unwrap(products),
    days: unwrap(days),
    purchases: unwrap(purchases),
    charges: unwrap(charges),
    firstServiceDate: first.error ? null : (first.data?.service_date ?? null),
  }
}
