/**
 * Factures au format ticket de restaurant. La facture est un instantané figé par la base
 * (create_invoice) : ici, uniquement la lecture de cet instantané et les règles d'affichage.
 */
import type { Cents } from './money'

export type InvoiceKind = 'invoice' | 'credit_note'

export type InvoiceLine = {
  name: string
  menu: boolean
  quantity: number
  type: 'sale' | 'free' | 'promo' | 'cancellation' | 'discount'
  /** Supplément rattaché à la ligne précédente. */
  child: boolean
  total_cents: Cents
}

export type InvoiceSeller = {
  business_name: string
  legal_name: string
  address: string
  siret: string
  phone: string
  footer: string
}

export type InvoicePayment = { method: string; amount_cents: Cents }

export type Invoice = {
  id: string
  kind: InvoiceKind
  number: string
  issued_at: string
  sale_date: string
  order_id: string | null
  order_number: string | null
  credit_of: string | null
  customer_name: string
  customer_address: string
  seller: InvoiceSeller
  lines: InvoiceLine[]
  payments: InvoicePayment[]
  total_cents: Cents
  vat_mention: string | null
}

export const INVOICE_KIND_LABELS: Record<InvoiceKind, string> = { invoice: 'Facture', credit_note: 'Avoir' }

const LINE_MENTIONS: Partial<Record<InvoiceLine['type'], string>> = {
  free: 'offert',
  promo: 'offre',
  cancellation: 'annulé',
}

/** Libellé d'une ligne sur le ticket (« 2× Crispy (menu) »). */
export function invoiceLineLabel(line: InvoiceLine): string {
  const qty = line.quantity > 1 && line.type !== 'discount' ? `${line.quantity}× ` : ''
  const menu = line.menu ? ' (menu)' : ''
  const mention = LINE_MENTIONS[line.type] ? ` – ${LINE_MENTIONS[line.type]}` : ''
  return `${line.child ? '+ ' : ''}${qty}${line.name}${menu}${mention}`
}

/** Facture déjà annulée par un avoir ? */
export function creditNoteFor(invoice: Pick<Invoice, 'id'>, all: readonly Pick<Invoice, 'credit_of' | 'number'>[]) {
  return all.find((i) => i.credit_of === invoice.id) ?? null
}

/** Garde les chiffres du SIRET (espaces tolérés à la saisie). */
export function normalizeSiret(input: string): string {
  return input.replace(/\D/g, '')
}

export function siretError(input: string): string | null {
  const digits = normalizeSiret(input)
  if (digits === '') return 'SIRET obligatoire pour faire des factures.'
  return digits.length === 14 ? null : 'Le SIRET contient 14 chiffres.'
}

/** « 123 456 789 00011 » */
export function formatSiret(siret: string): string {
  const d = normalizeSiret(siret)
  return d.length === 14 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}` : siret
}

export type BusinessInfo = Pick<
  InvoiceSeller,
  'business_name' | 'legal_name' | 'address' | 'siret' | 'phone' | 'footer'
>

/** Mentions obligatoires présentes (même règle que create_invoice). */
export function isBusinessComplete(b: Pick<BusinessInfo, 'business_name' | 'legal_name' | 'address' | 'siret'>): boolean {
  return (b.legal_name + b.business_name).trim() !== '' && b.address.trim() !== '' && b.siret.trim() !== ''
}

/** Lecture tolérante de l'instantané JSON stocké en base. */
export function parseInvoice(row: {
  id: string
  kind: InvoiceKind
  number: string
  issued_at: string
  sale_date: string
  order_id: string | null
  order_number: string | null
  credit_of: string | null
  customer_name: string
  customer_address: string
  seller: unknown
  lines: unknown
  payments: unknown
  total_cents: number
  vat_mention: string | null
}): Invoice {
  const seller = (row.seller ?? {}) as Partial<InvoiceSeller>
  return {
    ...row,
    seller: {
      business_name: seller.business_name ?? '',
      legal_name: seller.legal_name ?? '',
      address: seller.address ?? '',
      siret: seller.siret ?? '',
      phone: seller.phone ?? '',
      footer: seller.footer ?? '',
    },
    lines: Array.isArray(row.lines) ? (row.lines as InvoiceLine[]) : [],
    payments: Array.isArray(row.payments) ? (row.payments as InvoicePayment[]) : [],
  }
}

// Contenu du ticket pour le PDF ---------------------------------------------------------------

/** Bloc de ticket : texte centré, paire libellé / montant, séparateur pointillé. */
export type TicketBlock =
  | { kind: 'title'; text: string }
  | { kind: 'center'; text: string; bold?: boolean }
  | { kind: 'text'; text: string; bold?: boolean; indent?: boolean; muted?: boolean }
  | { kind: 'pair'; label: string; value: string; bold?: boolean; large?: boolean; indent?: boolean; muted?: boolean }
  | { kind: 'separator' }

/**
 * Ticket de facture, bloc par bloc, dans le même ordre que l'écran (`InvoiceTicket`).
 * Les montants et dates sont déjà formatés par l'appelant (`fmt`) pour garder ce module pur.
 */
export function invoiceTicketBlocks(
  invoice: Invoice,
  fmt: { euros: (c: Cents) => string; date: (isoDay: string) => string; dateTime: (iso: string) => string; orderNumber: (n: string) => string },
  creditOf?: string | null,
): TicketBlock[] {
  const s = invoice.seller
  const isCredit = invoice.kind === 'credit_note'
  const lines = (text: string) => text.split('\n').map((t) => t.trim()).filter(Boolean)
  const blocks: TicketBlock[] = [{ kind: 'title', text: s.business_name || s.legal_name }]
  if (s.legal_name && s.business_name) blocks.push({ kind: 'center', text: s.legal_name })
  for (const l of lines(s.address)) blocks.push({ kind: 'center', text: l })
  if (s.phone) blocks.push({ kind: 'center', text: `Tél. ${s.phone}` })
  blocks.push({ kind: 'center', text: `SIRET ${formatSiret(s.siret)}` })

  blocks.push({ kind: 'separator' })
  blocks.push({ kind: 'center', text: `${INVOICE_KIND_LABELS[invoice.kind].toUpperCase()} N° ${invoice.number}`, bold: true })
  if (isCredit && creditOf) blocks.push({ kind: 'center', text: `Annule la facture n° ${creditOf}` })
  blocks.push({ kind: 'pair', label: 'Émise le', value: fmt.dateTime(invoice.issued_at) })
  blocks.push({ kind: 'pair', label: 'Vente du', value: fmt.date(invoice.sale_date) })
  if (invoice.order_number) blocks.push({ kind: 'pair', label: 'Commande', value: fmt.orderNumber(invoice.order_number) })

  blocks.push({ kind: 'separator' })
  blocks.push({ kind: 'text', text: 'Client', bold: true })
  blocks.push({ kind: 'text', text: invoice.customer_name })
  for (const l of lines(invoice.customer_address)) blocks.push({ kind: 'text', text: l })

  blocks.push({ kind: 'separator' })
  for (const l of invoice.lines) {
    blocks.push({ kind: 'pair', label: invoiceLineLabel(l), value: fmt.euros(l.total_cents), indent: l.child, muted: l.child })
  }

  blocks.push({ kind: 'separator' })
  blocks.push({ kind: 'pair', label: isCredit ? 'TOTAL AVOIR' : 'TOTAL', value: fmt.euros(invoice.total_cents), bold: true, large: true })
  for (const p of invoice.payments) blocks.push({ kind: 'pair', label: `Payé : ${p.method}`, value: fmt.euros(p.amount_cents) })
  if (invoice.vat_mention) blocks.push({ kind: 'center', text: invoice.vat_mention })

  if (s.footer) {
    blocks.push({ kind: 'separator' })
    blocks.push({ kind: 'center', text: s.footer })
  }
  return blocks
}

/** Nom du fichier PDF : « F-2026-0001.pdf ». */
export function invoicePdfFileName(invoice: Pick<Invoice, 'number'>): string {
  return `${invoice.number.replace(/[^\w-]/g, '_')}.pdf`
}
