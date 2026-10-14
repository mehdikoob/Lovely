import { z } from 'zod'
import { parseEuros } from '../money'
import { isoDate, requiredText } from './common'

/** Formulaire d'achat : le prix unitaire n'en fait pas partie (toujours calculé). */
export const purchaseSchema = z.object({
  purchase_date: isoDate,
  product_name: requiredText('Produit', 120),
  supplier: z.string().trim().max(80, { error: '80 caractères maximum' }),
  total: z.string().transform((value, ctx) => {
    const cents = parseEuros(value)
    if (cents === null || cents <= 0) {
      ctx.addIssue({ code: 'custom', message: 'Prix TTC invalide (ex. 15,60)' })
      return z.NEVER
    }
    return cents
  }),
  quantity: z.string().transform((value, ctx) => {
    const trimmed = value.trim()
    const n = Number(trimmed)
    if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(n) || n <= 0 || n > 100_000) {
      ctx.addIssue({ code: 'custom', message: 'Quantité invalide (nombre entier, ex. 24)' })
      return z.NEVER
    }
    return n
  }),
  note: z.string().trim().max(300, { error: '300 caractères maximum' }),
})

export type PurchaseForm = z.input<typeof purchaseSchema>
