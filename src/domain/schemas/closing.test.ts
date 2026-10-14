import { describe, expect, it } from 'vitest'
import { adjustmentSchema, countsSchema } from './closing'
import { pathErrors } from './common'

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
