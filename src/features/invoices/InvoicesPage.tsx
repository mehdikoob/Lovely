import { useMemo, useState } from 'react'
import { Alert, Amount, Badge, Button, Card, Dialog, Field } from '@/components/ui'
import { INVOICE_KIND_LABELS, creditNoteFor, type Invoice } from '@/domain/invoice'
import { formatDate } from '@/lib/dates'
import { matchesSearch } from '@/lib/text'
import { errorMessage } from '@/lib/errors'
import { InvoiceTicket, PdfTicketButton, PrintTicketButton } from './InvoiceTicket'
import { useCreateCreditNote, useInvoices } from './useInvoices'

/** Factures et avoirs : recherche, réimpression, annulation par avoir. */
export function InvoicesPage() {
  const invoices = useInvoices()
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)

  const all = useMemo(() => invoices.data ?? [], [invoices.data])
  const filtered = useMemo(() => {
    return all.filter((i) => matchesSearch(`${i.number} ${i.customer_name} ${i.order_number ?? ''}`, search))
  }, [all, search])
  const open = all.find((i) => i.id === openId) ?? null

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-4xl">Factures</h1>
        <p className="text-muted">Une facture se crée depuis une commande (Saisie → liste des commandes → « Facture »).</p>
      </div>

      <Card className="space-y-4">
        <Field label="Rechercher (numéro, client, commande)" value={search} onChange={(e) => setSearch(e.target.value)} />
        {invoices.isError && <Alert tone="danger">{errorMessage(invoices.error)}</Alert>}
        {!invoices.data ? (
          !invoices.isError && <p className="text-muted">Chargement…</p>
        ) : filtered.length === 0 ? (
          <p className="text-muted">{all.length === 0 ? 'Aucune facture pour le moment.' : 'Aucun résultat.'}</p>
        ) : (
          <ul className="divide-y divide-border rounded-card border border-border">
            {filtered.map((i) => (
              <li key={i.id}>
                <button type="button" className="flex min-h-touch w-full items-center justify-between gap-3 p-3 text-left hover:bg-bg" onClick={() => setOpenId(i.id)}>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 font-medium">
                      {i.number}
                      {i.kind === 'credit_note' ? <Badge tone="accent">Avoir</Badge> : creditNoteFor(i, all) && <Badge>Annulée</Badge>}
                    </span>
                    <span className="block truncate text-sm text-muted">
                      {i.customer_name} · {formatDate(i.issued_at.slice(0, 10))}
                    </span>
                  </span>
                  <Amount cents={i.total_cents} className="text-lg" muted={i.kind === 'credit_note'} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {open && <InvoiceDetail invoice={open} all={all} onClose={() => setOpenId(null)} />}
    </div>
  )
}

function InvoiceDetail({ invoice, all, onClose }: { invoice: Invoice; all: Invoice[]; onClose: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const credit = useCreateCreditNote()
  const creditNote = invoice.kind === 'invoice' ? creditNoteFor(invoice, all) : null
  const original = invoice.credit_of ? (all.find((i) => i.id === invoice.credit_of)?.number ?? null) : null

  return (
    <Dialog
      open
      title={`${INVOICE_KIND_LABELS[invoice.kind]} ${invoice.number}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" className="flex-1" onClick={onClose}>
            Fermer
          </Button>
          <PrintTicketButton invoice={invoice} creditOf={original} />
          <PdfTicketButton invoice={invoice} creditOf={original} />
        </>
      }
    >
      <div className="space-y-3">
        {creditNote && <Alert tone="danger">Facture annulée par l'avoir {creditNote.number}.</Alert>}
        <div className="rounded-card border border-border">
          <InvoiceTicket invoice={invoice} creditOf={original} />
        </div>
        {invoice.kind === 'invoice' && !creditNote && !confirm && (
          <Button variant="ghost" onClick={() => setConfirm(true)}>
            Annuler par un avoir
          </Button>
        )}
        {confirm && (
          <div className="space-y-3 rounded-card border border-primary/50 p-3">
            <p className="text-sm">
              Créer un avoir qui annule la facture <strong>{invoice.number}</strong> ({invoice.customer_name}) ? La facture reste
              enregistrée ; tu pourras ensuite refaire une facture correcte depuis la commande.
            </p>
            <span className="flex gap-2">
              <Button size="md" disabled={credit.isPending} onClick={() => credit.mutate(invoice.id, { onSuccess: () => setConfirm(false) })}>
                Créer l'avoir
              </Button>
              <Button variant="ghost" size="md" onClick={() => setConfirm(false)}>
                Annuler
              </Button>
            </span>
          </div>
        )}
        {credit.isError && <Alert tone="danger">{errorMessage(credit.error)}</Alert>}
      </div>
    </Dialog>
  )
}
