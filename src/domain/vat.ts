/**
 * TVA (spec §10). Les prix sont saisis TTC ; HT et TVA s'en déduisent ligne par ligne.
 * Régime actuel : franchise en base (art. 293 B du CGI) → taux 0, HT = TTC.
 * Taux en points de base (10 % = 1000). Aucun taux codé en dur.
 */
import type { Cents } from './money'

export type VatRegime = 'franchise' | 'assujetti'
export type ServiceMode = 'dine_in' | 'takeaway' | 'delivery'

/** Découpe un montant TTC en HT + TVA (arrondi au centime, symétrique pour les négatifs). */
export function splitTtc(ttc: Cents, rateBp: number): { ht: Cents; vat: Cents } {
  if (rateBp === 0 || ttc === 0) return { ht: ttc, vat: 0 }
  const sign = ttc < 0 ? -1 : 1
  const abs = Math.abs(ttc)
  const ht = Math.round((abs * 10000) / (10000 + rateBp))
  return { ht: sign * ht || 0, vat: sign * (abs - ht) || 0 }
}

type VatRef = {
  vat_dine_in_id: string | null
  vat_takeaway_id: string | null
  vat_delivery_id: string | null
}

const COLUMN: Record<ServiceMode, keyof VatRef> = {
  dine_in: 'vat_dine_in_id',
  takeaway: 'vat_takeaway_id',
  delivery: 'vat_delivery_id',
}

/**
 * Taux applicable à un produit selon le mode de vente : taux du produit, sinon celui de sa catégorie.
 * En franchise : toujours 0. En régime assujetti sans taux défini : null (saisie à bloquer).
 */
export function resolveVatRate(
  regime: VatRegime,
  mode: ServiceMode,
  product: VatRef | null,
  category: VatRef | null,
  ratesById: ReadonlyMap<string, number>,
): number | null {
  if (regime === 'franchise') return 0
  const column = COLUMN[mode]
  const rateId = product?.[column] ?? category?.[column] ?? null
  if (rateId === null) return null
  return ratesById.get(rateId) ?? null
}
