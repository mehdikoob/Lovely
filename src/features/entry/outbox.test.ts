import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { OrderPayload } from '@/domain/order'

const saveOrder = vi.fn()
const deleteOrder = vi.fn()
vi.mock('@/services/entry.service', () => ({ saveOrder, deleteOrder }))

const outbox = await import('./outbox')

function payload(id: string): OrderPayload {
  return {
    order: { id, entry_mode: 'order', service_mode: 'takeaway', channel: 'direct', status: 'served', note: null },
    lines: [],
    payments: [],
  }
}

async function settle() {
  await outbox.flushOutbox()
  await new Promise((r) => setTimeout(r, 0))
}

beforeEach(async () => {
  await outbox.__resetOutboxForTests({ wipeStorage: true })
  saveOrder.mockReset()
  deleteOrder.mockReset()
})

describe('file d\'attente hors ligne', () => {
  it('envoie puis retire une commande acceptée par le serveur', async () => {
    saveOrder.mockResolvedValue(undefined)
    const synced = vi.fn()
    const off = outbox.onOutboxSynced(synced)

    await outbox.queueSave('2026-10-13', payload('a'))
    await settle()

    expect(saveOrder).toHaveBeenCalledWith('2026-10-13', payload('a'))
    expect(outbox.getOutboxSnapshot().ops).toEqual([])
    expect(synced).toHaveBeenCalledWith(['2026-10-13'])
    off()
  })

  it('garde la commande en cas de coupure réseau, puis l\'envoie au retour', async () => {
    saveOrder.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await outbox.queueSave('2026-10-13', payload('a'))
    await settle()

    expect(outbox.getOutboxSnapshot()).toMatchObject({ online: false, ops: [{ orderId: 'a', state: 'pending' }] })

    saveOrder.mockResolvedValue(undefined)
    await settle()
    expect(outbox.getOutboxSnapshot()).toMatchObject({ online: true, ops: [] })
  })

  it('survit à un rechargement de la page (IndexedDB)', async () => {
    saveOrder.mockRejectedValue(new TypeError('Failed to fetch'))
    await outbox.queueSave('2026-10-13', payload('a'))
    await settle()

    await outbox.__resetOutboxForTests({ wipeStorage: false })
    saveOrder.mockResolvedValue(undefined)
    await settle()
    expect(saveOrder).toHaveBeenLastCalledWith('2026-10-13', payload('a'))
    expect(outbox.getOutboxSnapshot().ops).toEqual([])
  })

  it('signale un refus du serveur sans bloquer les autres commandes', async () => {
    saveOrder.mockImplementation(async (_date: string, p: OrderPayload) => {
      if (p.order.id === 'a') throw { code: 'P0001', message: 'Journée du 2026-10-12 (validated) : saisie non modifiable' }
    })
    await outbox.queueSave('2026-10-12', payload('a'))
    await outbox.queueSave('2026-10-13', payload('b'))
    await settle()

    expect(outbox.getOutboxSnapshot().ops).toEqual([
      expect.objectContaining({ orderId: 'a', state: 'rejected', error: expect.stringContaining('non modifiable') }),
    ])

    await outbox.discardOp('a')
    expect(outbox.getOutboxSnapshot().ops).toEqual([])
  })

  it('envoie aussi une commande ajoutée pendant un envoi en cours', async () => {
    let release: () => void = () => undefined
    saveOrder.mockImplementationOnce(() => new Promise<void>((r) => (release = r)))
    saveOrder.mockResolvedValue(undefined)

    await outbox.queueSave('2026-10-13', payload('a')) // envoi de « a » bloqué
    await outbox.queueSave('2026-10-13', payload('b')) // ajoutée pendant l'envoi
    release()
    await settle()

    expect(saveOrder.mock.calls.map((c) => (c[1] as OrderPayload).order.id)).toEqual(['a', 'b'])
    expect(outbox.getOutboxSnapshot().ops).toEqual([])
  })

  it('envoie les suppressions', async () => {
    deleteOrder.mockResolvedValue(undefined)
    await outbox.queueDelete('2026-10-13', 'a')
    await settle()
    expect(deleteOrder).toHaveBeenCalledWith('a')
    expect(outbox.getOutboxSnapshot().ops).toEqual([])
  })
})
