import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  formatDate,
  formatDateTime,
  formatLongDay,
  formatMonth,
  formatTime,
  monthBounds,
  todayIso,
} from './dates'

describe('dates (Europe/Paris)', () => {
  it('donne la date du jour à Paris, même proche de minuit UTC', () => {
    // 23:30 UTC le 13/10 = 01:30 le 14/10 à Paris (heure d'été)
    expect(todayIso(new Date('2026-10-13T23:30:00Z'))).toBe('2026-10-14')
    expect(todayIso(new Date('2026-10-13T10:00:00Z'))).toBe('2026-10-13')
  })

  it('ajoute des jours, y compris au passage à l\'heure d\'hiver et en fin de mois', () => {
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26')
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('formate heure et jour long', () => {
    expect(formatTime('2026-10-13T17:05:00Z')).toBe('19:05')
    expect(formatLongDay('2026-10-13')).toBe('mardi 13 octobre')
  })

  it('gère les mois (bornes, navigation, libellé)', () => {
    expect(monthBounds('2026-02')).toEqual({ first: '2026-02-01', last: '2026-02-28' })
    expect(monthBounds('2028-02').last).toBe('2028-02-29')
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(formatMonth('2026-10')).toBe('octobre 2026')
  })

  it('formate les dates à la française', () => {
    expect(formatDate('2026-10-13')).toBe('13/10/2026')
    expect(formatDateTime('2026-10-13T17:05:00Z')).toBe('13/10/2026 19:05')
  })
})
