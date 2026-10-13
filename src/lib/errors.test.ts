import { describe, expect, it } from 'vitest'
import { errorMessage, isNetworkError } from './errors'

describe('isNetworkError', () => {
  it('distingue une coupure réseau d\'un refus du serveur', () => {
    expect(isNetworkError(new TypeError('Failed to fetch'))).toBe(true)
    expect(isNetworkError({ code: '', message: 'TypeError: Failed to fetch' })).toBe(true)
    expect(isNetworkError({ message: 'Load failed' })).toBe(true)
    expect(isNetworkError({ code: 'P0001', message: 'Journée validée' })).toBe(false)
    expect(isNetworkError({ code: '42501', message: 'permission denied' })).toBe(false)
    expect(isNetworkError(null)).toBe(false)
  })
})

describe('errorMessage', () => {
  it('traduit les codes Postgres courants', () => {
    expect(errorMessage({ code: '23505', message: 'duplicate key' })).toBe('Ce nom existe déjà.')
    expect(errorMessage({ code: '23503' })).toMatch(/désactive-le/)
    expect(errorMessage({ code: '42501' })).toMatch(/non autorisée/)
  })

  it('affiche tels quels les messages métier des triggers', () => {
    expect(errorMessage({ code: 'P0001', message: 'Journée du 2026-10-12 (validated) : saisie non modifiable' })).toBe(
      'Journée du 2026-10-12 (validated) : saisie non modifiable',
    )
  })

  it('détecte les erreurs réseau et retombe sur un message générique', () => {
    expect(errorMessage(new TypeError('Failed to fetch'))).toMatch(/Connexion impossible/)
    expect(errorMessage({ code: 'XX000', message: 'boom' })).toBe('Une erreur est survenue. Réessaie.')
    expect(errorMessage(undefined)).toBe('Une erreur est survenue. Réessaie.')
  })
})
