import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  closeFiscalYear,
  fetchFirstDataDate,
  fetchFiscalReportData,
  fetchFiscalYears,
  reopenFiscalYear,
} from '@/services/fiscal.service'

export const FISCAL_KEY = ['fiscal-years'] as const

export const useFiscalYears = () => useQuery({ queryKey: FISCAL_KEY, queryFn: fetchFiscalYears })

export const useFirstDataDate = () => useQuery({ queryKey: ['first-data-date'], queryFn: fetchFirstDataDate, staleTime: Infinity })

export function useFiscalReportData(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: ['fiscal-report', from, to],
    queryFn: () => fetchFiscalReportData(from, to),
    enabled: enabled && !!from && !!to && from <= to,
    placeholderData: (previous) => previous,
  })
}

/** Clôture ou réouverture : tout ce qui est daté peut changer de statut, on recharge tout. */
function useFiscalMutation<T>(mutationFn: (v: T) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn, onSettled: () => queryClient.invalidateQueries() })
}

export const useCloseFiscalYear = () => useFiscalMutation(({ end, start }: { end: string; start: string | null }) => closeFiscalYear(end, start))
export const useReopenFiscalYear = () => useFiscalMutation((id: string) => reopenFiscalYear(id))
