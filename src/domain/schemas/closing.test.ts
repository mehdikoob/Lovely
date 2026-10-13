import { describe, expect, it } from 'vitest'
import { adjustmentSchema, countsSchema, payoutSchema, percentInput, platformSchema } from './closing'
import { pathErrors } from './common'

describe('percentInput', () => {
  it('convertit un pourcentage en points de base', () => {
    expect(percentInput.parse('30')).toBe(3000)
    expect(percentInput.parse('12,5')).toBe(1250)
    expect(percentInput.parse('0')).toBe(0)
    expect(percentInput.safeParse('101').success).toBe(false)
    expect(percentInput.safeParse('abc').success).toBe(false)
  })
})

describe('countsSchema', () => {
  it('accepte des champs vides (non saisis)', () => {
    const r = countsSchema.parse({
      cash_float_start: '100',
      cash_float_end: '',
      cash_counted: '220,50',
      card_terminal: '',
      meal_voucher: '',
      z_ticket: '',
      comment: '',
    })
    expect(r).toMatchObject({ cash_float_start: 10000, cash_float_end: null, cash_counted: 22050, card_terminal: null })
  })
})

describe('adjustmentSchema', () => {
  it('accepte un montant signé et exige un motif', () => {
    expect(adjustmentSchema.parse({ kind: 'sale', amount: '-2,50', payment_method_id: '', reason: 'Oubli' }).amount).toBe(-250)
    const r = adjustmentSchema.safeParse({ kind: 'sale', amount: '0', payment_method_id: '', reason: 'x' })
    expect(r.success).toBe(false)
    if (!r.success) expect(Object.keys(pathErrors(r.error)).sort()).toEqual(['amount', 'reason'])
  })

  it('exige le moyen de paiement pour un ajustement de paiement', () => {
    const r = adjustmentSchema.safeParse({ kind: 'payment', amount: '5', payment_method_id: '', reason: 'Erreur de moyen' })
    expect(r.success).toBe(false)
    if (!r.success) expect(pathErrors(r.error).payment_method_id).toBe('Choisis le moyen de paiement')
  })
})

describe('platformSchema', () => {
  it('convertit commission et délai', () => {
    expect(platformSchema.parse({ commission: '30', payout_delay_days: '7', active: true })).toEqual({
      commission: 3000,
      payout_delay_days: 7,
      active: true,
    })
  })
})

describe('payoutSchema', () => {
  const base = {
    platform_id: '7b0e4c1e-2f6a-4b8e-9a51-0c7d1f2e3a4b',
    period_start: '2026-10-01',
    period_end: '2026-10-07',
    received: '',
    received_on: '',
    note: '',
  }

  it('accepte un versement en attente', () => {
    expect(payoutSchema.parse(base).received).toBeNull()
  })

  it('exige la date si un montant reçu est saisi, et une période cohérente', () => {
    expect(payoutSchema.safeParse({ ...base, received: '150' }).success).toBe(false)
    expect(payoutSchema.safeParse({ ...base, received: '150', received_on: '2026-10-14' }).success).toBe(true)
    expect(payoutSchema.safeParse({ ...base, period_end: '2026-09-30' }).success).toBe(false)
  })
})
