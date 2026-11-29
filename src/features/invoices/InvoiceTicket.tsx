import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, cn } from '@/components/ui'
import {
  INVOICE_KIND_LABELS,
  formatSiret,
  invoiceLineLabel,
  invoicePdfFileName,
  invoiceTicketBlocks,
  type Invoice,
} from '@/domain/invoice'
import { formatEuros } from '@/domain/money'
import { formatOrderNumber } from '@/domain/order'
import { formatDate, formatDateTime } from '@/lib/dates'
import { downloadBlob } from '@/lib/download'
import { ticketPdf } from '@/lib/ticketPdf'

/** Facture au format ticket de restaurant (environ 8 cm de large). */
export function InvoiceTicket({ invoice, creditOf, className }: { invoice: Invoice; creditOf?: string | null; className?: string }) {
  const s = invoice.seller
  const isCredit = invoice.kind === 'credit_note'
  return (
    <article className={cn('mx-auto w-full max-w-[80mm] bg-bg p-4 text-[13px] leading-snug text-text', className)}>
      <header className="space-y-0.5 text-center">
        <p className="font-display text-2xl uppercase">{s.business_name || s.legal_name}</p>
        {s.legal_name && s.business_name && <p>{s.legal_name}</p>}
        <p className="whitespace-pre-line">{s.address}</p>
        {s.phone && <p>Tél. {s.phone}</p>}
        <p>SIRET {formatSiret(s.siret)}</p>
      </header>

      <Separator />
      <p className="text-center font-display text-lg uppercase">
        {INVOICE_KIND_LABELS[invoice.kind]} n° {invoice.number}
      </p>
      {isCredit && creditOf && <p className="text-center">Annule la facture n° {creditOf}</p>}
      <dl className="mt-1 space-y-0.5">
        <Row label="Émise le" value={formatDateTime(invoice.issued_at)} />
        <Row label="Vente du" value={formatDate(invoice.sale_date)} />
        {invoice.order_number && <Row label="Commande" value={formatOrderNumber(invoice.order_number)} />}
      </dl>

      <Separator />
      <p className="font-semibold">Client</p>
      <p>{invoice.customer_name}</p>
      {invoice.customer_address && <p className="whitespace-pre-line">{invoice.customer_address}</p>}

      <Separator />
      <ul className="space-y-0.5">
        {invoice.lines.map((l, i) => (
          <li key={i} className={cn('flex justify-between gap-3', l.child && 'pl-3 text-muted')}>
            <span>{invoiceLineLabel(l)}</span>
            <span className="tabular whitespace-nowrap">{formatEuros(l.total_cents)}</span>
          </li>
        ))}
      </ul>

      <Separator />
      <p className="flex justify-between gap-3 text-base font-bold">
        <span>{isCredit ? 'TOTAL AVOIR' : 'TOTAL'}</span>
        <span className="tabular">{formatEuros(invoice.total_cents)}</span>
      </p>
      {invoice.payments.length > 0 && (
        <dl className="mt-1 space-y-0.5">
          {invoice.payments.map((p, i) => (
            <Row key={i} label={`Payé : ${p.method}`} value={formatEuros(p.amount_cents)} />
          ))}
        </dl>
      )}
      {invoice.vat_mention && <p className="mt-2 text-center text-xs">{invoice.vat_mention}</p>}

      {s.footer && (
        <>
          <Separator />
          <p className="text-center">{s.footer}</p>
        </>
      )}
    </article>
  )
}

function Separator() {
  return <hr className="my-2 border-0 border-t border-dashed border-text/40" />
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{label}</dt>
      <dd className="tabular text-right">{value}</dd>
    </div>
  )
}

/**
 * Bouton « Imprimer » : copie le ticket dans une zone hors de l'application, réservée à l'impression,
 * et règle le papier sur 80 mm de large (imprimante ticket ou PDF étroit).
 */
export function PrintTicketButton({ invoice, creditOf }: { invoice: Invoice; creditOf?: string | null }) {
  const [printing, setPrinting] = useState(false)

  useEffect(() => {
    if (!printing) return
    const style = document.createElement('style')
    style.textContent = '@page { size: 80mm auto; margin: 3mm; }'
    document.head.appendChild(style)
    document.body.classList.add('printing-ticket')
    const done = () => setPrinting(false)
    window.addEventListener('afterprint', done)
    const timer = window.setTimeout(() => window.print(), 50)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('afterprint', done)
      document.body.classList.remove('printing-ticket')
      style.remove()
    }
  }, [printing])

  return (
    <>
      <Button variant="secondary" size="md" className="whitespace-nowrap" onClick={() => setPrinting(true)}>
        Imprimer
      </Button>
      {printing &&
        createPortal(
          <div className="print-ticket-area">
            <InvoiceTicket invoice={invoice} creditOf={creditOf} className="max-w-none p-0" />
          </div>,
          document.body,
        )}
    </>
  )
}

/** PDF de la facture (format ticket) : fichier « F-AAAA-NNNN.pdf ». */
async function invoicePdfFile(invoice: Invoice, creditOf?: string | null): Promise<File> {
  const blocks = invoiceTicketBlocks(
    invoice,
    { euros: formatEuros, date: formatDate, dateTime: formatDateTime, orderNumber: formatOrderNumber },
    creditOf,
  )
  const blob = await ticketPdf(blocks, `${INVOICE_KIND_LABELS[invoice.kind]} ${invoice.number}`)
  return new File([blob], invoicePdfFileName(invoice), { type: 'application/pdf' })
}

/** Le navigateur sait-il partager un fichier (téléphone, tablette) ? */
function canShareFiles(): boolean {
  try {
    const probe = new File([''], 'test.pdf', { type: 'application/pdf' })
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] })
  } catch {
    return false
  }
}

/**
 * Bouton PDF : sur téléphone ou tablette, ouvre le partage (WhatsApp, e-mail, Enregistrer dans Fichiers…) ;
 * sinon, télécharge le fichier.
 */
export function PdfTicketButton({ invoice, creditOf }: { invoice: Invoice; creditOf?: string | null }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const share = canShareFiles()

  async function run() {
    setBusy(true)
    setError(false)
    try {
      const file = await invoicePdfFile(invoice, creditOf)
      if (share) {
        try {
          await navigator.share({ files: [file], title: file.name })
        } catch (e) {
          // Partage annulé par l'utilisateur : rien à faire. Autre refus : on télécharge.
          if ((e as { name?: string })?.name !== 'AbortError') downloadBlob(file.name, file)
        }
      } else {
        downloadBlob(file.name, file)
      }
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button variant="secondary" size="md" className="whitespace-nowrap" disabled={busy} onClick={() => void run()} title={error ? 'Création du PDF impossible, réessaie.' : undefined}>
      {busy ? 'PDF…' : error ? 'Réessayer' : share ? 'Envoyer PDF' : 'PDF'}
    </Button>
  )
}
