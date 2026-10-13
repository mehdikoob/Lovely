import type { ReactNode } from 'react'
import { cn } from './cn'

type Tone = 'danger' | 'success' | 'info'

const tones: Record<Tone, string> = {
  danger: 'border-primary/50 bg-primary/10 text-text',
  success: 'border-success/40 bg-success/10 text-text',
  info: 'border-border bg-card text-muted',
}

export function Alert({ tone = 'info', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('rounded-card border px-4 py-3 text-sm', tones[tone])}>
      {children}
    </div>
  )
}
