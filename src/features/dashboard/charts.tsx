import { formatEuros } from '@/domain/money'
import type { Ranked, Share } from '@/domain/dashboard'
import { formatDate } from '@/lib/dates'

/**
 * Graphiques légers en HTML/CSS (une seule série → une seule teinte, l'or des montants).
 * Les valeurs sont toujours écrites en texte : la couleur n'est jamais seule porteuse d'information.
 */

const shortDate = (iso: string) => formatDate(iso).slice(0, 5)

/** CA par jour : colonnes, info-bulle au survol/focus, vue tableau repliable. */
export function DailyRevenueChart({ series }: { series: Array<{ date: string; cents: number }> }) {
  const max = Math.max(...series.map((d) => d.cents), 0)
  const total = series.reduce((s, d) => s + d.cents, 0)
  const labelEvery = Math.max(1, Math.ceil(series.length / 7))

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between text-xs text-muted tabular">
        <span>max {formatEuros(max)}</span>
        <span>{series.length} jours</span>
      </div>
      <div className="relative border-b border-border">
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-border" aria-hidden="true" />
        <div className="flex h-44 items-end gap-0.5" role="list" aria-label="Chiffre d'affaires par jour">
          {series.map((d) => {
            const pct = max > 0 ? (d.cents / max) * 100 : 0
            const label = `${formatDate(d.date)} : ${formatEuros(d.cents)}`
            return (
              <div
                key={d.date}
                role="listitem"
                tabIndex={0}
                aria-label={label}
                className="group relative flex h-full flex-1 items-end outline-none"
              >
                {d.cents > 0 ? (
                  <div className="w-full rounded-t bg-amount group-hover:opacity-80 group-focus:opacity-80" style={{ height: `${Math.max(pct, 1.5)}%` }} />
                ) : (
                  <div className="h-0.5 w-full bg-border" />
                )}
                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-card border border-border bg-card-hover px-2 py-1 text-xs tabular group-hover:block group-focus:block">
                  {label}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <div className="flex gap-0.5 text-[10px] text-muted tabular" aria-hidden="true">
        {series.map((d, i) => (
          <span key={d.date} className="flex-1 text-center">
            {i % labelEvery === 0 ? shortDate(d.date) : ''}
          </span>
        ))}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted hover:text-text">Voir le tableau</summary>
        <table className="mt-2 w-full tabular">
          <tbody className="divide-y divide-border">
            {series.map((d) => (
              <tr key={d.date}>
                <td className="py-1">{formatDate(d.date)}</td>
                <td className="py-1 text-right">{formatEuros(d.cents)}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td className="py-1">Total</td>
              <td className="py-1 text-right text-amount">{formatEuros(total)}</td>
            </tr>
          </tbody>
        </table>
      </details>
    </div>
  )
}

type BarItem = { label: string; cents: number; detail?: string }

/** Barres horizontales étiquetées (répartitions, classements). */
export function BarList({ items, empty = 'Aucune donnée.' }: { items: BarItem[]; empty?: string }) {
  if (items.length === 0) return <p className="text-sm text-muted">{empty}</p>
  const max = Math.max(...items.map((i) => Math.abs(i.cents)), 1)
  return (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li key={item.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{item.label}</span>
            <span className="shrink-0 tabular">
              {item.detail && <span className="mr-2 text-muted">{item.detail}</span>}
              <span className="font-semibold">{formatEuros(item.cents)}</span>
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-bg" aria-hidden="true">
            <div className="h-2 rounded-full bg-amount" style={{ width: `${Math.max((Math.abs(item.cents) / max) * 100, 1)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export const shareItems = (shares: Share[]): BarItem[] =>
  shares.map((s) => ({ label: s.label, cents: s.cents, detail: `${Math.round(s.share * 100)} %` }))

export const rankedItems = (ranked: Ranked[]): BarItem[] =>
  ranked.map((r) => ({ label: r.label, cents: r.cents, detail: `${r.quantity} vendu${r.quantity > 1 ? 's' : ''}` }))
