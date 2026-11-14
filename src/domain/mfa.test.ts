import { describe, expect, it } from 'vitest'
import { deviceLabel, isCompleteTotpCode, jwtSessionInfo, normalizeTotpCode } from './mfa'

describe('code de double authentification', () => {
  it('garde les chiffres, 6 au plus', () => {
    expect(normalizeTotpCode('123 456')).toBe('123456')
    expect(normalizeTotpCode('12-34-56-78')).toBe('123456')
    expect(normalizeTotpCode('abc')).toBe('')
  })
  it('reconnaît un code complet', () => {
    expect(isCompleteTotpCode('123456')).toBe(true)
    expect(isCompleteTotpCode('12345')).toBe(false)
    expect(isCompleteTotpCode('12345a')).toBe(false)
  })
})

describe("nom de l'appareil", () => {
  it('iPhone Safari', () => {
    expect(
      deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'),
    ).toBe('iPhone · Safari')
  })
  it('tablette Android Chrome', () => {
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36')).toBe(
      'Tablette Android · Chrome',
    )
  })
  it('PC Windows Edge', () => {
    expect(
      deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0'),
    ).toBe('PC Windows · Edge')
  })
  it('inconnu', () => {
    expect(deviceLabel('')).toBe('Appareil')
  })
})

describe("jeton d'accès", () => {
  const encode = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  it('lit la session et le niveau', () => {
    expect(jwtSessionInfo(`x.${encode({ session_id: 'abc', aal: 'aal2' })}.y`)).toEqual({ sessionId: 'abc', aal: 'aal2' })
  })
  it('jeton illisible', () => {
    expect(jwtSessionInfo('nimporte quoi')).toEqual({ sessionId: null, aal: null })
  })
})
