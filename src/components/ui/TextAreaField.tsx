import { useId, type TextareaHTMLAttributes } from 'react'
import { cn } from './cn'

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string }

export function TextAreaField({ label, error, className, id, ...props }: Props) {
  const autoId = useId()
  const areaId = id ?? autoId
  return (
    <div className="space-y-1.5">
      <label htmlFor={areaId} className="block text-sm font-medium text-muted">
        {label}
      </label>
      <textarea
        id={areaId}
        rows={2}
        aria-invalid={error ? true : undefined}
        className={cn(
          'block w-full rounded-card border bg-bg px-4 py-3 text-base text-text',
          'focus:outline-none focus:ring-2 focus:ring-primary',
          error ? 'border-primary' : 'border-border',
          className,
        )}
        {...props}
      />
      {error && <p className="text-sm text-primary">{error}</p>}
    </div>
  )
}
