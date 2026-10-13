import { describe, expect, it } from 'vitest'
import { canUseApp } from './access'

describe('canUseApp', () => {
  it('autorise un gérant actif', () => {
    expect(canUseApp({ role: 'admin', active: true })).toBe(true)
  })

  it('refuse un gérant désactivé', () => {
    expect(canUseApp({ role: 'admin', active: false })).toBe(false)
  })

  it('refuse un employé (aucun accès en V1)', () => {
    expect(canUseApp({ role: 'employee', active: true })).toBe(false)
  })

  it('refuse en l\'absence de profil', () => {
    expect(canUseApp(null)).toBe(false)
    expect(canUseApp(undefined)).toBe(false)
  })
})
