import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { learnFromPurchase } from '@/domain/purchases'
import {
  applyProductUpsert,
  fetchPurchaseProducts,
  fetchPurchases,
  savePurchase,
  savePurchaseProduct,
  deletePurchase,
  type PurchaseInput,
} from '@/services/purchases.service'

const KEY = ['purchases'] as const
const PRODUCTS_KEY = ['purchase-products'] as const

/** Un achat change aussi le stock (s'il est lié à un article), le résultat financier et « Mes produits ». */
function invalidate(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: KEY }),
    queryClient.invalidateQueries({ queryKey: PRODUCTS_KEY }),
    queryClient.invalidateQueries({ queryKey: ['stock'] }),
    queryClient.invalidateQueries({ queryKey: ['finance'] }),
    queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
  ])
}

export function usePurchases() {
  return useQuery({ queryKey: KEY, queryFn: fetchPurchases })
}

export function usePurchaseProducts() {
  return useQuery({ queryKey: PRODUCTS_KEY, queryFn: fetchPurchaseProducts })
}

/** Enregistre l'achat, puis met à jour (ou crée) le produit habituel avec son prix unitaire. */
export function useSavePurchase() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: PurchaseInput) => {
      await savePurchase(input)
      const products = await fetchPurchaseProducts()
      await applyProductUpsert(learnFromPurchase(products, input))
    },
    onSettled: () => invalidate(queryClient),
  })
}

export function useSavePurchaseProduct() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: savePurchaseProduct,
    onSettled: () => queryClient.invalidateQueries({ queryKey: PRODUCTS_KEY }),
  })
}

/** Supprime l'achat : il disparaît de la liste, des totaux, du stock et des exports. */
export function useDeletePurchase() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deletePurchase,
    onSettled: () => invalidate(queryClient),
  })
}
