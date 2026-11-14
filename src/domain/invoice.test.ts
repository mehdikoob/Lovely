import { describe, expect, it } from 'vitest'
import { creditNoteFor, formatSiret, invoiceLineLabel, isBusinessComplete, parseInvoice, siretError, type InvoiceLine } from './invoice'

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
