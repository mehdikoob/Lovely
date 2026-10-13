/**
 * Règles du catalogue : ordre d'affichage, prix effectif par canal, statut des offres.
 * Module pur, partagé par la gestion du catalogue et la saisie du jour.
 */
import type { Cents } from './money'

// Ordre d'affichage ---------------------------------------------------------------

export type Sortable = { id: string; sort_order: number; name?: string }

/** Tri stable par ordre d'affichage puis par nom. */
export function sortByOrder<T extends Sortable>(items: readonly T[]): T[] {
  return [...items].sort(
    (a, b) => a.sort_order - b.sort_order || (a.name ?? '').localeCompare(b.name ?? '', 'fr'),
  )
}

/** Ordre à donner à un nouvel élément : après le dernier. */
export function nextSortOrder(items: readonly Sortable[]): number {
  return items.reduce((max, i) => Math.max(max, i.sort_order), 0) + 1
}

/**
 * Déplace un élément d'un cran (-1 = vers le haut, +1 = vers le bas) et renumérote 1..n.
 * Renvoie uniquement les éléments dont l'ordre change (à enregistrer).
 */
export function moveItem(
  items: readonly Sortable[],
  id: string,
  direction: -1 | 1,
): Array<{ id: string; sort_order: number }> {
  const sorted = sortByOrder(items)
  const index = sorted.findIndex((i) => i.id === id)
  const target = index + direction
  if (index < 0 || target < 0 || target >= sorted.length) return []

  const reordered = [...sorted]
  ;[reordered[index], reordered[target]] = [reordered[target]!, reordered[index]!]

  return reordered
    .map((item, i) => ({ id: item.id, sort_order: i + 1, previous: item.sort_order }))
    .filter((i) => i.sort_order !== i.previous)
    .map(({ id: itemId, sort_order }) => ({ id: itemId, sort_order }))
}

// Prix par canal --------------------------------------------------------------------

export type SalesChannel = 'direct' | 'uber_eats' | 'deliveroo' | 'other'

export type PricedProduct = {
  price_cents: Cents
  menu_supplement_cents: Cents | null
}

export type ChannelPrice = {
  channel: SalesChannel
  price_cents: Cents
  menu_supplement_cents: Cents | null
}

/**
 * Prix applicable sur un canal : le prix spécifique du canal s'il existe,
 * sinon le prix boutique. Le supplément menu du canal, s'il est vide,
 * reprend celui de la boutique.
 */
export function resolveChannelPrice(
  product: PricedProduct,
  channel: SalesChannel,
  channelPrices: readonly ChannelPrice[],
): PricedProduct {
  const specific = channel === 'direct' ? undefined : channelPrices.find((p) => p.channel === channel)
  if (!specific) return { price_cents: product.price_cents, menu_supplement_cents: product.menu_supplement_cents }
  return {
    price_cents: specific.price_cents,
    menu_supplement_cents:
      product.menu_supplement_cents === null
        ? null
        : (specific.menu_supplement_cents ?? product.menu_supplement_cents),
  }
}

// Offres temporaires --------------------------------------------------------------

export type OfferStatus = 'inactive' | 'upcoming' | 'running' | 'expired'

/** Statut d'une offre à une date donnée (dates ISO AAAA-MM-JJ, bornes incluses). */
export function offerStatus(
  offer: { active: boolean; starts_on: string; ends_on: string },
  today: string,
): OfferStatus {
  if (today > offer.ends_on) return 'expired'
  if (!offer.active) return 'inactive'
  if (today < offer.starts_on) return 'upcoming'
  return 'running'
}

export const OFFER_STATUS_LABELS: Record<OfferStatus, string> = {
  inactive: 'Désactivée',
  upcoming: 'À venir',
  running: 'En cours',
  expired: 'Terminée',
}
