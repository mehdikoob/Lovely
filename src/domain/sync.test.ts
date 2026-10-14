import { describe, expect, it } from 'vitest'
import type { OrderPayload } from './order'
import { enqueueOp, markRejected, mergeDayOrders, pendingOps, removeOp, type DayOrder, type OutboxOp } from './sync'

const DAY = '2026-10-13'

function payload(id: string, note: string | null = null): OrderPayload {
  return {
    order: { id, entry_mode: 'order', service_mode: 'takeaway', channel: 'direct', status: 'served', note },
    lines: [],
    payments: [],
  }
}

const server: DayOrder[] = [
  { ...payload('a'), createdAt: '2026-10-13T18:00:00Z', orderNumber: '100001' },
  { ...payload('b'), createdAt: '2026-10-13T19:00:00Z', orderNumber: '100002' },
]

const save = (orderId: string, queuedAt: string, extra: Partial<OutboxOp> = {}): OutboxOp => ({
  kind: 'save',
  orderId,
  serviceDate: DAY,
  queuedAt,
  state: 'pending',
  payload: payload(orderId, 'modifiée'),
  ...extra,
} as OutboxOp)

describe('file d\'attente', () => {
  it('la dernière opération sur une commande remplace les précédentes', () => {
    let ops = enqueueOp([], save('a', '1'))
    ops = enqueueOp(ops, save('b', '2'))
    ops = enqueueOp(ops, { kind: 'delete', orderId: 'a', serviceDate: DAY, queuedAt: '3', state: 'pending' })
    expect(ops.map((o) => `${o.kind}:${o.orderId}`)).toEqual(['save:b', 'delete:a'])
    expect(removeOp(ops, 'b').map((o) => o.orderId)).toEqual(['a'])
  })

  it('les opérations refusées ne sont plus envoyées', () => {
    const ops = markRejected([save('a', '1'), save('b', '2')], 'a', 'Journée validée')
    expect(pendingOps(ops).map((o) => o.orderId)).toEqual(['b'])
    expect(ops[0]).toMatchObject({ state: 'rejected', error: 'Journée validée' })
  })
})

describe('mergeDayOrders', () => {
  it('sans opération : commandes du serveur, synchronisées, dans l\'ordre', () => {
    const view = mergeDayOrders([...server].reverse(), [], DAY)
    expect(view.map((o) => [o.order.id, o.sync])).toEqual([
      ['a', 'synced'],
      ['b', 'synced'],
    ])
  })

  it('une modification en attente remplace la version serveur et garde sa place', () => {
    const view = mergeDayOrders(server, [save('a', '2026-10-13T20:00:00Z')], DAY)
    expect(view[0]).toMatchObject({ order: { id: 'a', note: 'modifiée' }, sync: 'pending', createdAt: '2026-10-13T18:00:00Z', orderNumber: '100001' })
  })

  it('une commande pas encore envoyée n’a pas encore de numéro', () => {
    const view = mergeDayOrders(server, [save('c', '2026-10-13T20:00:00Z')], DAY)
    expect(view.map((o) => o.orderNumber)).toEqual(['100001', '100002', null])
  })

  it('une nouvelle commande en attente apparaît à la fin', () => {
    const view = mergeDayOrders(server, [save('c', '2026-10-13T20:00:00Z')], DAY)
    expect(view.map((o) => o.order.id)).toEqual(['a', 'b', 'c'])
  })

  it('une suppression en attente masque la commande ; refusée, elle la signale', () => {
    const del: OutboxOp = { kind: 'delete', orderId: 'b', serviceDate: DAY, queuedAt: 'x', state: 'pending' }
    expect(mergeDayOrders(server, [del], DAY).map((o) => o.order.id)).toEqual(['a'])

    const rejected = { ...del, state: 'rejected' as const, error: 'Journée validée' }
    expect(mergeDayOrders(server, [rejected], DAY)[1]).toMatchObject({ sync: 'rejected', syncError: 'Journée validée' })
  })

  it('ignore les opérations d\'une autre journée, sauf déplacement d\'une commande', () => {
    const other = save('z', '2026-10-14T10:00:00Z', { serviceDate: '2026-10-14' })
    expect(mergeDayOrders(server, [other], DAY).map((o) => o.order.id)).toEqual(['a', 'b'])
    const moved = save('a', '2026-10-14T10:00:00Z', { serviceDate: '2026-10-14' })
    expect(mergeDayOrders(server, [moved], DAY).map((o) => o.order.id)).toEqual(['b'])
  })
})
