/**
 * File d'attente de synchronisation (saisie hors ligne, préparation V2 tablette, spec §14).
 * Chaque enregistrement ou suppression de commande passe par une opération en file,
 * envoyée au serveur dès que possible. Une opération refusée par le serveur
 * (ex. journée validée) reste visible, signalée, jusqu'à décision du gérant.
 */
import type { OrderPayload } from './order'

export type SyncState = 'pending' | 'rejected'

type OpBase = {
  orderId: string
  serviceDate: string
  queuedAt: string
  state: SyncState
  error?: string
}

export type OutboxOp = (OpBase & { kind: 'save'; payload: OrderPayload }) | (OpBase & { kind: 'delete' })

/** Commande d'une journée telle que lue sur le serveur. */
/** Commande d'une journée ; orderNumber = numéro attribué par la base (null tant qu'elle n'est pas envoyée). */
export type DayOrder = OrderPayload & { createdAt: string; orderNumber: string | null }

export type DayOrderView = DayOrder & { sync: 'synced' | SyncState; syncError?: string }

/** Ajoute une opération : la dernière opération sur une commande remplace les précédentes. */
export function enqueueOp(ops: readonly OutboxOp[], op: OutboxOp): OutboxOp[] {
  return [...ops.filter((o) => o.orderId !== op.orderId), op]
}

export function removeOp(ops: readonly OutboxOp[], orderId: string): OutboxOp[] {
  return ops.filter((o) => o.orderId !== orderId)
}

export function markRejected(ops: readonly OutboxOp[], orderId: string, error: string): OutboxOp[] {
  return ops.map((o) => (o.orderId === orderId ? { ...o, state: 'rejected' as const, error } : o))
}

/** Opérations à envoyer (les refusées attendent une action du gérant). */
export function pendingOps(ops: readonly OutboxOp[]): OutboxOp[] {
  return ops.filter((o) => o.state === 'pending')
}

/**
 * Vue d'une journée : commandes du serveur, corrigées par les opérations en attente.
 * Triée par ordre de création.
 */
export function mergeDayOrders(
  server: readonly DayOrder[],
  ops: readonly OutboxOp[],
  serviceDate: string,
): DayOrderView[] {
  const byId = new Map<string, DayOrderView>(server.map((o) => [o.order.id, { ...o, sync: 'synced' }]))

  for (const op of ops) {
    const existing = byId.get(op.orderId)
    if (op.serviceDate !== serviceDate) {
      // Commande déplacée vers une autre journée : elle ne s'affiche plus ici.
      if (existing && op.kind === 'save') byId.delete(op.orderId)
      continue
    }
    if (op.kind === 'delete') {
      if (op.state === 'rejected' && existing) {
        byId.set(op.orderId, { ...existing, sync: 'rejected', syncError: op.error })
      } else {
        byId.delete(op.orderId)
      }
      continue
    }
    byId.set(op.orderId, {
      ...op.payload,
      createdAt: existing?.createdAt ?? op.queuedAt,
      orderNumber: existing?.orderNumber ?? null,
      sync: op.state,
      syncError: op.error,
    })
  }

  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}
