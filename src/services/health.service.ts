import { env } from '@/lib/env'

export type HealthStatus = { ok: true; latencyMs: number } | { ok: false; error: string }

/** Vérifie que le projet Supabase répond (endpoint de santé de l'API Auth). */
export async function checkSupabaseHealth(): Promise<HealthStatus> {
  const started = performance.now()
  try {
    const res = await fetch(`${env.VITE_SUPABASE_URL}/auth/v1/health`, {
      headers: { apikey: env.VITE_SUPABASE_ANON_KEY },
    })
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` }
    return { ok: true, latencyMs: Math.round(performance.now() - started) }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur réseau' }
  }
}
