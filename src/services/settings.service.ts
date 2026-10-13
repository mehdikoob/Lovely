import type { Database } from '@/types/database'
import { unwrap } from './result'
import { supabase } from './supabase'

type PaymentKind = Database['public']['Enums']['payment_kind']

export async function updateSettings(values: {
  discrepancy_threshold_cents: number
  default_cash_float_cents: number
  cash_count_includes_float: boolean
}): Promise<void> {
  unwrap(await supabase.from('settings').update(values).eq('id', true))
}

export type PaymentMethodInput = {
  id: string
  isNew: boolean
  name: string
  kind: PaymentKind
  active: boolean
  sort_order: number
}

export async function savePaymentMethod({ id, isNew, ...fields }: PaymentMethodInput): Promise<void> {
  if (isNew) unwrap(await supabase.from('payment_methods').insert({ id, ...fields }))
  else unwrap(await supabase.from('payment_methods').update({ name: fields.name, active: fields.active }).eq('id', id))
}

/** Change le moyen par défaut (un seul possible : on retire l'ancien d'abord). */
export async function setDefaultPaymentMethod(id: string): Promise<void> {
  unwrap(await supabase.from('payment_methods').update({ is_default: false }).eq('is_default', true))
  unwrap(await supabase.from('payment_methods').update({ is_default: true }).eq('id', id))
}

export async function updatePlatform(
  id: string,
  values: { commission_bp: number; payout_delay_days: number; active: boolean },
): Promise<void> {
  unwrap(await supabase.from('platforms').update(values).eq('id', id))
}
