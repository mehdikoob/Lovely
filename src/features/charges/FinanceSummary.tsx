import { Amount, Card, cn } from '@/components/ui'
import type { FinancialSummary } from '@/domain/charges'
import { formatEuros } from '@/domain/money'

/** Ventes, Achats, Charges, Dépenses totales, Résultat et taux de résultat d'une période. */
export function FinanceSummary({ summary, title = 'Résultat de la période' }: { summary: FinancialSummary; title?: string }) {
  const negative = summary.result < 0
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-2xl">{title}</h2>
        <p className="text-xs text-muted">Résultat = Ventes − (Achats + Charges)</p>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label="Ventes" value={formatEuros(summary.sales)} />
        <Kpi label="Achats" value={`− ${formatEuros(summary.purchases)}`} muted />
        <Kpi label="Charges" value={`− ${formatEuros(summary.charges)}`} muted />
        <Kpi label="Dépenses totales" value={formatEuros(summary.expenses)} muted />
        <div className="col-span-2 rounded-card bg-bg p-3 sm:col-span-1 lg:col-span-1">
          <dt className="text-sm text-muted">Résultat</dt>
          <dd>
            <Amount cents={summary.result} className={cn('block text-2xl', negative && 'text-primary')} />
          </dd>
        </div>
        <Kpi
          label="Taux de résultat"
          value={summary.resultRate === null ? '—' : `${summary.resultRate.toLocaleString('fr-FR')} %`}
          tone={summary.resultRate !== null && summary.resultRate < 0 ? 'danger' : undefined}
        />
      </dl>
    </Card>
  )
}

function Kpi({ label, value, muted, tone }: { label: string; value: string; muted?: boolean; tone?: 'danger' }) {
  return (
    <div className="rounded-card bg-bg p-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={cn('tabular text-xl font-semibold', muted ? 'text-text' : 'text-amount', tone === 'danger' && 'text-primary')}>
        {value}
      </dd>
    </div>
  )
}
