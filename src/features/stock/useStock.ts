import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { addStockMovement, addStockRule, deleteStockRule, fetchStockData, fetchStockItems } from '@/services/stock.service'

export const STOCK_KEY = ['stock'] as const

export function useStock() {
  return useQuery({ queryKey: STOCK_KEY, queryFn: fetchStockData })
}

function useStockMutation<T>(mutationFn: (v: T) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn, onSettled: () => queryClient.invalidateQueries({ queryKey: STOCK_KEY }) })
}

export const useAddStockMovement = () => useStockMutation(addStockMovement)
export const useAddStockRule = () => useStockMutation(addStockRule)
export const useDeleteStockRule = () => useStockMutation(deleteStockRule)

export function useStockItems() {
  return useQuery({ queryKey: [...STOCK_KEY, 'items'], queryFn: fetchStockItems })
}
