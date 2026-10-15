import { useEffect, useId, useRef } from 'react'
import { cn } from './cn'

type Props = {
  label: string
  value: string
  onChange: (value: string) => void
  id?: string
  error?: string
  min?: number
  max?: number
  placeholder?: string
}

/**
 * Quantité saisissable au clavier, avec deux flèches empilées ▲ / ▼ à droite.
 * Un appui maintenu sur une flèche fait défiler la valeur (après un court délai).
 */
export function QuantitySpinner({ label, value, onChange, id, error, min = 1, max = 100_000, placeholder }: Props) {
  const autoId = useId()
  const inputId = id ?? autoId
  const errorId = `${inputId}-error`
  const current = useRef(value)
  current.current = value
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const step = (delta: number) => {
    const n = /^\d+$/.test(current.current.trim()) ? Number(current.current.trim()) : delta > 0 ? min - 1 : min
    const next = Math.min(max, Math.max(min, n + delta))
    current.current = String(next)
    onChange(String(next))
  }

  const stop = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }

  const start = (delta: number) => {
    step(delta)
    stop()
    const repeat = (wait: number) => {
      timer.current = setTimeout(() => {
        step(delta)
        repeat(70)
      }, wait)
    }
    repeat(400)
  }

  useEffect(() => stop, [])

  const arrow =
    'flex flex-1 items-center justify-center bg-card text-lg leading-none text-text hover:bg-card-hover active:bg-primary-soft active:text-on-primary-soft select-none touch-none'

  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-sm font-medium text-muted">
        {label}
      </label>
      <div
        className={cn(
          'flex min-h-touch overflow-hidden rounded-card border bg-bg focus-within:ring-2 focus-within:ring-primary',
          error ? 'border-primary' : 'border-border',
        )}
      >
        <input
          id={inputId}
          inputMode="numeric"
          value={value}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') {
              e.preventDefault()
              step(1)
            } else if (e.key === 'ArrowDown') {
              e.preventDefault()
              step(-1)
            }
          }}
          className="min-w-0 flex-1 bg-transparent px-4 text-lg tabular focus:outline-none"
        />
        <div className="flex w-14 flex-col divide-y divide-border border-l border-border">
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Augmenter ${label}`}
            className={arrow}
            onPointerDown={(e) => {
              e.preventDefault()
              start(1)
            }}
            onPointerUp={stop}
            onPointerLeave={stop}
            onPointerCancel={stop}
          >
            ▲
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Diminuer ${label}`}
            className={arrow}
            onPointerDown={(e) => {
              e.preventDefault()
              start(-1)
            }}
            onPointerUp={stop}
            onPointerLeave={stop}
            onPointerCancel={stop}
          >
            ▼
          </button>
        </div>
      </div>
      {error && (
        <p id={errorId} className="text-sm text-primary">
          {error}
        </p>
      )}
    </div>
  )
}
