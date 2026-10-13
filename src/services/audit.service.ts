import type { Tables } from '@/types/database'
import { unwrap } from './result'
import { supabase } from './supabase'

export type AuditEntry = Tables<'audit_log'>

export const AUDIT_PAGE_SIZE = 50

/** Entrées du journal, les plus récentes d'abord (pagination par identifiant décroissant). */
export async function fetchAuditLog(options: { beforeId?: number; table?: string }): Promise<AuditEntry[]> {
  let query = supabase.from('audit_log').select('*').order('id', { ascending: false }).limit(AUDIT_PAGE_SIZE)
  if (options.beforeId) query = query.lt('id', options.beforeId)
  if (options.table) query = query.eq('table_name', options.table)
  return unwrap(await query)
}

export async function fetchProfileNames(): Promise<Map<string, string>> {
  const rows = unwrap(await supabase.from('profiles').select('id, display_name'))
  return new Map(rows.map((r) => [r.id, r.display_name]))
}
