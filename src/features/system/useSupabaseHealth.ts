import { useQuery } from '@tanstack/react-query'
import { checkSupabaseHealth } from '@/services/health.service'

export function useSupabaseHealth() {
  return useQuery({
    queryKey: ['system', 'supabase-health'],
    queryFn: checkSupabaseHealth,
    refetchInterval: 60_000,
  })
}
