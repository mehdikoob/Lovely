import type { ReactNode } from 'react'
import { cn } from './cn'

type Tone = 'neutral' | 'success' | 'danger' | 'accent'

const tones: Record<Tone, string> = {
  neutral: 'border-border text-muted',
  success: 'border-success/40 text-success',
  danger: 'border-primary/50 text-primary',
  accent: 'border-transparent bg-primary-soft text-on-primary-soft',
}

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium', tones[tone])}>
      {children}
    </span>
  )
}
