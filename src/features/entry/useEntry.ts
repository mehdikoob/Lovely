import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { offerStatus } from '@/domain/catalog'
import { mergeDayOrders } from '@/domain/sync'
import { fetchDay, fetchEntryReference } from '@/services/entry.service'
import { useCatalog, useOffers } from '@/features/catalog/useCatalog'
import type { PricingContext } from './editor'
import { getOutboxSnapshot, onOutboxSynced, startOutbox, subscribeOutbox } from './outbox'

export const entryKeys = {
  reference: ['entry', 'reference'] as const,
  day: (serviceDate: string) => ['entry', 'day', serviceDate] as const,
}

export function useEntryReference() {
  return useQuery({ queryKey: entryKeys.reference, queryFn: fetchEntryReference, staleTime: 5 * 60_000 })
}

/** File d'attente : état partagé, démarré une fois ; recharge les journées synchronisées. */
export function useOutbox() {
  const queryClient = useQueryClient()
  useEffect(() => {
    startOutbox()
    return onOutboxSynced((dates) => {
      for (const d of dates) void queryClient.invalidateQueries({ queryKey: entryKeys.day(d) })
    })
  }, [queryClient])
  return useSyncExternalStore(subscribeOutbox, getOutboxSnapshot)
}

/** Journée vue par l'interface : serveur + opérations en attente. */
export function useDayView(serviceDate: string) {
  const dayQuery = useQuery({ queryKey: entryKeys.day(serviceDate), queryFn: () => fetchDay(serviceDate) })
  const outbox = useOutbox()

  const orders = useMemo(
    () => mergeDayOrders(dayQuery.data?.orders ?? [], outbox.ops, serviceDate),
    [dayQuery.data, outbox.ops, serviceDate],
  )
  return { dayQuery, day: dayQuery.data?.day ?? null, orders, outbox }
}

/** Catalogue + paramètres nécessaires au calcul des prix (offres en cours à la date saisie). */
export function usePricing(serviceDate: string) {
  const catalog = useCatalog()
  const reference = useEntryReference()
  const offers = useOffers()

  const ctx = useMemo<PricingContext | null>(() => {
    if (!catalog.data || !reference.data) return null
    return {
      regime: reference.data.settings.vat_regime,
      productsById: new Map(catalog.data.products.map((p) => [p.id, p])),
      categoriesById: new Map(catalog.data.categories.map((c) => [c.id, c])),
      channelPrices: catalog.data.channelPrices,
      vatRatesById: new Map(reference.data.vatRates.filter((r) => r.active).map((r) => [r.id, r.rate_bp])),
    }
  }, [catalog.data, reference.data])

  const runningOffers = useMemo(
    () => (offers.data ?? []).filter((o) => offerStatus(o, serviceDate) === 'running'),
    [offers.data, serviceDate],
  )

  return {
    ctx,
    catalog: catalog.data,
    reference: reference.data,
    runningOffers,
    isPending: catalog.isPending || reference.isPending,
    error: catalog.error ?? reference.error,
  }
}
