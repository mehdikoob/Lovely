import { z } from 'zod'
import { isoDate, moneyInput, optionalMoneyInput, requiredText } from './common'

export const PRODUCT_KINDS = ['item', 'formula', 'supplement'] as const
export const FORMULA_ITEM_TYPES = ['bouchee', 'frites', 'boisson', 'sauce', 'autre'] as const
export const PLATFORM_CHANNELS = ['uber_eats', 'deliveroo'] as const

export type ProductKind = (typeof PRODUCT_KINDS)[number]
export type FormulaItemType = (typeof FORMULA_ITEM_TYPES)[number]
export type PlatformChannel = (typeof PLATFORM_CHANNELS)[number]

export const PRODUCT_KIND_LABELS: Record<ProductKind, string> = {
  item: 'Produit',
  formula: 'Formule',
  supplement: 'Supplément',
}

export const FORMULA_ITEM_TYPE_LABELS: Record<FormulaItemType, string> = {
  bouchee: 'Bouchées',
  frites: 'Frites',
  boisson: 'Boisson',
  sauce: 'Sauces',
  autre: 'Autre',
}

export const CHANNEL_LABELS: Record<PlatformChannel, string> = {
  uber_eats: 'Uber Eats',
  deliveroo: 'Deliveroo',
}

// Catégorie ---------------------------------------------------------------------------

export const categorySchema = z.object({
  name: requiredText('Nom', 60),
  active: z.boolean(),
  supplementIds: z.array(z.uuid()),
})

export type CategoryForm = z.input<typeof categorySchema>
export type CategoryValues = z.output<typeof categorySchema>

// Produit -------------------------------------------------------------------------------

const variantSchema = z.object({
  id: z.uuid(),
  name: requiredText('Nom de la variante', 60),
  active: z.boolean(),
  isNew: z.boolean(),
})

const formulaItemSchema = z.object({
  id: z.uuid(),
  label: requiredText('Élément', 60),
  quantity: z
    .string()
    .trim()
    .regex(/^\d{1,3}$/, { error: 'Quantité invalide' })
    .transform(Number)
    .refine((n) => n > 0, { error: 'Quantité invalide' }),
  item_type: z.enum(FORMULA_ITEM_TYPES),
})

const channelPriceSchema = z
  .object({
    enabled: z.boolean(),
    price: z.string(),
    menu_supplement: z.string(),
  })
  .transform((v, ctx) => {
    if (!v.enabled) return null
    const price = moneyInput.safeParse(v.price)
    if (!price.success) {
      ctx.addIssue({ code: 'custom', path: ['price'], message: 'Montant invalide (ex. 6,50)' })
      return z.NEVER
    }
    const menu = optionalMoneyInput.safeParse(v.menu_supplement)
    if (!menu.success) {
      ctx.addIssue({ code: 'custom', path: ['menu_supplement'], message: 'Montant invalide (ex. 3,00)' })
      return z.NEVER
    }
    return { price_cents: price.data, menu_supplement_cents: menu.data }
  })

export const productSchema = z
  .object({
    name: requiredText('Nom'),
    category_id: z.uuid({ error: 'Catégorie requise' }),
    kind: z.enum(PRODUCT_KINDS),
    price: moneyInput,
    active: z.boolean(),
    has_menu: z.boolean(),
    menu_supplement: z.string(),
    menu_label: z.string().trim().max(40, { error: '40 caractères maximum' }),
    variants: z.array(variantSchema),
    formula_description: z.string().trim().max(300, { error: '300 caractères maximum' }),
    formula_items: z.array(formulaItemSchema),
    channel_prices: z.object({ uber_eats: channelPriceSchema, deliveroo: channelPriceSchema }),
  })
  .superRefine((v, ctx) => {
    // Option menu : supplément obligatoire si activée.
    if (v.has_menu && optionalMoneyInput.safeParse(v.menu_supplement).data == null) {
      ctx.addIssue({ code: 'custom', path: ['menu_supplement'], message: 'Supplément menu requis (ex. 3,00)' })
    }
    // Variantes : noms uniques.
    const seen = new Map<string, number>()
    v.variants.forEach((variant, i) => {
      const key = variant.name.trim().toLocaleLowerCase('fr')
      if (seen.has(key)) {
        ctx.addIssue({ code: 'custom', path: ['variants', i, 'name'], message: 'Variante en double' })
      }
      seen.set(key, i)
    })
    // Formule : au moins un élément de composition.
    if (v.kind === 'formula' && v.formula_items.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['formula_items'], message: 'Ajoute au moins un élément' })
    }
  })
  .transform((v) => ({
    ...v,
    menu_supplement_cents: v.has_menu ? optionalMoneyInput.parse(v.menu_supplement) : null,
    menu_label: v.has_menu ? v.menu_label || null : null,
  }))

export type ProductForm = z.input<typeof productSchema>
export type ProductValues = z.output<typeof productSchema>

// Offre ----------------------------------------------------------------------------------

export const offerSchema = z
  .object({
    name: requiredText('Nom'),
    description: z.string().trim().max(300, { error: '300 caractères maximum' }),
    condition: z.string().trim().max(200, { error: '200 caractères maximum' }),
    price: moneyInput,
    starts_on: isoDate,
    ends_on: isoDate,
    active: z.boolean(),
  })
  .refine((v) => v.ends_on >= v.starts_on, {
    path: ['ends_on'],
    error: 'La date de fin doit suivre la date de début',
  })

export type OfferForm = z.input<typeof offerSchema>
export type OfferValues = z.output<typeof offerSchema>
