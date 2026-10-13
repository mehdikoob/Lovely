import { describe, expect, it } from 'vitest'
import { authErrorMessage } from './authErrors'

describe('authErrorMessage', () => {
  it('traduit les codes Supabase connus', () => {
    expect(authErrorMessage({ code: 'invalid_credentials', status: 400 })).toBe('E-mail ou mot de passe incorrect.')
    expect(authErrorMessage({ code: 'over_request_rate_limit', status: 429 })).toMatch(/Trop de tentatives/)
  })

  it('détecte une erreur réseau', () => {
    expect(authErrorMessage({ message: 'Failed to fetch', status: 0 })).toMatch(/Connexion impossible/)
    expect(authErrorMessage(new TypeError('NetworkError when attempting to fetch resource.'))).toMatch(
      /Connexion impossible/,
    )
  })

  it('renvoie un message générique sinon', () => {
    expect(authErrorMessage({ code: 'inconnu', status: 500 })).toBe('Une erreur est survenue. Réessaie.')
    expect(authErrorMessage(null)).toBe('Une erreur est survenue. Réessaie.')
    expect(authErrorMessage('texte')).toBe('Une erreur est survenue. Réessaie.')
  })
})
