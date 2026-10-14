import { useState, type FormEvent, type ReactNode } from 'react'
import { Alert, Button, Dialog, Field, SelectField, Switch, TextAreaField, cn } from '@/components/ui'
import { sortByOrder } from '@/domain/catalog'
import {
  CHANNEL_LABELS,
  FORMULA_ITEM_TYPES,
  FORMULA_ITEM_TYPE_LABELS,
  PLATFORM_CHANNELS,
  PRODUCT_KINDS,
  PRODUCT_KIND_LABELS,
  productSchema,
  type PlatformChannel,
  type ProductForm,
} from '@/domain/schemas/catalog'
import { pathErrors } from '@/domain/schemas/common'
import { errorMessage } from '@/lib/errors'
import { saveProduct, type CatalogData, type Product, type ProductInput } from '@/services/catalog.service'
import { PriceHistory } from './PriceHistory'
import { existingChannels, formToInput, productToForm } from './productForm'
import { useCatalogMutation } from './useCatalog'

type Props = {
  data: CatalogData
  product: Product | null
  defaultCategoryId: string
  onClose: () => void
}

export function ProductDialog({ data, product, defaultCategoryId, onClose }: Props) {
  const [productId] = useState(() => product?.id ?? crypto.randomUUID())
  const [form, setForm] = useState<ProductForm>(() => productToForm(product, data, defaultCategoryId))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const mutation = useCatalogMutation((v: { input: ProductInput; channels: PlatformChannel[] }) =>
    saveProduct(v.input, v.channels),
  )

  const set = <K extends keyof ProductForm>(key: K, value: ProductForm[K]) => setForm((f) => ({ ...f, [key]: value }))

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = productSchema.safeParse(form)
    if (!parsed.success) {
      setErrors(pathErrors(parsed.error))
      return
    }
    setErrors({})
    mutation.mutate(
      { input: formToInput(parsed.data, product, productId, data), channels: existingChannels(productId, data) },
      { onSuccess: onClose },
    )
  }

  const categoryOptions = sortByOrder(data.categories).map((c) => ({
    value: c.id,
    label: c.active ? c.name : `${c.name} (désactivée)`,
  }))

  return (
    <Dialog
      open
      onClose={onClose}
      title={product ? product.name : 'Nouveau produit'}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="product-form" className="flex-1" disabled={mutation.isPending}>
            {mutation.isPending ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </>
      }
    >
      <form id="product-form" className="space-y-6" onSubmit={onSubmit} noValidate>
        {mutation.isError && <Alert tone="danger">{errorMessage(mutation.error)}</Alert>}
        {Object.keys(errors).length > 0 && <Alert tone="danger">Certains champs sont à corriger.</Alert>}

        <Section title="Informations">
          <Field label="Nom" value={form.name} error={errors.name} onChange={(e) => set('name', e.target.value)} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Catégorie"
              value={form.category_id}
              error={errors.category_id}
              options={categoryOptions}
              onChange={(e) => set('category_id', e.target.value)}
            />
            <SelectField
              label="Type"
              value={form.kind}
              options={PRODUCT_KINDS.map((k) => ({ value: k, label: PRODUCT_KIND_LABELS[k] }))}
              onChange={(e) => set('kind', e.target.value as ProductForm['kind'])}
            />
          </div>
          <Field
            label="Prix (€)"
            inputMode="decimal"
            placeholder="6,50"
            value={form.price}
            error={errors.price}
            onChange={(e) => set('price', e.target.value)}
            className="tabular"
          />
          <Switch
            label="Actif"
            description="Un produit désactivé n'apparaît plus à la saisie mais reste dans l'historique."
            checked={form.active}
            onChange={(v) => set('active', v)}
          />
        </Section>

        {form.kind !== 'supplement' && (
          <Section title="Option menu">
            <Switch
              label="Proposer en menu"
              description="Supplément fixe ajouté au prix (ex. +3 € frites + boisson)."
              checked={form.has_menu}
              onChange={(v) => set('has_menu', v)}
            />
            {form.has_menu && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Supplément menu (€)"
                  inputMode="decimal"
                  placeholder="3,00"
                  value={form.menu_supplement}
                  error={errors.menu_supplement}
                  onChange={(e) => set('menu_supplement', e.target.value)}
                  className="tabular"
                />
                <Field
                  label="Libellé"
                  placeholder="Frites + boisson"
                  value={form.menu_label}
                  error={errors.menu_label}
                  onChange={(e) => set('menu_label', e.target.value)}
                />
              </div>
            )}
          </Section>
        )}

        <Section title="Variantes" hint="Facultatives à la saisie (parfum, coulis, choix de bouchées…).">
          {form.variants.length === 0 && <p className="text-sm text-muted">Aucune variante.</p>}
          {form.variants.map((variant, i) => (
            <div key={variant.id} className="flex items-start gap-2">
              <div className="flex-1">
                <Field
                  label={`Variante ${i + 1}`}
                  value={variant.name}
                  error={errors[`variants.${i}.name`]}
                  onChange={(e) =>
                    set(
                      'variants',
                      form.variants.map((v) => (v.id === variant.id ? { ...v, name: e.target.value } : v)),
                    )
                  }
                />
              </div>
              {variant.isNew ? (
                <RowButton
                  label="Retirer"
                  onClick={() => set('variants', form.variants.filter((v) => v.id !== variant.id))}
                >
                  ×
                </RowButton>
              ) : (
                <RowButton
                  label={variant.active ? 'Désactiver' : 'Réactiver'}
                  pressed={variant.active}
                  onClick={() =>
                    set(
                      'variants',
                      form.variants.map((v) => (v.id === variant.id ? { ...v, active: !v.active } : v)),
                    )
                  }
                >
                  {variant.active ? 'Active' : 'Inactive'}
                </RowButton>
              )}
            </div>
          ))}
          <Button
            variant="secondary"
            size="md"
            onClick={() =>
              set('variants', [...form.variants, { id: crypto.randomUUID(), name: '', active: true, isNew: true }])
            }
          >
            + Ajouter une variante
          </Button>
        </Section>

        {form.kind === 'formula' && (
          <Section title="Composition">
            <TextAreaField
              label="Description (affichée à la saisie)"
              value={form.formula_description}
              error={errors.formula_description}
              onChange={(e) => set('formula_description', e.target.value)}
            />
            {errors.formula_items && <p className="text-sm text-primary">{errors.formula_items}</p>}
            {form.formula_items.map((item, i) => {
              const update = (patch: Partial<typeof item>) =>
                set(
                  'formula_items',
                  form.formula_items.map((it) => (it.id === item.id ? { ...it, ...patch } : it)),
                )
              return (
                <div key={item.id} className="grid grid-cols-[5rem_1fr_auto] items-start gap-2 sm:grid-cols-[5rem_1fr_10rem_auto]">
                  <Field
                    label="Qté"
                    inputMode="numeric"
                    value={item.quantity}
                    error={errors[`formula_items.${i}.quantity`]}
                    onChange={(e) => update({ quantity: e.target.value })}
                    className="tabular"
                  />
                  <Field
                    label="Élément"
                    value={item.label}
                    error={errors[`formula_items.${i}.label`]}
                    onChange={(e) => update({ label: e.target.value })}
                  />
                  <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">
                    <SelectField
                      label="Type"
                      value={item.item_type}
                      options={FORMULA_ITEM_TYPES.map((t) => ({ value: t, label: FORMULA_ITEM_TYPE_LABELS[t] }))}
                      onChange={(e) => update({ item_type: e.target.value as typeof item.item_type })}
                    />
                  </div>
                  <RowButton
                    label="Retirer"
                    onClick={() => set('formula_items', form.formula_items.filter((it) => it.id !== item.id))}
                  >
                    ×
                  </RowButton>
                </div>
              )
            })}
            <Button
              variant="secondary"
              size="md"
              onClick={() =>
                set('formula_items', [
                  ...form.formula_items,
                  { id: crypto.randomUUID(), label: '', quantity: '1', item_type: 'bouchee' },
                ])
              }
            >
              + Ajouter un élément
            </Button>
          </Section>
        )}

        <Section title="Prix plateformes" hint="Facultatif : par défaut, le prix boutique s'applique partout.">
          {PLATFORM_CHANNELS.map((channel) => {
            const cp = form.channel_prices[channel]
            const update = (patch: Partial<typeof cp>) =>
              set('channel_prices', { ...form.channel_prices, [channel]: { ...cp, ...patch } })
            return (
              <div key={channel} className="space-y-3">
                <Switch
                  label={`Prix spécifique ${CHANNEL_LABELS[channel]}`}
                  checked={cp.enabled}
                  onChange={(enabled) => update({ enabled, price: cp.price || form.price })}
                />
                {cp.enabled && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label={`Prix ${CHANNEL_LABELS[channel]} (€)`}
                      inputMode="decimal"
                      value={cp.price}
                      error={errors[`channel_prices.${channel}.price`]}
                      onChange={(e) => update({ price: e.target.value })}
                      className="tabular"
                    />
                    {form.has_menu && (
                      <Field
                        label="Supplément menu (€, vide = boutique)"
                        inputMode="decimal"
                        value={cp.menu_supplement}
                        error={errors[`channel_prices.${channel}.menu_supplement`]}
                        onChange={(e) => update({ menu_supplement: e.target.value })}
                        className="tabular"
                      />
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </Section>

        {product && (
          <Section title="Historique des prix">
            <PriceHistory productId={product.id} />
          </Section>
        )}
      </form>
    </Dialog>
  )
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-lg text-amount">{title}</h3>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

function RowButton({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string
  pressed?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'mt-7 flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-card border px-3 text-sm',
        pressed === false ? 'border-border text-muted' : 'border-border text-text',
        'hover:bg-card-hover',
      )}
    >
      {children}
    </button>
  )
}
