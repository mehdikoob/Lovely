import { cn } from './cn'

type Props = {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  label: string
  disabled?: boolean
  size?: 'md' | 'lg'
}

/** Compteur tactile − / quantité / + (boutons larges, utilisables à une main). */
export function Stepper({ value, onChange, min = 0, max = 999, label, disabled, size = 'md' }: Props) {
  const btn = cn(
    'flex shrink-0 items-center justify-center rounded-card border border-border bg-bg text-2xl font-semibold',
    'hover:bg-card-hover active:scale-95 disabled:opacity-30',
    size === 'lg' ? 'size-14' : 'size-12',
  )
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <button
        type="button"
        className={btn}
        aria-label={`Diminuer ${label}`}
        disabled={disabled || value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        −
      </button>
      <span className={cn('tabular min-w-10 text-center font-semibold', size === 'lg' ? 'text-2xl' : 'text-xl')} aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        className={btn}
        aria-label={`Augmenter ${label}`}
        disabled={disabled || value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        +
      </button>
    </div>
  )
}
