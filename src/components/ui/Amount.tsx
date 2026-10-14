import { formatEuros, type Cents } from '@/domain/money'
import { cn } from './cn'

type Props = { cents: Cents; className?: string; muted?: boolean }

/** Affiche un montant en or, chiffres tabulaires (spec §13). */
export function Amount({ cents, className, muted }: Props) {
  return (
    <span className={cn('tabular font-semibold whitespace-nowrap', muted ? 'text-muted' : 'text-amount', className)}>
      {formatEuros(cents)}
    </span>
  )
}
