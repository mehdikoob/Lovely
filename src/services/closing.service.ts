import type { Tables } from '@/types/database'
import type { SalesDay } from './entry.service'
import { unwrap } from './result'
import { supabase } from './supabase'

export type DaySummary = Tables<'v_day_summary'>
export type DayPaymentRow = Tables<'v_day_payments'>
export type Adjustment = Tables<'adjustments'>

export type ClosingData = {
  day: SalesDay | null
  summary: DaySummary | null
  /** Paiements par moyen (commandes + répartition journée + ajustements). */
  payments: DayPaymentRow[]
  /** Répartition « journée » (lots), modifiable tant que la journée est en brouillon. */
  dayLevelPayments: Array<{ payment_method_id: string; amount_cents: number }>
  adjustments: Adjustment[]
}

export type CountsUpdate = {
  cash_float_start_cents: number | null
  cash_float_end_cents: number | null
  cash_counted_cents: number | null
  card_terminal_cents: number | null
  meal_voucher_cents: number | null
  z_ticket_cents: number | null
  closing_comment: string | null
}

export async function fetchClosing(serviceDate: string): Promise<ClosingData> {
  const day = unwrap(await supabase.from('sales_days').select('*').eq('service_date', serviceDate).maybeSingle())
  if (!day) return { day: null, summary: null, payments: [], dayLevelPayments: [], adjustments: [] }

  const [summary, payments, dayLevel, adjustments] = await Promise.all([
    supabase.from('v_day_summary').select('*').eq('sales_day_id', day.id).maybeSingle(),
    supabase.from('v_day_payments').select('*').eq('sales_day_id', day.id),
    supabase.from('payments').select('payment_method_id, amount_cents').eq('sales_day_id', day.id).is('order_id', null),
    supabase.from('adjustments').select('*').eq('sales_day_id', day.id).order('created_at'),
  ])
  return {
    day,
    summary: unwrap(summary),
    payments: unwrap(payments),
    dayLevelPayments: unwrap(dayLevel),
    adjustments: unwrap(adjustments),
  }
}

/** Fond de caisse laissé à la fin de la dernière journée précédente (proposé comme fond de début). */
export async function fetchPreviousFloatEnd(serviceDate: string): Promise<number | null> {
  const row = unwrap(
    await supabase
      .from('sales_days')
      .select('cash_float_end_cents')
      .lt('service_date', serviceDate)
      .not('cash_float_end_cents', 'is', null)
      .order('service_date', { ascending: false })
      .limit(1)
      .maybeSingle(),
  )
  return row?.cash_float_end_cents ?? null
}

/** Crée la journée si elle n'existe pas encore (clôture d'une journée sans commande). */
export async function ensureDay(serviceDate: string): Promise<SalesDay> {
  unwrap(
    await supabase
      .from('sales_days')
      .upsert({ id: crypto.randomUUID(), service_date: serviceDate }, { onConflict: 'service_date', ignoreDuplicates: true }),
  )
  return unwrap(await supabase.from('sales_days').select('*').eq('service_date', serviceDate).single())
}

export async function saveDayPayments(
  serviceDate: string,
  payments: ReadonlyArray<{ payment_method_id: string; amount_cents: number }>,
): Promise<void> {
  unwrap(
    await supabase.rpc('set_day_payments', {
      p_service_date: serviceDate,
      p_payments: payments.map((p) => ({ id: crypto.randomUUID(), ...p })),
    }),
  )
}

export async function saveCounts(dayId: string, counts: CountsUpdate): Promise<void> {
  unwrap(await supabase.from('sales_days').update(counts).eq('id', dayId))
}

/** Valide la journée : comptages et statut dans la même écriture (contrôlée par la base). */
export async function validateDay(dayId: string, counts: CountsUpdate): Promise<void> {
  unwrap(await supabase.from('sales_days').update({ ...counts, status: 'validated' }).eq('id', dayId))
}

/** Repasse une journée validée ou verrouillée en brouillon (comptages de nouveau modifiables). */
export async function reopenDay(dayId: string): Promise<void> {
  unwrap(await supabase.rpc('reopen_day', { p_day_id: dayId }))
}

export type AdjustmentInput = {
  sales_day_id: string
  kind: 'sale' | 'payment'
  amount_cents: number
  amount_ht_cents: number | null
  amount_vat_cents: number | null
  vat_rate_bp: number
  payment_method_id: string | null
  reason: string
}

export async function addAdjustment(input: AdjustmentInput): Promise<void> {
  unwrap(await supabase.from('adjustments').insert({ id: crypto.randomUUID(), ...input }))
}

// Vue mensuelle -------------------------------------------------------------------------------

export type MonthData = {
  days: SalesDay[]
  summaries: DaySummary[]
  payments: DayPaymentRow[]
}

export async function fetchMonth(firstDay: string, lastDay: string): Promise<MonthData> {
  const [days, summaries, payments] = await Promise.all([
    supabase.from('sales_days').select('*').gte('service_date', firstDay).lte('service_date', lastDay).order('service_date'),
    supabase.from('v_day_summary').select('*').gte('service_date', firstDay).lte('service_date', lastDay),
    supabase.from('v_day_payments').select('*').gte('service_date', firstDay).lte('service_date', lastDay),
  ])
  return { days: unwrap(days), summaries: unwrap(summaries), payments: unwrap(payments) }
}

export async function lockMonth(year: number, month: number): Promise<number> {
  return unwrap(await supabase.rpc('lock_month', { p_year: year, p_month: month }))
}
