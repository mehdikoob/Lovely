import { useQuery } from '@tanstack/react-query'
import { fetchDashboardData } from '@/services/dashboard.service'

export function useDashboardData(from: string, to: string) {
  return useQuery({
    queryKey: ['dashboard', from, to],
    queryFn: () => fetchDashboardData(from, to),
    placeholderData: (previous) => previous,
  })
}
