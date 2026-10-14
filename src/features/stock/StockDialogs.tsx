import { useState, type FormEvent } from 'react'
import { Alert, Button, Dialog, Field, SelectField } from '@/components/ui'
import { STOCK_SCOPE_LABELS, type StockRuleScope } from '@/domain/stock'
import { pathErrors } from '@/domain/schemas/common'
import { adjustmentSchema, inventorySchema, stockRuleSchema } from '@/domain/schemas/stock'
import { todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import type { CatalogData } from '@/services/catalog.service'
import type { StockItem } from '@/services/stock.service'
import { useAddStockMovement, useAddStockRule } from './useStock'

/** Inventaire (quantité comptée) ou ajustement (± avec motif). Ajout seul. */
export function MovementDialog({ kind, item, onClose }: { kind: 'inventory' | 'adjustment'; item: StockItem; onClose: () => void }) {
  const [form, setForm] = useState({ movement_date: todayIso(), quantity: '', reason: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const add = useAddStockMovement()
  const inventory = kind === 'inventory'

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = inventory
      ? inventorySchema.transform((v) => ({ ...v, reason: null })).safeParse(form)
      : adjustmentSchema.safeParse(form)
    if (!parsed.success) {
      setErrors(pathErrors(parsed.error))
      return
    }
    setErrors({})
    add.mutate(
      {
        stock_item_id: item.id,
        kind,
        movement_date: parsed.data.movement_date,
        quantity: parsed.data.quantity,
        reason: parsed.data.reason,
      },
      { onSuccess: onClose },
    )
  }

  return (
    <Dialog
      open
      title={`${inventory ? 'Inventaire' : 'Ajustement'} · ${item.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="stock-movement-form" className="flex-1" disabled={add.isPending}>
            Enregistrer
          </Button>
        </>
      }
    >
      <form id="stock-movement-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {add.isError && <Alert tone="danger">{errorMessage(add.error)}</Alert>}
        <p className="text-sm text-muted">
          {inventory
            ? 'Compte le stock réel avant le service et avant de ranger les achats du jour. Le calcul repart de ce chiffre.'
            : 'Corrige le stock sans refaire l\'inventaire : négatif pour une perte ou une casse, positif pour un retour.'}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date" type="date" value={form.movement_date} error={errors.movement_date} onChange={(e) => setForm((f) => ({ ...f, movement_date: e.target.value }))} />
          <Field
            label={inventory ? `Quantité comptée (${item.unit_label}s)` : 'Quantité (+ ou −)'}
            inputMode={inventory ? 'numeric' : 'text'}
            value={form.quantity}
            error={errors.quantity}
            placeholder={inventory ? '48' : '-2'}
            onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
            className="tabular"
          />
        </div>
        {!inventory && (
          <Field label="Motif" value={form.reason} error={errors.reason} placeholder="ex. Canettes abîmées" onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} />
        )}
        <p className="text-xs text-muted">Un mouvement enregistré ne se modifie pas : on corrige par un nouvel ajustement ou un nouvel inventaire.</p>
      </form>
    </Dialog>
  )
}

/** Nouvelle règle de sortie : une catégorie ou un produit, en menu / seul / toujours, × unités. */
export function RuleDialog({ item, catalog, onClose }: { item: StockItem; catalog: CatalogData | undefined; onClose: () => void }) {
  const [form, setForm] = useState<{ target: string; applies_to: StockRuleScope; units: string }>({ target: '', applies_to: 'all', units: '1' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const add = useAddStockRule()

  const categories = (catalog?.categories ?? []).filter((c) => c.active).sort((a, b) => a.sort_order - b.sort_order)
  const options = [
    { value: '', label: 'Choisir…' },
    ...categories.map((c) => ({ value: `c:${c.id}`, label: `Catégorie ${c.name} (tous ses produits)` })),
    ...categories.flatMap((c) =>
      (catalog?.products ?? [])
        .filter((p) => p.active && p.category_id === c.id && p.kind !== 'supplement')
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((p) => ({ value: `p:${p.id}`, label: `${c.name} › ${p.name}` })),
    ),
  ]

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = stockRuleSchema.safeParse(form)
    if (!parsed.success) {
      setErrors(pathErrors(parsed.error))
      return
    }
    setErrors({})
    const [type, id] = [parsed.data.target.slice(0, 1), parsed.data.target.slice(2)]
    add.mutate(
      {
        stock_item_id: item.id,
        category_id: type === 'c' ? id : null,
        product_id: type === 'p' ? id : null,
        applies_to: parsed.data.applies_to,
        units: parsed.data.units,
      },
      { onSuccess: onClose },
    )
  }

  return (
    <Dialog
      open
      title={`Règle de sortie · ${item.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="stock-rule-form" className="flex-1" disabled={add.isPending || !catalog}>
            Ajouter
          </Button>
        </>
      }
    >
      <form id="stock-rule-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {add.isError && <Alert tone="danger">{errorMessage(add.error)}</Alert>}
        <SelectField label="Produit vendu" options={options} value={form.target} error={errors.target} onChange={(e) => setForm((f) => ({ ...f, target: e.target.value }))} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Quand"
            options={(Object.keys(STOCK_SCOPE_LABELS) as StockRuleScope[]).map((k) => ({ value: k, label: STOCK_SCOPE_LABELS[k] }))}
            value={form.applies_to}
            onChange={(e) => setForm((f) => ({ ...f, applies_to: e.target.value as StockRuleScope }))}
          />
          <Field
            label={`${item.unit_label}s retiré(e)s par vente`}
            inputMode="numeric"
            value={form.units}
            error={errors.units}
            onChange={(e) => setForm((f) => ({ ...f, units: e.target.value }))}
            className="tabular"
          />
        </div>
        <p className="text-xs text-muted">Une règle sur un produit remplace celle de sa catégorie pour cet article.</p>
      </form>
    </Dialog>
  )
}

/** Inventaire de tous les articles suivis en une fois : on saisit ce qui a été compté (vide = non compté). */
export function InventoryDialog({ items, onClose }: { items: readonly StockItem[]; onClose: () => void }) {
  const [date, setDate] = useState(todayIso())
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const add = useAddStockMovement()
  const [saving, setSaving] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const nextErrors: Record<string, string> = {}
    const entries: Array<{ item: StockItem; quantity: number }> = []
    for (const item of items) {
      const raw = (counts[item.id] ?? '').trim()
      if (raw === '') continue
      const parsed = inventorySchema.safeParse({ movement_date: date, quantity: raw })
      if (!parsed.success) nextErrors[item.id] = pathErrors(parsed.error).quantity ?? pathErrors(parsed.error).movement_date ?? 'Invalide'
      else entries.push({ item, quantity: parsed.data.quantity })
    }
    if (entries.length === 0 && Object.keys(nextErrors).length === 0) nextErrors.form = 'Saisis au moins une quantité comptée.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    setSaving(true)
    try {
      for (const { item, quantity } of entries) {
        await add.mutateAsync({ stock_item_id: item.id, kind: 'inventory', movement_date: date, quantity, reason: null })
      }
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      title="Inventaire"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="inventory-form" className="flex-1" disabled={saving}>
            Enregistrer
          </Button>
        </>
      }
    >
      <form id="inventory-form" className="space-y-4" onSubmit={(e) => void onSubmit(e)} noValidate>
        {add.isError && <Alert tone="danger">{errorMessage(add.error)}</Alert>}
        {errors.form && <Alert tone="danger">{errors.form}</Alert>}
        <p className="text-sm text-muted">Compte avant le service. Laisse vide un article non compté.</p>
        <Field label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <div className="grid gap-3 sm:grid-cols-2">
          {items.map((item) => (
            <Field
              key={item.id}
              label={`${item.name} (comptés)`}
              inputMode="numeric"
              placeholder="0"
              value={counts[item.id] ?? ''}
              error={errors[item.id]}
              onChange={(e) => setCounts((c) => ({ ...c, [item.id]: e.target.value }))}
              className="tabular"
            />
          ))}
        </div>
      </form>
    </Dialog>
  )
}
