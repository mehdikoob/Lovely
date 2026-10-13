import { describe, expect, it } from 'vitest'
import { commissionCents, expectedPayoutCents, payoutDueDate, payoutStatus } from './platforms'

describe('plateformes', () => {
  it('calcule commission et versement attendu', () => {
    expect(commissionCents(10000, 3000)).toBe(3000) // 30 %
    expect(expectedPayoutCents(10000, 3000)).toBe(7000)
    expect(commissionCents(999, 3000)).toBe(300) // 299,7 → 300
    expect(expectedPayoutCents(999, 0)).toBe(999)
  })

  it('calcule la date prévue du versement', () => {
    expect(payoutDueDate('2026-10-31', 7)).toBe('2026-11-07')
    expect(payoutDueDate('2026-10-13', 0)).toBe('2026-10-13')
  })

  it('détermine le statut du versement', () => {
    expect(payoutStatus(7000, null)).toBe('pending')
    expect(payoutStatus(7000, 7000)).toBe('received')
    expect(payoutStatus(7000, 6950)).toBe('discrepancy')
  })
})
