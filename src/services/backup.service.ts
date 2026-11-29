import { FunctionsHttpError } from '@supabase/supabase-js'
import { unwrap } from './result'
import { supabase } from './supabase'

/** Adresse qui reçoit la sauvegarde mensuelle (vide = aucun envoi). */
export async function fetchBackupEmail(): Promise<string> {
  return unwrap(await supabase.from('settings').select('backup_email').single()).backup_email
}

export async function updateBackupEmail(email: string): Promise<void> {
  unwrap(await supabase.from('settings').update({ backup_email: email }).eq('id', true))
}

export type BackupResult = { month: string; orders: number; total_cents: number; sent_to: string }

/** Envoie tout de suite la sauvegarde d'un mois (par défaut le mois précédent) par la fonction serveur. */
export async function sendBackupNow(month?: string): Promise<BackupResult> {
  const { data, error } = await supabase.functions.invoke<BackupResult>('monthly-export', { body: month ? { month } : {} })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = (await error.context.json().catch(() => null)) as { error?: string } | null
      if (payload?.error) throw { code: 'P0001', message: payload.error }
    }
    throw error
  }
  return data as BackupResult
}
