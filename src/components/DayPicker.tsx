import { useSearchParams } from 'react-router'
import { Badge, Button } from '@/components/ui'
import { addDays, todayIso } from '@/lib/dates'

export const DAY_STATUS: Record<string, { label: string; tone: 'neutral' | 'success' | 'accent' }> = {
  draft: { label: 'Brouillon', tone: 'accent' },
  validated: { label: 'Validée', tone: 'success' },
  locked: { label: 'Verrouillée', tone: 'neutral' },
}

/** Journée de service lue dans l'URL (?date=AAAA-MM-JJ), aujourd'hui par défaut. */
export function useServiceDate(): [string, (date: string) => void] {
  const [params, setParams] = useSearchParams()
  const today = todayIso()
  const raw = params.get('date') ?? ''
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw <= today ? raw : today
  const setDate = (d: string) => setParams(d === today ? {} : { date: d }, { replace: true })
  return [date, setDate]
}

type Props = {
  date: string
  onChange: (date: string) => void
  status: string | null
}

/** Choix de la journée : précédente / suivante / calendrier / aujourd'hui, et statut. */
export function DayPicker({ date, onChange, status }: Props) {
  const today = todayIso()
  const s = DAY_STATUS[status ?? 'draft']!
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="secondary" size="md" aria-label="Jour précédent" onClick={() => onChange(addDays(date, -1))}>
        ‹
      </Button>
      <input
        type="date"
        aria-label="Journée de service"
        value={date}
        max={today}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="tabular min-h-12 rounded-card border border-border bg-bg px-3 text-lg focus:outline-none focus:ring-2 focus:ring-primary"
      />
      <Button variant="secondary" size="md" aria-label="Jour suivant" disabled={date >= today} onClick={() => onChange(addDays(date, 1))}>
        ›
      </Button>
      {date !== today && (
        <Button variant="ghost" size="md" onClick={() => onChange(today)}>
          Aujourd'hui
        </Button>
      )}
      <span className="ml-auto">
        <Badge tone={s.tone}>{status ? s.label : 'Non saisie'}</Badge>
      </span>
    </div>
  )
}
