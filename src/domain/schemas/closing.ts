import { z } from 'zod'
import { parseEuros } from '../money'
import { moneyInput, optionalMoneyInput, requiredText } from './common'

/** Montant signé (ajustement : « -2,50 » ou « 3 »), non nul. */
const signedMoneyInput = z.string().transform((value, ctx) => {
  const cents = parseEuros(value)
  if (cents === null || cents === 0) {
    ctx.addIssue({ code: 'custom', message: 'Montant invalide (ex. -2,50 ou 3,00)' })
    return z.NEVER
  }
  return cents
})

// Comptages de clôture ----------------------------------------------------------------------

export const countsSchema = z.object({
  cash_float_start: optionalMoneyInput,
  cash_float_end: optionalMoneyInput,
  cash_counted: optionalMoneyInput,
  card_terminal: optionalMoneyInput,
  meal_voucher: optionalMoneyInput,
  z_ticket: optionalMoneyInput,
  comment: z.string().trim().max(500, { error: '500 caractères maximum' }),
})

export type CountsForm = z.input<typeof countsSchema>
export type CountsValues = z.output<typeof countsSchema>

// Répartition des paiements de la journée (lots) -----------------------------------------------

export const dayPaymentsSchema = z.record(z.string(), optionalMoneyInput)

// Ajustement ----------------------------------------------------------------------------------

export const adjustmentSchema = z
  .object({
    kind: z.enum(['sale', 'payment']),
    amount: signedMoneyInput,
    payment_method_id: z.string(),
    reason: requiredText('Motif', 200).refine((v) => v.length >= 3, { error: 'Motif trop court' }),
  })
  .refine((v) => v.kind === 'sale' || v.payment_method_id !== '', {
    path: ['payment_method_id'],
    error: 'Choisis le moyen de paiement',
  })

export type AdjustmentForm = z.input<typeof adjustmentSchema>

export const reasonSchema = requiredText('Motif', 200).refine((v) => v.length >= 3, { error: 'Motif trop court' })

// Paramètres ----------------------------------------------------------------------------------

export const settingsSchema = z.object({
  discrepancy_threshold: moneyInput,
  default_cash_float: moneyInput,
  cash_count_includes_float: z.boolean(),
})

export type SettingsForm = z.input<typeof settingsSchema>

export const paymentMethodSchema = z.object({
  name: requiredText('Nom', 40),
  kind: z.enum(['cash', 'card', 'meal_voucher', 'other']),
  active: z.boolean(),
})
