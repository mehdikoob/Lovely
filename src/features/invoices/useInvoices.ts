import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { BusinessInfo } from '@/domain/invoice'
import {
  createCreditNote,
  createInvoice,
  fetchBusinessInfo,
  fetchInvoices,
  fetchOrderInvoices,
  updateBusinessInfo,
} from '@/services/invoices.service'

export const INVOICES_KEY = ['invoices'] as const
export const BUSINESS_KEY = ['business-info'] as const

export const useInvoices = () => useQuery({ queryKey: INVOICES_KEY, queryFn: fetchInvoices })

export const useOrderInvoices = (orderId: string) =>
  useQuery({ queryKey: [...INVOICES_KEY, 'order', orderId], queryFn: () => fetchOrderInvoices(orderId) })

export const useBusinessInfo = () => useQuery({ queryKey: BUSINESS_KEY, queryFn: fetchBusinessInfo })

export function useCreateInvoice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (v: { orderId: string; customerName: string; customerAddress: string }) =>
      createInvoice(v.orderId, v.customerName, v.customerAddress),
    onSettled: () => queryClient.invalidateQueries({ queryKey: INVOICES_KEY }),
  })
}

export function useCreateCreditNote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (invoiceId: string) => createCreditNote(invoiceId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: INVOICES_KEY }),
  })
}

export function useUpdateBusinessInfo() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (b: BusinessInfo) => updateBusinessInfo(b),
    onSettled: () => queryClient.invalidateQueries({ queryKey: BUSINESS_KEY }),
  })
}
