import type { Tables } from '@/types/database'
import { fetchAll, unwrap } from './result'
import { supabase } from './supabase'

export type ChargeRow = Tables<'charges'>

/** Toutes les charges (peu nombreuses : les récurrentes ne sont saisies qu'une fois). */
export async function fetchCharges(): Promise<ChargeRow[]> {
  return unwrap(await supabase.from('charges').select('*').order('sort_order').order('start_date').order('created_at'))
}

export type ChargeInput = {
  id: string
  isNew: boolean
  label: string
  category: string
  amount_cents: number | null
  periodicity: ChargeRow['periodicity']
  start_date: string
  end_date: string | null
  note: string | null
  sort_order: number
}

export async function saveCharge({ id, isNew, ...fields }: ChargeInput): Promise<void> {
  if (isNew) unwrap(await supabase.from('charges').insert({ id, ...fields }))
  else unwrap(await supabase.from('charges').update(fields).eq('id', id))
}

/** Suppression demandée explicitement par le gérant (confirmée à l'écran, tracée par l'audit). */
export async function deleteCharge(id: string): Promise<void> {
  unwrap(await supabase.from('charges').delete().eq('id', id))
}

export type FinanceData = {
  summaries: Pick<Tables<'v_day_summary'>, 'service_date' | 'revenue_ttc_cents' | 'sale_adjustments_cents'>[]
  purchases: Pick<Tables<'purchases'>, 'purchase_date' | 'total_ttc_cents' | 'cancelled_at'>[]
}

/** Ventes (sommes journalières) et achats d'une période, pour le résultat financier. */
export async function fetchFinance(from: string, to: string): Promise<FinanceData> {
  const [summaries, purchases] = await Promise.all([
    fetchAll((a, b) =>
      supabase
        .from('v_day_summary')
        .select('service_date, revenue_ttc_cents, sale_adjustments_cents')
        .gte('service_date', from)
        .lte('service_date', to)
        .order('service_date')
        .range(a, b),
    ),
    fetchAll((a, b) =>
      supabase
        .from('purchases')
        .select('purchase_date, total_ttc_cents, cancelled_at')
        .gte('purchase_date', from)
        .lte('purchase_date', to)
        .order('purchase_date')
        .range(a, b),
    ),
  ])
  return { summaries, purchases }
}
