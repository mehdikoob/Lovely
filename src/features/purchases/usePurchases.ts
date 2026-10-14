import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchPurchases, savePurchase, setPurchaseCancelled } from '@/services/purchases.service'

const KEY = ['purchases'] as const

/** Un achat lié à un article de stock change aussi le stock. */
function invalidate(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: KEY }),
    queryClient.invalidateQueries({ queryKey: ['stock'] }),
  ])
}

export function usePurchases() {
  return useQuery({ queryKey: KEY, queryFn: fetchPurchases })
}

export function useSavePurchase() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: savePurchase,
    onSettled: () => invalidate(queryClient),
  })
}

export function useCancelPurchase() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, cancelled }: { id: string; cancelled: boolean }) => setPurchaseCancelled(id, cancelled),
    onSettled: () => invalidate(queryClient),
  })
}
