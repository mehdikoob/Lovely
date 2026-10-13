import { describe, expect, it } from 'vitest'
import { fieldErrors, loginSchema, newPasswordSchema } from './auth'

describe('loginSchema', () => {
  it('accepte un e-mail et un mot de passe, et nettoie les espaces', () => {
    const r = loginSchema.safeParse({ email: '  gerant@lovelyfood81.fr ', password: 'x' })
    expect(r.success).toBe(true)
    expect(r.data?.email).toBe('gerant@lovelyfood81.fr')
  })

  it('signale un e-mail invalide et un mot de passe vide', () => {
    const r = loginSchema.safeParse({ email: 'pas-un-email', password: '' })
    expect(r.success).toBe(false)
    if (r.success) return
    expect(fieldErrors(r.error)).toEqual({
      email: 'Adresse e-mail invalide',
      password: 'Mot de passe requis',
    })
  })

  it('signale un e-mail manquant', () => {
    const r = loginSchema.safeParse({ email: '', password: 'x' })
    expect(r.success).toBe(false)
    if (r.success) return
    expect(fieldErrors(r.error).email).toBe('Adresse e-mail requise')
  })
})

describe('newPasswordSchema', () => {
  it('exige 8 caractères minimum', () => {
    const r = newPasswordSchema.safeParse({ password: 'court', confirm: 'court' })
    expect(r.success).toBe(false)
    if (r.success) return
    expect(fieldErrors(r.error).password).toBe('Au moins 8 caractères')
  })

  it('exige une confirmation identique', () => {
    const r = newPasswordSchema.safeParse({ password: 'motdepasse1', confirm: 'motdepasse2' })
    expect(r.success).toBe(false)
    if (r.success) return
    expect(fieldErrors(r.error).confirm).toBe('Les mots de passe ne correspondent pas')
  })

  it('accepte un mot de passe valide confirmé', () => {
    expect(newPasswordSchema.safeParse({ password: 'motdepasse1', confirm: 'motdepasse1' }).success).toBe(true)
  })
})
