import { useId, useMemo, useState, type FormEvent } from 'react'
import { Alert, Button, Dialog, Field, SelectField, StockIcon, TextAreaField, cn } from '@/components/ui'
import { formatAmountInput, formatEuros, parseEuros } from '@/domain/money'
import {
  knownProductNames,
  knownSuppliers,
  linkedPriceText,
  presetsFromProducts,
  totalFromPrice,
  type PriceSource,
  type Purchase,
  type PurchasePreset,
} from '@/domain/purchases'
import { pathErrors } from '@/domain/schemas/common'
import { purchaseSchema } from '@/domain/schemas/purchases'
import { todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import type { StockItem } from '@/services/stock.service'
import { useStockItems } from '@/features/stock/useStock'
import { useDeletePurchase, usePurchaseProducts, useSavePurchase } from './usePurchases'

type Prices = { source: PriceSource; unit: string; total: string }
type Step = 'type' | 'product' | 'details'
/** Type d'achat choisi : un article de stock (canettes, bouteilles…) ou « Autre achat » (null). */
type Kind = { item: StockItem | null }

/** Recalcule la case non saisie à partir de celle que le gérant a remplie. */
function linkPrices(prices: Prices, quantityText: string): Prices {
  const qty = /^\d+$/.test(quantityText.trim()) ? Number(quantityText.trim()) : 0
  const typed = parseEuros(prices.source === 'unit' ? prices.unit : prices.total)
  const linked = typed !== null && typed > 0 && qty > 0 ? linkedPriceText(prices.source, typed, qty) : ''
  return prices.source === 'unit' ? { ...prices, total: linked } : { ...prices, unit: linked }
}

/** « Canettes » → « canette », pour « + Nouvelle canette » / « Choisis ta canette ». */
const singular = (name: string) => name.toLocaleLowerCase('fr').replace(/s(\s|$)/, '$1').trim()

/**
 * Nouvel achat en 3 touches : 1. le type (tuiles avec icône : canettes, bouteilles, pains burger,
 * emballages, ou autre achat) ; 2. le produit dans la liste de ce type (Mes produits) ;
 * 3. la quantité et le prix (pré-rempli), le total et le stock se font seuls.
 * Un achat existant s'ouvre directement sur l'étape 3.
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
  const stockItems = useStockItems()
  const products = usePurchaseProducts()
  const presets = useMemo(() => presetsFromProducts(products.data ?? []), [products.data])
  const save = useSavePurchase()
  const remove = useDeletePurchase()
  const quantityId = useId()
  const productsListId = useId()
  const suppliersListId = useId()

  const [purchaseId] = useState(() => purchase?.id ?? crypto.randomUUID())
  const [step, setStep] = useState<Step>(purchase ? 'details' : 'type')
  const [kind, setKind] = useState<Kind | null>(null)
  const [nameLocked, setNameLocked] = useState(false) // produit choisi dans la liste : nom affiché, pas saisi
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
  const [showDetails, setShowDetails] = useState(() => !!(purchase?.supplier || purchase?.note))
  const [errors, setErrors] = useState<Record<string, string>>({})

  const items = stockItems.data ?? []
  const kindProducts = kind ? presets.filter((p) => (kind.item ? p.stockItemId === kind.item.id : p.stockItemId === null)) : []
  const focusQuantity = () => setTimeout(() => document.getElementById(quantityId)?.focus(), 0)

  function chooseKind(item: StockItem | null) {
    setKind({ item })
    setStockItemId(item?.id ?? '')
    setStep('product')
  }

  function chooseProduct(preset: PurchasePreset) {
    setForm((f) => ({ ...f, product_name: preset.name, supplier: f.supplier || preset.supplier || '' }))
    setPrices(linkPrices({ source: 'unit', unit: formatAmountInput(preset.unitCents), total: '' }, form.quantity))
    setNameLocked(true)
    setStep('details')
    focusQuantity()
  }

  function newProduct() {
    setForm((f) => ({ ...f, product_name: '' }))
    setPrices({ source: 'unit', unit: '', total: '' })
    setNameLocked(false)
    setStep('details')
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
  const stockItem = items.find((i) => i.id === stockItemId) ?? null
  const kindLabel = kind?.item ? kind.item.name : 'Autre achat'
  const priceInput = (source: PriceSource) =>
    cn(
      'block w-full min-h-touch rounded-card border px-4 text-lg tabular focus:outline-none focus:ring-2 focus:ring-primary',
      prices.source === source ? 'border-primary bg-bg' : 'border-border bg-card text-muted',
    )

  const back = (to: Step) => (
    <button type="button" className="text-sm text-muted underline underline-offset-2" onClick={() => setStep(to)}>
      ‹ Retour
    </button>
  )

  return (
    <Dialog
      open
      title={purchase ? 'Modifier l\'achat' : 'Nouvel achat'}
      onClose={onClose}
      footer={
        step === 'details' ? (
          <>
            <Button variant="secondary" className="flex-1" onClick={onClose}>
              Fermer
            </Button>
            <Button type="submit" form="purchase-form" className="flex-1" disabled={save.isPending || remove.isPending}>
              Enregistrer
            </Button>
          </>
        ) : (
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Fermer
          </Button>
        )
      }
    >
      {/* Étape 1 : le type d'achat */}
      {step === 'type' && (
        <div className="space-y-3">
          <p className="text-sm text-muted">Qu'as-tu acheté ?</p>
          <div className="grid grid-cols-2 gap-3">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => chooseKind(item)}
                className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-card border border-border bg-card p-4 text-text hover:border-primary hover:bg-card-hover active:scale-[0.98]"
              >
                <StockIcon name={item.name} className="h-12 w-12 text-primary" />
                <span className="font-display text-lg uppercase tracking-wide">{item.name}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => chooseKind(null)}
            className="flex w-full items-center gap-3 rounded-card border border-border bg-bg px-4 py-3 text-left text-muted hover:bg-card-hover"
          >
            <StockIcon name={null} className="h-8 w-8" />
            <span>
              <span className="block font-medium text-text">Autre achat</span>
              <span className="text-xs">Viande, sauces, produits non suivis en stock…</span>
            </span>
          </button>
        </div>
      )}

      {/* Étape 2 : le produit de ce type */}
      {step === 'product' && kind && (
        <div className="space-y-3">
          {back('type')}
          <div className="flex items-center gap-3">
            <StockIcon name={kind.item?.name ?? null} className="h-10 w-10 text-primary" />
            <h3 className="text-2xl">{kindLabel}</h3>
          </div>
          {kindProducts.length > 0 && (
            <ul className="space-y-2">
              {kindProducts.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => chooseProduct(p)}
                    className="flex min-h-touch w-full items-center justify-between gap-3 rounded-card border border-border bg-card px-4 text-left hover:border-primary hover:bg-card-hover active:scale-[0.99]"
                  >
                    <span className="font-display text-lg uppercase tracking-wide">{p.name}</span>
                    <span className="tabular text-sm text-muted">{formatEuros(p.unitCents)} l'unité</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={newProduct}
            className="flex min-h-touch w-full items-center justify-center rounded-card border border-dashed border-border px-4 text-muted hover:border-primary hover:text-text"
          >
            + {kind.item ? `Nouvelle ${singular(kind.item.name)}`.replace('Nouvelle pain burger', 'Nouveau pain burger').replace('Nouvelle emballage', 'Nouvel emballage') : 'Nouveau produit'}
          </button>
        </div>
      )}

      {/* Étape 3 : quantité et prix */}
      {step === 'details' && (
        <form id="purchase-form" className="space-y-4" onSubmit={onSubmit} noValidate>
          {error && <Alert tone="danger">{errorMessage(error)}</Alert>}
          {!purchase && back('product')}

          {nameLocked ? (
            <div className="flex items-center gap-3 rounded-card bg-card px-4 py-3">
              <StockIcon name={stockItem?.name ?? null} className="h-10 w-10 text-primary" />
              <span>
                <span className="block font-display text-xl uppercase tracking-wide">{form.product_name}</span>
                <span className="text-xs text-muted">{stockItem ? `Stock ${stockItem.name}` : 'Non suivi en stock'}</span>
              </span>
            </div>
          ) : (
            <>
              <Field
                label="Nom du produit"
                value={form.product_name}
                error={errors.product_name}
                onChange={(e) => setForm((f) => ({ ...f, product_name: e.target.value }))}
                list={productsListId}
                autoComplete="off"
                placeholder={kind?.item ? `ex. ${kind.item.name === 'Canettes' ? 'Coca' : kind.item.name === 'Bouteilles' ? '7 Up' : 'Rustic'}` : 'ex. Steaks hachés'}
                autoFocus={!purchase}
              />
              <datalist id={productsListId}>
                {knownProductNames(history).map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
              {purchase && (
                <SelectField
                  label="Stock"
                  options={[{ value: '', label: 'Non suivi' }, ...items.map((i) => ({ value: i.id, label: i.name }))]}
                  value={stockItemId}
                  onChange={(e) => setStockItemId(e.target.value)}
                />
              )}
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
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
            <label className="space-y-1.5">
              <span className="block text-sm font-medium text-muted">Prix à l'unité (€)</span>
              <input
                inputMode="decimal"
                placeholder="1,79"
                value={prices.unit}
                onChange={(e) => setPrice('unit', e.target.value)}
                className={priceInput('unit')}
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="block text-xs text-muted">ou total de la ligne du ticket (€)</span>
            <input
              inputMode="decimal"
              placeholder="12,99"
              value={prices.total}
              onChange={(e) => setPrice('total', e.target.value)}
              className={priceInput('total')}
            />
          </label>
          {errors.price && <p className="text-sm text-primary">{errors.price}</p>}

          <div className="flex items-baseline justify-between rounded-card bg-primary-soft px-4 py-3" aria-live="polite">
            <span className="text-sm font-medium text-on-primary-soft">
              Total payé{stockItem && qty > 0 ? ` · stock ${stockItem.name} +${qty}` : ''}
            </span>
            <span className="tabular text-2xl font-semibold text-on-primary-soft">{total === null ? '—' : formatEuros(total)}</span>
          </div>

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
      )}
    </Dialog>
  )
}
