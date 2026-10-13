/**
 * Plateformes de livraison (spec §8) : commission, versement attendu, échéance, statut.
 * Le CA reste le prix payé par le client ; la commission est suivie à part.
 */
import type { Cents } from './money'

export type PayoutStatus = 'pending' | 'received' | 'discrepancy'

export const PAYOUT_STATUS_LABELS: Record<PayoutStatus, string> = {
  pending: 'En attente',
  received: 'Reçu',
  discrepancy: 'Écart',
}

/** Commission prélevée (arrondie au centime). */
export function commissionCents(grossCents: Cents, commissionBp: number): Cents {
  return Math.round((grossCents * commissionBp) / 10000)
}

/** Versement attendu = ventes plateforme − commission. */
export function expectedPayoutCents(grossCents: Cents, commissionBp: number): Cents {
  return grossCents - commissionCents(grossCents, commissionBp)
}

/** Date prévue du versement : fin de période + délai (jours calendaires). */
export function payoutDueDate(periodEnd: string, delayDays: number): string {
  const d = new Date(`${periodEnd}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + delayDays)
  return d.toISOString().slice(0, 10)
}

/** Statut d'un versement selon le montant reçu (tolérance : au centime près). */
export function payoutStatus(expectedCents: Cents, receivedCents: Cents | null): PayoutStatus {
  if (receivedCents === null) return 'pending'
  return receivedCents === expectedCents ? 'received' : 'discrepancy'
}
