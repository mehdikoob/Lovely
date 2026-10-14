/**
 * Achats de marchandises : suivis en TTC, saisis à la main.
 * Le prix unitaire n'est jamais saisi ni stocké : il se déduit toujours du lot
 * (prix TTC du lot ÷ quantité), avec une précision au dix-millième d'euro.
 */
import { normalizeText } from '@/lib/text'
import { assertCents, sumCents, type Cents } from './money'

export type Purchase = {
  id: string
  purchase_date: string
  product_name: string
  supplier: string | null
  total_ttc_cents: Cents
  quantity: number
  note: string | null
  cancelled_at: string | null
  created_at: string
  /** Article de stock alimenté par cet achat (quantité du lot = unités entrées). */
  stock_item_id: string | null
}

/** Coût unitaire en dix-millièmes d'euro (1 € = 10 000) : 199 c / 6 → 3 317. */
export function unitCostTenThousandths(totalCents: Cents, quantity: number): number {
  assertCents(totalCents)
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error(`Quantité invalide : ${quantity}`)
  return Math.round((totalCents * 100) / quantity)
}

const unitFormatter = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })

/** 3 317 → « 0,3317 € » ; 6 500 → « 0,65 € » (2 à 4 décimales). */
export function formatUnitCost(tenThousandths: number): string {
  return `${unitFormatter.format(tenThousandths / 10_000).replace(/[  ]/g, ' ')} €`
}

/** Prix unitaire d'un lot, prêt à afficher : 199 c pour 6 → « 0,3317 € ». */
export function unitCostLabel(totalCents: Cents, quantity: number): string {
  return formatUnitCost(unitCostTenThousandths(totalCents, quantity))
}

/** Valeur CSV du prix unitaire : « 0,3317 » (4 décimales fixes, virgule). */
export function csvUnitCost(tenThousandths: number): string {
  const sign = tenThousandths < 0 ? '-' : ''
  const abs = Math.abs(tenThousandths)
  return `${sign}${Math.floor(abs / 10_000)},${String(abs % 10_000).padStart(4, '0')}`
}

export const isActivePurchase = (p: Pick<Purchase, 'cancelled_at'>) => p.cancelled_at === null

/** Total dépensé (achats annulés exclus). */
export function totalSpent(purchases: readonly Purchase[]): Cents {
  return sumCents(purchases.filter(isActivePurchase).map((p) => p.total_ttc_cents))
}

/** Achats payés sur une période (date d'achat incluse, achats annulés exclus). */
export function purchasesTotal(
  purchases: readonly Pick<Purchase, 'purchase_date' | 'total_ttc_cents' | 'cancelled_at'>[],
  from: string,
  to: string,
): Cents {
  return sumCents(
    purchases.filter((p) => isActivePurchase(p) && p.purchase_date >= from && p.purchase_date <= to).map((p) => p.total_ttc_cents),
  )
}

/** Tri d'affichage : plus récent d'abord (date d'achat, puis heure de saisie). */
export function sortPurchases(purchases: readonly Purchase[]): Purchase[] {
  return [...purchases].sort(
    (a, b) => b.purchase_date.localeCompare(a.purchase_date) || b.created_at.localeCompare(a.created_at),
  )
}

export type ProductCost = {
  key: string
  name: string
  purchaseCount: number
  totalQuantity: number
  totalCents: Cents
  /** Coût unitaire moyen pondéré (total ÷ quantité totale), en dix-millièmes d'euro. */
  averageUnit: number
  /** Coût unitaire du dernier achat, en dix-millièmes d'euro. */
  lastUnit: number
  lastDate: string
  lastSupplier: string | null
}

/**
 * Coût réel par article : regroupe les achats non annulés par nom (casse et accents ignorés),
 * avec le dernier prix unitaire payé et la moyenne pondérée par les quantités.
 */
export function costByProduct(purchases: readonly Purchase[]): ProductCost[] {
  const groups = new Map<string, Purchase[]>()
  for (const p of sortPurchases(purchases.filter(isActivePurchase))) {
    const key = normalizeText(p.product_name)
    groups.set(key, [...(groups.get(key) ?? []), p])
  }
  return [...groups.entries()]
    .map(([key, list]) => {
      const last = list[0]!
      const totalCents = sumCents(list.map((p) => p.total_ttc_cents))
      const totalQuantity = list.reduce((s, p) => s + p.quantity, 0)
      return {
        key,
        name: last.product_name.trim(),
        purchaseCount: list.length,
        totalQuantity,
        totalCents,
        averageUnit: unitCostTenThousandths(totalCents, totalQuantity),
        lastUnit: unitCostTenThousandths(last.total_ttc_cents, last.quantity),
        lastDate: last.purchase_date,
        lastSupplier: last.supplier,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
}

/** Noms déjà utilisés (suggestions de saisie), dans leur dernière écriture. */
export function knownProductNames(purchases: readonly Purchase[]): string[] {
  return costByProduct(purchases).map((c) => c.name)
}

export function knownSuppliers(purchases: readonly Purchase[]): string[] {
  const seen = new Map<string, string>()
  for (const p of sortPurchases(purchases)) {
    const s = p.supplier?.trim()
    if (s && !seen.has(normalizeText(s))) seen.set(normalizeText(s), s)
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'fr'))
}
