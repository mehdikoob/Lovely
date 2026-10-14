import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchPurchases, savePurchase, setPurchaseCancelled } from '@/services/purchases.service'

const KEY = ['purchases'] as const

export function usePurchases() {
  return useQuery({ queryKey: KEY, queryFn: fetchPurchases })
}

export function useSavePurchase() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: savePurchase,
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}

export function useCancelPurchase() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, cancelled }: { id: string; cancelled: boolean }) => setPurchaseCancelled(id, cancelled),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}
