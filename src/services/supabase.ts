import { createClient } from '@supabase/supabase-js'
import { env } from '@/lib/env'
import type { Database } from '@/types/database'

/**
 * Client Supabase unique. Seuls les fichiers de src/services/ l'importent :
 * les composants passent toujours par un service.
 * Clé publique uniquement (anon / publishable), jamais service_role.
 */
export const supabase = createClient<Database>(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
})
