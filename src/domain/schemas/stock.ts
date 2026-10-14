import { z } from 'zod'
import { isoDate } from './common'

const integerInput = (message: string, check: (n: number) => boolean) =>
  z.string().transform((value, ctx) => {
    const trimmed = value.trim().replace(/^\+/, '')
    const n = Number(trimmed)
    if (!/^-?\d+$/.test(trimmed) || !Number.isSafeInteger(n) || !check(n)) {
      ctx.addIssue({ code: 'custom', message })
      return z.NEVER
    }
    return n
  })

/** Inventaire : quantité comptée (entier ≥ 0). */
export const inventorySchema = z.object({
  movement_date: isoDate,
  quantity: integerInput('Quantité comptée invalide (nombre entier, ex. 48)', (n) => n >= 0 && n <= 1_000_000),
})

/** Ajustement : entrée (+) ou sortie (−) avec un motif. */
export const adjustmentSchema = z.object({
  movement_date: isoDate,
  quantity: integerInput('Quantité invalide (ex. -2 pour une casse, 3 pour un retour)', (n) => n !== 0 && Math.abs(n) <= 1_000_000),
  reason: z.string().trim().min(3, { error: 'Motif requis (3 caractères minimum)' }).max(200, { error: '200 caractères maximum' }),
})

/** Règle de sortie : cible « c:<catégorie> » ou « p:<produit> ». */
export const stockRuleSchema = z.object({
  target: z.string().regex(/^[cp]:[0-9a-f-]{36}$/, { error: 'Choisir une catégorie ou un produit' }),
  applies_to: z.enum(['all', 'menu', 'single']),
  units: integerInput('Nombre d\'unités invalide (1 à 100)', (n) => n >= 1 && n <= 100),
})

export type InventoryForm = z.input<typeof inventorySchema>
export type AdjustmentForm = z.input<typeof adjustmentSchema>
export type StockRuleForm = z.input<typeof stockRuleSchema>
