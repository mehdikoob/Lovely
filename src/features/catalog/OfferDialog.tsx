import { useState, type FormEvent } from 'react'
import { Alert, Button, Dialog, Field, Switch, TextAreaField } from '@/components/ui'
import { formatAmountInput } from '@/domain/money'
import { offerSchema, type OfferForm } from '@/domain/schemas/catalog'
import { pathErrors } from '@/domain/schemas/common'
import { todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { saveOffer, type Offer, type OfferInput } from '@/services/catalog.service'
import { useCatalogMutation } from './useCatalog'

export function OfferDialog({ offer, onClose }: { offer: Offer | null; onClose: () => void }) {
  const [offerId] = useState(() => offer?.id ?? crypto.randomUUID())
  const [form, setForm] = useState<OfferForm>(() => ({
    name: offer?.name ?? '',
    description: offer?.description ?? '',
    condition: offer?.condition ?? '',
    price: offer ? formatAmountInput(offer.price_cents) : '',
    starts_on: offer?.starts_on ?? todayIso(),
    ends_on: offer?.ends_on ?? todayIso(),
    active: offer?.active ?? false,
  }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const mutation = useCatalogMutation(saveOffer)

  const set = <K extends keyof OfferForm>(key: K, value: OfferForm[K]) => setForm((f) => ({ ...f, [key]: value }))

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = offerSchema.safeParse(form)
    if (!parsed.success) {
      setErrors(pathErrors(parsed.error))
      return
    }
    setErrors({})
    const { price, ...rest } = parsed.data
    const input: OfferInput = { id: offerId, isNew: offer === null, price_cents: price, ...rest }
    mutation.mutate(input, { onSuccess: onClose })
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={offer ? offer.name : 'Nouvelle offre'}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="offer-form" className="flex-1" disabled={mutation.isPending}>
            {mutation.isPending ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </>
      }
    >
      <form id="offer-form" className="space-y-5" onSubmit={onSubmit} noValidate>
        {mutation.isError && <Alert tone="danger">{errorMessage(mutation.error)}</Alert>}
        <Field label="Nom" value={form.name} error={errors.name} onChange={(e) => set('name', e.target.value)} />
        <Field
          label="Prix (€)"
          inputMode="decimal"
          placeholder="1,00"
          value={form.price}
          error={errors.price}
          onChange={(e) => set('price', e.target.value)}
          className="tabular"
        />
        <TextAreaField
          label="Condition"
          placeholder="Pour tout menu acheté"
          value={form.condition}
          error={errors.condition}
          onChange={(e) => set('condition', e.target.value)}
        />
        <TextAreaField
          label="Description"
          placeholder="Nuggets x2, Camembert x2 ou Mozza stick x2"
          value={form.description}
          error={errors.description}
          onChange={(e) => set('description', e.target.value)}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Début"
            type="date"
            value={form.starts_on}
            error={errors.starts_on}
            onChange={(e) => set('starts_on', e.target.value)}
          />
          <Field
            label="Fin"
            type="date"
            value={form.ends_on}
            error={errors.ends_on}
            onChange={(e) => set('ends_on', e.target.value)}
          />
        </div>
        <Switch
          label="Activée"
          description="Activation manuelle : l'offre n'est proposée qu'entre ses dates de début et de fin."
          checked={form.active}
          onChange={(v) => set('active', v)}
        />
      </form>
    </Dialog>
  )
}
