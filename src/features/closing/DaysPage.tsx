import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ROUTES } from '@/app/routes'
import { DAY_STATUS } from '@/components/DayPicker'
import { Alert, Amount, Badge, BrushStroke, Button, Card, Dialog, cn } from '@/components/ui'
import { formatEuros } from '@/domain/money'
import { reconcile, type PaymentKind } from '@/domain/reconciliation'
import { addDays, addMonths, formatLongDay, formatMonth, monthBounds, todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { lockMonth } from '@/services/closing.service'
import { useEntryReference } from '@/features/entry/useEntry'
import { useClosingMutation, useMonth } from './useClosing'

/** Vue mensuelle des journées : statut, CA, écarts, verrouillage du mois. */
export function DaysPage() {
  const [params, setParams] = useSearchParams()
  const today = todayIso()
  const currentMonth = today.slice(0, 7)
  const raw = params.get('mois') ?? ''
  const month = /^\d{4}-\d{2}$/.test(raw) && raw <= currentMonth ? raw : currentMonth
  const setMonth = (m: string) => setParams(m === currentMonth ? {} : { mois: m }, { replace: true })

  const { first, last } = monthBounds(month)
  const monthQuery = useMonth(month, first, last)
  const reference = useEntryReference()
  const [confirmLock, setConfirmLock] = useState(false)
  const lock = useClosingMutation(today, () => lockMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7))))

  const rows = (() => {
    if (!monthQuery.data || !reference.data) return []
    const { days, summaries, payments } = monthQuery.data
    const settings = reference.data.settings
    const out = []
    for (let d = first; d <= last && d <= today; d = addDays(d, 1)) {
      const day = days.find((x) => x.service_date === d) ?? null
      const summary = summaries.find((s) => s.service_date === d)
      const revenue = Number(summary?.revenue_ttc_cents ?? 0) + Number(summary?.sale_adjustments_cents ?? 0)
      const recon = day
        ? reconcile(
            revenue,
            payments
              .filter((p) => p.service_date === d)
              .map((p) => ({ kind: p.payment_method_kind as PaymentKind, total_cents: Number(p.total_cents ?? 0) })),
            day,
            settings,
          )
        : null
      const diffs = recon?.lines.filter((l) => l.key !== 'z_ticket' && l.diff !== null) ?? []
      const worst = diffs.reduce<number | null>((w, l) => (w === null || Math.abs(l.diff!) > Math.abs(w) ? l.diff : w), null)
      out.push({
        date: d,
        status: day?.status ?? null,
        revenue,
        orders: Number(summary?.order_count ?? 0),
        worstDiff: worst,
        exceeds: recon?.lines.some((l) => l.exceeds) ?? false,
        comment: day?.closing_comment ?? null,
      })
    }
    return out.reverse()
  })()

  const monthRevenue = rows.reduce((s, r) => s + r.revenue, 0)
  const drafts = rows.filter((r) => r.status === 'draft').length
  const validated = rows.filter((r) => r.status === 'validated').length
  const locked = rows.filter((r) => r.status === 'locked').length
  const monthFinished = last < today
  const canLock = monthFinished && drafts === 0 && validated > 0

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden">
        <BrushStroke className="-left-6 top-1 h-14 w-[80%]" />
        <h1 className="relative text-4xl sm:text-5xl">Journées</h1>
      </section>

      <Card className="space-y-3">
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="md" aria-label="Mois précédent" onClick={() => setMonth(addMonths(month, -1))}>
            ‹
          </Button>
          <p className="min-w-40 text-center font-display text-xl uppercase tracking-wide">{formatMonth(month)}</p>
          <Button
            variant="secondary"
            size="md"
            aria-label="Mois suivant"
            disabled={month >= currentMonth}
            onClick={() => setMonth(addMonths(month, 1))}
          >
            ›
          </Button>
          <Amount cents={monthRevenue} className="ml-auto text-3xl" />
        </div>
        <p className="text-sm text-muted">
          {validated} validée(s) · {drafts} en brouillon · {locked} verrouillée(s)
        </p>
        {locked === 0 && (
          <div className="space-y-2">
            <Button variant="secondary" disabled={!canLock} onClick={() => setConfirmLock(true)}>
              Verrouiller le mois
            </Button>
            {!canLock && (
              <p className="text-xs text-muted">
                {!monthFinished
                  ? 'Le verrouillage est possible une fois le mois terminé.'
                  : drafts > 0
                    ? 'Valide d\'abord toutes les journées en brouillon.'
                    : 'Aucune journée validée à verrouiller.'}
              </p>
            )}
          </div>
        )}
        {lock.isError && <Alert tone="danger">{errorMessage(lock.error)}</Alert>}
      </Card>

      {(monthQuery.isError || reference.isError) && <Alert tone="danger">{errorMessage(monthQuery.error ?? reference.error)}</Alert>}
      {monthQuery.isPending && <p className="text-muted">Chargement…</p>}

      <ul className="space-y-2">
        {rows.map((r) => {
          const s = r.status ? DAY_STATUS[r.status]! : null
          return (
            <li key={r.date}>
              <Link
                to={`${r.status === null || r.status === 'draft' ? ROUTES.entry : ROUTES.closing}?date=${r.date}`}
                className={cn(
                  'flex flex-wrap items-center justify-between gap-3 rounded-card border bg-card p-3 hover:bg-card-hover',
                  r.exceeds ? 'border-primary/60' : 'border-border',
                )}
              >
                <span className="min-w-0">
                  <span className="block font-medium first-letter:uppercase">{formatLongDay(r.date)}</span>
                  <span className="flex flex-wrap items-center gap-1.5 pt-1">
                    {s ? <Badge tone={s.tone}>{s.label}</Badge> : <Badge>Pas de saisie</Badge>}
                    {r.orders > 0 && <span className="text-sm text-muted">{r.orders} commande(s)</span>}
                    {r.worstDiff !== null && r.worstDiff !== 0 && (
                      <span className={cn('text-sm tabular', r.exceeds ? 'text-primary' : 'text-amount')}>
                        écart {r.worstDiff > 0 ? '+' : ''}
                        {formatEuros(r.worstDiff)}
                      </span>
                    )}
                  </span>
                </span>
                <Amount cents={r.revenue} className="text-xl" muted={r.status === null} />
              </Link>
            </li>
          )
        })}
      </ul>

      <p className="text-sm">
        <Link to={ROUTES.audit} className="text-muted underline underline-offset-4 hover:text-text">
          Consulter le journal d'audit
        </Link>
      </p>

      {confirmLock && (
        <Dialog
          open
          title={`Verrouiller ${formatMonth(month)}`}
          onClose={() => setConfirmLock(false)}
          footer={
            <>
              <Button variant="secondary" className="flex-1" onClick={() => setConfirmLock(false)}>
                Annuler
              </Button>
              <Button
                className="flex-1"
                disabled={lock.isPending}
                onClick={() => lock.mutate(undefined, { onSuccess: () => setConfirmLock(false) })}
              >
                Verrouiller définitivement
              </Button>
            </>
          }
        >
          <p>
            Les {validated} journée(s) validée(s) de {formatMonth(month)} seront verrouillées. Ensuite, plus aucune
            modification, réouverture ni ajustement ne sera possible sur ce mois.
          </p>
          <p className="mt-2 text-sm text-muted">À faire une fois le mois transmis à l'expert-comptable.</p>
        </Dialog>
      )}
    </div>
  )
}
