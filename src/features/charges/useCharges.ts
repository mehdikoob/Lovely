import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { deleteCharge, fetchCharges, fetchFinance, saveCharge } from '@/services/charges.service'

export const CHARGES_KEY = ['charges'] as const

export function useCharges() {
  return useQuery({ queryKey: CHARGES_KEY, queryFn: fetchCharges })
}

/** Ventes et achats d'une période (résultat financier). */
export function useFinance(from: string, to: string) {
  return useQuery({
    queryKey: ['finance', from, to],
    queryFn: () => fetchFinance(from, to),
    placeholderData: (previous) => previous,
  })
}

function useChargesMutation<T>(mutationFn: (v: T) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: CHARGES_KEY }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]),
  })
}

export const useSaveCharge = () => useChargesMutation(saveCharge)
export const useDeleteCharge = () => useChargesMutation(deleteCharge)
