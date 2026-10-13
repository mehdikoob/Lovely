import { useState } from 'react'
import { Link } from 'react-router'
import { ROUTES } from '@/app/routes'
import { DayPicker, useServiceDate } from '@/components/DayPicker'
import { Alert, Amount, BrushStroke, Button, Card, Dialog, Field, TextAreaField, cn } from '@/components/ui'
import { formatAmountInput, formatEuros, parseEuros } from '@/domain/money'
import { checkValidation, reconcile, type ClosingCounts, type PaymentKind } from '@/domain/reconciliation'
import { countsSchema, reasonSchema, type CountsForm } from '@/domain/schemas/closing'
import { pathErrors } from '@/domain/schemas/common'
import { formatDateTime, formatLongDay } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import {
  ensureDay,
  reopenDay,
  saveCounts,
  saveDayPayments,
  validateDay,
  type ClosingData,
  type CountsUpdate,
} from '@/services/closing.service'
import type { EntryReference } from '@/services/entry.service'
import { useEntryReference, useOutbox } from '@/features/entry/useEntry'
import { AdjustmentsPanel } from './AdjustmentsPanel'
import { ReconciliationTable } from './ReconciliationTable'
import { useClosing, useClosingMutation, usePreviousFloat } from './useClosing'

export function ClosingPage() {
  const [serviceDate, setDate] = useServiceDate()
  const closing = useClosing(serviceDate)
  const reference = useEntryReference()
  const previousFloat = usePreviousFloat(serviceDate)
  const outbox = useOutbox()
  const pendingOrders = outbox.ops.filter((o) => o.serviceDate === serviceDate).length

  const ready = closing.data && reference.data && previousFloat.isFetched
  const day = closing.data?.day ?? null

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden">
        <BrushStroke className="-left-6 top-1 h-14 w-[80%]" />
        <h1 className="relative text-4xl sm:text-5xl">Clôture</h1>
      </section>

      <Card className="space-y-3">
        <DayPicker date={serviceDate} onChange={setDate} status={day?.status ?? null} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-display text-xl uppercase tracking-wide">{formatLongDay(serviceDate)}</p>
          <Link to={`${ROUTES.entry}?date=${serviceDate}`} className="text-sm font-medium text-primary underline underline-offset-4">
            ← Saisie de la journée
          </Link>
        </div>
      </Card>

      {(closing.isError || reference.isError) && <Alert tone="danger">{errorMessage(closing.error ?? reference.error)}</Alert>}
      {!ready ? (
        <p className="text-muted">Chargement…</p>
      ) : (
        <ClosingContent
          // Formulaire réinitialisé à chaque changement de journée ou de statut.
          key={`${serviceDate}:${day?.status ?? 'draft'}`}
          serviceDate={serviceDate}
          data={closing.data}
          reference={reference.data}
          previousFloatEnd={previousFloat.data ?? null}
          pendingOrders={pendingOrders}
        />
      )}
    </div>
  )
}

// -------------------------------------------------------------------------------------------

type ContentProps = {
  serviceDate: string
  data: ClosingData
  reference: EntryReference
  previousFloatEnd: number | null
  pendingOrders: number
}

const money = (cents: number | null | undefined) => (cents === null || cents === undefined ? '' : formatAmountInput(cents))

function ClosingContent({ serviceDate, data, reference, previousFloatEnd, pendingOrders }: ContentProps) {
  const { day, summary } = data
  const settings = reference.settings
  const status = day?.status ?? 'draft'
  const editable = status === 'draft'

  const [form, setForm] = useState<CountsForm>(() => ({
    cash_float_start: money(day?.cash_float_start_cents ?? previousFloatEnd ?? settings.default_cash_float_cents),
    cash_float_end: money(day?.cash_float_end_cents),
    cash_counted: money(day?.cash_counted_cents),
    card_terminal: money(day?.card_terminal_cents),
    meal_voucher: money(day?.meal_voucher_cents),
    z_ticket: money(day?.z_ticket_cents),
    comment: day?.closing_comment ?? '',
  }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [validationErrors, setValidationErrors] = useState<string[]>([])
  const [saved, setSaved] = useState(false)
  const [reopening, setReopening] = useState(false)

  const set = (key: keyof CountsForm, value: string) => {
    setSaved(false)
    setForm((f) => ({ ...f, [key]: value }))
  }

  // Comptages courants (champ vide ou invalide = non saisi) → rapprochement en direct.
  const counts: ClosingCounts = {
    cash_float_start_cents: parseEuros(form.cash_float_start),
    cash_float_end_cents: parseEuros(form.cash_float_end),
    cash_counted_cents: parseEuros(form.cash_counted),
    card_terminal_cents: parseEuros(form.card_terminal),
    meal_voucher_cents: parseEuros(form.meal_voucher),
    z_ticket_cents: parseEuros(form.z_ticket),
  }
  const revenue = Number(summary?.revenue_ttc_cents ?? 0) + Number(summary?.sale_adjustments_cents ?? 0)
  const theoretical = data.payments.map((p) => ({ kind: p.payment_method_kind as PaymentKind, total_cents: Number(p.total_cents ?? 0) }))
  const recon = reconcile(revenue, theoretical, counts, settings)
  const platformLines = data.payments
    .filter((p) => p.payment_method_kind === 'platform')
    .map((p) => ({ name: p.payment_method_name ?? '', total_cents: Number(p.total_cents ?? 0) }))

  const saveMutation = useClosingMutation(serviceDate, async (v: { counts: CountsUpdate; validate: boolean }) => {
    const target = day ?? (await ensureDay(serviceDate))
    if (v.validate) await validateDay(target.id, v.counts)
    else await saveCounts(target.id, v.counts)
  })

  function submit(validate: boolean) {
    const parsed = countsSchema.safeParse(form)
    if (!parsed.success) {
      setErrors(pathErrors(parsed.error))
      return
    }
    setErrors({})
    const v = parsed.data
    const update: CountsUpdate = {
      cash_float_start_cents: v.cash_float_start,
      cash_float_end_cents: v.cash_float_end,
      cash_counted_cents: v.cash_counted,
      card_terminal_cents: v.card_terminal,
      meal_voucher_cents: v.meal_voucher,
      z_ticket_cents: v.z_ticket,
      closing_comment: v.comment || null,
    }
    if (validate) {
      const check = checkValidation(recon, v.comment, pendingOrders)
      if (!check.ok) {
        setValidationErrors(check.errors)
        return
      }
    }
    setValidationErrors([])
    saveMutation.mutate({ counts: update, validate }, { onSuccess: () => setSaved(!validate) })
  }

  return (
    <>
      <SalesSummary data={data} revenue={revenue} />

      {editable && (recon.unallocated_cents !== 0 || data.dayLevelPayments.length > 0) && (
        <DayPaymentsCard serviceDate={serviceDate} data={data} reference={reference} unallocated={recon.unallocated_cents} />
      )}

      <Card className="space-y-4">
        <h2 className="text-2xl">Comptage</h2>
        <fieldset disabled={!editable} className="grid gap-4 sm:grid-cols-2">
          <Field label="Fond de caisse début (€)" inputMode="decimal" value={form.cash_float_start} error={errors.cash_float_start} onChange={(e) => set('cash_float_start', e.target.value)} className="tabular" />
          <Field
            label={settings.cash_count_includes_float ? 'Espèces comptées, fond inclus (€)' : 'Espèces encaissées (€)'}
            inputMode="decimal"
            value={form.cash_counted}
            error={errors.cash_counted}
            onChange={(e) => set('cash_counted', e.target.value)}
            className="tabular"
          />
          <Field label="Total TPE / CB (€)" inputMode="decimal" value={form.card_terminal} error={errors.card_terminal} onChange={(e) => set('card_terminal', e.target.value)} className="tabular" />
          <Field label="Tickets restaurant (€)" inputMode="decimal" value={form.meal_voucher} error={errors.meal_voucher} onChange={(e) => set('meal_voucher', e.target.value)} className="tabular" />
          <Field label="Fond de caisse laissé pour demain (€)" inputMode="decimal" value={form.cash_float_end} error={errors.cash_float_end} onChange={(e) => set('cash_float_end', e.target.value)} className="tabular" />
          <Field label="Ticket Z caisse (€, facultatif)" inputMode="decimal" value={form.z_ticket} error={errors.z_ticket} onChange={(e) => set('z_ticket', e.target.value)} className="tabular" />
        </fieldset>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-2xl">Rapprochement</h2>
        <ReconciliationTable recon={recon} platformLines={platformLines} thresholdCents={settings.discrepancy_threshold_cents} />
        <TextAreaField
          label={recon.needsComment ? 'Commentaire (obligatoire : écart au-delà du seuil)' : 'Commentaire (facultatif)'}
          disabled={!editable}
          value={form.comment}
          error={errors.comment}
          onChange={(e) => set('comment', e.target.value)}
        />

        {validationErrors.length > 0 && (
          <Alert tone="danger">
            <ul className="list-inside list-disc space-y-1">
              {validationErrors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Alert>
        )}
        {saveMutation.isError && <Alert tone="danger">{errorMessage(saveMutation.error)}</Alert>}
        {saved && <Alert tone="success">Comptage enregistré (journée toujours en brouillon).</Alert>}

        {editable ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="secondary" disabled={saveMutation.isPending} onClick={() => submit(false)}>
              Enregistrer le comptage
            </Button>
            <Button disabled={saveMutation.isPending} onClick={() => submit(true)}>
              Valider la journée
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <Alert tone={status === 'locked' ? 'info' : 'success'}>
              {status === 'validated'
                ? `Journée validée${day?.validated_at ? ` le ${formatDateTime(day.validated_at)}` : ''}. Les commandes ne sont plus modifiables : corrige par un ajustement, ou rouvre la journée.`
                : `Journée verrouillée${day?.locked_at ? ` le ${formatDateTime(day.locked_at)}` : ''} (mois clôturé). Aucune modification possible.`}
            </Alert>
            {status === 'validated' && (
              <Button variant="secondary" onClick={() => setReopening(true)}>
                Rouvrir la journée
              </Button>
            )}
          </div>
        )}
      </Card>

      {day && status !== 'draft' && (
        <Card>
          <AdjustmentsPanel
            serviceDate={serviceDate}
            dayId={day.id}
            adjustments={data.adjustments}
            reference={reference}
            canAdd={status === 'validated'}
          />
        </Card>
      )}

      {reopening && day && <ReopenDialog serviceDate={serviceDate} dayId={day.id} onClose={() => setReopening(false)} />}
    </>
  )
}

// Synthèse des ventes ---------------------------------------------------------------------

function SalesSummary({ data, revenue }: { data: ClosingData; revenue: number }) {
  const s = data.summary
  const items = [
    { label: 'Commandes', value: String(s?.order_count ?? 0), money: false },
    { label: 'Offerts (valeur)', value: s?.free_value_cents ?? 0, money: true },
    { label: 'Remises', value: s?.discount_cents ?? 0, money: true },
    { label: 'Annulations (valeur)', value: s?.cancelled_value_cents ?? 0, money: true },
  ]
  return (
    <Card className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl">Ventes</h2>
          {Number(s?.sale_adjustments_cents ?? 0) !== 0 && (
            <p className="text-sm text-muted">dont ajustements : {formatEuros(Number(s?.sale_adjustments_cents))}</p>
          )}
        </div>
        <Amount cents={revenue} className="text-4xl" />
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map((i) => (
          <div key={i.label} className="rounded-card bg-bg p-3">
            <dt className="text-xs text-muted">{i.label}</dt>
            <dd className="tabular text-lg font-semibold">{i.money ? formatEuros(Number(i.value)) : i.value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

// Répartition des paiements des lots -----------------------------------------------------------

function DayPaymentsCard({
  serviceDate,
  data,
  reference,
  unallocated,
}: {
  serviceDate: string
  data: ClosingData
  reference: EntryReference
  unallocated: number
}) {
  const methods = reference.paymentMethods.filter((m) => m.active)
  const [inputs, setInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      methods.map((m) => [m.id, money(data.dayLevelPayments.find((p) => p.payment_method_id === m.id)?.amount_cents ?? null)]),
    ),
  )
  const mutation = useClosingMutation(serviceDate, (payments: Array<{ payment_method_id: string; amount_cents: number }>) =>
    saveDayPayments(serviceDate, payments),
  )

  const parsed = methods.map((m) => ({ payment_method_id: m.id, amount_cents: parseEuros(inputs[m.id] ?? '') ?? 0 }))
  const invalid = methods.some((m) => (inputs[m.id] ?? '').trim() !== '' && parseEuros(inputs[m.id] ?? '') === null)
  const currentTotal = data.dayLevelPayments.reduce((s, p) => s + p.amount_cents, 0)
  const newTotal = parsed.reduce((s, p) => s + p.amount_cents, 0)
  const remaining = unallocated + currentTotal - newTotal

  return (
    <Card className="space-y-3">
      <h2 className="text-2xl">Paiements des lots</h2>
      <p className="text-sm text-muted">
        Les lots n'ont pas de paiement par commande : répartis ici leur montant par moyen de paiement.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {methods.map((m) => (
          <Field
            key={m.id}
            label={`${m.name} (€)`}
            inputMode="decimal"
            value={inputs[m.id] ?? ''}
            onChange={(e) => setInputs((s) => ({ ...s, [m.id]: e.target.value }))}
            className="tabular"
          />
        ))}
      </div>
      <p className={cn('text-sm', remaining === 0 ? 'text-success' : 'text-primary')}>
        {remaining === 0 ? 'Tout le CA est réparti.' : `Reste à répartir : ${formatEuros(remaining)}`}
      </p>
      {mutation.isError && <Alert tone="danger">{errorMessage(mutation.error)}</Alert>}
      <Button
        variant="secondary"
        disabled={invalid || mutation.isPending}
        onClick={() => mutation.mutate(parsed.filter((p) => p.amount_cents !== 0))}
      >
        Enregistrer la répartition
      </Button>
    </Card>
  )
}

// Réouverture -----------------------------------------------------------------------------

function ReopenDialog({ serviceDate, dayId, onClose }: { serviceDate: string; dayId: string; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | undefined>()
  const mutation = useClosingMutation(serviceDate, (r: string) => reopenDay(dayId, r))

  function confirm() {
    const parsed = reasonSchema.safeParse(reason)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message)
      return
    }
    mutation.mutate(parsed.data, { onSuccess: onClose })
  }

  return (
    <Dialog
      open
      title="Rouvrir la journée"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" disabled={mutation.isPending} onClick={confirm}>
            Rouvrir
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-muted">
          La journée repasse en brouillon : les commandes redeviennent modifiables. Le motif est conservé dans le journal
          d'audit.
        </p>
        {mutation.isError && <Alert tone="danger">{errorMessage(mutation.error)}</Alert>}
        <TextAreaField label="Motif (obligatoire)" value={reason} error={error} onChange={(e) => setReason(e.target.value)} />
      </div>
    </Dialog>
  )
}
