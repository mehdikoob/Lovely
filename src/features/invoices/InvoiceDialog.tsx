import { useState } from 'react'
import { Link } from 'react-router'
import { ROUTES } from '@/app/routes'
import { Alert, Button, Dialog, Field, TextAreaField } from '@/components/ui'
import { creditNoteFor, isBusinessComplete } from '@/domain/invoice'
import { errorMessage } from '@/lib/errors'
import { InvoiceTicket, PdfTicketButton, PrintTicketButton } from './InvoiceTicket'
import { useBusinessInfo, useCreateInvoice, useOrderInvoices } from './useInvoices'

/** Facture d'une commande : création (nom du client) puis ticket imprimable. */
export function InvoiceDialog({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const invoices = useOrderInvoices(orderId)
  const business = useBusinessInfo()
  const create = useCreateInvoice()
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [nameError, setNameError] = useState<string | undefined>()

  const all = invoices.data ?? []
  const current = create.data ?? all.find((i) => i.kind === 'invoice' && !creditNoteFor(i, all)) ?? null

  function submit() {
    if (!name.trim()) return setNameError('Nom du client obligatoire.')
    setNameError(undefined)
    create.mutate({ orderId, customerName: name.trim(), customerAddress: address.trim() })
  }

  return (
    <Dialog
      open
      title={current ? `Facture ${current.number}` : 'Faire une facture'}
      onClose={onClose}
      footer={
        current ? (
          <>
            <Button variant="ghost" className="flex-1" onClick={onClose}>
              Fermer
            </Button>
            <PrintTicketButton invoice={current} />
            <PdfTicketButton invoice={current} />
          </>
        ) : (
          <>
            <Button variant="secondary" className="flex-1" onClick={onClose}>
              Annuler
            </Button>
            <Button className="flex-1" disabled={create.isPending || !business.data || !isBusinessComplete(business.data)} onClick={submit}>
              {create.isPending ? 'Création…' : 'Créer la facture'}
            </Button>
          </>
        )
      }
    >
      {invoices.isPending || business.isPending ? (
        <p className="text-muted">Chargement…</p>
      ) : current ? (
        <div className="space-y-3">
          {!create.data && <Alert tone="success">Cette commande a déjà sa facture : tu peux la réimprimer.</Alert>}
          <div className="rounded-card border border-border">
            <InvoiceTicket invoice={current} />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {business.data && !isBusinessComplete(business.data) && (
            <Alert tone="danger">
              Renseigne d'abord ton entreprise (nom, adresse, SIRET) dans{' '}
              <Link to={ROUTES.settings} className="underline underline-offset-4">
                Paramètres
              </Link>
              : ces mentions sont obligatoires sur une facture.
            </Alert>
          )}
          <Field
            label="Nom du client"
            autoFocus
            value={name}
            maxLength={120}
            error={nameError}
            onChange={(e) => setName(e.target.value)}
          />
          <TextAreaField
            label="Adresse du client (obligatoire pour une entreprise)"
            value={address}
            maxLength={300}
            onChange={(e) => setAddress(e.target.value)}
          />
          <p className="text-sm text-muted">
            La facture reprend les produits, le total et le paiement de la commande. Une fois créée, elle ne se modifie plus : en cas
            d'erreur, on l'annule par un avoir (page Factures).
          </p>
          {(create.isError || invoices.isError || business.isError) && (
            <Alert tone="danger">{errorMessage(create.error ?? invoices.error ?? business.error)}</Alert>
          )}
        </div>
      )}
    </Dialog>
  )
}
