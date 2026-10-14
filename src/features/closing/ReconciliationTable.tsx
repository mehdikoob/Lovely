import { cn } from '@/components/ui'
import { formatEuros } from '@/domain/money'
import type { Reconciliation } from '@/domain/reconciliation'

function Diff({ cents, exceeds }: { cents: number | null; exceeds: boolean }) {
  if (cents === null) return <span className="text-muted">—</span>
  if (cents === 0) return <span className="text-success">0,00 €</span>
  return (
    <span className={cn('font-semibold', exceeds ? 'text-primary' : 'text-amount')}>
      {cents > 0 ? '+' : ''}
      {formatEuros(cents)}
      {exceeds && ' ⚠'}
    </span>
  )
}

type Props = {
  recon: Reconciliation
  platformLines: Array<{ name: string; total_cents: number }>
  thresholdCents: number
}

/** Théorique / réel / écart par moyen de paiement. */
export function ReconciliationTable({ recon, platformLines, thresholdCents }: Props) {
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-card border border-border">
        <table className="w-full min-w-[30rem] text-left tabular">
          <thead className="border-b border-border text-sm text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">Moyen</th>
              <th className="px-3 py-2 text-right font-medium">Théorique</th>
              <th className="px-3 py-2 text-right font-medium">Réel</th>
              <th className="px-3 py-2 text-right font-medium">Écart</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {recon.lines.map((l) => (
              <tr key={l.key} className={cn(l.exceeds && 'bg-primary/10')}>
                <td className="px-3 py-2">{l.label}</td>
                <td className="px-3 py-2 text-right text-amount">{formatEuros(l.expected)}</td>
                <td className="px-3 py-2 text-right">{l.actual === null ? <span className="text-muted">non saisi</span> : formatEuros(l.actual)}</td>
                <td className="px-3 py-2 text-right">
                  <Diff cents={l.diff} exceeds={l.exceeds} />
                </td>
              </tr>
            ))}
            {platformLines.map((p) => (
              <tr key={p.name}>
                <td className="px-3 py-2">{p.name}</td>
                <td className="px-3 py-2 text-right text-amount">{formatEuros(p.total_cents)}</td>
                <td colSpan={2} className="px-3 py-2 text-right text-sm text-muted">
                  suivi dans Plateformes
                </td>
              </tr>
            ))}
            {recon.byKind.other !== 0 && (
              <tr>
                <td className="px-3 py-2">Autre</td>
                <td className="px-3 py-2 text-right text-amount">{formatEuros(recon.byKind.other)}</td>
                <td colSpan={2} className="px-3 py-2 text-right text-sm text-muted">
                  non rapproché
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {recon.unallocated_cents !== 0 && (
        <p className="text-sm text-primary">
          ⚠ {formatEuros(recon.unallocated_cents)} de CA ne sont rattachés à aucun moyen de paiement (lots non répartis).
        </p>
      )}
      <p className="text-xs text-muted">
        Espèces : montant compté moins le fond de caisse de début. Seuil d'écart : {formatEuros(thresholdCents)}.
      </p>
    </div>
  )
}
