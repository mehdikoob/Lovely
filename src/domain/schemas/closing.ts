import { z } from 'zod'
import { parseEuros } from '../money'
import { isoDate, moneyInput, optionalMoneyInput, requiredText } from './common'

/** Pourcentage saisi (« 30 », « 12,5 ») → points de base (30 % = 3000), entre 0 et 100 %. */
export const percentInput = z.string().transform((value, ctx) => {
  const bp = parseEuros(value)
  if (bp === null || bp < 0 || bp > 10000) {
    ctx.addIssue({ code: 'custom', message: 'Pourcentage invalide (0 à 100)' })
    return z.NEVER
  }
  return bp
})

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
  kind: z.enum(['cash', 'card', 'meal_voucher', 'platform', 'other']),
  active: z.boolean(),
})

export const platformSchema = z.object({
  commission: percentInput,
  payout_delay_days: z
    .string()
    .trim()
    .regex(/^\d{1,3}$/, { error: 'Nombre de jours invalide' })
    .transform(Number),
  active: z.boolean(),
})

// Versement plateforme ---------------------------------------------------------------------------

export const payoutSchema = z
  .object({
    platform_id: z.uuid({ error: 'Plateforme requise' }),
    period_start: isoDate,
    period_end: isoDate,
    received: optionalMoneyInput,
    received_on: z.union([isoDate, z.literal('')]),
    note: z.string().trim().max(300, { error: '300 caractères maximum' }),
  })
  .refine((v) => v.period_end >= v.period_start, { path: ['period_end'], error: 'La fin doit suivre le début' })
  .refine((v) => v.received === null || v.received_on !== '', {
    path: ['received_on'],
    error: 'Date de réception requise',
  })

export type PayoutForm = z.input<typeof payoutSchema>
