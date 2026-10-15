import { useState } from 'react'
import { Alert, Button, Card, cn } from '@/components/ui'
import { formatAmountInput } from '@/domain/money'
import { findPreset } from '@/domain/purchases'
import { pathErrors } from '@/domain/schemas/common'
import { purchaseProductSchema, type PurchaseProductForm } from '@/domain/schemas/purchases'
import { errorMessage } from '@/lib/errors'
import { matchesSearch } from '@/lib/text'
import type { PurchaseProduct } from '@/services/purchases.service'
import type { StockItem } from '@/services/stock.service'
import { useStockItems } from '@/features/stock/useStock'
import { usePurchaseProducts, useSavePurchaseProduct } from './usePurchases'

const EMPTY: PurchaseProductForm = { name: '', unit_price: '', stock_item_id: '', supplier: '' }

/**
 * « Mes produits » : produits achetés régulièrement, préparés une fois (nom, prix TTC unitaire, stock),
 * proposés ensuite dans « Nouvel achat ». Chaque achat met le prix à jour. Retirer ≠ supprimer.
 */
export function ProductsPanel({ search }: { search: string }) {
  const products = usePurchaseProducts()
  const stockItems = useStockItems()
  const [showRetired, setShowRetired] = useState(false)

  if (products.isError) return <Alert tone="danger">{errorMessage(products.error)}</Alert>
  if (!products.data) return <p className="text-muted">Chargement…</p>

  const list = products.data.filter((p) => matchesSearch(`${p.name} ${p.supplier ?? ''}`, search))
  const active = list.filter((p) => p.active)
  const retired = list.filter((p) => !p.active)
  const items = stockItems.data ?? []

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-2xl">Mes produits</h2>
        <p className="text-sm text-muted">
          Tes produits habituels et leur prix TTC unitaire : ils sont proposés dans « Nouvel achat », il ne reste que la
          quantité à saisir. Chaque achat met le prix à jour tout seul.
        </p>
      </div>

      <ProductRow product={null} items={items} all={products.data} />

      {active.length === 0 ? (
        <p className="text-sm text-muted">{search ? 'Aucun produit ne correspond à la recherche.' : 'Aucun produit pour l’instant.'}</p>
      ) : (
        <ul className="space-y-2">
          {active.map((p) => (
            <li key={p.id}>
              <ProductRow product={p} items={items} all={products.data} />
            </li>
          ))}
        </ul>
      )}

      {retired.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3">
          <button type="button" className="text-sm text-muted underline underline-offset-2" onClick={() => setShowRetired((v) => !v)}>
            {showRetired ? 'Masquer' : 'Voir'} les produits retirés ({retired.length})
          </button>
          {showRetired && (
            <ul className="space-y-2">
              {retired.map((p) => (
                <li key={p.id}>
                  <ProductRow product={p} items={items} all={products.data} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  )
}

/** Une ligne modifiable sur place (product = null : ligne d'ajout). */
function ProductRow({ product, items, all }: { product: PurchaseProduct | null; items: readonly StockItem[]; all: readonly PurchaseProduct[] }) {
  const initial: PurchaseProductForm = product
    ? {
        name: product.name,
        unit_price: formatAmountInput(product.unit_price_cents),
        stock_item_id: product.stock_item_id ?? '',
        supplier: product.supplier ?? '',
      }
    : EMPTY
  const [form, setForm] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useSavePurchaseProduct()
  const isNew = product === null
  const dirty = (Object.keys(initial) as Array<keyof PurchaseProductForm>).some((k) => form[k] !== initial[k])
  const retired = product !== null && !product.active

  function submit() {
    const parsed = purchaseProductSchema.safeParse(form)
    if (!parsed.success) {
      setErrors(pathErrors(parsed.error))
      return
    }
    const duplicate = findPreset(all, parsed.data.name)
    if (duplicate && duplicate.id !== product?.id) {
      setErrors({ name: `« ${duplicate.name} » existe déjà${duplicate.active ? '' : ' (retiré : réactive-le)'}` })
      return
    }
    setErrors({})
    const v = parsed.data
    save.mutate(
      {
        id: product?.id ?? crypto.randomUUID(),
        isNew,
        name: v.name,
        unit_price_cents: v.unit_price,
        stock_item_id: v.stock_item_id || null,
        supplier: v.supplier || null,
        active: product?.active ?? true,
      },
      { onSuccess: () => isNew && setForm(EMPTY) },
    )
  }

  function setActive(active: boolean) {
    if (!product) return
    save.mutate({
      id: product.id,
      isNew: false,
      name: product.name,
      unit_price_cents: product.unit_price_cents,
      stock_item_id: product.stock_item_id,
      supplier: product.supplier,
      active,
    })
  }

  const input = 'min-h-12 min-w-0 rounded-card border bg-bg px-3 focus:outline-none focus:ring-2 focus:ring-primary'

  return (
    <div className={cn('space-y-1 rounded-card border border-border p-2', isNew ? 'bg-primary-soft' : 'bg-bg', retired && 'opacity-60')}>
      <form
        className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_10rem_9rem_auto]"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <input
          aria-label="Nom du produit"
          placeholder={isNew ? 'Nouveau produit (ex. Pains burger)' : 'Nom'}
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          className={cn(input, 'col-span-2 font-medium sm:col-span-1', errors.name ? 'border-primary' : 'border-border')}
        />
        <input
          aria-label="Prix TTC unitaire (€)"
          inputMode="decimal"
          placeholder="Prix €"
          value={form.unit_price}
          onChange={(e) => setForm((f) => ({ ...f, unit_price: e.target.value }))}
          className={cn(input, 'text-right tabular', errors.unit_price ? 'border-primary' : 'border-border')}
        />
        <select
          aria-label="Stock"
          value={form.stock_item_id}
          onChange={(e) => setForm((f) => ({ ...f, stock_item_id: e.target.value }))}
          className={cn(input, 'border-border')}
        >
          <option value="">Non suivi</option>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
        <input
          aria-label="Fournisseur"
          placeholder="Fournisseur"
          value={form.supplier}
          onChange={(e) => setForm((f) => ({ ...f, supplier: e.target.value }))}
          className={cn(input, 'border-border')}
        />
        <span className="col-span-2 flex justify-end gap-1 sm:col-span-1">
          {(isNew || dirty) && (
            <Button type="submit" size="md" disabled={save.isPending || (isNew && form.name.trim() === '')}>
              {isNew ? 'Ajouter' : 'OK'}
            </Button>
          )}
          {!isNew && !dirty && (
            <Button variant="ghost" size="md" disabled={save.isPending} onClick={() => setActive(retired)}>
              {retired ? 'Réactiver' : 'Retirer'}
            </Button>
          )}
        </span>
      </form>
      {(errors.name || errors.unit_price || errors.supplier) && (
        <p className="px-1 text-xs text-primary">{errors.name ?? errors.unit_price ?? errors.supplier}</p>
      )}
      {save.isError && <p className="px-1 text-xs text-primary">{errorMessage(save.error)}</p>}
    </div>
  )
}
