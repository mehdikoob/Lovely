import { describe, expect, it } from 'vitest'
import { displayNameSchema, inviteUserSchema } from './users'

describe('invitation utilisateur', () => {
  it('normalise l’e-mail et accepte un nom vide', () => {
    expect(inviteUserSchema.parse({ email: '  Sami@Exemple.FR ', display_name: '' })).toEqual({ email: 'sami@exemple.fr', display_name: '' })
  })

  it('refuse un e-mail invalide ou un nom trop long', () => {
    expect(inviteUserSchema.safeParse({ email: 'sami', display_name: '' }).success).toBe(false)
    expect(inviteUserSchema.safeParse({ email: 'a@b.fr', display_name: 'x'.repeat(61) }).success).toBe(false)
    expect(displayNameSchema.safeParse('   ').success).toBe(false)
  })
})
