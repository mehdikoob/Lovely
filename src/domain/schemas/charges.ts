import { z } from 'zod'
import { parseEuros } from '../money'
import { isoDate, requiredText } from './common'

/** Montant d'une charge : « 1 500 » ou « 45,90 » ; vide autorisé pour une ligne à renseigner. */
const chargeAmount = (required: boolean) =>
  z.string().transform((value, ctx) => {
    if (!required && value.trim() === '') return null
    const cents = parseEuros(value.replace(/\s/g, ''))
    if (cents === null || cents <= 0) {
      ctx.addIssue({ code: 'custom', message: 'Montant invalide (ex. 1500 ou 45,90)' })
      return z.NEVER
    }
    return cents
  })

const base = {
  label: requiredText('Nom de la charge', 80),
  category: requiredText('Catégorie', 40),
  periodicity: z.enum(['once', 'monthly', 'yearly']),
  start_date: isoDate,
  end_date: z.union([isoDate, z.literal('')]),
  note: z.string().trim().max(300, { error: '300 caractères maximum' }),
}

const endAfterStart = (v: { periodicity: string; start_date: string; end_date: string }) =>
  v.periodicity === 'once' || v.end_date === '' || v.end_date >= v.start_date

/** Formulaire « + Ajouter une charge » : montant obligatoire. */
export const chargeSchema = z
  .object({ ...base, amount: chargeAmount(true) })
  .refine(endAfterStart, { path: ['end_date'], error: 'La fin doit suivre la date de départ' })

/** Ligne récurrente modifiée sur place : montant facultatif (ligne à renseigner). */
export const chargeLineSchema = z
  .object({ ...base, amount: chargeAmount(false) })
  .refine(endAfterStart, { path: ['end_date'], error: 'La fin doit suivre la date de départ' })

export type ChargeForm = z.input<typeof chargeSchema>
