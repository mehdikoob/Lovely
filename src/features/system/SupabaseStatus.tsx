import { Badge } from '@/components/ui'
import { useSupabaseHealth } from './useSupabaseHealth'

export function SupabaseStatus() {
  const { data, isPending } = useSupabaseHealth()

  if (isPending) return <Badge>Connexion…</Badge>
  if (data?.ok) return <Badge tone="success">● Supabase connecté · {data.latencyMs} ms</Badge>
  return <Badge tone="danger">● Supabase injoignable{data ? ` · ${data.error}` : ''}</Badge>
}
