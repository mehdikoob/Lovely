import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Amount, Badge, BrushStroke, Button, Card, Dialog, Field, TextAreaField } from '@/components/ui'
import { formatAmountInput, formatEuros } from '@/domain/money'
import {
  PAYOUT_STATUS_LABELS,
  commissionCents,
  expectedPayoutCents,
  payoutDueDate,
  payoutStatus,
  type PayoutStatus,
} from '@/domain/platforms'
import { payoutSchema, type PayoutForm } from '@/domain/schemas/closing'
import { pathErrors } from '@/domain/schemas/common'
import { addDays, formatDate, todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import type { Platform } from '@/services/entry.service'
import { fetchPayouts, fetchPlatformGross, savePayout, type PlatformPayout } from '@/services/payouts.service'
import { useEntryReference } from '@/features/entry/useEntry'

const TONE: Record<PayoutStatus, 'accent' | 'success' | 'danger'> = { pending: 'accent', received: 'success', discrepancy: 'danger' }

export function PayoutsPage() {
  const reference = useEntryReference()
  const payouts = useQuery({ queryKey: ['payouts'], queryFn: fetchPayouts })
  const [editing, setEditing] = useState<{ payout: PlatformPayout | null; platform: Platform } | null>(null)

  if (reference.isError || payouts.isError) return <Alert tone="danger">{errorMessage(reference.error ?? payouts.error)}</Alert>
  if (!reference.data || !payouts.data) return <p className="text-muted">Chargement…</p>

  // Plateformes actives, ou inactives mais avec un historique de versements.
  const platforms = reference.data.platforms.filter(
    (p) => p.active || payouts.data.some((v) => v.platform_id === p.id),
  )
  const pendingTotal = payouts.data.filter((p) => p.status === 'pending').reduce((s, p) => s + p.expected_cents, 0)

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden">
        <BrushStroke className="-left-6 top-1 h-14 w-[80%]" />
        <h1 className="relative text-4xl sm:text-5xl">Plateformes</h1>
      </section>

      <Card className="flex items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">Versements en attente</p>
          <p className="text-xs text-muted">Commission et délai : modifiables dans Paramètres.</p>
        </div>
        <Amount cents={pendingTotal} className="text-3xl" />
      </Card>

      {platforms.length === 0 && (
        <Alert tone="info">
          Aucune plateforme de livraison active. Pour suivre Uber Eats ou Deliveroo, active-les dans Paramètres.
        </Alert>
      )}

      {platforms.map((platform) => {
        const list = payouts.data.filter((p) => p.platform_id === platform.id)
        return (
          <Card key={platform.id} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-2xl">{platform.name}</h2>
                <p className="text-sm text-muted">
                  Commission {platform.commission_bp / 100} % · versement à J+{platform.payout_delay_days}
                  {platform.commission_bp === 0 && ' · commission à renseigner dans Paramètres'}
                </p>
              </div>
              <Button variant="secondary" size="md" onClick={() => setEditing({ payout: null, platform })}>
                + Versement
              </Button>
            </div>
            {list.length === 0 ? (
              <p className="text-sm text-muted">Aucun versement suivi.</p>
            ) : (
              <ul className="divide-y divide-border rounded-card border border-border">
                {list.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setEditing({ payout: p, platform })}
                      className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left hover:bg-card-hover"
                    >
                      <span>
                        <span className="block tabular">
                          du {formatDate(p.period_start)} au {formatDate(p.period_end)}
                        </span>
                        <span className="flex flex-wrap items-center gap-2 pt-1">
                          <Badge tone={TONE[p.status]}>{PAYOUT_STATUS_LABELS[p.status]}</Badge>
                          {p.received_on && <span className="text-sm text-muted">reçu le {formatDate(p.received_on)}</span>}
                          {p.status === 'pending' && (
                            <span className="text-sm text-muted">
                              prévu le {formatDate(payoutDueDate(p.period_end, platform.payout_delay_days))}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="text-right">
                        <Amount cents={p.expected_cents} className="block text-lg" />
                        {p.received_cents !== null && p.received_cents !== p.expected_cents && (
                          <span className="text-sm text-primary tabular">reçu {formatEuros(p.received_cents)}</span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )
      })}

      {editing && <PayoutDialog payout={editing.payout} platform={editing.platform} onClose={() => setEditing(null)} />}
    </div>
  )
}

function PayoutDialog({ payout, platform, onClose }: { payout: PlatformPayout | null; platform: Platform; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [payoutId] = useState(() => payout?.id ?? crypto.randomUUID())
  const [form, setForm] = useState<PayoutForm>(() => ({
    platform_id: platform.id,
    period_start: payout?.period_start ?? addDays(todayIso(), -7),
    period_end: payout?.period_end ?? addDays(todayIso(), -1),
    received: payout?.received_cents != null ? formatAmountInput(payout.received_cents) : '',
    received_on: payout?.received_on ?? '',
    note: payout?.note ?? '',
  }))
  const [errors, setErrors] = useState<Record<string, string>>({})

  const periodValid = form.period_start <= form.period_end
  const gross = useQuery({
    queryKey: ['payouts', 'gross', platform.payment_method_id, form.period_start, form.period_end],
    queryFn: () => fetchPlatformGross(platform.payment_method_id!, form.period_start, form.period_end),
    enabled: !!platform.payment_method_id && periodValid,
  })
  // Montant attendu figé à l'enregistrement si la période n'a pas changé (commission de l'époque).
  const samePeriod = payout && payout.period_start === form.period_start && payout.period_end === form.period_end
  const expected = samePeriod ? payout.expected_cents : expectedPayoutCents(gross.data ?? 0, platform.commission_bp)

  const mutation = useMutation({
    mutationFn: savePayout,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['payouts'] }),
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = payoutSchema.safeParse(form)
    if (!parsed.success) {
      setErrors(pathErrors(parsed.error))
      return
    }
    setErrors({})
    const v = parsed.data
    mutation.mutate(
      {
        id: payoutId,
        isNew: payout === null,
        platform_id: platform.id,
        period_start: v.period_start,
        period_end: v.period_end,
        expected_cents: expected,
        received_cents: v.received,
        received_on: v.received_on || null,
        status: payoutStatus(expected, v.received),
        note: v.note || null,
      },
      { onSuccess: onClose },
    )
  }

  return (
    <Dialog
      open
      title={`Versement ${platform.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="payout-form" className="flex-1" disabled={mutation.isPending || gross.isFetching}>
            Enregistrer
          </Button>
        </>
      }
    >
      <form id="payout-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {mutation.isError && <Alert tone="danger">{errorMessage(mutation.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Période du" type="date" value={form.period_start} error={errors.period_start} onChange={(e) => setForm((f) => ({ ...f, period_start: e.target.value }))} />
          <Field label="au" type="date" value={form.period_end} error={errors.period_end} onChange={(e) => setForm((f) => ({ ...f, period_end: e.target.value }))} />
        </div>

        <div className="rounded-card bg-bg p-3 text-sm">
          {gross.isFetching ? (
            <p className="text-muted">Calcul des ventes…</p>
          ) : (
            <dl className="grid grid-cols-2 gap-1 tabular">
              <dt className="text-muted">Ventes {platform.name}</dt>
              <dd className="text-right">{formatEuros(gross.data ?? 0)}</dd>
              <dt className="text-muted">Commission ({platform.commission_bp / 100} %)</dt>
              <dd className="text-right">−{formatEuros(commissionCents(gross.data ?? 0, platform.commission_bp))}</dd>
              <dt className="font-semibold">Versement attendu</dt>
              <dd className="text-right font-semibold text-amount">{formatEuros(expected)}</dd>
            </dl>
          )}
          {samePeriod && <p className="pt-2 text-xs text-muted">Montant attendu conservé tel qu'enregistré.</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Montant reçu (€)" inputMode="decimal" value={form.received} error={errors.received} onChange={(e) => setForm((f) => ({ ...f, received: e.target.value }))} className="tabular" />
          <Field label="Reçu le" type="date" value={form.received_on} error={errors.received_on} onChange={(e) => setForm((f) => ({ ...f, received_on: e.target.value }))} />
        </div>
        <TextAreaField label="Note" value={form.note} error={errors.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
      </form>
    </Dialog>
  )
}
