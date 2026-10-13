import type { Tables } from '@/types/database'
import { unwrap } from './result'
import { supabase } from './supabase'

export type PlatformPayout = Tables<'platform_payouts'>

export async function fetchPayouts(): Promise<PlatformPayout[]> {
  return unwrap(await supabase.from('platform_payouts').select('*').order('period_start', { ascending: false }))
}

/** Ventes encaissées via une plateforme sur une période (commandes, lots et ajustements). */
export async function fetchPlatformGross(paymentMethodId: string, periodStart: string, periodEnd: string): Promise<number> {
  const rows = unwrap(
    await supabase
      .from('v_day_payments')
      .select('total_cents')
      .eq('payment_method_id', paymentMethodId)
      .gte('service_date', periodStart)
      .lte('service_date', periodEnd),
  )
  return rows.reduce((s, r) => s + (r.total_cents ?? 0), 0)
}

export type PayoutInput = {
  id: string
  isNew: boolean
  platform_id: string
  period_start: string
  period_end: string
  expected_cents: number
  received_cents: number | null
  received_on: string | null
  status: 'pending' | 'received' | 'discrepancy'
  note: string | null
}

export async function savePayout({ id, isNew, ...fields }: PayoutInput): Promise<void> {
  if (isNew) unwrap(await supabase.from('platform_payouts').insert({ id, ...fields }))
  else unwrap(await supabase.from('platform_payouts').update(fields).eq('id', id))
}
