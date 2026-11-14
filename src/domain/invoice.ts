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
