import { useId, useMemo, useState, type FormEvent } from 'react'
import { Alert, Button, Dialog, Field, SelectField, TextAreaField } from '@/components/ui'
import { formatAmountInput, formatEuros, parseEuros } from '@/domain/money'
import {
  findPreset,
  knownProductNames,
  knownSuppliers,
  presetsFromProducts,
  purchaseTotal,
  suggestStockItem,
  unitPriceFromTotal,
  type Purchase,
  type PurchasePreset,
} from '@/domain/purchases'
import { pathErrors } from '@/domain/schemas/common'
import { purchaseSchema, type PurchaseForm } from '@/domain/schemas/purchases'
import { todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useStockItems } from '@/features/stock/useStock'
import { useCancelPurchase, usePurchaseProducts, useSavePurchase } from './usePurchases'

/**
 * Saisie ou correction d'un achat : nom, prix TTC unitaire, quantité ; le total est calculé
 * (prix unitaire × quantité). L'article de stock (canettes, bouteilles…) est proposé
 * automatiquement d'après le nom, quelle que soit la marque.
 * Produit habituel : le choisir pré-remplit nom, prix du dernier achat, stock et fournisseur ;
 * il ne reste que la quantité.
 */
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
  // Ancien achat saisi au total (ex. 11,99 € pour 24) : on garde ce total tant que prix et quantité ne changent pas.
  const [legacyTotal, setLegacyTotal] = useState<number | null>(() =>
    purchase && !unitPriceFromTotal(purchase.total_ttc_cents, purchase.quantity).exact ? purchase.total_ttc_cents : null,
  )
  const [form, setForm] = useState<PurchaseForm>(() => ({
    purchase_date: purchase?.purchase_date ?? todayIso(),
    product_name: purchase?.product_name ?? '',
    supplier: purchase?.supplier ?? '',
    unit_price: purchase ? formatAmountInput(unitPriceFromTotal(purchase.total_ttc_cents, purchase.quantity).unitCents) : '',
    quantity: purchase ? String(purchase.quantity) : '',
    note: purchase?.note ?? '',
  }))
  const [stockItemId, setStockItemId] = useState(purchase?.stock_item_id ?? '')
  // Tant que le gérant n'a pas choisi lui-même, l'article de stock suit le nom saisi.
  const [stockTouched, setStockTouched] = useState(purchase !== null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const stockItems = useStockItems()
  const save = useSavePurchase()
  const cancel = useCancelPurchase()
  const productsListId = useId()
  const suppliersListId = useId()
  const quantityId = useId()
  const products = usePurchaseProducts()
  const presets = useMemo(() => presetsFromProducts(products.data ?? []), [products.data])
  const [presetName, setPresetName] = useState('')

  /** Pré-remplit depuis un produit habituel (prix modifiable), puis place le curseur sur la quantité. */
  function applyPreset(preset: PurchasePreset) {
    setPresetName(preset.name)
    setLegacyTotal(null)
    setForm((f) => ({
      ...f,
      product_name: preset.name,
      unit_price: formatAmountInput(preset.unitCents),
      supplier: f.supplier || preset.supplier || '',
    }))
    setStockItemId(preset.stockItemId ?? suggestStockItem(preset.name, stockItems.data ?? [], history) ?? '')
    setStockTouched(true)
    setTimeout(() => document.getElementById(quantityId)?.focus(), 0)
  }

  const set = (key: keyof PurchaseForm) => (e: { target: { value: string } }) => {
    const value = e.target.value
    if (key === 'unit_price' || key === 'quantity') setLegacyTotal(null)
    setForm((f) => ({ ...f, [key]: value }))
    if (key === 'product_name') {
      // Nom modifié à la main : ce n'est plus le produit habituel choisi dans la liste.
      setPresetName((current) => (findPreset(presets, value)?.name === current ? current : ''))
      if (!stockTouched) setStockItemId(suggestStockItem(value, stockItems.data ?? [], history) ?? '')
    }
  }

  // Total affiché en direct (même calcul que l'enregistrement : src/domain/purchases).
  const unit = parseEuros(form.unit_price)
  const qty = /^\d+$/.test(form.quantity.trim()) ? Number(form.quantity.trim()) : 0
  const total = legacyTotal ?? (unit !== null && unit > 0 && qty > 0 ? purchaseTotal(unit, qty) : null)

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
        total_ttc_cents: legacyTotal ?? v.total,
        quantity: v.quantity,
        note: v.note || null,
        stock_item_id: stockItemId || null,
      },
      { onSuccess: onClose },
    )
  }

  const cancelled = !!purchase?.cancelled_at
  const error = save.error ?? cancel.error
  const stockItem = (stockItems.data ?? []).find((i) => i.id === stockItemId)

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

        {purchase === null && presets.length > 0 && (
          <SelectField
            label="Produit habituel"
            options={[
              { value: '', label: '— Nouveau produit —' },
              ...presets.map((p) => ({ value: p.name, label: `${p.name} · ${formatEuros(p.unitCents)}` })),
            ]}
            value={presetName}
            onChange={(e) => {
              const preset = presets.find((p) => p.name === e.target.value)
              if (preset) applyPreset(preset)
              else {
                setPresetName('')
                setForm((f) => ({ ...f, product_name: '', unit_price: '' }))
                setStockTouched(false)
                setStockItemId('')
              }
            }}
            disabled={cancelled}
          />
        )}

        <Field
          label="Nom du produit"
          value={form.product_name}
          error={errors.product_name}
          onChange={set('product_name')}
          list={productsListId}
          autoComplete="off"
          placeholder="ex. Bouteille 7Up"
          disabled={cancelled}
        />
        <datalist id={productsListId}>
          {knownProductNames(history).map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>

        <div className="grid grid-cols-2 gap-4">
          <Field
            label="Prix TTC unitaire (€)"
            inputMode="decimal"
            value={form.unit_price}
            error={errors.unit_price}
            onChange={set('unit_price')}
            placeholder="1,79"
            className="tabular"
            disabled={cancelled}
          />
          <Field
            id={quantityId}
            label="Quantité"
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
          <span className="text-sm font-medium text-on-primary-soft">Total TTC (calculé)</span>
          <span className="tabular text-2xl font-semibold text-on-primary-soft">{total === null ? '—' : formatEuros(total)}</span>
        </div>
        {legacyTotal !== null && (
          <p className="text-xs text-muted">Total d'origine conservé ; il sera recalculé si tu changes le prix ou la quantité.</p>
        )}

        <SelectField
          label="Stock"
          options={[
            { value: '', label: 'Non suivi' },
            ...(stockItems.data ?? []).map((i) => ({ value: i.id, label: i.name })),
          ]}
          value={stockItemId}
          onChange={(e) => {
            setStockTouched(true)
            setStockItemId(e.target.value)
          }}
          disabled={cancelled}
        />
        {stockItem && qty > 0 && (
          <p className="-mt-2 text-xs text-muted">
            +{qty} dans le stock {stockItem.name}, quelle que soit la marque.
          </p>
        )}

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
