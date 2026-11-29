/**
 * Commandes : calcul des lignes, totaux, remises et paiements (spec §7 et §8).
 * SEUL endroit où se calculent les montants d'une commande. Les totaux produits ici
 * sont enregistrés tels quels en base ; les vues SQL ne font que les additionner.
 */
import { formatEuros, sumCents, type Cents } from './money'
import { splitTtc } from './vat'

export type LineType = 'sale' | 'free' | 'promo' | 'cancellation' | 'discount'
export type OrderStatus = 'in_progress' | 'served' | 'cancelled'
export type EntryMode = 'order' | 'batch'
export type ServiceMode = 'dine_in' | 'takeaway' | 'delivery'
export type Channel = 'direct' | 'uber_eats' | 'deliveroo' | 'other'

export const LINE_TYPE_LABELS: Record<LineType, string> = {
  sale: 'Vente',
  free: 'Offert',
  promo: 'Offre promo',
  cancellation: 'Annulation',
  discount: 'Remise',
}

export const SERVICE_MODE_LABELS: Record<ServiceMode, string> = {
  dine_in: 'Sur place',
  takeaway: 'À emporter',
  delivery: 'Livraison',
}

/** Modes proposés à la saisie (décision du gérant, 15/10/2026) : pas de « Sur place ». */
export const ENTRY_SERVICE_MODES: readonly ServiceMode[] = ['takeaway', 'delivery']

/**
 * Numéro de commande affiché : « #100042 » (MM + compteur mensuel sur 4 chiffres).
 * Le numéro est attribué une seule fois par la base à l'enregistrement ; tant qu'une commande
 * attend l'envoi (hors ligne), elle n'en a pas encore.
 */
export function formatOrderNumber(orderNumber: string | null): string {
  return orderNumber ? `#${orderNumber}` : '#…'
}

export const CHANNEL_LABELS: Record<Channel, string> = {
  direct: 'Direct',
  uber_eats: 'Uber Eats',
  deliveroo: 'Deliveroo',
  other: 'Autre',
}

/** Ligne en cours de saisie (instantané du catalogue, sans totaux). */
export type DraftLine = {
  id: string
  parent_line_id: string | null
  line_type: LineType
  product_id: string | null
  variant_id: string | null
  variant_name: string | null
  offer_id: string | null
  product_name: string
  quantity: number
  is_menu: boolean
  unit_price_cents: Cents
  menu_supplement_cents: Cents
  vat_rate_bp: number
}

export type LineTotals = {
  total_ttc_cents: Cents
  total_ht_cents: Cents
  total_vat_cents: Cents
  catalog_value_cents: Cents
}

export type ComputedLine = DraftLine & LineTotals

/** Prix unitaire effectif : prix + supplément menu si la ligne est en menu. */
export function lineUnitCents(line: Pick<DraftLine, 'unit_price_cents' | 'menu_supplement_cents' | 'is_menu'>): Cents {
  return line.unit_price_cents + (line.is_menu ? line.menu_supplement_cents : 0)
}

/**
 * Totaux d'une ligne selon son type :
 * - vente / offre promo : CA = prix × quantité
 * - offert / annulation : CA = 0, valeur catalogue conservée pour les statistiques
 * - remise : CA négatif (montant de la remise), sans valeur catalogue
 */
export function computeLineTotals(line: DraftLine): LineTotals {
  if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
    throw new Error(`Quantité invalide : ${line.quantity}`)
  }
  const gross = lineUnitCents(line) * line.quantity

  let ttc: Cents
  let catalogValue: Cents
  switch (line.line_type) {
    case 'sale':
    case 'promo':
      ttc = gross
      catalogValue = gross
      break
    case 'free':
    case 'cancellation':
      ttc = 0
      catalogValue = gross
      break
    case 'discount':
      ttc = -gross
      catalogValue = 0
      break
  }

  const { ht, vat } = splitTtc(ttc, line.vat_rate_bp)
  return { total_ttc_cents: ttc, total_ht_cents: ht, total_vat_cents: vat, catalog_value_cents: catalogValue }
}

export function computeLines(lines: readonly DraftLine[]): ComputedLine[] {
  return lines.map((l) => ({ ...l, ...computeLineTotals(l) }))
}

export type OrderSummary = {
  total_cents: Cents
  sales_cents: Cents
  discount_cents: Cents
  free_value_cents: Cents
  cancelled_value_cents: Cents
  item_count: number
}

/** Synthèse d'une commande (une commande annulée ne compte pas dans le CA). */
export function summarizeOrder(lines: readonly DraftLine[], status: OrderStatus = 'served'): OrderSummary {
  const computed = computeLines(lines)
  const byType = (types: LineType[]) => computed.filter((l) => types.includes(l.line_type))
  const cancelled = status === 'cancelled'

  return {
    total_cents: cancelled ? 0 : sumCents(computed.map((l) => l.total_ttc_cents)),
    sales_cents: cancelled ? 0 : sumCents(byType(['sale', 'promo']).map((l) => l.total_ttc_cents)),
    discount_cents: cancelled ? 0 : -sumCents(byType(['discount']).map((l) => l.total_ttc_cents)),
    free_value_cents: cancelled ? 0 : sumCents(byType(['free']).map((l) => l.catalog_value_cents)),
    cancelled_value_cents: cancelled
      ? sumCents(computed.map((l) => l.catalog_value_cents))
      : sumCents(byType(['cancellation']).map((l) => l.catalog_value_cents)),
    item_count: computed
      .filter((l) => l.parent_line_id === null && l.line_type !== 'discount')
      .reduce((n, l) => n + l.quantity, 0),
  }
}

/** Remise fidélité : 5 % de la commande (gérant, 16/10/2026). */
export const LOYALTY_DISCOUNT_BP = 500
export const LOYALTY_DISCOUNT_NAME = 'Remise fidélité 5 %'

/** Remises proposées en un appui (gérant, 29/11/2026) : 5 % fidélité, 10 % ; sinon pourcentage libre. */
export const PRESET_DISCOUNTS_BP = [LOYALTY_DISCOUNT_BP, 1000] as const

/** Pourcentage affiché « 7,5 » à partir de points de base (750). */
export function formatPercentBp(bp: number): string {
  return (bp / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })
}

/** Nom de la ligne de remise en pourcentage : il porte le taux, ce qui permet de la recalculer. */
export function percentDiscountName(bp: number): string {
  return bp === LOYALTY_DISCOUNT_BP ? LOYALTY_DISCOUNT_NAME : `Remise ${formatPercentBp(bp)} %`
}

/** Taux (points de base) d'une ligne de remise en pourcentage, d'après son nom ; null pour une remise en euros. */
export function percentDiscountBp(productName: string): number | null {
  const m = /^Remise (?:fidélité )?(\d+(?:,\d{1,2})?) %$/.exec(productName)
  if (!m) return null
  const bp = Math.round(Number(m[1]!.replace(',', '.')) * 100)
  return bp > 0 && bp <= 10000 ? bp : null
}

/** Saisie d'une remise libre en % (« 15 », « 7,5 ») → points de base ; null si invalide (0 < % ≤ 100). */
export function parsePercentInput(input: string): number | null {
  const t = input.trim().replace('%', '').trim().replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  const bp = Math.round(Number(t) * 100)
  return bp > 0 && bp <= 10000 ? bp : null
}

/**
 * Remise en pourcentage → montant en centimes, sur la base des ventes de la commande.
 * `percentBp` en points de base (10 % = 1000), arrondi au centime.
 */
export function discountFromPercent(baseCents: Cents, percentBp: number): Cents {
  if (percentBp <= 0 || baseCents <= 0) return 0
  return Math.min(baseCents, Math.round((baseCents * percentBp) / 10000))
}

// Paiements --------------------------------------------------------------------------

export type PaymentLine = { id: string; payment_method_id: string; amount_cents: Cents }

export type PaymentChoice =
  | { kind: 'single'; payment_method_id: string | null }
  | { kind: 'split'; payments: PaymentLine[] }

export type PaymentResolution = { ok: true; payments: PaymentLine[] } | { ok: false; error: string }

/**
 * Paiements à enregistrer pour une commande :
 * - commande annulée ou total nul : aucun paiement
 * - paiement simple : un paiement du total via le moyen choisi
 * - paiement réparti : la somme doit égaler le total
 */
export function resolvePayments(
  total: Cents,
  status: OrderStatus,
  choice: PaymentChoice,
  newId: () => string,
): PaymentResolution {
  if (status === 'cancelled' || total === 0) return { ok: true, payments: [] }

  if (choice.kind === 'single') {
    if (!choice.payment_method_id) return { ok: false, error: 'Choisis un moyen de paiement.' }
    return { ok: true, payments: [{ id: newId(), payment_method_id: choice.payment_method_id, amount_cents: total }] }
  }

  const payments = choice.payments.filter((p) => p.amount_cents !== 0)
  const paid = sumCents(payments.map((p) => p.amount_cents))
  if (paid !== total) {
    const diff = total - paid
    return {
      ok: false,
      error:
        diff > 0
          ? `Il manque ${formatEuros(diff)} dans la répartition.`
          : `La répartition dépasse le total de ${formatEuros(-diff)}.`,
    }
  }
  return { ok: true, payments }
}

// Commande à enregistrer --------------------------------------------------------------

export type OrderHeader = {
  id: string
  entry_mode: EntryMode
  service_mode: ServiceMode
  channel: Channel
  status: OrderStatus
  note: string | null
}

export type OrderPayload = {
  order: OrderHeader
  lines: ComputedLine[]
  payments: PaymentLine[]
}

/** Lignes principales d'abord, suppléments ensuite (ordre exigé par la base). */
export function orderLinesForSave(lines: readonly ComputedLine[]): ComputedLine[] {
  return [...lines.filter((l) => l.parent_line_id === null), ...lines.filter((l) => l.parent_line_id !== null)]
}
