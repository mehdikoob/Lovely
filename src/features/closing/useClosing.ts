import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchClosing, fetchMonth, fetchPreviousFloatEnd } from '@/services/closing.service'
import { entryKeys } from '@/features/entry/useEntry'

export const closingKeys = {
  all: ['closing'] as const,
  day: (serviceDate: string) => ['closing', 'day', serviceDate] as const,
  previousFloat: (serviceDate: string) => ['closing', 'previous-float', serviceDate] as const,
  month: (month: string) => ['closing', 'month', month] as const,
}

export function useClosing(serviceDate: string) {
  return useQuery({ queryKey: closingKeys.day(serviceDate), queryFn: () => fetchClosing(serviceDate) })
}

export function usePreviousFloat(serviceDate: string) {
  return useQuery({ queryKey: closingKeys.previousFloat(serviceDate), queryFn: () => fetchPreviousFloatEnd(serviceDate) })
}

/** Mois « AAAA-MM » : journées, synthèses et paiements. */
export function useMonth(month: string, firstDay: string, lastDay: string) {
  return useQuery({ queryKey: closingKeys.month(month), queryFn: () => fetchMonth(firstDay, lastDay) })
}

/** Mutation de clôture : recharge la clôture, la saisie et les vues mensuelles. */
export function useClosingMutation<TVariables, TResult = void>(
  serviceDate: string,
  mutationFn: (variables: TVariables) => Promise<TResult>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: closingKeys.all }),
        queryClient.invalidateQueries({ queryKey: entryKeys.day(serviceDate) }),
        queryClient.invalidateQueries({ queryKey: ['payouts'] }),
      ])
    },
  })
}
