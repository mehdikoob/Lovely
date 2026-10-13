import { useId, type SelectHTMLAttributes } from 'react'
import { cn } from './cn'

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string
  error?: string
  options: ReadonlyArray<{ value: string; label: string }>
}

export function SelectField({ label, error, options, className, id, ...props }: Props) {
  const autoId = useId()
  const selectId = id ?? autoId
  return (
    <div className="space-y-1.5">
      <label htmlFor={selectId} className="block text-sm font-medium text-muted">
        {label}
      </label>
      <select
        id={selectId}
        aria-invalid={error ? true : undefined}
        className={cn(
          'block w-full min-h-touch rounded-card border bg-bg px-4 text-lg text-text',
          'focus:outline-none focus:ring-2 focus:ring-primary',
          error ? 'border-primary' : 'border-border',
          className,
        )}
        {...props}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error && <p className="text-sm text-primary">{error}</p>}
    </div>
  )
}
