import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'

/** Compte de l'application (rôle unique : administrateur). */
export type AppUser = {
  id: string
  email: string
  display_name: string
  active: boolean
  /** Invitation envoyée, jamais connecté. */
  pending: boolean
  /** Double authentification configurée (téléphone inscrit). */
  mfa_enabled: boolean
  last_sign_in_at: string | null
  created_at: string
  is_me: boolean
}

type Action =
  | { action: 'list' }
  | { action: 'invite'; email: string; display_name: string }
  | { action: 'set_active'; user_id: string; active: boolean }
  | { action: 'rename'; user_id: string; display_name: string }
  | { action: 'delete'; user_id: string }
  | { action: 'reset_mfa'; user_id: string }

/**
 * Appelle la fonction serveur `manage-users` (Supabase Edge Function) : la création et la
 * désactivation de comptes demandent la clé service_role, qui ne quitte jamais le serveur.
 * Les refus arrivent sous la forme `{ error }` : on les relaie tels quels (code P0001 → message affiché).
 */
async function call<T>(body: Action): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('manage-users', { body })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = (await error.context.json().catch(() => null)) as { error?: string } | null
      if (payload?.error) throw { code: 'P0001', message: payload.error }
    }
    throw error
  }
  return data as T
}

export async function fetchUsers(): Promise<AppUser[]> {
  return (await call<{ users: AppUser[] }>({ action: 'list' })).users
}

export async function inviteUser(email: string, display_name: string): Promise<void> {
  await call({ action: 'invite', email, display_name })
}

export async function setUserActive(user_id: string, active: boolean): Promise<void> {
  await call({ action: 'set_active', user_id, active })
}

export async function deleteUser(user_id: string): Promise<void> {
  await call({ action: 'delete', user_id })
}

export async function renameUser(user_id: string, display_name: string): Promise<void> {
  await call({ action: 'rename', user_id, display_name })
}

export async function resetUserMfa(user_id: string): Promise<void> {
  await call({ action: 'reset_mfa', user_id })
}
