import { describe, expect, it } from 'vitest'
import { creditNoteFor, formatSiret, invoiceLineLabel, invoicePdfFileName, invoiceTicketBlocks, isBusinessComplete, parseInvoice, siretError, type InvoiceLine } from './invoice'

const line = (o: Partial<InvoiceLine>): InvoiceLine => ({ name: 'Crispy', menu: false, quantity: 1, type: 'sale', child: false, total_cents: 650, ...o })

describe('ticket de facture', () => {
  it('libellés des lignes', () => {
    expect(invoiceLineLabel(line({ quantity: 2, menu: true }))).toBe('2× Crispy (menu)')
    expect(invoiceLineLabel(line({ name: 'Fromage', child: true }))).toBe('+ Fromage')
    expect(invoiceLineLabel(line({ name: 'Remise Fidélité', type: 'discount', quantity: 1 }))).toBe('Remise Fidélité')
    expect(invoiceLineLabel(line({ type: 'free' }))).toBe('Crispy – offert')
  })
  it('avoir lié', () => {
    const all = [{ credit_of: 'f1', number: 'A-2026-0001' }]
    expect(creditNoteFor({ id: 'f1' }, all)?.number).toBe('A-2026-0001')
    expect(creditNoteFor({ id: 'f2' }, all)).toBeNull()
  })
})

describe('entreprise', () => {
  it('SIRET', () => {
    expect(siretError('123 456 789 00011')).toBeNull()
    expect(siretError('1234')).toMatch(/14 chiffres/)
    expect(siretError('')).toMatch(/obligatoire/)
    expect(formatSiret('12345678900011')).toBe('123 456 789 00011')
  })
  it('mentions obligatoires', () => {
    expect(isBusinessComplete({ business_name: "O'81", legal_name: '', address: '1 rue', siret: '1' })).toBe(true)
    expect(isBusinessComplete({ business_name: "O'81", legal_name: '', address: ' ', siret: '1' })).toBe(false)
  })
  it('lecture tolérante', () => {
    const inv = parseInvoice({
      id: 'i', kind: 'invoice', number: 'F-2026-0001', issued_at: '', sale_date: '2026-11-14', order_id: null, order_number: null,
      credit_of: null, customer_name: 'A', customer_address: '', seller: null, lines: null, payments: [{ method: 'Carte', amount_cents: 650 }],
      total_cents: 650, vat_mention: null,
    })
    expect(inv.lines).toEqual([])
    expect(inv.seller.siret).toBe('')
    expect(inv.payments).toHaveLength(1)
  })
})

describe('ticket PDF', () => {
  const fmt = { euros: (c: number) => `${(c / 100).toFixed(2)} €`, date: (d: string) => d, dateTime: (d: string) => d, orderNumber: (n: string) => `#${n}` }
  const inv = parseInvoice({
    id: 'i', kind: 'credit_note', number: 'A-2026-0001', issued_at: 't', sale_date: '2026-11-14', order_id: null, order_number: '110042',
    credit_of: 'f', customer_name: 'Dupont', customer_address: '1 rue\n81000 Albi',
    seller: { business_name: "O'81", legal_name: 'X EI', address: 'A\nB', siret: '12345678900011', phone: '', footer: 'Merci' },
    lines: [line({ total_cents: -650 }), line({ name: 'Fromage', child: true, total_cents: -100 })],
    payments: [], total_cents: -750, vat_mention: 'TVA non applicable, art. 293 B du CGI',
  })
  const blocks = invoiceTicketBlocks(inv, fmt, 'F-2026-0001')

  it('reprend les mentions et les lignes dans l\'ordre du ticket', () => {
    expect(blocks[0]).toEqual({ kind: 'title', text: "O'81" })
    expect(blocks).toContainEqual({ kind: 'center', text: 'SIRET 123 456 789 00011' })
    expect(blocks).toContainEqual({ kind: 'center', text: 'AVOIR N° A-2026-0001', bold: true })
    expect(blocks).toContainEqual({ kind: 'center', text: 'Annule la facture n° F-2026-0001' })
    expect(blocks).toContainEqual({ kind: 'text', text: '81000 Albi' })
    expect(blocks).toContainEqual({ kind: 'pair', label: '+ Fromage', value: '-1.00 €', indent: true, muted: true })
    expect(blocks).toContainEqual({ kind: 'pair', label: 'TOTAL AVOIR', value: '-7.50 €', bold: true, large: true })
    expect(blocks.at(-1)).toEqual({ kind: 'center', text: 'Merci' })
  })
  it('nom de fichier', () => {
    expect(invoicePdfFileName({ number: 'F-2026-0001' })).toBe('F-2026-0001.pdf')
  })
})
