import { describe, expect, it } from 'vitest'
import { isStaleBundleError, shouldReload } from './staleBundle'

describe('ancienne version du site', () => {
  it('reconnaît un fichier de page introuvable après une mise en production', () => {
    expect(
      isStaleBundleError(new TypeError('Failed to fetch dynamically imported module: https://o81.vercel.app/assets/DashboardPage-B-a7BjUu.js')),
    ).toBe(true)
    expect(isStaleBundleError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isStaleBundleError(new Error('error loading dynamically imported module'))).toBe(true)
    expect(isStaleBundleError(new Error('Unable to preload CSS for /assets/x.css'))).toBe(true)
    expect(isStaleBundleError(new Error('Cannot read properties of undefined'))).toBe(false)
    expect(isStaleBundleError(null)).toBe(false)
  })

  it('ne recharge pas en boucle', () => {
    expect(shouldReload(null, 100_000)).toBe(true)
    expect(shouldReload(90_000, 100_000)).toBe(false)
    expect(shouldReload(60_000, 100_000)).toBe(true)
  })
})
