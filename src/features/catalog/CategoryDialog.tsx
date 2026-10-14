import { useState, type FormEvent } from 'react'
import { Alert, Amount, Button, Dialog, Field, Switch, cn } from '@/components/ui'
import { nextSortOrder, sortByOrder } from '@/domain/catalog'
import { categorySchema, type CategoryForm } from '@/domain/schemas/catalog'
import { pathErrors } from '@/domain/schemas/common'
import { errorMessage } from '@/lib/errors'
import { saveCategory, type CatalogData, type Category, type CategoryInput } from '@/services/catalog.service'
import { useCatalogMutation } from './useCatalog'

type Props = {
  data: CatalogData
  category: Category | null
  onClose: () => void
}

export function CategoryDialog({ data, category, onClose }: Props) {
  const [categoryId] = useState(() => category?.id ?? crypto.randomUUID())
  const currentSupplementIds = data.categorySupplements
    .filter((cs) => cs.category_id === categoryId)
    .map((cs) => cs.product_id)

  const [form, setForm] = useState<CategoryForm>({
    name: category?.name ?? '',
    active: category?.active ?? true,
    supplementIds: currentSupplementIds,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const mutation = useCatalogMutation((input: CategoryInput) => saveCategory(input, currentSupplementIds))

  const supplements = sortByOrder(data.products.filter((p) => p.kind === 'supplement'))

  function toggleSupplement(id: string) {
    setForm((f) => ({
      ...f,
      supplementIds: f.supplementIds.includes(id) ? f.supplementIds.filter((s) => s !== id) : [...f.supplementIds, id],
    }))
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = categorySchema.safeParse(form)
    if (!parsed.success) {
      setErrors(pathErrors(parsed.error))
      return
    }
    setErrors({})
    mutation.mutate(
      {
        id: categoryId,
        isNew: category === null,
        sort_order: category?.sort_order ?? nextSortOrder(data.categories),
        ...parsed.data,
      },
      { onSuccess: onClose },
    )
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={category ? category.name : 'Nouvelle catégorie'}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="category-form" className="flex-1" disabled={mutation.isPending}>
            {mutation.isPending ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </>
      }
    >
      <form id="category-form" className="space-y-6" onSubmit={onSubmit} noValidate>
        {mutation.isError && <Alert tone="danger">{errorMessage(mutation.error)}</Alert>}
        <Field
          label="Nom"
          value={form.name}
          error={errors.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
        />
        <Switch
          label="Active"
          description="Une catégorie désactivée et ses produits n'apparaissent plus à la saisie."
          checked={form.active}
          onChange={(active) => setForm((f) => ({ ...f, active }))}
        />

        <section className="space-y-3">
          <div>
            <h3 className="text-lg text-amount">Suppléments proposés</h3>
            <p className="text-sm text-muted">Suppléments payants proposés à la saisie pour les produits de cette catégorie.</p>
          </div>
          {supplements.length === 0 ? (
            <p className="text-sm text-muted">Aucun produit de type « Supplément » dans le catalogue.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {supplements.map((s) => {
                const selected = form.supplementIds.includes(s.id)
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleSupplement(s.id)}
                    className={cn(
                      'flex min-h-touch items-center justify-between gap-3 rounded-card border px-4 text-left',
                      selected ? 'border-primary bg-primary/10' : 'border-border hover:bg-card-hover',
                    )}
                  >
                    <span className={cn(!s.active && 'text-muted')}>
                      {selected ? '✓ ' : ''}
                      {s.name}
                    </span>
                    <Amount cents={s.price_cents} />
                  </button>
                )
              })}
            </div>
          )}
        </section>
      </form>
    </Dialog>
  )
}
