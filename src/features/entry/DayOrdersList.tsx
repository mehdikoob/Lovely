import { useState } from 'react'
import { Alert, Amount, Badge, Button, Dialog, cn } from '@/components/ui'
import { CHANNEL_LABELS, SERVICE_MODE_LABELS, formatOrderNumber } from '@/domain/order'
import type { DayOrderView } from '@/domain/sync'
import { formatTime } from '@/lib/dates'
import { InvoiceDialog } from '@/features/invoices/InvoiceDialog'

type Props = {
  orders: DayOrderView[]
  readOnly: boolean
  editingId: string | null
  onEdit: (order: DayOrderView) => void
  onDuplicate: (order: DayOrderView) => void
  onDelete: (order: DayOrderView) => void
  onRetry: (orderId: string) => void
  onDiscard: (orderId: string) => void
}

function linesSummary(order: DayOrderView): string {
  return order.lines
    .filter((l) => l.parent_line_id === null && l.line_type !== 'discount')
    .map((l) => `${l.quantity > 1 ? `${l.quantity}× ` : ''}${l.product_name}${l.is_menu ? ' (menu)' : ''}`)
    .join(', ')
}

function orderTotal(order: DayOrderView): number {
  if (order.order.status === 'cancelled') return 0
  return order.lines.reduce((s, l) => s + l.total_ttc_cents, 0)
}

export function DayOrdersList({ orders, readOnly, editingId, onEdit, onDuplicate, onDelete, onRetry, onDiscard }: Props) {
  const [confirmDelete, setConfirmDelete] = useState<DayOrderView | null>(null)
  const [invoiceFor, setInvoiceFor] = useState<string | null>(null)

  if (orders.length === 0) return <p className="text-muted">Aucune commande saisie pour cette journée.</p>

  return (
    <>
      <ul className="space-y-2">
        {orders.map((o) => {
          const isBatch = o.order.entry_mode === 'batch'
          const cancelled = o.order.status === 'cancelled'
          return (
            <li
              key={o.order.id}
              className={cn(
                'rounded-card border bg-card p-3',
                editingId === o.order.id ? 'border-primary' : 'border-border',
                cancelled && 'opacity-60',
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="font-display text-lg uppercase tracking-wide">
                    {isBatch ? 'Lot' : formatOrderNumber(o.orderNumber)}
                    <span className="ml-2 font-sans text-sm normal-case tracking-normal text-muted tabular">
                      {formatTime(o.createdAt)}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge>{CHANNEL_LABELS[o.order.channel]}</Badge>
                    {!isBatch && <Badge>{SERVICE_MODE_LABELS[o.order.service_mode]}</Badge>}
                    {cancelled && <Badge tone="danger">Annulée</Badge>}
                    {o.sync === 'pending' && <Badge tone="accent">En attente de synchro</Badge>}
                    {o.sync === 'rejected' && <Badge tone="danger">Refusée</Badge>}
                  </div>
                  <p className="truncate text-sm text-muted">{linesSummary(o)}</p>
                  {o.order.note && <p className="text-sm italic text-muted">« {o.order.note} »</p>}
                </div>
                <Amount cents={orderTotal(o)} className="text-xl" muted={cancelled} />
              </div>

              {o.sync === 'rejected' && (
                <div className="mt-2 space-y-2">
                  <Alert tone="danger">{o.syncError}</Alert>
                  <div className="flex gap-2">
                    <Button variant="secondary" size="md" onClick={() => onRetry(o.order.id)}>
                      Réessayer
                    </Button>
                    <Button variant="ghost" size="md" onClick={() => onDiscard(o.order.id)}>
                      Abandonner la modification
                    </Button>
                  </div>
                </div>
              )}

              {(!readOnly || (!isBatch && o.sync === 'synced')) && o.sync !== 'rejected' && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {!readOnly && !isBatch && (
                    <>
                      <Button variant="secondary" size="md" onClick={() => onEdit(o)}>
                        Modifier
                      </Button>
                      <Button variant="ghost" size="md" onClick={() => onDuplicate(o)}>
                        Dupliquer
                      </Button>
                    </>
                  )}
                  {!isBatch && !cancelled && o.sync === 'synced' && (
                    <Button variant="ghost" size="md" onClick={() => setInvoiceFor(o.order.id)}>
                      Facture
                    </Button>
                  )}
                  {!readOnly && (
                    <Button variant="ghost" size="md" onClick={() => setConfirmDelete(o)}>
                      Supprimer
                    </Button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {invoiceFor && <InvoiceDialog orderId={invoiceFor} onClose={() => setInvoiceFor(null)} />}

      {confirmDelete && (
        <Dialog
          open
          title="Supprimer la commande ?"
          onClose={() => setConfirmDelete(null)}
          footer={
            <>
              <Button variant="secondary" className="flex-1" onClick={() => setConfirmDelete(null)}>
                Garder
              </Button>
              <Button
                className="flex-1"
                onClick={() => {
                  onDelete(confirmDelete)
                  setConfirmDelete(null)
                }}
              >
                Supprimer
              </Button>
            </>
          }
        >
          <p>
            {linesSummary(confirmDelete) || 'Commande vide'} —{' '}
            <Amount cents={orderTotal(confirmDelete)} />
          </p>
          <p className="mt-2 text-sm text-muted">
            La commande sera définitivement retirée de la journée (son numéro ne sera pas réutilisé).
          </p>
        </Dialog>
      )}
    </>
  )
}
