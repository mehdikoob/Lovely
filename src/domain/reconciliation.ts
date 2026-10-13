/**
 * Rapprochement de fin de journée (spec §9) : théorique (ventes saisies) contre réel (comptages).
 * SEUL endroit où se calculent les écarts de caisse.
 */
import { sumCents, type Cents } from './money'

export type PaymentKind = 'cash' | 'card' | 'meal_voucher' | 'platform' | 'other'

/** Montant théorique d'un moyen de paiement (paiements saisis + ajustements de paiement). */
export type TheoreticalPayment = { kind: PaymentKind; total_cents: Cents }

/** Comptages saisis à la clôture (null = non saisi). */
export type ClosingCounts = {
  cash_float_start_cents: Cents | null
  cash_float_end_cents: Cents | null
  cash_counted_cents: Cents | null
  card_terminal_cents: Cents | null
  meal_voucher_cents: Cents | null
  z_ticket_cents: Cents | null
}

export type ReconciliationSettings = {
  cash_count_includes_float: boolean
  discrepancy_threshold_cents: Cents
}

export type ReconKey = 'cash' | 'card' | 'meal_voucher' | 'z_ticket'

export type ReconLine = {
  key: ReconKey
  label: string
  expected: Cents
  /** Montant réel comparable (espèces : hors fond de caisse). */
  actual: Cents | null
  diff: Cents | null
  exceeds: boolean
}

export type Reconciliation = {
  revenue_cents: Cents
  paid_cents: Cents
  /** CA non rattaché à un moyen de paiement (ex. lot sans répartition). */
  unallocated_cents: Cents
  byKind: Record<PaymentKind, Cents>
  lines: ReconLine[]
  needsComment: boolean
}

const LABELS: Record<ReconKey, string> = {
  cash: 'Espèces',
  card: 'CB (TPE)',
  meal_voucher: 'Tickets restaurant',
  z_ticket: 'Ticket Z caisse',
}

function line(key: ReconKey, expected: Cents, actual: Cents | null, threshold: Cents): ReconLine {
  const diff = actual === null ? null : actual - expected
  return { key, label: LABELS[key], expected, actual, diff, exceeds: diff !== null && Math.abs(diff) > threshold }
}

/** Espèces réellement encaissées dans la journée, d'après le comptage de fin. */
export function cashTakings(counts: ClosingCounts, includesFloat: boolean): Cents | null {
  if (counts.cash_counted_cents === null) return null
  return counts.cash_counted_cents - (includesFloat ? (counts.cash_float_start_cents ?? 0) : 0)
}

export function reconcile(
  revenueCents: Cents,
  payments: readonly TheoreticalPayment[],
  counts: ClosingCounts,
  settings: ReconciliationSettings,
): Reconciliation {
  const byKind: Record<PaymentKind, Cents> = { cash: 0, card: 0, meal_voucher: 0, platform: 0, other: 0 }
  for (const p of payments) byKind[p.kind] += p.total_cents

  const paid = sumCents(payments.map((p) => p.total_cents))
  const t = settings.discrepancy_threshold_cents

  const lines: ReconLine[] = [
    line('cash', byKind.cash, cashTakings(counts, settings.cash_count_includes_float), t),
    line('card', byKind.card, counts.card_terminal_cents, t),
    line('meal_voucher', byKind.meal_voucher, counts.meal_voucher_cents, t),
  ]
  if (counts.z_ticket_cents !== null) lines.push(line('z_ticket', revenueCents, counts.z_ticket_cents, t))

  const unallocated = revenueCents - paid
  return {
    revenue_cents: revenueCents,
    paid_cents: paid,
    unallocated_cents: unallocated,
    byKind,
    lines,
    needsComment: lines.some((l) => l.exceeds) || Math.abs(unallocated) > t,
  }
}

export type ValidationCheck = { ok: true } | { ok: false; errors: string[] }

/**
 * Conditions de validation d'une journée :
 * - aucune saisie en attente de synchronisation
 * - comptage saisi pour chaque moyen attendu (espèces, CB, tickets)
 * - commentaire si un écart dépasse le seuil
 */
export function checkValidation(r: Reconciliation, comment: string, pendingOrders: number): ValidationCheck {
  const errors: string[] = []
  if (pendingOrders > 0) {
    errors.push(`${pendingOrders} commande(s) pas encore synchronisée(s) : attends le retour du réseau.`)
  }
  for (const l of r.lines) {
    if (l.key !== 'z_ticket' && l.expected !== 0 && l.actual === null) errors.push(`Saisis le montant réel : ${l.label}.`)
  }
  if (r.needsComment && comment.trim().length < 3) {
    errors.push('Écart au-delà du seuil : un commentaire est obligatoire.')
  }
  return errors.length === 0 ? { ok: true } : { ok: false, errors }
}
