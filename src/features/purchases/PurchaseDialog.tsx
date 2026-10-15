import { useId, useMemo, useState, type FormEvent } from 'react'
import { Alert, Button, Dialog, Field, SelectField, TextAreaField, cn } from '@/components/ui'
import { formatAmountInput, formatEuros, parseEuros } from '@/domain/money'
import {
  findPreset,
  knownProductNames,
  knownSuppliers,
  linkedPriceText,
  presetsFromProducts,
  suggestStockItem,
  totalFromPrice,
  type PriceSource,
  type Purchase,
  type PurchasePreset,
} from '@/domain/purchases'
import { pathErrors } from '@/domain/schemas/common'
import { purchaseSchema } from '@/domain/schemas/purchases'
import { todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useStockItems } from '@/features/stock/useStock'
import { useDeletePurchase, usePurchaseProducts, useSavePurchase } from './usePurchases'

type Prices = { source: PriceSource; unit: string; total: string }

/** Recalcule la case non saisie à partir de celle que le gérant a remplie. */
function linkPrices(prices: Prices, quantityText: string): Prices {
  const qty = /^\d+$/.test(quantityText.trim()) ? Number(quantityText.trim()) : 0
  const typed = parseEuros(prices.source === 'unit' ? prices.unit : prices.total)
  const linked = typed !== null && typed > 0 && qty > 0 ? linkedPriceText(prices.source, typed, qty) : ''
  return prices.source === 'unit' ? { ...prices, total: linked } : { ...prices, unit: linked }
}

/**
 * Nouvel achat « comme sur le ticket » : produit, quantité, puis le prix tel qu'il est écrit —
 * à l'unité OU total de la ligne ; l'autre case se calcule. Un produit habituel pré-remplit
 * nom, prix, stock et fournisseur : il ne reste que la quantité. Date, fournisseur et note
 * sont repliés dans « Plus de détails ».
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
  const [form, setForm] = useState(() => ({
    purchase_date: purchase?.purchase_date ?? todayIso(),
    product_name: purchase?.product_name ?? '',
    supplier: purchase?.supplier ?? '',
    quantity: purchase ? String(purchase.quantity) : '',
    note: purchase?.note ?? '',
  }))
  // Achat existant : on repart du total payé (exact), le prix unitaire s'en déduit.
  const [prices, setPrices] = useState<Prices>(() =>
    purchase
      ? linkPrices({ source: 'total', unit: '', total: formatAmountInput(purchase.total_ttc_cents) }, String(purchase.quantity))
      : { source: 'unit', unit: '', total: '' },
  )
  const [stockItemId, setStockItemId] = useState(purchase?.stock_item_id ?? '')
  // Tant que le gérant n'a pas choisi lui-même, l'article de stock suit le nom saisi.
  const [stockTouched, setStockTouched] = useState(purchase !== null)
  const [showDetails, setShowDetails] = useState(() => !!(purchase?.supplier || purchase?.note))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const stockItems = useStockItems()
  const save = useSavePurchase()
  const remove = useDeletePurchase()
  const productsListId = useId()
  const suppliersListId = useId()
  const quantityId = useId()
  const products = usePurchaseProducts()
  const presets = useMemo(() => presetsFromProducts(products.data ?? []), [products.data])
  const [presetName, setPresetName] = useState('')

  /** Pré-remplit depuis un produit habituel (prix modifiable), puis place le curseur sur la quantité. */
  function applyPreset(preset: PurchasePreset) {
    setPresetName(preset.name)
    setForm((f) => ({ ...f, product_name: preset.name, supplier: f.supplier || preset.supplier || '' }))
    setPrices(linkPrices({ source: 'unit', unit: formatAmountInput(preset.unitCents), total: '' }, form.quantity))
    setStockItemId(preset.stockItemId ?? suggestStockItem(preset.name, stockItems.data ?? [], history) ?? '')
    setStockTouched(true)
    setTimeout(() => document.getElementById(quantityId)?.focus(), 0)
  }

  function setName(value: string) {
    setForm((f) => ({ ...f, product_name: value }))
    setPresetName((current) => (findPreset(presets, value)?.name === current ? current : ''))
    if (!stockTouched) setStockItemId(suggestStockItem(value, stockItems.data ?? [], history) ?? '')
  }

  function setQuantity(value: string) {
    setForm((f) => ({ ...f, quantity: value }))
    setPrices((p) => linkPrices(p, value))
  }

  function setPrice(source: PriceSource, value: string) {
    setPrices(linkPrices({ source, unit: source === 'unit' ? value : '', total: source === 'total' ? value : '' }, form.quantity))
  }

  // Total payé affiché en direct (même calcul que l'enregistrement : src/domain/purchases).
  const qty = /^\d+$/.test(form.quantity.trim()) ? Number(form.quantity.trim()) : 0
  const typed = parseEuros(prices.source === 'unit' ? prices.unit : prices.total)
  const total = typed !== null && typed > 0 && qty > 0 ? totalFromPrice(prices.source, typed, qty) : null

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = purchaseSchema.safeParse({
      ...form,
      price_source: prices.source,
      price: prices.source === 'unit' ? prices.unit : prices.total,
    })
    if (!parsed.success) {
      const errs = pathErrors(parsed.error)
      setErrors(errs)
      if (errs.purchase_date || errs.supplier || errs.note) setShowDetails(true)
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

  const error = save.error ?? remove.error
  const stockItem = (stockItems.data ?? []).find((i) => i.id === stockItemId)
  const priceInput = (source: PriceSource) =>
    cn(
      'block w-full min-h-touch rounded-card border px-4 text-lg tabular focus:outline-none focus:ring-2 focus:ring-primary',
      prices.source === source ? 'border-primary bg-bg' : 'border-border bg-card text-muted',
    )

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
          <Button type="submit" form="purchase-form" className="flex-1" disabled={save.isPending || remove.isPending}>
            Enregistrer
          </Button>
        </>
      }
    >
      <form id="purchase-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {error && <Alert tone="danger">{errorMessage(error)}</Alert>}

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
                setForm((f) => ({ ...f, product_name: '' }))
                setPrices({ source: 'unit', unit: '', total: '' })
                setStockTouched(false)
                setStockItemId('')
              }
            }}
          />
        )}

        <Field
          label="Nom du produit"
          value={form.product_name}
          error={errors.product_name}
          onChange={(e) => setName(e.target.value)}
          list={productsListId}
          autoComplete="off"
          placeholder="ex. Canette Coca"
        />
        <datalist id={productsListId}>
          {knownProductNames(history).map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>

        <Field
          id={quantityId}
          label="Quantité"
          inputMode="numeric"
          value={form.quantity}
          error={errors.quantity}
          onChange={(e) => setQuantity(e.target.value)}
          placeholder="24"
          className="tabular"
        />

        <div className="space-y-1.5">
          <p className="text-sm font-medium text-muted">Prix, comme sur le ticket : remplis l'une des deux cases</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="block text-xs text-muted">Prix à l'unité (€)</span>
              <input
                inputMode="decimal"
                placeholder="1,79"
                value={prices.unit}
                onChange={(e) => setPrice('unit', e.target.value)}
                className={priceInput('unit')}
              />
            </label>
            <label className="space-y-1">
              <span className="block text-xs text-muted">Total de la ligne (€)</span>
              <input
                inputMode="decimal"
                placeholder="12,99"
                value={prices.total}
                onChange={(e) => setPrice('total', e.target.value)}
                className={priceInput('total')}
              />
            </label>
          </div>
          {errors.price && <p className="text-sm text-primary">{errors.price}</p>}
        </div>

        <div className="flex items-baseline justify-between rounded-card bg-primary-soft px-4 py-3" aria-live="polite">
          <span className="text-sm font-medium text-on-primary-soft">Total payé</span>
          <span className="tabular text-2xl font-semibold text-on-primary-soft">{total === null ? '—' : formatEuros(total)}</span>
        </div>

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
        />
        {stockItem && qty > 0 && (
          <p className="-mt-2 text-xs text-muted">
            +{qty} dans le stock {stockItem.name}, quelle que soit la marque.
          </p>
        )}

        <div className="space-y-3">
          <button
            type="button"
            className="text-sm text-muted underline underline-offset-2"
            aria-expanded={showDetails}
            onClick={() => setShowDetails((v) => !v)}
          >
            {showDetails ? 'Moins de détails' : `Plus de détails (date${form.purchase_date === todayIso() ? " : aujourd'hui" : ''}, fournisseur, note)`}
          </button>
          {showDetails && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Date d'achat"
                  type="date"
                  value={form.purchase_date}
                  error={errors.purchase_date}
                  onChange={(e) => setForm((f) => ({ ...f, purchase_date: e.target.value }))}
                />
                <Field
                  label="Fournisseur (facultatif)"
                  value={form.supplier}
                  error={errors.supplier}
                  onChange={(e) => setForm((f) => ({ ...f, supplier: e.target.value }))}
                  list={suppliersListId}
                  autoComplete="off"
                />
                <datalist id={suppliersListId}>
                  {knownSuppliers(history).map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </div>
              <TextAreaField
                label="Note (facultatif)"
                value={form.note}
                error={errors.note}
                onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
              />
            </>
          )}
        </div>

        {purchase && (
          <Button
            variant="secondary"
            className="w-full"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`Supprimer définitivement l'achat « ${purchase.product_name} » ? Il disparaîtra de la liste, des totaux, du stock et des exports.`)) {
                remove.mutate(purchase.id, { onSuccess: onClose })
              }
            }}
          >
            Supprimer cet achat
          </Button>
        )}
      </form>
    </Dialog>
  )
}
