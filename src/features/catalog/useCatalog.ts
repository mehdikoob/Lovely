import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as catalogService from '@/services/catalog.service'

export const catalogKeys = {
  all: ['catalog'] as const,
  data: ['catalog', 'data'] as const,
  offers: ['catalog', 'offers'] as const,
  priceHistory: (productId: string) => ['catalog', 'price-history', productId] as const,
}

export function useCatalog() {
  return useQuery({ queryKey: catalogKeys.data, queryFn: catalogService.fetchCatalog })
}

export function useOffers() {
  return useQuery({ queryKey: catalogKeys.offers, queryFn: catalogService.fetchOffers })
}

export function usePriceHistory(productId: string | null) {
  return useQuery({
    queryKey: catalogKeys.priceHistory(productId ?? ''),
    queryFn: () => catalogService.fetchPriceHistory(productId!),
    enabled: !!productId,
  })
}

/** Mutation du catalogue : recharge toutes les données du catalogue en cas de succès. */
export function useCatalogMutation<TVariables>(mutationFn: (variables: TVariables) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: catalogKeys.all }),
  })
}
