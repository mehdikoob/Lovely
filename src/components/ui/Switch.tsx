import { cn } from './cn'

type Props = {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  description?: string
  disabled?: boolean
}

/** Interrupteur tactile (rôle ARIA switch) avec libellé cliquable. */
export function Switch({ checked, onChange, label, description, disabled }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-12 w-full items-center justify-between gap-4 rounded-card text-left disabled:opacity-40"
    >
      <span>
        <span className="block font-medium">{label}</span>
        {description && <span className="block text-sm text-muted">{description}</span>}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          'relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors duration-100',
          checked ? 'border-primary bg-primary' : 'border-border bg-border',
        )}
      >
        <span
          className={cn(
            'inline-block size-6 rounded-full bg-card shadow-card transition-transform duration-100',
            checked ? 'translate-x-7' : 'translate-x-1',
          )}
        />
      </span>
    </button>
  )
}
