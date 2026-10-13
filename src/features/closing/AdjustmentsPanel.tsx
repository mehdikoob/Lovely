import { useState, type FormEvent } from 'react'
import { Alert, Amount, Button, Field, Segmented, SelectField, TextAreaField } from '@/components/ui'
import { adjustmentSchema, type AdjustmentForm } from '@/domain/schemas/closing'
import { pathErrors } from '@/domain/schemas/common'
import { splitTtc } from '@/domain/vat'
import { formatDateTime } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { addAdjustment, type Adjustment, type AdjustmentInput } from '@/services/closing.service'
import type { EntryReference } from '@/services/entry.service'
import { useClosingMutation } from './useClosing'

type Props = {
  serviceDate: string
  dayId: string
  adjustments: Adjustment[]
  reference: EntryReference
  canAdd: boolean
}

const EMPTY: AdjustmentForm = { kind: 'sale', amount: '', payment_method_id: '', reason: '' }

/** Ajustements datés, avec motif et auteur : seule correction possible d'une journée validée. */
export function AdjustmentsPanel({ serviceDate, dayId, adjustments, reference, canAdd }: Props) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<AdjustmentForm>(EMPTY)
  const [vatRateId, setVatRateId] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const mutation = useClosingMutation(serviceDate, addAdjustment)

  const methods = reference.paymentMethods.filter((m) => m.active)
  const methodName = (id: string | null) => reference.paymentMethods.find((m) => m.id === id)?.name ?? ''
  const assujetti = reference.settings.vat_regime === 'assujetti'
  const vatRates = reference.vatRates.filter((r) => r.active)

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = adjustmentSchema.safeParse(form)
    const vatRate = assujetti ? vatRates.find((r) => r.id === vatRateId)?.rate_bp : 0
    const extra: Record<string, string> = {}
    if (assujetti && form.kind === 'sale' && vatRate === undefined) extra.vat = 'Choisis le taux de TVA'
    if (!parsed.success || Object.keys(extra).length > 0) {
      setErrors({ ...(parsed.success ? {} : pathErrors(parsed.error)), ...extra })
      return
    }
    setErrors({})
    const v = parsed.data
    const rate = v.kind === 'sale' ? (vatRate ?? 0) : 0
    const split = v.kind === 'sale' ? splitTtc(v.amount, rate) : null
    const input: AdjustmentInput = {
      sales_day_id: dayId,
      kind: v.kind,
      amount_cents: v.amount,
      amount_ht_cents: split?.ht ?? null,
      amount_vat_cents: split?.vat ?? null,
      vat_rate_bp: rate,
      payment_method_id: v.kind === 'payment' ? v.payment_method_id : null,
      reason: v.reason,
    }
    mutation.mutate(input, {
      onSuccess: () => {
        setForm(EMPTY)
        setOpen(false)
      },
    })
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-2xl">Ajustements</h2>
        {canAdd && !open && (
          <Button variant="secondary" size="md" onClick={() => setOpen(true)}>
            + Ajustement
          </Button>
        )}
      </div>

      {adjustments.length === 0 ? (
        <p className="text-sm text-muted">Aucun ajustement.</p>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border">
          {adjustments.map((a) => (
            <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
              <div>
                <p className="font-medium">
                  {a.kind === 'sale' ? 'Correction de CA' : `Paiement · ${methodName(a.payment_method_id)}`}
                </p>
                <p className="text-sm text-muted">« {a.reason} »</p>
                <p className="text-xs text-muted tabular">{formatDateTime(a.created_at)}</p>
              </div>
              <Amount cents={a.amount_cents} className="text-lg" />
            </li>
          ))}
        </ul>
      )}

      {open && (
        <form onSubmit={onSubmit} className="space-y-4 rounded-card border border-border p-3" noValidate>
          {mutation.isError && <Alert tone="danger">{errorMessage(mutation.error)}</Alert>}
          <Segmented
            label="Type d'ajustement"
            value={form.kind}
            options={[
              { value: 'sale', label: 'Correction de CA' },
              { value: 'payment', label: 'Correction de paiement' },
            ]}
            onChange={(kind) => setForm((f) => ({ ...f, kind }))}
          />
          <Field
            label="Montant (€, négatif pour retirer)"
            inputMode="decimal"
            placeholder="-2,50"
            value={form.amount}
            error={errors.amount}
            onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
            className="tabular"
          />
          {form.kind === 'payment' && (
            <SelectField
              label="Moyen de paiement"
              value={form.payment_method_id}
              error={errors.payment_method_id}
              options={[{ value: '', label: 'Choisir…' }, ...methods.map((m) => ({ value: m.id, label: m.name }))]}
              onChange={(e) => setForm((f) => ({ ...f, payment_method_id: e.target.value }))}
            />
          )}
          {assujetti && form.kind === 'sale' && (
            <SelectField
              label="Taux de TVA"
              value={vatRateId}
              error={errors.vat}
              options={[{ value: '', label: 'Choisir…' }, ...vatRates.map((r) => ({ value: r.id, label: r.label }))]}
              onChange={(e) => setVatRateId(e.target.value)}
            />
          )}
          <TextAreaField
            label="Motif (obligatoire)"
            value={form.reason}
            error={errors.reason}
            onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
          />
          <p className="text-xs text-muted">Un ajustement ne peut être ni modifié ni supprimé : pour l'annuler, crée l'ajustement inverse.</p>
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" className="flex-1" disabled={mutation.isPending}>
              Ajouter
            </Button>
          </div>
        </form>
      )}
    </section>
  )
}
