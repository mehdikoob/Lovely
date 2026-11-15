import { useState } from 'react'
import { Alert, Badge, Button, Card, Field, cn } from '@/components/ui'
import {
  activeFiscalYears,
  canReopen,
  closedThrough,
  closingDateError,
  nextFiscalStart,
  suggestedClosingDate,
  closableFrom,
  type FiscalYear,
} from '@/domain/fiscal'
import { formatDate, formatDateTime, todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { FiscalReportView } from './FiscalReportView'
import { useCloseFiscalYear, useFirstDataDate, useFiscalYears, useReopenFiscalYear } from './useFiscal'

/**
 * Exercices : clôture à une date choisie (tout ce qui est daté jusque-là est figé en base),
 * bilan imprimable / CSV, réouverture du dernier exercice clôturé.
 */
export function FiscalYearsPage() {
  const years = useFiscalYears()
  const firstData = useFirstDataDate()
  const [shown, setShown] = useState<FiscalYear | null>(null)

  if (years.isError) return <Alert tone="danger">{errorMessage(years.error)}</Alert>
  if (!years.data || firstData.isPending) return <p className="text-muted">Chargement…</p>

  const closed = closedThrough(years.data)

  return (
    <div className="space-y-6">
      <div className={cn('space-y-1', shown && 'print:hidden')}>
        <h1 className="text-4xl">Exercices</h1>
        <p className="text-muted">
          {closed
            ? `Exercice clôturé jusqu'au ${formatDate(closed)} : rien de daté jusqu'à cette date ne peut plus être modifié.`
            : "Aucun exercice clôturé : tout reste modifiable."}
        </p>
      </div>

      {shown ? (
        <Card className="space-y-4 print:border-0 print:bg-transparent print:p-0">
          <div className="print:hidden">
            <Button variant="ghost" size="md" onClick={() => setShown(null)}>
              ← Retour aux exercices
            </Button>
          </div>
          <FiscalReportView start={shown.start_date} end={shown.end_date} />
        </Card>
      ) : (
        <>
          <CloseForm years={years.data} firstDataDate={firstData.data ?? null} />
          <YearsList years={years.data} onShow={setShown} />
        </>
      )}
    </div>
  )
}

function CloseForm({ years, firstDataDate }: { years: FiscalYear[]; firstDataDate: string | null }) {
  const today = todayIso()
  const next = nextFiscalStart(years, firstDataDate, today)
  const [start, setStart] = useState(next.start)
  const [end, setEnd] = useState(() => suggestedClosingDate(next.start, today))
  const [confirming, setConfirming] = useState(false)
  const close = useCloseFiscalYear()

  const effectiveStart = next.isFirst ? start : next.start
  const dateError = (next.isFirst && !start ? "Choisis le début de l'exercice." : null) ?? closingDateError(effectiveStart, end, today)
  const canPreview = !dateError
  // Exercice pas encore terminé (ex. 31/12 de l'année en cours) : message explicatif plutôt qu'une erreur.
  const notYet = !!end && end >= today && end >= effectiveStart

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-2xl">Clôturer l'exercice</h2>
        <p className="text-sm text-muted">
          {next.isFirst
            ? 'Premier exercice : choisis son début et sa date de clôture.'
            : `L'exercice commence le ${formatDate(next.start)}, lendemain de la clôture précédente.`}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {next.isFirst ? (
          <Field label="Début de l'exercice" type="date" value={start} max={end || undefined} onChange={(e) => {
            setStart(e.target.value)
            setConfirming(false)
          }} />
        ) : (
          <Field label="Début de l'exercice" value={formatDate(next.start)} disabled />
        )}
        <Field
          label="Date de clôture (incluse)"
          type="date"
          value={end}
          min={effectiveStart}
          error={end && dateError && !notYet ? dateError : undefined}
          onChange={(e) => {
            setEnd(e.target.value)
            setConfirming(false)
          }}
        />
      </div>

      {notYet && (
        <Alert tone="info">
          L'exercice se termine le {formatDate(end)} : clôture possible à partir du {formatDate(closableFrom(end))}.
        </Alert>
      )}

      {canPreview && (
        <div className="rounded-card border border-border bg-bg p-4">
          <FiscalReportView start={effectiveStart} end={end} actions={false} />
        </div>
      )}

      {close.isError && <Alert tone="danger">{errorMessage(close.error)}</Alert>}
      {close.isSuccess && !confirming && <Alert tone="success">Exercice clôturé.</Alert>}

      {!confirming ? (
        <Button disabled={!canPreview} onClick={() => setConfirming(true)}>
          {canPreview ? `Clôturer au ${formatDate(end)}` : "Clôturer l'exercice"}
        </Button>
      ) : (
        <div className="space-y-3 rounded-card border border-primary/50 p-4">
          <p>
            Tout ce qui est daté du <strong>{formatDate(effectiveStart)}</strong> au <strong>{formatDate(end)}</strong> sera{' '}
            <strong>figé</strong> : commandes, paiements, comptages, ajustements, achats, stock et charges de la période.
          </p>
          <p className="text-sm text-muted">Tu pourras rouvrir cet exercice s'il faut corriger une erreur.</p>
          <span className="flex flex-wrap gap-2">
            <Button
              disabled={close.isPending}
              onClick={() =>
                close.mutate(
                  { end, start: next.isFirst ? start : null },
                  { onSuccess: () => setConfirming(false) },
                )
              }
            >
              {close.isPending ? 'Clôture…' : 'Confirmer la clôture'}
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Annuler
            </Button>
          </span>
        </div>
      )}
    </Card>
  )
}

function YearsList({ years, onShow }: { years: FiscalYear[]; onShow: (y: FiscalYear) => void }) {
  if (years.length === 0) return null
  const active = new Set(activeFiscalYears(years).map((y) => y.id))
  return (
    <Card className="space-y-3">
      <h2 className="text-2xl">Exercices clôturés</h2>
      <ul className="divide-y divide-border rounded-card border border-border">
        {years.map((y) => (
          <YearRow key={y.id} year={y} isActive={active.has(y.id)} reopenable={canReopen(y, years)} onShow={() => onShow(y)} />
        ))}
      </ul>
    </Card>
  )
}

function YearRow({ year, isActive, reopenable, onShow }: { year: FiscalYear; isActive: boolean; reopenable: boolean; onShow: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const reopen = useReopenFiscalYear()

  return (
    <li className="space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex flex-wrap items-center gap-2 font-medium">
            Du {formatDate(year.start_date)} au {formatDate(year.end_date)}
            {isActive ? <Badge tone="accent">Clôturé</Badge> : <Badge>Rouvert</Badge>}
          </p>
          <p className="text-xs text-muted">
            Clôturé le {formatDateTime(year.closed_at)}
            {year.reopened_at && ` · rouvert le ${formatDateTime(year.reopened_at)}`}
          </p>
        </div>
        <span className="flex gap-2">
          <Button variant="secondary" size="md" onClick={onShow}>
            Bilan
          </Button>
          {reopenable && !confirm && (
            <Button variant="ghost" size="md" onClick={() => setConfirm(true)}>
              Rouvrir
            </Button>
          )}
        </span>
      </div>
      {confirm && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-primary/50 p-3">
          <p className="text-sm">
            Rouvrir l'exercice du {formatDate(year.start_date)} au {formatDate(year.end_date)} ? Ses ventes, achats et charges redeviennent
            modifiables. Pense à le clôturer à nouveau après correction.
          </p>
          <span className="flex gap-2">
            <Button size="md" disabled={reopen.isPending} onClick={() => reopen.mutate(year.id, { onSuccess: () => setConfirm(false) })}>
              Rouvrir l'exercice
            </Button>
            <Button variant="ghost" size="md" onClick={() => setConfirm(false)}>
              Annuler
            </Button>
          </span>
        </div>
      )}
      {reopen.isError && <Alert tone="danger">{errorMessage(reopen.error)}</Alert>}
    </li>
  )
}
