/**
 * Contenu des exports comptables (spec §12). Chaque export est un tableau CSV construit
 * à partir de montants déjà calculés et stockés : aucun recalcul de prix ni de TVA ici,
 * seulement des sommes et le rapprochement (via reconciliation.ts).
 */
import { formatTime } from '@/lib/dates'
import { csvAmount, csvBool, csvDate, csvRate, type CsvCell, type CsvTable } from './csv'
import { CHANNEL_LABELS, LINE_TYPE_LABELS, SERVICE_MODE_LABELS, type Channel, type LineType, type ServiceMode } from './order'
import { csvUnitCost, unitCostTenThousandths, type Purchase } from './purchases'
import { reconcile, type ClosingCounts, type PaymentKind, type ReconciliationSettings } from './reconciliation'

export const FRANCHISE_MENTION = 'TVA non applicable, art. 293 B du CGI'

const ORDER_STATUS: Record<string, string> = { in_progress: 'En cours', served: 'Servie', cancelled: 'Annulée' }
const DAY_STATUS: Record<string, string> = { draft: 'Brouillon', validated: 'Validée', locked: 'Verrouillée' }
const PAYMENT_KIND: Record<PaymentKind, string> = {
  cash: 'Espèces',
  card: 'Carte',
  meal_voucher: 'Ticket restaurant',
  platform: 'Plateforme',
  other: 'Autre',
}
const PAYOUT_STATUS: Record<string, string> = { pending: 'En attente', received: 'Reçu', discrepancy: 'Écart' }

type N = number | null
const n = (v: N | undefined) => Number(v ?? 0)

// 1. Ventes détaillées -------------------------------------------------------------------------

export type ExportLine = {
  id: string
  parent_line_id: string | null
  line_type: LineType
  product_name: string
  variant_name: string | null
  quantity: number
  is_menu: boolean
  unit_price_cents: number
  menu_supplement_cents: number
  vat_rate_bp: number
  total_ttc_cents: number
  total_ht_cents: number
  total_vat_cents: number
  catalog_value_cents: number
}

export type ExportOrder = {
  id: string
  service_date: string
  created_at: string
  entry_mode: 'order' | 'batch'
  service_mode: ServiceMode
  channel: Channel
  status: string
  note: string | null
  lines: ExportLine[]
}

export function salesDetailExport(orders: readonly ExportOrder[]): CsvTable {
  const sorted = [...orders].sort(
    (a, b) => a.service_date.localeCompare(b.service_date) || a.created_at.localeCompare(b.created_at),
  )
  const rows: CsvCell[][] = []
  let currentDate = ''
  let seq = 0
  for (const o of sorted) {
    if (o.service_date !== currentDate) {
      currentDate = o.service_date
      seq = 0
    }
    const number = o.entry_mode === 'batch' ? 'Lot' : String(++seq)
    const names = new Map(o.lines.map((l) => [l.id, l.product_name]))
    const lines = [...o.lines.filter((l) => !l.parent_line_id), ...o.lines.filter((l) => l.parent_line_id)]
    for (const l of lines) {
      rows.push([
        csvDate(o.service_date),
        number,
        o.entry_mode === 'batch' ? '' : formatTime(o.created_at),
        CHANNEL_LABELS[o.channel],
        SERVICE_MODE_LABELS[o.service_mode],
        o.entry_mode === 'batch' ? 'Lot' : 'Commande',
        ORDER_STATUS[o.status] ?? o.status,
        LINE_TYPE_LABELS[l.line_type],
        l.product_name,
        l.variant_name ?? '',
        l.parent_line_id ? (names.get(l.parent_line_id) ?? '') : '',
        csvBool(l.is_menu),
        l.quantity,
        csvAmount(l.unit_price_cents),
        csvAmount(l.is_menu ? l.menu_supplement_cents : 0),
        csvAmount(o.status === 'cancelled' ? 0 : l.total_ht_cents),
        csvRate(l.vat_rate_bp),
        csvAmount(o.status === 'cancelled' ? 0 : l.total_vat_cents),
        csvAmount(o.status === 'cancelled' ? 0 : l.total_ttc_cents),
        csvAmount(l.catalog_value_cents),
        o.note ?? '',
      ])
    }
  }
  return {
    headers: [
      'Date',
      'N° commande',
      'Heure',
      'Canal',
      'Mode de vente',
      'Saisie',
      'Statut commande',
      'Type de ligne',
      'Produit',
      'Variante',
      'Supplément de',
      'Menu',
      'Quantité',
      'Prix unitaire',
      'Supplément menu',
      'Total HT',
      'Taux TVA (%)',
      'TVA',
      'Total TTC',
      'Valeur catalogue',
      'Note',
    ],
    rows,
  }
}

// 2. Synthèse journalière ------------------------------------------------------------------------

export type ExportDay = ClosingCounts & {
  service_date: string
  status: string
  closing_comment: string | null
}
export type ExportSummary = {
  service_date: string | null
  order_count: N
  revenue_ttc_cents: N
  sale_adjustments_cents: N
  free_value_cents: N
  discount_cents: N
  cancelled_value_cents: N
}
export type ExportVat = { service_date: string | null; vat_rate_bp: N; revenue_ttc_cents: N; revenue_ht_cents: N; vat_cents: N }
export type ExportPayment = {
  service_date: string | null
  payment_method_name: string | null
  payment_method_kind: PaymentKind | null
  paid_cents: N
  adjustment_cents: N
  total_cents: N
}

export function dailySummaryExport(input: {
  days: readonly ExportDay[]
  summaries: readonly ExportSummary[]
  vat: readonly ExportVat[]
  payments: readonly ExportPayment[]
  /** Moyens de paiement en colonnes, dans l'ordre d'affichage. */
  methodNames: readonly string[]
  settings: ReconciliationSettings
}): CsvTable {
  // Colonnes : moyens connus + moyens présents dans les données (ex. moyen désactivé depuis).
  const methods = [...input.methodNames]
  for (const p of input.payments) {
    if (p.payment_method_name && !methods.includes(p.payment_method_name)) methods.push(p.payment_method_name)
  }

  const rows = [...input.days]
    .sort((a, b) => a.service_date.localeCompare(b.service_date))
    .map((day) => {
      const date = day.service_date
      const s = input.summaries.find((x) => x.service_date === date)
      const vat = input.vat.filter((v) => v.service_date === date)
      const pays = input.payments.filter((p) => p.service_date === date)
      const revenue = n(s?.revenue_ttc_cents) + n(s?.sale_adjustments_cents)
      const recon = reconcile(
        revenue,
        pays.map((p) => ({ kind: p.payment_method_kind ?? 'other', total_cents: n(p.total_cents) })),
        day,
        input.settings,
      )
      const diff = (key: string) => recon.lines.find((l) => l.key === key)?.diff ?? null
      return [
        csvDate(date),
        DAY_STATUS[day.status] ?? day.status,
        n(s?.order_count),
        csvAmount(revenue),
        csvAmount(vat.reduce((t, v) => t + n(v.revenue_ht_cents), 0)),
        csvAmount(vat.reduce((t, v) => t + n(v.vat_cents), 0)),
        csvAmount(n(s?.sale_adjustments_cents)),
        csvAmount(n(s?.free_value_cents)),
        csvAmount(n(s?.discount_cents)),
        csvAmount(n(s?.cancelled_value_cents)),
        ...methods.map((m) =>
          csvAmount(pays.filter((p) => p.payment_method_name === m).reduce((t, p) => t + n(p.total_cents), 0)),
        ),
        csvAmount(recon.unallocated_cents),
        csvAmount(day.cash_float_start_cents),
        csvAmount(day.cash_counted_cents),
        csvAmount(day.cash_float_end_cents),
        csvAmount(day.card_terminal_cents),
        csvAmount(day.meal_voucher_cents),
        csvAmount(day.z_ticket_cents),
        csvAmount(diff('cash')),
        csvAmount(diff('card')),
        csvAmount(diff('meal_voucher')),
        day.closing_comment ?? '',
      ]
    })

  return {
    headers: [
      'Date',
      'Statut',
      'Commandes',
      'CA TTC',
      'CA HT',
      'TVA',
      'dont ajustements',
      'Offerts (valeur)',
      'Remises',
      'Annulations (valeur)',
      ...methods.map((m) => `Encaissé ${m}`),
      'Non réparti',
      'Fond de caisse début',
      'Espèces comptées',
      'Fond de caisse fin',
      'Total TPE',
      'Tickets restaurant',
      'Ticket Z',
      'Écart espèces',
      'Écart CB',
      'Écart tickets',
      'Commentaire',
    ],
    rows,
  }
}

// 3. TVA par taux ------------------------------------------------------------------------------

export function vatExport(vat: readonly ExportVat[], franchise: boolean): CsvTable {
  const sorted = [...vat]
    .filter((v) => v.service_date)
    .sort((a, b) => a.service_date!.localeCompare(b.service_date!) || n(a.vat_rate_bp) - n(b.vat_rate_bp))

  const totals = new Map<number, { ht: number; vat: number; ttc: number }>()
  for (const v of sorted) {
    const t = totals.get(n(v.vat_rate_bp)) ?? { ht: 0, vat: 0, ttc: 0 }
    t.ht += n(v.revenue_ht_cents)
    t.vat += n(v.vat_cents)
    t.ttc += n(v.revenue_ttc_cents)
    totals.set(n(v.vat_rate_bp), t)
  }

  const rows: CsvCell[][] = sorted.map((v) => [
    csvDate(v.service_date),
    csvRate(n(v.vat_rate_bp)),
    csvAmount(n(v.revenue_ht_cents)),
    csvAmount(n(v.vat_cents)),
    csvAmount(n(v.revenue_ttc_cents)),
  ])
  for (const [rate, t] of [...totals.entries()].sort((a, b) => a[0] - b[0])) {
    rows.push([`Total période`, csvRate(rate), csvAmount(t.ht), csvAmount(t.vat), csvAmount(t.ttc)])
  }
  if (franchise) rows.push([FRANCHISE_MENTION])

  return { headers: ['Date', 'Taux TVA (%)', 'Base HT', 'TVA', 'Total TTC'], rows }
}

// 4. Paiements ---------------------------------------------------------------------------------

export function paymentsExport(payments: readonly ExportPayment[]): CsvTable {
  const rows = [...payments]
    .filter((p) => p.service_date)
    .sort((a, b) => a.service_date!.localeCompare(b.service_date!) || (a.payment_method_name ?? '').localeCompare(b.payment_method_name ?? '', 'fr'))
    .map((p) => [
      csvDate(p.service_date),
      p.payment_method_name ?? '',
      PAYMENT_KIND[p.payment_method_kind ?? 'other'],
      csvAmount(n(p.paid_cents)),
      csvAmount(n(p.adjustment_cents)),
      csvAmount(n(p.total_cents)),
    ])
  return { headers: ['Date', 'Moyen de paiement', 'Type', 'Montant saisi', 'Ajustements', 'Total'], rows }
}

// 5. Ajustements --------------------------------------------------------------------------------

export type ExportAdjustment = {
  service_date: string
  created_at: string
  kind: 'sale' | 'payment'
  amount_cents: number
  amount_ht_cents: number | null
  amount_vat_cents: number | null
  vat_rate_bp: number
  payment_method_name: string | null
  reason: string
  author_name: string | null
}

export function adjustmentsExport(adjustments: readonly ExportAdjustment[]): CsvTable {
  const rows = [...adjustments]
    .sort((a, b) => a.service_date.localeCompare(b.service_date) || a.created_at.localeCompare(b.created_at))
    .map((a) => [
      csvDate(a.service_date),
      `${csvDate(a.created_at)} ${formatTime(a.created_at)}`,
      a.kind === 'sale' ? 'Correction de CA' : 'Correction de paiement',
      a.payment_method_name ?? '',
      csvAmount(a.amount_ht_cents),
      a.kind === 'sale' ? csvRate(a.vat_rate_bp) : '',
      csvAmount(a.amount_vat_cents),
      csvAmount(a.amount_cents),
      a.reason,
      a.author_name ?? '',
    ])
  return {
    headers: ['Journée', 'Saisi le', 'Type', 'Moyen de paiement', 'Montant HT', 'Taux TVA (%)', 'TVA', 'Montant TTC', 'Motif', 'Auteur'],
    rows,
  }
}

// Franchise de TVA ---------------------------------------------------------------------------------

type FranchiseLayout = { drop: string[]; rename: Record<string, string>; mention: boolean }

/** Colonnes inutiles en franchise (HT = TTC, TVA = 0) : retirées, et le TTC devient « Montant » / « CA ». */
const FRANCHISE_LAYOUTS = {
  ventes: { drop: ['Total HT', 'Taux TVA (%)', 'TVA'], rename: { 'Total TTC': 'Montant' }, mention: false },
  synthese: { drop: ['CA HT', 'TVA'], rename: { 'CA TTC': 'CA' }, mention: true },
  ajustements: { drop: ['Montant HT', 'Taux TVA (%)', 'TVA'], rename: { 'Montant TTC': 'Montant' }, mention: false },
} satisfies Record<string, FranchiseLayout>

export type FranchiseExport = keyof typeof FRANCHISE_LAYOUTS

/**
 * Variante d'un export pour une entreprise en franchise en base de TVA :
 * mêmes données, sans les colonnes de TVA ; la synthèse porte la mention légale en dernière ligne.
 */
export function franchiseVariant(kind: FranchiseExport, table: CsvTable): CsvTable {
  const layout: FranchiseLayout = FRANCHISE_LAYOUTS[kind]
  const keep = table.headers.flatMap((h, i) => (layout.drop.includes(h) ? [] : [i]))
  const rows = table.rows.map((r) => keep.map((i) => r[i]))
  if (layout.mention) rows.push([FRANCHISE_MENTION])
  return { headers: keep.map((i) => layout.rename[table.headers[i]!] ?? table.headers[i]!), rows }
}

// 6. Versements des plateformes ----------------------------------------------------------------------

export type ExportPayout = {
  platform_name: string
  period_start: string
  period_end: string
  expected_cents: number
  received_cents: number | null
  received_on: string | null
  status: string
  note: string | null
}

export function payoutsExport(payouts: readonly ExportPayout[]): CsvTable {
  const rows = [...payouts]
    .sort((a, b) => a.period_start.localeCompare(b.period_start) || a.platform_name.localeCompare(b.platform_name, 'fr'))
    .map((p) => [
      p.platform_name,
      csvDate(p.period_start),
      csvDate(p.period_end),
      csvAmount(p.expected_cents),
      csvAmount(p.received_cents),
      csvDate(p.received_on),
      csvAmount(p.received_cents === null ? null : p.received_cents - p.expected_cents),
      PAYOUT_STATUS[p.status] ?? p.status,
      p.note ?? '',
    ])
  return {
    headers: ['Plateforme', 'Période du', 'Période au', 'Montant attendu', 'Montant reçu', 'Reçu le', 'Écart', 'Statut', 'Note'],
    rows,
  }
}

// 7. Achats de marchandises -------------------------------------------------------------------------

/** Achats de la période, annulés compris (signalés), avec le prix unitaire calculé. */
export function purchasesExport(purchases: readonly Purchase[]): CsvTable {
  const rows = [...purchases]
    .sort((a, b) => a.purchase_date.localeCompare(b.purchase_date) || a.created_at.localeCompare(b.created_at))
    .map((p) => [
      csvDate(p.purchase_date),
      p.product_name,
      p.supplier ?? '',
      csvAmount(p.total_ttc_cents),
      p.quantity,
      csvUnitCost(unitCostTenThousandths(p.total_ttc_cents, p.quantity)),
      p.cancelled_at ? 'Annulé' : '',
      p.note ?? '',
    ])
  return {
    headers: ['Date', 'Produit', 'Fournisseur', 'Prix TTC du lot', 'Quantité', 'Prix unitaire TTC', 'Statut', 'Note'],
    rows,
  }
}
