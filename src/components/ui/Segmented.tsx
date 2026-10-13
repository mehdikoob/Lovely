import { cn } from './cn'

type Props<T extends string> = {
  label: string
  value: T
  options: ReadonlyArray<{ value: T; label: string }>
  onChange: (value: T) => void
  disabled?: boolean
  size?: 'sm' | 'md'
}

/** Choix exclusif sous forme de gros boutons (radio accessible). */
export function Segmented<T extends string>({ label, value, options, onChange, disabled, size = 'md' }: Props<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const selected = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              'rounded-card border font-medium transition-colors duration-100 disabled:opacity-40',
              size === 'sm' ? 'min-h-10 px-3 text-sm' : 'min-h-12 px-4',
              selected ? 'border-primary bg-primary text-on-primary' : 'border-border bg-bg text-muted hover:text-text',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
