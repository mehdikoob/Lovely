import { parseInvoice, type BusinessInfo, type Invoice } from '@/domain/invoice'
import { fetchAll, unwrap } from './result'
import { supabase } from './supabase'

/** Toutes les factures et avoirs, du plus récent au plus ancien. */
export async function fetchInvoices(): Promise<Invoice[]> {
  const rows = await fetchAll((a, b) =>
    supabase.from('invoices').select('*').order('issued_at', { ascending: false }).range(a, b),
  )
  return rows.map(parseInvoice)
}

/** Factures et avoirs d'une commande (le plus récent d'abord). */
export async function fetchOrderInvoices(orderId: string): Promise<Invoice[]> {
  const rows = unwrap(await supabase.from('invoices').select('*').eq('order_id', orderId).order('issued_at', { ascending: false }))
  return rows.map(parseInvoice)
}

export async function createInvoice(orderId: string, customerName: string, customerAddress: string): Promise<Invoice> {
  return parseInvoice(
    unwrap(
      await supabase.rpc('create_invoice', {
        p_order_id: orderId,
        p_customer_name: customerName,
        p_customer_address: customerAddress,
      }),
    ),
  )
}

export async function createCreditNote(invoiceId: string): Promise<Invoice> {
  return parseInvoice(unwrap(await supabase.rpc('create_credit_note', { p_invoice_id: invoiceId })))
}

/** Identité de l'entreprise imprimée sur les factures (ligne unique de settings). */
export async function fetchBusinessInfo(): Promise<BusinessInfo> {
  const s = unwrap(
    await supabase
      .from('settings')
      .select('business_name, legal_name, business_address, siret, business_phone, invoice_footer')
      .single(),
  )
  return {
    business_name: s.business_name,
    legal_name: s.legal_name,
    address: s.business_address,
    siret: s.siret,
    phone: s.business_phone,
    footer: s.invoice_footer,
  }
}

export async function updateBusinessInfo(b: BusinessInfo): Promise<void> {
  unwrap(
    await supabase
      .from('settings')
      .update({
        business_name: b.business_name,
        legal_name: b.legal_name,
        business_address: b.address,
        siret: b.siret,
        business_phone: b.phone,
        invoice_footer: b.footer,
      })
      .eq('id', true),
  )
}
