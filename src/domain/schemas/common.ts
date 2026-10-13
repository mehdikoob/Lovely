import { z } from 'zod'
import { parseEuros } from '../money'

/** Montant saisi (« 6,50 ») → centimes, positif ou nul. */
export const moneyInput = z.string().transform((value, ctx) => {
  const cents = parseEuros(value)
  if (cents === null || cents < 0) {
    ctx.addIssue({ code: 'custom', message: 'Montant invalide (ex. 6,50)' })
    return z.NEVER
  }
  return cents
})

/** Montant facultatif : vide → null. */
export const optionalMoneyInput = z.string().transform((value, ctx) => {
  if (value.trim() === '') return null
  const cents = parseEuros(value)
  if (cents === null || cents < 0) {
    ctx.addIssue({ code: 'custom', message: 'Montant invalide (ex. 6,50)' })
    return z.NEVER
  }
  return cents
})

export const requiredText = (label: string, max = 80) =>
  z
    .string()
    .trim()
    .min(1, { error: `${label} requis` })
    .max(max, { error: `${label} : ${max} caractères maximum` })

export const isoDate = z.iso.date({ error: 'Date invalide' })

/** Erreurs de validation indexées par chemin complet (« variants.2.name »). */
export function pathErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = issue.path.join('.')
    if (!(key in out)) out[key] = issue.message
  }
  return out
}
