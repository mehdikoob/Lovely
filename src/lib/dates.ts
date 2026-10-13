/** Dates affichées en heure de Paris (spec §5). */
const TIMEZONE = 'Europe/Paris'

const dateTimeFormatter = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: TIMEZONE,
})

const isoDayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE })

/** Horodatage ISO → « 13/10/2026 19:05 ». */
export function formatDateTime(iso: string): string {
  return dateTimeFormatter.format(new Date(iso))
}

/** Date ISO « 2026-10-13 » → « 13/10/2026 » (sans conversion de fuseau). */
export function formatDate(isoDay: string): string {
  const [y, m, d] = isoDay.split('-')
  return `${d}/${m}/${y}`
}

const timeFormatter = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TIMEZONE })
const longDayFormatter = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

/** Horodatage ISO → « 19:05 » (heure de Paris). */
export function formatTime(iso: string): string {
  return timeFormatter.format(new Date(iso))
}

/** « 2026-10-13 » → « mardi 13 octobre ». */
export function formatLongDay(isoDay: string): string {
  return longDayFormatter.format(new Date(`${isoDay}T12:00:00Z`))
}

/** Ajoute n jours à une date ISO (calendrier, sans effet de fuseau ni d'heure d'été). */
export function addDays(isoDay: string, n: number): string {
  const d = new Date(`${isoDay}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const monthFormatter = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** Premier et dernier jour d'un mois « AAAA-MM ». */
export function monthBounds(month: string): { first: string; last: string } {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { first: `${month}-01`, last: `${month}-${String(last).padStart(2, '0')}` }
}

/** Ajoute n mois à « AAAA-MM ». */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}

/** « 2026-10 » → « octobre 2026 ». */
export function formatMonth(month: string): string {
  return monthFormatter.format(new Date(`${month}-15T12:00:00Z`))
}

/** Date du jour à Paris au format ISO « AAAA-MM-JJ ». */
export function todayIso(now: Date = new Date()): string {
  return isoDayFormatter.format(now)
}
