import { Alert, Amount, Button, cn } from '@/components/ui'
import { fiscalReport, fiscalReportCsv } from '@/domain/fiscal'
import { toCsv } from '@/domain/csv'
import { formatEuros } from '@/domain/money'
import { downloadTextFile } from '@/lib/download'
import { formatDate } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useFiscalReportData } from './useFiscal'

/** Bilan d'un exercice : ventes, encaissements, achats, charges, résultat. Imprimable et exportable. */
export function FiscalReportView({ start, end, actions = true }: { start: string; end: string; actions?: boolean }) {
  const query = useFiscalReportData(start, end)

  if (query.isError) return <Alert tone="danger">{errorMessage(query.error)}</Alert>
  if (!query.data) return <p className="text-muted">Calcul du bilan…</p>

  const report = fiscalReport(query.data, start, end)
  const f = report.finance

  function downloadCsv() {
    downloadTextFile(`bilan-exercice-${start}-au-${end}.csv`, toCsv(fiscalReportCsv(report, query.data!.franchise)))
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-xl uppercase">
          Bilan du {formatDate(start)} au {formatDate(end)}
        </h3>
        {actions && (
          <span className="flex gap-2 print:hidden">
            <Button variant="secondary" size="md" onClick={() => window.print()}>
              Imprimer / PDF
            </Button>
            <Button variant="secondary" size="md" onClick={downloadCsv}>
              Télécharger CSV
            </Button>
          </span>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Ventes" value={formatEuros(f.sales)} strong />
        <Kpi label="Dépenses totales" value={formatEuros(f.expenses)} />
        <div className="rounded-card bg-bg p-3">
          <dt className="text-sm text-muted">Résultat</dt>
          <dd>
            <Amount cents={f.result} className={cn('block text-2xl', f.result < 0 && 'text-primary')} />
          </dd>
        </div>
        <Kpi label="Taux de résultat" value={f.resultRate === null ? '—' : `${f.resultRate.toLocaleString('fr-FR')} %`} />
      </dl>

      <div className="grid gap-4 sm:grid-cols-2">
        <Table
          title="Ventes"
          rows={[
            ['Jours de service', String(report.serviceDays)],
            ['Commandes', String(report.orderCount)],
            ...report.paymentsByMethod.map((p): [string, string] => [`Encaissé : ${p.name}`, formatEuros(p.cents)]),
            ['Total des ventes', formatEuros(f.sales)],
          ]}
        />
        <Table
          title="Dépenses"
          rows={[
            ['Achats de marchandises', formatEuros(f.purchases)],
            ...report.chargesByCategory.map((c): [string, string] => [c.category, formatEuros(c.cents)]),
            ['Total des charges', formatEuros(f.charges)],
            ['Dépenses totales', formatEuros(f.expenses)],
          ]}
        />
      </div>
      <p className="text-xs text-muted">
        Résultat = Ventes − (Achats + Charges). Montants TTC.
        {query.data.franchise && ' TVA non applicable, art. 293 B du CGI.'}
      </p>
    </div>
  )
}

function Kpi({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-card bg-bg p-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={cn('tabular text-xl font-semibold', strong ? 'text-amount' : 'text-text')}>{value}</dd>
    </div>
  )
}

function Table({ title, rows }: { title: string; rows: Array<[string, string]> }) {
  return (
    <table className="w-full text-sm">
      <caption className="pb-2 text-left font-display text-lg uppercase">{title}</caption>
      <tbody className="divide-y divide-border">
        {rows.map(([label, value], i) => (
          <tr key={`${label}-${i}`} className={cn(i === rows.length - 1 && 'font-semibold')}>
            <th scope="row" className="py-1.5 pr-3 text-left font-normal">
              {label}
            </th>
            <td className="tabular py-1.5 text-right">{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
