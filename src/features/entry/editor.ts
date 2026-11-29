/**
 * État de l'éditeur de commande (fonctions pures, sans React).
 * Les montants sont calculés par src/domain ; ce module ne fait qu'assembler les lignes
 * à partir du catalogue (instantané du nom, du prix et du taux au moment de la saisie).
 */
import {
  computeLines,
  discountFromPercent,
  LOYALTY_DISCOUNT_BP,
  percentDiscountBp,
  percentDiscountName,
  resolvePayments,
  summarizeOrder,
  type Channel,
  type DraftLine,
  type LineType,
  type OrderPayload,
  type OrderStatus,
  type PaymentChoice,
  type ServiceMode,
} from '@/domain/order'
import type { DayOrder } from '@/domain/sync'
import { resolveVatRate, type VatRegime } from '@/domain/vat'
import type { Category, Offer, Product, ProductVariant } from '@/services/catalog.service'

export type PricingContext = {
  regime: VatRegime
  productsById: ReadonlyMap<string, Product>
  categoriesById: ReadonlyMap<string, Category>
  vatRatesById: ReadonlyMap<string, number>
}

export type EditorState = {
  orderId: string
  isExisting: boolean
  service_mode: ServiceMode
  channel: Channel
  status: OrderStatus
  note: string
  lines: DraftLine[]
  payment: PaymentChoice
}

export function emptyEditor(newId: () => string, defaultPaymentMethodId: string | null): EditorState {
  return {
    orderId: newId(),
    isExisting: false,
    service_mode: 'takeaway',
    channel: 'direct',
    status: 'served',
    note: '',
    lines: [],
    payment: { kind: 'single', payment_method_id: defaultPaymentMethodId },
  }
}

// Prix ----------------------------------------------------------------------------------

type Pricing = { unit_price_cents: number; menu_supplement_cents: number; vat_rate_bp: number | null }

/** Prix boutique (identique sur tous les canaux) et taux de TVA selon le mode de vente. */
function priceProduct(ctx: PricingContext, product: Product, mode: ServiceMode): Pricing {
  return {
    unit_price_cents: product.price_cents,
    menu_supplement_cents: product.menu_supplement_cents ?? 0,
    vat_rate_bp: resolveVatRate(
      ctx.regime,
      mode,
      product,
      ctx.categoriesById.get(product.category_id) ?? null,
      ctx.vatRatesById,
    ),
  }
}

/** Recalcule prix et taux des lignes produits (changement de mode de vente). */
function repriceLines(lines: readonly DraftLine[], ctx: PricingContext, mode: ServiceMode): DraftLine[] {
  return lines.map((line) => {
    if (line.line_type === 'discount' || line.offer_id || !line.product_id) return line
    const product = ctx.productsById.get(line.product_id)
    if (!product) return line
    const p = priceProduct(ctx, product, mode)
    return {
      ...line,
      unit_price_cents: p.unit_price_cents,
      menu_supplement_cents: p.menu_supplement_cents,
      vat_rate_bp: p.vat_rate_bp ?? -1,
    }
  })
}

// Lignes ---------------------------------------------------------------------------------

function isSimpleLine(line: DraftLine, productId: string, lines: readonly DraftLine[]): boolean {
  return (
    line.product_id === productId &&
    line.parent_line_id === null &&
    line.line_type === 'sale' &&
    line.variant_id === null &&
    !line.is_menu &&
    !lines.some((l) => l.parent_line_id === line.id)
  )
}

/** Ajoute un produit ; un second appui sur le même produit simple incrémente sa quantité. */
export function addProduct(state: EditorState, product: Product, ctx: PricingContext, newId: () => string): EditorState {
  const existing = state.lines.find((l) => isSimpleLine(l, product.id, state.lines))
  if (existing) return setQuantity(state, existing.id, existing.quantity + 1)

  const p = priceProduct(ctx, product, state.service_mode)
  const line: DraftLine = {
    id: newId(),
    parent_line_id: null,
    line_type: 'sale',
    product_id: product.id,
    variant_id: null,
    variant_name: null,
    offer_id: null,
    product_name: product.name,
    quantity: 1,
    is_menu: false,
    unit_price_cents: p.unit_price_cents,
    menu_supplement_cents: p.menu_supplement_cents,
    vat_rate_bp: p.vat_rate_bp ?? -1,
  }
  return { ...state, lines: [...state.lines, line] }
}

/** Ajoute une offre temporaire (ligne « offre promo » au prix de l'offre). */
export function addOffer(state: EditorState, offer: Offer, ctx: PricingContext, newId: () => string): EditorState {
  const line: DraftLine = {
    id: newId(),
    parent_line_id: null,
    line_type: 'promo',
    product_id: null,
    variant_id: null,
    variant_name: null,
    offer_id: offer.id,
    product_name: offer.name,
    quantity: 1,
    is_menu: false,
    unit_price_cents: offer.price_cents,
    menu_supplement_cents: 0,
    vat_rate_bp: resolveVatRate(ctx.regime, state.service_mode, offer, null, ctx.vatRatesById) ?? -1,
  }
  return { ...state, lines: [...state.lines, line] }
}

/** Ajoute un supplément payant rattaché à une ligne principale. */
export function addSupplement(
  state: EditorState,
  parentLineId: string,
  supplement: Product,
  ctx: PricingContext,
  newId: () => string,
): EditorState {
  const parent = state.lines.find((l) => l.id === parentLineId && l.parent_line_id === null)
  if (!parent) return state
  const p = priceProduct(ctx, supplement, state.service_mode)
  const line: DraftLine = {
    id: newId(),
    parent_line_id: parentLineId,
    line_type: parent.line_type === 'free' || parent.line_type === 'cancellation' ? parent.line_type : 'sale',
    product_id: supplement.id,
    variant_id: null,
    variant_name: null,
    offer_id: null,
    product_name: supplement.name,
    quantity: 1,
    is_menu: false,
    unit_price_cents: p.unit_price_cents,
    menu_supplement_cents: 0,
    vat_rate_bp: p.vat_rate_bp ?? -1,
  }
  // Insère le supplément juste après sa ligne principale et ses suppléments existants.
  const lastIndex = state.lines.reduce(
    (idx, l, i) => (l.id === parentLineId || l.parent_line_id === parentLineId ? i : idx),
    -1,
  )
  const lines = [...state.lines]
  lines.splice(lastIndex + 1, 0, line)
  return { ...state, lines }
}

/** Ajoute une remise (montant en centimes ou pourcentage en points de base des ventes). */
export function addDiscount(
  state: EditorState,
  discount: { kind: 'amount'; cents: number } | { kind: 'percent'; bp: number },
  newId: () => string,
): EditorState {
  const base = summarizeOrder(state.lines.filter((l) => l.line_type !== 'discount')).sales_cents
  const cents = discount.kind === 'amount' ? Math.min(discount.cents, base) : discountFromPercent(base, discount.bp)
  if (cents <= 0) return state
  const refRate = state.lines.find((l) => l.line_type === 'sale')?.vat_rate_bp ?? 0
  const line: DraftLine = {
    id: newId(),
    parent_line_id: null,
    line_type: 'discount',
    product_id: null,
    variant_id: null,
    variant_name: null,
    offer_id: null,
    product_name: discount.kind === 'percent' ? `Remise ${discount.bp / 100} %` : 'Remise',
    quantity: 1,
    is_menu: false,
    unit_price_cents: cents,
    menu_supplement_cents: 0,
    vat_rate_bp: refRate,
  }
  return { ...state, lines: [...state.lines, line] }
}

/** Ligne de remise en pourcentage (5 %, 10 % ou taux libre), recalculée à chaque modification. */
const isPercentDiscount = (l: DraftLine) => l.line_type === 'discount' && percentDiscountBp(l.product_name) !== null

/** Taux de la remise en pourcentage appliquée, ou null. */
export function percentDiscountOf(state: EditorState): number | null {
  const line = state.lines.find(isPercentDiscount)
  return line ? percentDiscountBp(line.product_name) : null
}

export const hasLoyaltyDiscount = (state: EditorState) => percentDiscountOf(state) === LOYALTY_DISCOUNT_BP

/**
 * Applique une remise en pourcentage de la commande (une seule à la fois : elle remplace la
 * précédente). Rien si la commande n'a pas de vente.
 */
export function applyPercentDiscount(state: EditorState, bp: number, newId: () => string): EditorState {
  const without = { ...state, lines: state.lines.filter((l) => !isPercentDiscount(l)) }
  const added = addDiscount(without, { kind: 'percent', bp }, newId)
  if (added === without) return without
  return {
    ...added,
    lines: added.lines.map((l, i) => (i === added.lines.length - 1 ? { ...l, product_name: percentDiscountName(bp) } : l)),
  }
}

/** Bouton « Remise Fidélité » : ajoute la remise de 5 %, ou la retire si elle y est déjà. */
export function toggleLoyaltyDiscount(state: EditorState, newId: () => string): EditorState {
  if (hasLoyaltyDiscount(state)) return { ...state, lines: state.lines.filter((l) => !isPercentDiscount(l)) }
  return applyPercentDiscount(state, LOYALTY_DISCOUNT_BP, newId)
}

/**
 * Garde la remise en pourcentage égale à son taux appliqué aux ventes après chaque modification
 * (produit ajouté, quantité, menu…). Retirée si la commande ne contient plus de vente.
 */
export function refreshPercentDiscount(state: EditorState): EditorState {
  if (!state.lines.some(isPercentDiscount)) return state
  const base = summarizeOrder(state.lines.filter((l) => l.line_type !== 'discount')).sales_cents
  const cents = (l: DraftLine) => discountFromPercent(base, percentDiscountBp(l.product_name)!)
  if (base <= 0) return { ...state, lines: state.lines.filter((l) => !isPercentDiscount(l)) }
  if (state.lines.every((l) => !isPercentDiscount(l) || l.unit_price_cents === cents(l))) return state
  return { ...state, lines: state.lines.map((l) => (isPercentDiscount(l) ? { ...l, unit_price_cents: cents(l) } : l)) }
}

/** Ancien nom, gardé pour les appels existants. */
export const refreshLoyaltyDiscount = refreshPercentDiscount

export function setQuantity(state: EditorState, lineId: string, quantity: number): EditorState {
  if (quantity <= 0) return removeLine(state, lineId)
  return { ...state, lines: state.lines.map((l) => (l.id === lineId ? { ...l, quantity: Math.min(quantity, 999) } : l)) }
}

/** Supprime une ligne et ses suppléments. */
export function removeLine(state: EditorState, lineId: string): EditorState {
  return { ...state, lines: state.lines.filter((l) => l.id !== lineId && l.parent_line_id !== lineId) }
}

export function toggleMenu(state: EditorState, lineId: string): EditorState {
  return {
    ...state,
    lines: state.lines.map((l) => (l.id === lineId && l.menu_supplement_cents > 0 ? { ...l, is_menu: !l.is_menu } : l)),
  }
}

export function setVariant(state: EditorState, lineId: string, variant: ProductVariant | null): EditorState {
  return {
    ...state,
    lines: state.lines.map((l) =>
      l.id === lineId ? { ...l, variant_id: variant?.id ?? null, variant_name: variant?.name ?? null } : l,
    ),
  }
}

/** Change le type d'une ligne produit (vente, offert, annulation) ; ses suppléments suivent. */
export function setLineType(state: EditorState, lineId: string, type: Extract<LineType, 'sale' | 'free' | 'cancellation'>): EditorState {
  return {
    ...state,
    lines: state.lines.map((l) =>
      (l.id === lineId || l.parent_line_id === lineId) && l.line_type !== 'promo' && l.line_type !== 'discount'
        ? { ...l, line_type: type }
        : l,
    ),
  }
}

export function setServiceMode(state: EditorState, mode: ServiceMode, ctx: PricingContext): EditorState {
  return { ...state, service_mode: mode, lines: repriceLines(state.lines, ctx, mode) }
}

// Enregistrement --------------------------------------------------------------------------

export type BuildResult = { ok: true; payload: OrderPayload } | { ok: false; error: string }

export function buildPayload(state: EditorState, newId: () => string): BuildResult {
  if (state.lines.length === 0) return { ok: false, error: 'La commande est vide.' }
  const missingVat = state.lines.find((l) => l.vat_rate_bp < 0)
  if (missingVat) {
    return { ok: false, error: `Taux de TVA non défini pour « ${missingVat.product_name} » : à paramétrer.` }
  }

  const lines = computeLines(state.lines)
  const { total_cents } = summarizeOrder(state.lines, state.status)
  if (total_cents < 0) return { ok: false, error: 'Le total ne peut pas être négatif.' }

  const payments = resolvePayments(total_cents, state.status, state.payment, newId)
  if (!payments.ok) return payments

  return {
    ok: true,
    payload: {
      order: {
        id: state.orderId,
        entry_mode: 'order',
        service_mode: state.service_mode,
        channel: state.channel,
        status: state.status,
        note: state.note.trim() || null,
      },
      lines,
      payments: payments.payments,
    },
  }
}

// Saisie par lot ----------------------------------------------------------------------------

/** Quantités d'un lot : par produit, vendues seules et en menu. */
export type BatchQuantities = Record<string, { single: number; menu: number }>

export function batchFromOrder(order: DayOrder | undefined): BatchQuantities {
  const out: BatchQuantities = {}
  for (const l of order?.lines ?? []) {
    if (!l.product_id || l.line_type !== 'sale') continue
    const q = (out[l.product_id] ??= { single: 0, menu: 0 })
    if (l.is_menu) q.menu += l.quantity
    else q.single += l.quantity
  }
  return out
}

/**
 * Lot = une commande « batch » par canal et par journée : quantités totales vendues par produit.
 * Pas de paiement par lot : la répartition des paiements se fait à la clôture.
 */
export function buildBatchPayload(
  orderId: string,
  channel: Channel,
  quantities: BatchQuantities,
  ctx: PricingContext,
  newId: () => string,
): BuildResult {
  const mode: ServiceMode = 'takeaway'
  const lines: DraftLine[] = []

  for (const [productId, q] of Object.entries(quantities)) {
    const product = ctx.productsById.get(productId)
    if (!product) continue
    const p = priceProduct(ctx, product, mode)
    for (const [isMenu, quantity] of [
      [false, q.single],
      [true, q.menu],
    ] as const) {
      if (quantity <= 0) continue
      lines.push({
        id: newId(),
        parent_line_id: null,
        line_type: 'sale',
        product_id: product.id,
        variant_id: null,
        variant_name: null,
        offer_id: null,
        product_name: product.name,
        quantity,
        is_menu: isMenu && p.menu_supplement_cents > 0,
        unit_price_cents: p.unit_price_cents,
        menu_supplement_cents: p.menu_supplement_cents,
        vat_rate_bp: p.vat_rate_bp ?? -1,
      })
    }
  }

  if (lines.length === 0) return { ok: false, error: 'Le lot est vide.' }
  const missingVat = lines.find((l) => l.vat_rate_bp < 0)
  if (missingVat) return { ok: false, error: `Taux de TVA non défini pour « ${missingVat.product_name} » : à paramétrer.` }

  return {
    ok: true,
    payload: {
      order: { id: orderId, entry_mode: 'batch', service_mode: mode, channel, status: 'served', note: null },
      lines: computeLines(lines),
      payments: [],
    },
  }
}

/** Reprend une commande existante pour la modifier. */
export function editorFromOrder(order: DayOrder): EditorState {
  const lines: DraftLine[] = order.lines.map((l) => ({
    id: l.id,
    parent_line_id: l.parent_line_id,
    line_type: l.line_type,
    product_id: l.product_id,
    variant_id: l.variant_id,
    variant_name: l.variant_name,
    offer_id: l.offer_id,
    product_name: l.product_name,
    quantity: l.quantity,
    is_menu: l.is_menu,
    unit_price_cents: l.unit_price_cents,
    menu_supplement_cents: l.menu_supplement_cents,
    vat_rate_bp: l.vat_rate_bp,
  }))
  const payment: PaymentChoice =
    order.payments.length > 1
      ? { kind: 'split', payments: order.payments.map((p) => ({ ...p })) }
      : { kind: 'single', payment_method_id: order.payments[0]?.payment_method_id ?? null }

  return {
    orderId: order.order.id,
    isExisting: true,
    service_mode: order.order.service_mode,
    channel: order.order.channel,
    status: order.order.status,
    note: order.order.note ?? '',
    lines,
    payment,
  }
}

/** Duplique une commande : nouveaux identifiants, mêmes lignes et même paiement. */
export function duplicateOrder(order: DayOrder, newId: () => string): EditorState {
  const base = editorFromOrder(order)
  const idMap = new Map(base.lines.map((l) => [l.id, newId()]))
  return {
    ...base,
    orderId: newId(),
    isExisting: false,
    status: 'served',
    lines: base.lines.map((l) => ({
      ...l,
      id: idMap.get(l.id)!,
      parent_line_id: l.parent_line_id ? (idMap.get(l.parent_line_id) ?? null) : null,
    })),
    payment:
      base.payment.kind === 'split'
        ? { kind: 'split', payments: base.payment.payments.map((p) => ({ ...p, id: newId() })) }
        : base.payment,
  }
}
