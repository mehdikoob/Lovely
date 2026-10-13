import { useId, type InputHTMLAttributes } from 'react'
import { cn } from './cn'

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string
  error?: string
}

/** Champ de formulaire tactile : libellé, saisie large, message d'erreur accessible. */
export function Field({ label, error, className, id, ...props }: Props) {
  const autoId = useId()
  const inputId = id ?? autoId
  const errorId = `${inputId}-error`

  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-sm font-medium text-muted">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={cn(
          'block w-full min-h-touch rounded-card border bg-bg px-4 text-lg text-text placeholder:text-muted/60',
          'focus:outline-none focus:ring-2 focus:ring-primary',
          error ? 'border-primary' : 'border-border',
          className,
        )}
        {...props}
      />
      {error && (
        <p id={errorId} className="text-sm text-primary">
          {error}
        </p>
      )}
    </div>
  )
}
