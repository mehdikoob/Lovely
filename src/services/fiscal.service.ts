import type { Tables } from '@/types/database'
import { fetchCharges } from './charges.service'
import { fetchAll, unwrap } from './result'
import { supabase } from './supabase'

export type FiscalYearRow = Tables<'fiscal_years'>

export async function fetchFiscalYears(): Promise<FiscalYearRow[]> {
  return unwrap(await supabase.from('fiscal_years').select('*').order('end_date', { ascending: false }).order('closed_at', { ascending: false }))
}

/** Premier jour de données (journée de vente ou achat), pour proposer le début du premier exercice. */
export async function fetchFirstDataDate(): Promise<string | null> {
  const [day, purchase] = await Promise.all([
    supabase.from('sales_days').select('service_date').order('service_date').limit(1).maybeSingle(),
    supabase.from('purchases').select('purchase_date').order('purchase_date').limit(1).maybeSingle(),
  ])
  const dates = [unwrap(day)?.service_date, unwrap(purchase)?.purchase_date].filter((d): d is string => !!d).sort()
  return dates[0] ?? null
}

export async function closeFiscalYear(end: string, start: string | null): Promise<void> {
  unwrap(await supabase.rpc('close_fiscal_year', start ? { p_end: end, p_start: start } : { p_end: end }))
}

export async function reopenFiscalYear(id: string): Promise<void> {
  unwrap(await supabase.rpc('reopen_fiscal_year', { p_id: id }))
}

/** Données du bilan d'une période : sommes journalières, encaissements, achats, charges, régime de TVA. */
export async function fetchFiscalReportData(from: string, to: string) {
  const [summaries, payments, purchases, charges, settings] = await Promise.all([
    fetchAll((a, b) =>
      supabase
        .from('v_day_summary')
        .select('service_date, revenue_ttc_cents, sale_adjustments_cents, order_count')
        .gte('service_date', from)
        .lte('service_date', to)
        .order('service_date')
        .range(a, b),
    ),
    fetchAll((a, b) =>
      supabase
        .from('v_day_payments')
        .select('service_date, payment_method_name, total_cents')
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
    fetchCharges(),
    supabase.from('settings').select('vat_regime').maybeSingle(),
  ])
  return { summaries, payments, purchases, charges, franchise: unwrap(settings)?.vat_regime !== 'assujetti' }
}
