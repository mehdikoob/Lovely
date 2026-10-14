import { useId, useState, type FormEvent } from 'react'
import { Alert, Button, Dialog, Field, Segmented, TextAreaField } from '@/components/ui'
import { DEFAULT_CHARGE_CATEGORIES, PERIODICITY_LABELS, type Charge, type ChargePeriodicity } from '@/domain/charges'
import { formatAmountInput } from '@/domain/money'
import { chargeSchema, type ChargeForm } from '@/domain/schemas/charges'
import { pathErrors } from '@/domain/schemas/common'
import { todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useDeleteCharge, useSaveCharge } from './useCharges'

const PERIODICITIES = (Object.keys(PERIODICITY_LABELS) as ChargePeriodicity[]).map((value) => ({
  value,
  label: PERIODICITY_LABELS[value],
}))

/** Ajout ou modification d'une charge : nom, montant, date, catégorie, périodicité, commentaire. */
export function ChargeDialog({
  charge,
  categories,
  nextSortOrder,
  onClose,
}: {
  charge: Charge | null
  categories: readonly string[]
  nextSortOrder: number
  onClose: () => void
}) {
  const [chargeId] = useState(() => charge?.id ?? crypto.randomUUID())
  const [form, setForm] = useState<ChargeForm>(() => ({
    label: charge?.label ?? '',
    category: charge?.category ?? '',
    amount: charge?.amount_cents ? formatAmountInput(charge.amount_cents) : '',
    periodicity: charge?.periodicity ?? 'once',
    start_date: charge?.start_date ?? todayIso(),
    end_date: charge?.end_date ?? '',
    note: charge?.note ?? '',
  }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useSaveCharge()
  const remove = useDeleteCharge()
  const listId = useId()
  const set = (key: keyof ChargeForm) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const suggestions = [...new Set([...DEFAULT_CHARGE_CATEGORIES, ...categories])]

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = chargeSchema.safeParse(form)
    if (!parsed.success) {
      setErrors(pathErrors(parsed.error))
      return
    }
    setErrors({})
    const v = parsed.data
    save.mutate(
      {
        id: chargeId,
        isNew: charge === null,
        label: v.label,
        category: v.category,
        amount_cents: v.amount,
        periodicity: v.periodicity,
        start_date: v.start_date,
        end_date: v.periodicity === 'once' || v.end_date === '' ? null : v.end_date,
        note: v.note || null,
        sort_order: charge?.sort_order ?? nextSortOrder,
      },
      { onSuccess: onClose },
    )
  }

  function onDelete() {
    if (!charge) return
    const recurring = charge.periodicity !== 'once'
    const message = recurring
      ? `Supprimer « ${charge.label} » ? Elle disparaîtra de TOUTES les périodes, passées comprises. Pour l'arrêter seulement à partir d'une date, renseigne plutôt « Jusqu'au ».`
      : `Supprimer « ${charge.label} » ?`
    if (window.confirm(message)) remove.mutate(charge.id, { onSuccess: onClose })
  }

  const error = save.error ?? remove.error

  return (
    <Dialog
      open
      title={charge ? 'Modifier la charge' : 'Nouvelle charge'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="charge-form" className="flex-1" disabled={save.isPending || remove.isPending}>
            Enregistrer
          </Button>
        </>
      }
    >
      <form id="charge-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {error && <Alert tone="danger">{errorMessage(error)}</Alert>}
        <Field label="Nom de la charge" value={form.label} error={errors.label} onChange={set('label')} placeholder="ex. Loyer" autoFocus={!charge} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Montant (€)" inputMode="decimal" value={form.amount} error={errors.amount} onChange={set('amount')} placeholder="1500" className="tabular" />
          <Field label="Catégorie" value={form.category} error={errors.category} onChange={set('category')} list={listId} autoComplete="off" placeholder="ex. Local" />
          <datalist id={listId}>
            {suggestions.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-muted">Périodicité</p>
          <Segmented
            label="Périodicité"
            value={form.periodicity as ChargePeriodicity}
            options={PERIODICITIES}
            onChange={(periodicity) => setForm((f) => ({ ...f, periodicity }))}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={form.periodicity === 'once' ? 'Date' : 'Première échéance'}
            type="date"
            value={form.start_date}
            error={errors.start_date}
            onChange={set('start_date')}
          />
          {form.periodicity !== 'once' && (
            <Field label="Jusqu'au (facultatif)" type="date" value={form.end_date} error={errors.end_date} onChange={set('end_date')} />
          )}
        </div>
        {form.periodicity !== 'once' && (
          <p className="text-xs text-muted">
            Comptée {form.periodicity === 'monthly' ? 'chaque mois' : 'chaque année'} à la même date que la première échéance.
          </p>
        )}
        <TextAreaField label="Commentaire (facultatif)" value={form.note} error={errors.note} onChange={set('note')} />
        {charge && (
          <Button variant="secondary" className="w-full" disabled={remove.isPending} onClick={onDelete}>
            Supprimer cette charge
          </Button>
        )}
      </form>
    </Dialog>
  )
}
