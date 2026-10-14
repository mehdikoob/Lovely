import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Alert, Amount, BrushStroke, Button, Card, Field, Segmented, SelectField, cn } from '@/components/ui'
import {
  PERIODICITY_LABELS,
  chargeAmountInPeriod,
  chargeInPeriod,
  chargesTotal,
  periodFinance,
  resolveChargesPeriod,
  shiftChargesRef,
  type Charge,
  type ChargePeriodicity,
  type ChargesPeriodKind,
} from '@/domain/charges'
import { formatAmountInput, formatEuros } from '@/domain/money'
import { chargeLineSchema } from '@/domain/schemas/charges'
import { pathErrors } from '@/domain/schemas/common'
import { formatDate, formatLongDay, formatMonth, todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { matchesSearch } from '@/lib/text'
import { ChargeDialog } from './ChargeDialog'
import { FinanceSummary } from './FinanceSummary'
import { useCharges, useDeleteCharge, useFinance, useSaveCharge } from './useCharges'

const ISO = /^\d{4}-\d{2}-\d{2}$/
const PERIODS: ReadonlyArray<{ value: ChargesPeriodKind; label: string; param: string }> = [
  { value: 'day', label: "Aujourd'hui", param: 'jour' },
  { value: 'week', label: 'Semaine', param: 'semaine' },
  { value: 'month', label: 'Mois', param: 'mois' },
  { value: 'year', label: 'Année', param: 'annee' },
  { value: 'custom', label: 'Période', param: 'periode' },
]

/** Période lue dans l'URL : ?p=jour|semaine|mois|annee|periode&d=…&du=…&au=… (mois par défaut). */
function usePeriod(today: string) {
  const [params, setParams] = useSearchParams()
  const kind = PERIODS.find((p) => p.param === params.get('p'))?.value ?? 'month'
  const valid = (v: string | null) => (v && ISO.test(v) && v <= today ? v : null)
  const ref = valid(params.get('d')) ?? today
  const customFrom = valid(params.get('du')) ?? `${today.slice(0, 7)}-01`
  const customTo = valid(params.get('au')) ?? today
  const { from, to } = resolveChargesPeriod(kind, ref, today, { from: customFrom, to: customTo })

  const update = (next: { kind?: ChargesPeriodKind; ref?: string; from?: string; to?: string }) => {
    const k = next.kind ?? kind
    const p: Record<string, string> = { p: PERIODS.find((x) => x.value === k)!.param }
    if (k === 'custom') {
      p.du = next.from ?? customFrom
      p.au = next.to ?? customTo
    } else if ((next.ref ?? ref) !== today) {
      p.d = next.ref ?? ref
    }
    setParams(p, { replace: true })
  }
  return { kind, ref, from, to, customFrom, customTo, update }
}

function periodTitle(kind: ChargesPeriodKind, from: string, to: string): string {
  if (kind === 'day') return formatLongDay(from)
  if (kind === 'month') return formatMonth(from.slice(0, 7))
  if (kind === 'year') return `Année ${from.slice(0, 4)}`
  return `du ${formatDate(from)} au ${formatDate(to)}`
}

/** Charges générales : saisie rapide, lignes récurrentes, historique et impact sur le résultat. */
export function ChargesPage() {
  const today = todayIso()
  const period = usePeriod(today)
  const charges = useCharges()
  const finance = useFinance(period.from, period.to)
  const [editing, setEditing] = useState<Charge | 'new' | null>(null)

  const list = charges.data ?? []
  const categories = useMemo(() => [...new Set(list.map((c) => c.category))], [list])
  const nextSortOrder = list.reduce((m, c) => Math.max(m, c.sort_order), 0) + 1

  if (charges.isError) return <Alert tone="danger">{errorMessage(charges.error)}</Alert>
  if (!charges.data) return <p className="text-muted">Chargement…</p>

  const total = chargesTotal(list, period.from, period.to)
  const summary = finance.data ? periodFinance({ ...finance.data, charges: list }, period.from, period.to) : null

  return (
    <div className="space-y-5">
      <section className="relative flex flex-wrap items-end justify-between gap-3 overflow-hidden">
        <BrushStroke className="-left-6 top-1 h-14 w-[80%]" />
        <h1 className="relative text-4xl sm:text-5xl">Charges</h1>
        <Button className="relative" onClick={() => setEditing('new')}>
          + Ajouter une charge
        </Button>
      </section>

      <Card className="space-y-4">
        <Segmented label="Période" value={period.kind} options={PERIODS} onChange={(kind) => period.update({ kind, ref: today })} />
        {period.kind === 'custom' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Du" type="date" value={period.customFrom} max={today} onChange={(e) => period.update({ from: e.target.value })} />
            <Field label="Au" type="date" value={period.customTo} max={today} onChange={(e) => period.update({ to: e.target.value })} />
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="md" aria-label="Période précédente" onClick={() => period.update({ ref: shiftChargesRef(period.kind as Exclude<ChargesPeriodKind, 'custom'>, period.ref, -1) })}>
              ‹
            </Button>
            <p className="min-w-40 text-center font-display text-xl uppercase tracking-wide">{periodTitle(period.kind, period.from, period.to)}</p>
            <Button
              variant="secondary"
              size="md"
              aria-label="Période suivante"
              disabled={period.to >= today}
              onClick={() => period.update({ ref: shiftChargesRef(period.kind as Exclude<ChargesPeriodKind, 'custom'>, period.ref, 1) })}
            >
              ›
            </Button>
          </div>
        )}
        <div className="flex flex-wrap items-end justify-between gap-2 border-t border-border pt-3">
          <div>
            <p className="text-sm text-muted">Total des charges</p>
            <p className="text-xs text-muted">du {formatDate(period.from)} au {formatDate(period.to)} · récurrentes comptées à leur échéance</p>
          </div>
          <Amount cents={total} className="text-4xl" />
        </div>
      </Card>

      {finance.isError && <Alert tone="danger">{errorMessage(finance.error)}</Alert>}
      {summary && <FinanceSummary summary={summary} />}

      <RecurringCharges charges={list} from={period.from} to={period.to} nextSortOrder={nextSortOrder} today={today} />

      <History charges={list} categories={categories} from={period.from} to={period.to} onOpen={setEditing} />

      {editing && (
        <ChargeDialog
          charge={editing === 'new' ? null : editing}
          categories={categories}
          nextSortOrder={nextSortOrder}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

// Charges récurrentes : modifiables ligne par ligne ------------------------------------------------

function RecurringCharges({
  charges,
  from,
  to,
  nextSortOrder,
  today,
}: {
  charges: readonly Charge[]
  from: string
  to: string
  nextSortOrder: number
  today: string
}) {
  const save = useSaveCharge()
  const recurring = charges.filter((c) => c.periodicity !== 'once')
  const groups = [...new Set(recurring.map((c) => c.category))].map((category) => ({
    category,
    lines: recurring.filter((c) => c.category === category),
  }))

  function addLine(category: string) {
    save.mutate({
      id: crypto.randomUUID(),
      isNew: true,
      label: 'Nouvelle ligne',
      category,
      amount_cents: null,
      periodicity: 'monthly',
      start_date: `${today.slice(0, 7)}-01`,
      end_date: null,
      note: null,
      sort_order: nextSortOrder,
    })
  }

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-2xl">Charges récurrentes</h2>
        <p className="text-sm text-muted">Saisis le montant de chaque ligne : il est compté automatiquement à chaque échéance.</p>
      </div>
      {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
      {groups.length === 0 && <p className="text-sm text-muted">Aucune charge récurrente.</p>}
      {groups.map(({ category, lines }) => (
        <section key={category} className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg text-amount">{category}</h3>
            <Button variant="ghost" size="md" disabled={save.isPending} onClick={() => addLine(category)}>
              + Ligne
            </Button>
          </div>
          <ul className="divide-y divide-border rounded-card border border-border bg-bg">
            {lines.map((c) => (
              <RecurringRow key={c.id} charge={c} periodCents={chargeAmountInPeriod(c, from, to)} />
            ))}
          </ul>
        </section>
      ))}
    </Card>
  )
}

const LINE_PERIODICITIES = (['monthly', 'yearly', 'once'] as const).map((value) => ({ value, label: PERIODICITY_LABELS[value] }))

function RecurringRow({ charge, periodCents }: { charge: Charge; periodCents: number }) {
  const initial = {
    label: charge.label,
    amount: charge.amount_cents === null ? '' : formatAmountInput(charge.amount_cents),
    periodicity: charge.periodicity,
  }
  const [form, setForm] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useSaveCharge()
  const remove = useDeleteCharge()
  const dirty = form.label !== initial.label || form.amount !== initial.amount || form.periodicity !== initial.periodicity

  function submit() {
    const parsed = chargeLineSchema.safeParse({
      ...form,
      category: charge.category,
      start_date: charge.start_date,
      end_date: charge.end_date ?? '',
      note: charge.note ?? '',
    })
    if (!parsed.success) {
      setErrors(pathErrors(parsed.error))
      return
    }
    setErrors({})
    save.mutate({
      id: charge.id,
      isNew: false,
      label: parsed.data.label,
      category: charge.category,
      amount_cents: parsed.data.amount,
      periodicity: parsed.data.periodicity,
      start_date: charge.start_date,
      end_date: charge.end_date,
      note: charge.note,
      sort_order: charge.sort_order,
    })
  }

  function onDelete() {
    if (window.confirm(`Supprimer la ligne « ${charge.label} » ? Elle disparaîtra de toutes les périodes.`)) remove.mutate(charge.id)
  }

  return (
    <li className="space-y-1 p-2">
      <form
        className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_9rem_auto]"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <input
          aria-label="Libellé"
          value={form.label}
          onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
          className="min-h-12 min-w-0 rounded-card border border-border bg-bg px-3 font-medium focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <input
          aria-label={`Montant de ${charge.label} (€)`}
          inputMode="decimal"
          placeholder="Montant €"
          value={form.amount}
          onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
          className={cn(
            'min-h-12 min-w-0 rounded-card border bg-bg px-3 text-right tabular focus:outline-none focus:ring-2 focus:ring-primary',
            errors.amount ? 'border-primary' : 'border-border',
          )}
        />
        <select
          aria-label="Périodicité"
          value={form.periodicity}
          onChange={(e) => setForm((f) => ({ ...f, periodicity: e.target.value as ChargePeriodicity }))}
          className="min-h-12 rounded-card border border-border bg-bg px-2 focus:outline-none focus:ring-2 focus:ring-primary"
        >
          {LINE_PERIODICITIES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <span className="flex items-center justify-end gap-1">
          {dirty && (
            <Button type="submit" size="md" disabled={save.isPending}>
              OK
            </Button>
          )}
          <button
            type="button"
            aria-label={`Supprimer ${charge.label}`}
            disabled={remove.isPending}
            onClick={onDelete}
            className="min-h-12 min-w-12 rounded-card text-xl text-muted hover:bg-card-hover hover:text-primary disabled:opacity-40"
          >
            ×
          </button>
        </span>
      </form>
      <p className="flex flex-wrap justify-between gap-2 px-1 text-xs text-muted">
        <span>
          {errors.amount ?? errors.label ?? (charge.amount_cents === null ? 'Montant à renseigner' : `Échéance le ${Number(charge.start_date.slice(8, 10))} ${charge.periodicity === 'yearly' ? `du mois ${charge.start_date.slice(5, 7)}` : 'du mois'}`)}
        </span>
        {periodCents > 0 && <span className="tabular">Sur la période : {formatEuros(periodCents)}</span>}
      </p>
      {(save.isError || remove.isError) && <p className="px-1 text-xs text-primary">{errorMessage(save.error ?? remove.error)}</p>}
    </li>
  )
}

// Historique ----------------------------------------------------------------------------------------

function History({
  charges,
  categories,
  from,
  to,
  onOpen,
}: {
  charges: readonly Charge[]
  categories: readonly string[]
  from: string
  to: string
  onOpen: (c: Charge) => void
}) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const rows = charges
    .filter((c) => c.amount_cents !== null && chargeInPeriod(c, from, to))
    .filter((c) => category === '' || c.category === category)
    .filter((c) => matchesSearch(`${c.label} ${c.category} ${c.note ?? ''}`, search))
    .sort((a, b) => b.start_date.localeCompare(a.start_date) || a.label.localeCompare(b.label, 'fr'))

  return (
    <Card className="space-y-4">
      <h2 className="text-2xl">Historique</h2>
      <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
        <Field label="Rechercher" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom, catégorie, commentaire…" />
        <SelectField
          label="Catégorie"
          value={category}
          options={[{ value: '', label: 'Toutes' }, ...categories.map((c) => ({ value: c, label: c }))]}
          onChange={(e) => setCategory(e.target.value)}
        />
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Aucune charge sur cette période.</p>
      ) : (
        <div className="overflow-x-auto rounded-card border border-border">
          <table className="w-full min-w-[40rem] text-left tabular">
            <thead className="border-b border-border text-sm text-muted">
              <tr>
                <th className="p-3 font-medium">Date</th>
                <th className="p-3 font-medium">Charge</th>
                <th className="p-3 font-medium">Catégorie</th>
                <th className="p-3 text-right font-medium">Montant</th>
                <th className="p-3 font-medium">Périodicité</th>
                <th className="p-3 text-right font-medium">Sur la période</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((c) => (
                <tr key={c.id} className="cursor-pointer hover:bg-card-hover" onClick={() => onOpen(c)}>
                  <td className="p-3">{formatDate(c.start_date)}</td>
                  <td className="p-3">
                    <button type="button" className="text-left font-medium underline-offset-2 hover:underline" onClick={() => onOpen(c)}>
                      {c.label}
                    </button>
                    {c.end_date && <span className="block text-xs text-muted">jusqu'au {formatDate(c.end_date)}</span>}
                  </td>
                  <td className="p-3 text-muted">{c.category}</td>
                  <td className="p-3 text-right">{formatEuros(c.amount_cents ?? 0)}</td>
                  <td className="p-3">{PERIODICITY_LABELS[c.periodicity]}</td>
                  <td className="p-3 text-right font-semibold text-amount">{formatEuros(chargeAmountInPeriod(c, from, to))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
