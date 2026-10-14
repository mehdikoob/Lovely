import { useId, useState, type FormEvent } from 'react'
import { Alert, Button, Dialog, Field, SelectField, TextAreaField } from '@/components/ui'
import { formatAmountInput, parseEuros } from '@/domain/money'
import { knownProductNames, knownSuppliers, unitCostLabel, type Purchase } from '@/domain/purchases'
import { pathErrors } from '@/domain/schemas/common'
import { purchaseSchema, type PurchaseForm } from '@/domain/schemas/purchases'
import { todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useStockItems } from '@/features/stock/useStock'
import { useCancelPurchase, useSavePurchase } from './usePurchases'

/** Saisie ou correction d'un achat. Le prix unitaire est calculé en direct, jamais saisi. */
export function PurchaseDialog({
  purchase,
  history,
  onClose,
}: {
  purchase: Purchase | null
  history: readonly Purchase[]
  onClose: () => void
}) {
  const [purchaseId] = useState(() => purchase?.id ?? crypto.randomUUID())
  const [form, setForm] = useState<PurchaseForm>(() => ({
    purchase_date: purchase?.purchase_date ?? todayIso(),
    product_name: purchase?.product_name ?? '',
    supplier: purchase?.supplier ?? '',
    total: purchase ? formatAmountInput(purchase.total_ttc_cents) : '',
    quantity: purchase ? String(purchase.quantity) : '',
    note: purchase?.note ?? '',
  }))
  const [stockItemId, setStockItemId] = useState(purchase?.stock_item_id ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const stockItems = useStockItems()
  const save = useSavePurchase()
  const cancel = useCancelPurchase()
  const productsListId = useId()
  const suppliersListId = useId()

  const set = (key: keyof PurchaseForm) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  // Aperçu en direct du prix unitaire (même calcul que partout ailleurs : src/domain/purchases).
  const previewTotal = parseEuros(form.total)
  const previewQty = /^\d+$/.test(form.quantity.trim()) ? Number(form.quantity.trim()) : 0
  const preview = previewTotal !== null && previewTotal > 0 && previewQty > 0 ? unitCostLabel(previewTotal, previewQty) : null

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = purchaseSchema.safeParse(form)
    if (!parsed.success) {
      setErrors(pathErrors(parsed.error))
      return
    }
    setErrors({})
    const v = parsed.data
    save.mutate(
      {
        id: purchaseId,
        isNew: purchase === null,
        purchase_date: v.purchase_date,
        product_name: v.product_name,
        supplier: v.supplier || null,
        total_ttc_cents: v.total,
        quantity: v.quantity,
        note: v.note || null,
        stock_item_id: stockItemId || null,
      },
      { onSuccess: onClose },
    )
  }

  const cancelled = !!purchase?.cancelled_at
  const error = save.error ?? cancel.error

  return (
    <Dialog
      open
      title={purchase ? 'Modifier l\'achat' : 'Nouvel achat'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Fermer
          </Button>
          <Button type="submit" form="purchase-form" className="flex-1" disabled={save.isPending || cancelled}>
            Enregistrer
          </Button>
        </>
      }
    >
      <form id="purchase-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {error && <Alert tone="danger">{errorMessage(error)}</Alert>}
        {cancelled && <Alert tone="info">Achat annulé : il n'est plus compté dans les totaux. Rétablis-le pour le modifier.</Alert>}

        <Field
          label="Produit"
          value={form.product_name}
          error={errors.product_name}
          onChange={set('product_name')}
          list={productsListId}
          autoComplete="off"
          placeholder="ex. Pack Coca 33 cl"
          disabled={cancelled}
        />
        <datalist id={productsListId}>
          {knownProductNames(history).map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Prix TTC du lot (€)"
            inputMode="decimal"
            value={form.total}
            error={errors.total}
            onChange={set('total')}
            placeholder="15,60"
            className="tabular"
            disabled={cancelled}
          />
          <Field
            label="Quantité dans le lot"
            inputMode="numeric"
            value={form.quantity}
            error={errors.quantity}
            onChange={set('quantity')}
            placeholder="24"
            className="tabular"
            disabled={cancelled}
          />
        </div>

        <div className="flex items-baseline justify-between rounded-card bg-primary-soft px-4 py-3" aria-live="polite">
          <span className="text-sm font-medium text-on-primary-soft">Prix unitaire (calculé)</span>
          <span className="tabular text-2xl font-semibold text-on-primary-soft">{preview ?? '—'}</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date d'achat" type="date" value={form.purchase_date} error={errors.purchase_date} onChange={set('purchase_date')} disabled={cancelled} />
          <Field
            label="Fournisseur (facultatif)"
            value={form.supplier}
            error={errors.supplier}
            onChange={set('supplier')}
            list={suppliersListId}
            autoComplete="off"
            disabled={cancelled}
          />
          <datalist id={suppliersListId}>
            {knownSuppliers(history).map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </div>
        <SelectField
          label="Entre dans le stock suivi"
          options={[
            { value: '', label: 'Non (article non suivi)' },
            ...(stockItems.data ?? []).map((i) => ({ value: i.id, label: `${i.name} : +${form.quantity.trim() || 'quantité'} ${i.unit_label}(s)` })),
          ]}
          value={stockItemId}
          onChange={(e) => setStockItemId(e.target.value)}
          disabled={cancelled}
        />
        <TextAreaField label="Note (facultatif)" value={form.note} error={errors.note} onChange={set('note')} disabled={cancelled} />

        {purchase && (
          <Button
            variant="secondary"
            className="w-full"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate({ id: purchase.id, cancelled: !cancelled }, { onSuccess: onClose })}
          >
            {cancelled ? 'Rétablir cet achat' : 'Annuler cet achat'}
          </Button>
        )}
      </form>
    </Dialog>
  )
}
