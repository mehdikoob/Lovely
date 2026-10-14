import { useState } from 'react'
import { Link } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ROUTES } from '@/app/routes'
import { Alert, Badge, BrushStroke, Button, Card, Field, SelectField, Switch } from '@/components/ui'
import { nextSortOrder } from '@/domain/catalog'
import { formatAmountInput } from '@/domain/money'
import { paymentMethodSchema, platformSchema, settingsSchema, type SettingsForm } from '@/domain/schemas/closing'
import { pathErrors } from '@/domain/schemas/common'
import { errorMessage } from '@/lib/errors'
import type { EntryReference, PaymentMethod, Platform } from '@/services/entry.service'
import { savePaymentMethod, setDefaultPaymentMethod, updatePlatform, updateSettings } from '@/services/settings.service'
import { entryKeys, useEntryReference } from '@/features/entry/useEntry'
import { SupabaseStatus } from '@/features/system/SupabaseStatus'

const KIND_LABELS: Record<PaymentMethod['kind'], string> = {
  cash: 'Espèces',
  card: 'Carte',
  meal_voucher: 'Ticket restaurant',
  platform: 'Plateforme',
  other: 'Autre',
}

function useReferenceMutation<T>(fn: (v: T) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: fn, onSettled: () => queryClient.invalidateQueries({ queryKey: entryKeys.reference }) })
}

export function SettingsPage() {
  const reference = useEntryReference()

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden">
        <BrushStroke className="-left-6 top-1 h-14 w-[80%]" />
        <h1 className="relative text-4xl sm:text-5xl">Paramètres</h1>
      </section>
      {reference.isError && <Alert tone="danger">{errorMessage(reference.error)}</Alert>}
      {!reference.data ? (
        <p className="text-muted">Chargement…</p>
      ) : (
        <>
          <CashSettings reference={reference.data} />
          <PaymentMethods reference={reference.data} />
          <Platforms reference={reference.data} />
          <Card className="space-y-2">
            <h2 className="text-2xl">TVA</h2>
            <p className="text-sm text-muted">
              Régime actuel : {reference.data.settings.vat_regime === 'franchise' ? 'franchise en base de TVA (art. 293 B du CGI), aucun taux appliqué.' : 'assujetti à la TVA.'}
            </p>
          </Card>
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl">Système</h2>
            <SupabaseStatus />
          </Card>
          <p className="text-sm">
            <Link to={ROUTES.audit} className="text-muted underline underline-offset-4 hover:text-text">
              Journal d'audit
            </Link>
          </p>
        </>
      )}
    </div>
  )
}

function CashSettings({ reference }: { reference: EntryReference }) {
  const s = reference.settings
  const [form, setForm] = useState<SettingsForm>({
    discrepancy_threshold: formatAmountInput(s.discrepancy_threshold_cents),
    default_cash_float: formatAmountInput(s.default_cash_float_cents),
    cash_count_includes_float: s.cash_count_includes_float,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState(false)
  const mutation = useReferenceMutation(updateSettings)

  function save() {
    const parsed = settingsSchema.safeParse(form)
    if (!parsed.success) {
      setErrors(pathErrors(parsed.error))
      return
    }
    setErrors({})
    mutation.mutate(
      {
        discrepancy_threshold_cents: parsed.data.discrepancy_threshold,
        default_cash_float_cents: parsed.data.default_cash_float,
        cash_count_includes_float: parsed.data.cash_count_includes_float,
      },
      { onSuccess: () => setSaved(true) },
    )
  }

  return (
    <Card className="space-y-4">
      <h2 className="text-2xl">Caisse et clôture</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Seuil d'écart (€) au-delà duquel un commentaire est obligatoire"
          inputMode="decimal"
          value={form.discrepancy_threshold}
          error={errors.discrepancy_threshold}
          onChange={(e) => {
            setSaved(false)
            setForm((f) => ({ ...f, discrepancy_threshold: e.target.value }))
          }}
          className="tabular"
        />
        <Field
          label="Fond de caisse par défaut (€)"
          inputMode="decimal"
          value={form.default_cash_float}
          error={errors.default_cash_float}
          onChange={(e) => {
            setSaved(false)
            setForm((f) => ({ ...f, default_cash_float: e.target.value }))
          }}
          className="tabular"
        />
      </div>
      <Switch
        label="Mon comptage d'espèces inclut le fond de caisse"
        description="Si activé, le fond de début est retiré du comptage pour calculer les espèces encaissées."
        checked={form.cash_count_includes_float}
        onChange={(v) => {
          setSaved(false)
          setForm((f) => ({ ...f, cash_count_includes_float: v }))
        }}
      />
      {mutation.isError && <Alert tone="danger">{errorMessage(mutation.error)}</Alert>}
      {saved && <Alert tone="success">Paramètres enregistrés.</Alert>}
      <Button variant="secondary" disabled={mutation.isPending} onClick={save}>
        Enregistrer
      </Button>
    </Card>
  )
}

function PaymentMethods({ reference }: { reference: EntryReference }) {
  const methods = reference.paymentMethods
  const [newName, setNewName] = useState('')
  const [newKind, setNewKind] = useState<PaymentMethod['kind']>('other')
  const [error, setError] = useState<string | undefined>()
  const save = useReferenceMutation(savePaymentMethod)
  const makeDefault = useReferenceMutation(setDefaultPaymentMethod)

  function add() {
    const parsed = paymentMethodSchema.safeParse({ name: newName, kind: newKind, active: true })
    if (!parsed.success) {
      setError(pathErrors(parsed.error).name)
      return
    }
    setError(undefined)
    save.mutate(
      { id: crypto.randomUUID(), isNew: true, ...parsed.data, sort_order: nextSortOrder(methods) },
      { onSuccess: () => setNewName('') },
    )
  }

  return (
    <Card className="space-y-4">
      <h2 className="text-2xl">Moyens de paiement</h2>
      {(save.isError || makeDefault.isError) && <Alert tone="danger">{errorMessage(save.error ?? makeDefault.error)}</Alert>}
      <ul className="divide-y divide-border rounded-card border border-border">
        {methods.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{m.name}</span>
              <Badge>{KIND_LABELS[m.kind]}</Badge>
              {m.is_default && <Badge tone="accent">Par défaut</Badge>}
            </span>
            <span className="flex items-center gap-2">
              {!m.is_default && m.active && m.kind !== 'platform' && (
                <Button variant="ghost" size="md" disabled={makeDefault.isPending} onClick={() => makeDefault.mutate(m.id)}>
                  Par défaut
                </Button>
              )}
              <span className="w-36">
                <Switch
                  label={m.active ? 'Actif' : 'Inactif'}
                  checked={m.active}
                  disabled={m.is_default || save.isPending}
                  onChange={(active) => save.mutate({ id: m.id, isNew: false, name: m.name, kind: m.kind, active, sort_order: m.sort_order })}
                />
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
        <Field label="Nouveau moyen de paiement" value={newName} error={error} onChange={(e) => setNewName(e.target.value)} />
        <SelectField
          label="Type"
          value={newKind}
          options={(Object.keys(KIND_LABELS) as PaymentMethod['kind'][])
            .filter((k) => k !== 'platform')
            .map((k) => ({ value: k, label: KIND_LABELS[k] }))}
          onChange={(e) => setNewKind(e.target.value as PaymentMethod['kind'])}
        />
        <Button variant="secondary" disabled={save.isPending} onClick={add}>
          Ajouter
        </Button>
      </div>
    </Card>
  )
}

function Platforms({ reference }: { reference: EntryReference }) {
  return (
    <Card className="space-y-4">
      <h2 className="text-2xl">Plateformes de livraison</h2>
      {reference.platforms.map((p) => (
        <PlatformRow key={p.id} platform={p} />
      ))}
    </Card>
  )
}

function PlatformRow({ platform }: { platform: Platform }) {
  const [form, setForm] = useState({
    commission: formatAmountInput(platform.commission_bp),
    payout_delay_days: String(platform.payout_delay_days),
    active: platform.active,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState(false)
  const mutation = useReferenceMutation((v: { commission_bp: number; payout_delay_days: number; active: boolean }) =>
    updatePlatform(platform.id, v),
  )

  function save() {
    const parsed = platformSchema.safeParse(form)
    if (!parsed.success) {
      setErrors(pathErrors(parsed.error))
      return
    }
    setErrors({})
    mutation.mutate(
      { commission_bp: parsed.data.commission, payout_delay_days: parsed.data.payout_delay_days, active: parsed.data.active },
      { onSuccess: () => setSaved(true) },
    )
  }

  return (
    <div className="space-y-3 rounded-card border border-border p-3">
      <h3 className="text-lg text-amount">{platform.name}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Commission (%)"
          inputMode="decimal"
          value={form.commission}
          error={errors.commission}
          onChange={(e) => {
            setSaved(false)
            setForm((f) => ({ ...f, commission: e.target.value }))
          }}
          className="tabular"
        />
        <Field
          label="Délai de versement (jours)"
          inputMode="numeric"
          value={form.payout_delay_days}
          error={errors.payout_delay_days}
          onChange={(e) => {
            setSaved(false)
            setForm((f) => ({ ...f, payout_delay_days: e.target.value }))
          }}
          className="tabular"
        />
      </div>
      <Switch
        label="Active"
        checked={form.active}
        onChange={(active) => {
          setSaved(false)
          setForm((f) => ({ ...f, active }))
        }}
      />
      {mutation.isError && <Alert tone="danger">{errorMessage(mutation.error)}</Alert>}
      {saved && <Alert tone="success">{platform.name} enregistrée.</Alert>}
      <Button variant="secondary" size="md" disabled={mutation.isPending} onClick={save}>
        Enregistrer {platform.name}
      </Button>
    </div>
  )
}
