import { z } from 'zod'
import { parseEuros } from '../money'
import { purchaseTotal } from '../purchases'
import { isoDate, requiredText } from './common'

/** Formulaire d'achat : prix TTC unitaire × quantité ; le total est calculé (`total`), jamais saisi. */
export const purchaseSchema = z.object({
  purchase_date: isoDate,
  product_name: requiredText('Produit', 120),
  supplier: z.string().trim().max(80, { error: '80 caractères maximum' }),
  unit_price: z.string().transform((value, ctx) => {
    const cents = parseEuros(value)
    if (cents === null || cents <= 0) {
      ctx.addIssue({ code: 'custom', message: 'Prix unitaire invalide (ex. 1,79)' })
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
}).transform((v) => ({ ...v, total: purchaseTotal(v.unit_price, v.quantity) }))

export type PurchaseForm = z.input<typeof purchaseSchema>

/** Produit habituel (« Mes produits ») : nom, prix TTC unitaire, stock et fournisseur facultatifs. */
export const purchaseProductSchema = z.object({
  name: requiredText('Nom du produit', 120),
  unit_price: z.string().transform((value, ctx) => {
    const cents = parseEuros(value)
    if (cents === null || cents <= 0) {
      ctx.addIssue({ code: 'custom', message: 'Prix invalide (ex. 1,79)' })
      return z.NEVER
    }
    return cents
  }),
  stock_item_id: z.string(),
  supplier: z.string().trim().max(80, { error: '80 caractères maximum' }),
})

export type PurchaseProductForm = z.input<typeof purchaseProductSchema>
