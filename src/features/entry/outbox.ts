/**
 * File d'attente persistante des commandes (IndexedDB).
 * Toute commande est d'abord écrite ici, puis envoyée au serveur : rien n'est perdu
 * en cas de coupure réseau ou de fermeture de l'onglet. Les règles de fusion sont
 * dans src/domain/sync.ts ; ce module gère le stockage et l'envoi.
 */
import { clear, createStore, get, set, type UseStore } from 'idb-keyval'
import {
  enqueueOp,
  markRejected,
  pendingOps,
  removeOp,
  type OutboxOp,
} from '@/domain/sync'
import type { OrderPayload } from '@/domain/order'
import { errorMessage, isNetworkError } from '@/lib/errors'
import { deleteOrder, saveOrder } from '@/services/entry.service'

const OPS_KEY = 'ops'
const RETRY_INTERVAL_MS = 30_000

export type OutboxSnapshot = {
  loaded: boolean
  ops: OutboxOp[]
  online: boolean
  flushing: boolean
}

let store: UseStore | null = null
let snapshot: OutboxSnapshot = { loaded: false, ops: [], online: true, flushing: false }
const listeners = new Set<() => void>()
const syncedListeners = new Set<(serviceDates: string[]) => void>()
let started = false
let loadPromise: Promise<void> | null = null

function db(): UseStore {
  store ??= createStore('lovelyfood81', 'outbox')
  return store
}

function update(patch: Partial<OutboxSnapshot>) {
  snapshot = { ...snapshot, ...patch }
  listeners.forEach((l) => l())
}

async function persist(ops: OutboxOp[]) {
  update({ ops })
  await set(OPS_KEY, ops, db())
}

function load(): Promise<void> {
  loadPromise ??= get<OutboxOp[]>(OPS_KEY, db())
    .then((ops) => update({ ops: ops ?? [], loaded: true }))
    .catch(() => update({ loaded: true }))
  return loadPromise
}

/** Démarre la file : chargement, envoi initial, reprise au retour du réseau et toutes les 30 s. */
export function startOutbox(): void {
  if (started) return
  started = true
  if (typeof navigator !== 'undefined') update({ online: navigator.onLine })
  void load().then(() => flushOutbox())
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      update({ online: true })
      void flushOutbox()
    })
    window.addEventListener('offline', () => update({ online: false }))
    window.setInterval(() => void flushOutbox(), RETRY_INTERVAL_MS)
  }
}

export function subscribeOutbox(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getOutboxSnapshot(): OutboxSnapshot {
  return snapshot
}

/** Prévient quand des opérations ont été acceptées par le serveur (pour recharger les données). */
export function onOutboxSynced(listener: (serviceDates: string[]) => void): () => void {
  syncedListeners.add(listener)
  return () => syncedListeners.delete(listener)
}

export async function queueSave(serviceDate: string, payload: OrderPayload): Promise<void> {
  await load()
  await persist(
    enqueueOp(snapshot.ops, {
      kind: 'save',
      orderId: payload.order.id,
      serviceDate,
      payload,
      queuedAt: new Date().toISOString(),
      state: 'pending',
    }),
  )
  void flushOutbox()
}

export async function queueDelete(serviceDate: string, orderId: string): Promise<void> {
  await load()
  await persist(
    enqueueOp(snapshot.ops, { kind: 'delete', orderId, serviceDate, queuedAt: new Date().toISOString(), state: 'pending' }),
  )
  void flushOutbox()
}

/** Relance une opération refusée (après correction côté serveur, ex. journée rouverte). */
export async function retryOp(orderId: string): Promise<void> {
  await persist(snapshot.ops.map((o) => (o.orderId === orderId ? { ...o, state: 'pending' as const, error: undefined } : o)))
  void flushOutbox()
}

/** Abandonne une opération refusée : la version du serveur redevient la référence. */
export async function discardOp(orderId: string): Promise<void> {
  await persist(removeOp(snapshot.ops, orderId))
}

let flushPromise: Promise<void> | null = null

/**
 * Envoie les opérations en attente, dans l'ordre. S'arrête à la première coupure réseau.
 * Un seul envoi à la fois : un appel pendant un envoi en cours attend sa fin.
 */
export function flushOutbox(): Promise<void> {
  flushPromise ??= runFlush().finally(() => {
    flushPromise = null
  })
  return flushPromise
}

const MAX_PASSES = 5

async function runFlush(): Promise<void> {
  await load()
  if (pendingOps(snapshot.ops).length === 0) return

  update({ flushing: true })
  const synced = new Set<string>()
  try {
    // Plusieurs passes : une commande ajoutée ou modifiée pendant l'envoi part dans la passe suivante.
    passes: for (let pass = 0; pass < MAX_PASSES; pass++) {
      const batch = pendingOps(snapshot.ops)
      if (batch.length === 0) break
      for (const op of batch) {
        try {
          if (op.kind === 'save') await saveOrder(op.serviceDate, op.payload)
          else await deleteOrder(op.orderId)
          // Ne retire l'opération que si elle n'a pas été remplacée pendant l'envoi.
          const current = snapshot.ops.find((o) => o.orderId === op.orderId)
          if (current && current.queuedAt === op.queuedAt) await persist(removeOp(snapshot.ops, op.orderId))
          synced.add(op.serviceDate)
          update({ online: true })
        } catch (error) {
          if (isNetworkError(error)) {
            update({ online: false })
            break passes
          }
          await persist(markRejected(snapshot.ops, op.orderId, errorMessage(error)))
        }
      }
    }
  } finally {
    update({ flushing: false })
    if (synced.size > 0) syncedListeners.forEach((l) => l([...synced]))
  }
}

/** Tests uniquement : oublie l'état en mémoire (simule un rechargement) et, si demandé, vide le stockage. */
export async function __resetOutboxForTests(options: { wipeStorage: boolean }): Promise<void> {
  snapshot = { loaded: false, ops: [], online: true, flushing: false }
  loadPromise = null
  if (options.wipeStorage) await clear(db())
}
