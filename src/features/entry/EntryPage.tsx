import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ROUTES } from '@/app/routes'
import { DAY_STATUS, DayPicker, useServiceDate } from '@/components/DayPicker'
import { Alert, Amount, BrushStroke, Button, Card, Segmented, cn } from '@/components/ui'
import { summarizeOrder, type OrderPayload } from '@/domain/order'
import type { DayOrderView } from '@/domain/sync'
import { formatLongDay } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { BatchEditor } from './BatchEditor'
import { DayOrdersList } from './DayOrdersList'
import {
  addOffer,
  addProduct,
  buildPayload,
  duplicateOrder,
  editorFromOrder,
  emptyEditor,
  type EditorState,
} from './editor'
import { loadEditorDraft, saveEditorDraft } from './editorDraft'
import { OrderEditor, type EditorUpdate } from './OrderEditor'
import { discardOp, queueDelete, queueSave, retryOp } from './outbox'
import { ProductPicker } from './ProductPicker'
import { useDayView, usePricing } from './useEntry'

const newId = () => crypto.randomUUID()

export function EntryPage() {
  const [serviceDate, setDate] = useServiceDate()

  const [mode, setMode] = useState<'order' | 'batch'>('order')
  const [search, setSearch] = useState('')
  const pricing = usePricing(serviceDate)
  const { dayQuery, day, orders, outbox } = useDayView(serviceDate)
  const readOnly = day !== null && day.status !== 'draft'

  const defaultMethod = pricing.reference?.paymentMethods.find((m) => m.is_default && m.active)?.id ?? null
  const [editorState, setEditor] = useState<EditorState | null>(null)
  const [editorDate, setEditorDate] = useState<string | null>(null)
  // Pendant un changement de date, on n'affiche pas le brouillon de la journée précédente.
  const editor = editorDate === serviceDate ? editorState : null
  const [saveError, setSaveError] = useState<string | null>(null)
  const editorRef = useRef<HTMLDivElement>(null)

  // Chargement du brouillon de la journée (ou commande vierge), au changement de date uniquement.
  const referenceReady = pricing.reference !== undefined
  useEffect(() => {
    if (!referenceReady) return
    let cancelled = false
    void loadEditorDraft(serviceDate).then((draft) => {
      if (cancelled) return
      setEditor(draft ?? emptyEditor(newId, defaultMethod))
      setEditorDate(serviceDate)
      setSaveError(null)
    })
    return () => {
      cancelled = true
    }
  }, [serviceDate, referenceReady, defaultMethod])

  // Sauvegarde automatique du brouillon à chaque modification.
  useEffect(() => {
    if (!editor || editorDate !== serviceDate) return
    const t = window.setTimeout(() => void saveEditorDraft(serviceDate, editor), 250)
    return () => window.clearTimeout(t)
  }, [editor, editorDate, serviceDate])

  // Toujours calculé sur l'état le plus récent : deux appuis rapides ne s'écrasent pas.
  const updateEditor = useCallback((update: EditorUpdate) => {
    setSaveError(null)
    setEditor((prev) => (prev ? update(prev) : prev))
  }, [])

  const resetEditor = () => {
    setSaveError(null)
    setEditor(emptyEditor(newId, defaultMethod))
  }

  const focusEditor = () => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  async function saveOrder() {
    if (!editor || !pricing.reference) return
    const result = buildPayload(editor, newId)
    if (!result.ok) {
      setSaveError(result.error)
      return
    }
    await queueSave(serviceDate, result.payload)
    // Nouvelle commande : on garde canal, mode et moyen de paiement pour enchaîner.
    setEditor({
      ...emptyEditor(newId, editor.payment.kind === 'single' ? editor.payment.payment_method_id : defaultMethod),
      channel: editor.channel,
      service_mode: editor.service_mode,
    })
    setSaveError(null)
  }

  async function saveBatch(payload: OrderPayload) {
    await queueSave(serviceDate, payload)
  }

  function onEdit(order: DayOrderView) {
    setEditor(editorFromOrder(order))
    setMode('order')
    focusEditor()
  }

  function onDuplicate(order: DayOrderView) {
    setEditor(duplicateOrder(order, newId))
    setMode('order')
    focusEditor()
  }

  const lastOrder = [...orders].reverse().find((o) => o.order.entry_mode === 'order' && o.order.status !== 'cancelled')
  const dayTotal = orders
    .filter((o) => o.order.status !== 'cancelled')
    .reduce((s, o) => s + o.lines.reduce((t, l) => t + l.total_ttc_cents, 0), 0)
  const orderCount = orders.filter((o) => o.order.entry_mode === 'order' && o.order.status !== 'cancelled').length
  const pendingCount = outbox.ops.filter((o) => o.state === 'pending').length
  const rejectedCount = outbox.ops.filter((o) => o.state === 'rejected').length
  const status = DAY_STATUS[day?.status ?? 'draft']!

  if (pricing.error) return <Alert tone="danger">{errorMessage(pricing.error)}</Alert>
  if (pricing.isPending || !pricing.ctx || !pricing.catalog || !pricing.reference) {
    return <p className="text-muted">Chargement…</p>
  }
  const ctx = pricing.ctx

  return (
    <div className="space-y-5 pb-24 lg:pb-0">
      <section className="relative overflow-hidden">
        <BrushStroke className="-left-6 top-1 h-14 w-[80%]" />
        <h1 className="relative text-4xl sm:text-5xl">Saisie du jour</h1>
      </section>

      {/* Journée -------------------------------------------------------------------------- */}
      <Card className="space-y-3">
        <DayPicker date={serviceDate} onChange={setDate} status={day?.status ?? null} />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-display text-xl uppercase tracking-wide first-letter:uppercase">{formatLongDay(serviceDate)}</p>
            <p className="text-sm text-muted">
              {orderCount} commande{orderCount > 1 ? 's' : ''}
            </p>
          </div>
          <Amount cents={dayTotal} className="text-3xl" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SyncStatus online={outbox.online} pending={pendingCount} rejected={rejectedCount} flushing={outbox.flushing} />
          <Link
            to={`${ROUTES.closing}?date=${serviceDate}`}
            className="text-sm font-medium text-primary underline underline-offset-4"
          >
            Clôturer la journée →
          </Link>
        </div>
      </Card>

      {readOnly && (
        <Alert tone="info">
          Journée {status.label.toLowerCase()} : la saisie est en lecture seule. Les corrections se font par ajustement
          lors de la clôture.
        </Alert>
      )}
      {dayQuery.isError && <Alert tone="danger">{errorMessage(dayQuery.error)}</Alert>}

      <Segmented
        label="Mode de saisie"
        value={mode}
        options={[
          { value: 'order', label: 'Par commande' },
          { value: 'batch', label: 'Par lot' },
        ]}
        onChange={setMode}
      />

      {mode === 'batch' ? (
        dayQuery.isPending ? (
          <p className="text-muted">Chargement de la journée…</p>
        ) : (
          <BatchEditor
            catalog={pricing.catalog}
            ctx={pricing.ctx}
            orders={orders}
            channels={['direct', 'other']}
            readOnly={readOnly}
            onSave={saveBatch}
          />
        )
      ) : (
        <div className="space-y-3">
          <input
            type="search"
            placeholder="Rechercher un produit…"
            aria-label="Rechercher un produit"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="block w-full min-h-touch rounded-card border border-border bg-bg px-4 text-lg focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_26rem]">
            <div className="min-w-0 space-y-3">
              {!readOnly && lastOrder && (!editor || editor.lines.length === 0) && (
                <Button variant="secondary" size="md" onClick={() => onDuplicate(lastOrder)}>
                  Dupliquer la dernière commande
                </Button>
              )}
              <ProductPicker
                catalog={pricing.catalog}
                search={search}
                offers={pricing.runningOffers}
                disabled={readOnly || !editor}
                onPickProduct={(p) => updateEditor((s) => addProduct(s, p, ctx, newId))}
                onPickOffer={(o) => updateEditor((s) => addOffer(s, o, ctx, newId))}
              />
            </div>

            <div ref={editorRef} className="scroll-mt-4 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-y-auto">
              <Card className="p-4">
                {editor ? (
                  <OrderEditor
                    state={editor}
                    onChange={updateEditor}
                    ctx={pricing.ctx}
                    catalog={pricing.catalog}
                    reference={pricing.reference}
                    readOnly={readOnly}
                    saving={false}
                    error={saveError}
                    onSave={() => void saveOrder()}
                    onReset={resetEditor}
                  />
                ) : (
                  <p className="text-muted">Chargement…</p>
                )}
              </Card>
            </div>
          </div>
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-2xl">Commandes de la journée</h2>
        {dayQuery.isPending ? (
          <p className="text-muted">Chargement…</p>
        ) : (
          <DayOrdersList
            orders={orders}
            readOnly={readOnly}
            editingId={editor?.isExisting ? editor.orderId : null}
            onEdit={onEdit}
            onDuplicate={onDuplicate}
            onDelete={(o) => {
              if (editor?.orderId === o.order.id) resetEditor()
              void queueDelete(serviceDate, o.order.id)
            }}
            onRetry={(id) => void retryOp(id)}
            onDiscard={(id) => void discardOp(id)}
          />
        )}
      </section>

      {/* Barre mobile : total de la commande en cours, accès rapide à l'éditeur */}
      {mode === 'order' && editor && editor.lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-card/95 px-4 py-3 shadow-card backdrop-blur lg:hidden">
          <button type="button" onClick={focusEditor} className="flex w-full items-center justify-between gap-3">
            <span className="font-display text-lg uppercase tracking-wide">
              Commande · {editor.lines.filter((l) => l.parent_line_id === null).length} ligne(s)
            </span>
            <Amount cents={summarizeOrder(editor.lines, editor.status).total_cents} className="text-2xl" />
          </button>
        </div>
      )}
    </div>
  )
}

function SyncStatus({ online, pending, rejected, flushing }: { online: boolean; pending: number; rejected: number; flushing: boolean }) {
  if (rejected > 0) {
    return <p className="text-sm text-primary">● {rejected} enregistrement(s) refusé(s) : voir la liste des commandes.</p>
  }
  if (!online) {
    return (
      <p className="text-sm text-primary">
        ● Hors ligne{pending > 0 ? ` : ${pending} commande(s) en attente, envoi automatique au retour du réseau` : ''}.
      </p>
    )
  }
  return (
    <p className={cn('text-sm', pending > 0 ? 'text-amount' : 'text-success')}>
      ● {pending > 0 ? `${flushing ? 'Envoi' : 'En attente'} : ${pending} commande(s)` : 'Tout est enregistré'}
    </p>
  )
}
