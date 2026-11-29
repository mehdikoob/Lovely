/**
 * Sauvegarde mensuelle des commandes (12 derniers mois) : contenu des feuilles Excel (fonctions pures, sans Deno ni
 * Supabase). Utilisé par la fonction serveur `monthly-export` et testé par Vitest
 * (src/domain/monthlyExport.test.ts). Aucun recalcul de prix : uniquement les montants stockés.
 */

export type ExportDay = { id: string; service_date: string; status: string }
export type ExportOrder = {
  id: string
  sales_day_id: string
  entry_mode: 'order' | 'batch'
  service_mode: string
  status: string
  order_number: string | null
  created_at: string
  note: string | null
}
export type ExportLine = {
  order_id: string
  parent_line_id: string | null
  line_type: string
  product_name: string
  variant_name: string | null
  is_menu: boolean
  quantity: number
  total_ttc_cents: number
  created_at: string
}
export type ExportPayment = { sales_day_id: string; order_id: string | null; method: string; amount_cents: number }

export type Cell = string | number | null
export type Sheet = { name: string; rows: Cell[][]; moneyColumns: number[] }

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const SERVICE_MODES: Record<string, string> = { takeaway: 'À emporter', delivery: 'Livraison', dine_in: 'Sur place' }
const STATUSES: Record<string, string> = { served: 'Servie', cancelled: 'Annulée', in_progress: 'En cours' }
const LINE_TYPES: Record<string, string> = { sale: 'Vente', free: 'Offert', promo: 'Offre', cancellation: 'Annulation', discount: 'Remise' }

/** Date du jour à Paris, « AAAA-MM-JJ ». */
export function parisToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/** Mois précédant la date donnée : « AAAA-MM ». */
export function previousMonth(today: string): string {
  const y = Number(today.slice(0, 4))
  const m = Number(today.slice(5, 7))
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

/** Premier et dernier jour d'un mois « AAAA-MM ». */
export function monthRange(month: string): { first: string; last: string } {
  const y = Number(month.slice(0, 4))
  const m = Number(month.slice(5, 7))
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { first: `${month}-01`, last: `${month}-${String(lastDay).padStart(2, '0')}` }
}

/** « octobre 2026 » */
export function monthLabel(month: string): string {
  return `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`
}

const frDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const euros = (cents: number) => Math.round(cents) / 100
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

/** Les `count` mois se terminant par `endMonth` inclus, du plus ancien au plus récent. */
export function monthsEnding(endMonth: string, count: number): string[] {
  const out: string[] = []
  let y = Number(endMonth.slice(0, 4))
  let m = Number(endMonth.slice(5, 7))
  for (let i = 0; i < count; i++) {
    out.unshift(`${y}-${String(m).padStart(2, '0')}`)
    m -= 1
    if (m === 0) {
      m = 12
      y -= 1
    }
  }
  return out
}

/** Période couverte par la sauvegarde : les 12 mois se terminant par `endMonth`. */
export const BACKUP_MONTHS = 12
export function backupRange(endMonth: string): { first: string; last: string; months: string[] } {
  const months = monthsEnding(endMonth, BACKUP_MONTHS)
  return { first: monthRange(months[0]!).first, last: monthRange(endMonth).last, months }
}

const parisDateTime = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(new Date(iso))
    .replace(',', '')
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export type MonthTotals = { month: string; orderCount: number; totalCents: number }

export type BackupExport = {
  endMonth: string
  months: string[]
  /** Mois ayant au moins une journée saisie, du plus ancien au plus récent. */
  perMonth: MonthTotals[]
  /** Totaux sur toute la période (commandes servies, lots compris). */
  orderCount: number
  totalCents: number
  sheets: Sheet[]
}

/**
 * Sauvegarde cumulative (gérant, 29/11/2026) : les 12 derniers mois, recalculés à chaque envoi pour
 * rattraper les commandes saisies en retard. Onglets : Récap (un mois par ligne), un onglet par mois
 * (détail des commandes, date de saisie), Produits et Journées sur toute la période.
 */
export function buildBackupExport(
  endMonth: string,
  data: { days: ExportDay[]; orders: ExportOrder[]; lines: ExportLine[]; payments: ExportPayment[] },
): BackupExport {
  const { months } = backupRange(endMonth)
  const dayById = new Map(data.days.map((d) => [d.id, d]))
  const dateOf = (dayId: string) => dayById.get(dayId)?.service_date ?? ''
  const monthOf = (dayId: string) => dateOf(dayId).slice(0, 7)
  const orders = [...data.orders].sort(
    (a, b) => dateOf(a.sales_day_id).localeCompare(dateOf(b.sales_day_id)) || a.created_at.localeCompare(b.created_at),
  )
  const linesByOrder = new Map<string, ExportLine[]>()
  for (const l of data.lines) linesByOrder.set(l.order_id, [...(linesByOrder.get(l.order_id) ?? []), l])
  const methods = [...new Set(data.payments.map((p) => p.method))].sort((a, b) => a.localeCompare(b, 'fr'))
  const orderTotal = (o: ExportOrder) => sum((linesByOrder.get(o.id) ?? []).map((l) => l.total_ttc_cents))
  const paidBy = (rows: ExportPayment[], method: string) => sum(rows.filter((p) => p.method === method).map((p) => p.amount_cents))
  const served = orders.filter((o) => o.status !== 'cancelled')
  const counted = (list: ExportOrder[]) => list.filter((o) => o.entry_mode === 'order').length
  const number = (o: ExportOrder) => (o.entry_mode === 'batch' ? 'Lot' : o.order_number ? `#${o.order_number}` : '')
  const activeMonths = months.filter((m) => data.days.some((d) => d.service_date.startsWith(m)))
  const methodCols = (start: number) => methods.map((_, i) => start + i)

  // Récap : un mois par ligne
  const perMonth: MonthTotals[] = activeMonths.map((m) => {
    const list = served.filter((o) => monthOf(o.sales_day_id) === m)
    return { month: m, orderCount: counted(list), totalCents: sum(list.map(orderTotal)) }
  })
  const recapRows: Cell[][] = [['Mois', 'Commandes', 'Ventes (€)', ...methods.map((m) => `${m} (€)`)]]
  for (const t of perMonth) {
    const payments = data.payments.filter((p) => monthOf(p.sales_day_id) === t.month)
    recapRows.push([capitalize(monthLabel(t.month)), t.orderCount, euros(t.totalCents), ...methods.map((m) => euros(paidBy(payments, m)))])
  }
  const totalCents = sum(served.map(orderTotal))
  recapRows.push(['TOTAL', counted(served), euros(totalCents), ...methods.map((m) => euros(paidBy(data.payments, m)))])

  // Un onglet par mois : une ligne par commande
  const monthSheets: Sheet[] = activeMonths.map((m) => {
    const rows: Cell[][] = [
      ['Date', 'N°', 'Saisie le', 'Saisie', 'Mode', 'Statut', 'Détail', 'Total (€)', ...methods.map((x) => `${x} (€)`), 'Note'],
    ]
    for (const o of orders.filter((x) => monthOf(x.sales_day_id) === m)) {
      const lines = (linesByOrder.get(o.id) ?? []).filter((l) => !l.parent_line_id && l.line_type !== 'discount')
      const payments = data.payments.filter((p) => p.order_id === o.id)
      rows.push([
        frDate(dateOf(o.sales_day_id)),
        number(o),
        parisDateTime(o.created_at),
        o.entry_mode === 'batch' ? 'Lot' : 'Commande',
        SERVICE_MODES[o.service_mode] ?? o.service_mode,
        STATUSES[o.status] ?? o.status,
        lines
          .map((l) => `${l.quantity > 1 ? `${l.quantity}× ` : ''}${l.product_name}${l.variant_name ? ` – ${l.variant_name}` : ''}${l.is_menu ? ' (menu)' : ''}`)
          .join(', '),
        euros(orderTotal(o)),
        ...methods.map((x) => euros(paidBy(payments, x))),
        o.note ?? '',
      ])
    }
    return { name: capitalize(monthLabel(m)), rows, moneyColumns: [7, ...methodCols(8)] }
  })

  // Produits : une ligne par ligne de commande, toute la période
  const lineRows: Cell[][] = [['Date', 'N° commande', 'Produit', 'Variante', 'Menu', 'Type', 'Supplément', 'Quantité', 'Montant (€)']]
  for (const o of orders) {
    for (const l of [...(linesByOrder.get(o.id) ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
      lineRows.push([
        frDate(dateOf(o.sales_day_id)),
        number(o),
        l.product_name,
        l.variant_name ?? '',
        l.is_menu ? 'oui' : 'non',
        LINE_TYPES[l.line_type] ?? l.line_type,
        l.parent_line_id ? 'oui' : 'non',
        l.quantity,
        euros(l.total_ttc_cents),
      ])
    }
  }

  // Journées : ventes et encaissements par jour (lots compris)
  const dayRows: Cell[][] = [['Date', 'Commandes', 'Ventes (€)', ...methods.map((m) => `${m} (€)`)]]
  for (const d of [...data.days].sort((a, b) => a.service_date.localeCompare(b.service_date))) {
    const list = served.filter((o) => o.sales_day_id === d.id)
    const payments = data.payments.filter((p) => p.sales_day_id === d.id)
    dayRows.push([frDate(d.service_date), counted(list), euros(sum(list.map(orderTotal))), ...methods.map((m) => euros(paidBy(payments, m)))])
  }

  return {
    endMonth,
    months,
    perMonth,
    orderCount: counted(served),
    totalCents,
    sheets: [
      { name: 'Récap', rows: recapRows, moneyColumns: [2, ...methodCols(3)] },
      ...monthSheets,
      { name: 'Produits', rows: lineRows, moneyColumns: [8] },
      { name: 'Journées', rows: dayRows, moneyColumns: [2, ...methodCols(3)] },
    ],
  }
}
