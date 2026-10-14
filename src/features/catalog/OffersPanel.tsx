import { useState } from 'react'
import { Alert, Amount, Badge, Button, Card } from '@/components/ui'
import { OFFER_STATUS_LABELS, offerStatus, type OfferStatus } from '@/domain/catalog'
import { formatDate, todayIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import type { Offer } from '@/services/catalog.service'
import { OfferDialog } from './OfferDialog'
import { useOffers } from './useCatalog'

const STATUS_TONE: Record<OfferStatus, 'success' | 'accent' | 'neutral'> = {
  running: 'success',
  upcoming: 'accent',
  inactive: 'neutral',
  expired: 'neutral',
}

export function OffersPanel() {
  const { data, isPending, isError, error } = useOffers()
  const [editing, setEditing] = useState<Offer | 'new' | null>(null)
  const today = todayIso()

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="md" onClick={() => setEditing('new')}>
          + Offre
        </Button>
      </div>

      {isPending && <p className="text-muted">Chargement…</p>}
      {isError && <Alert tone="danger">{errorMessage(error)}</Alert>}
      {data?.length === 0 && <p className="text-muted">Aucune offre.</p>}

      <div className="grid gap-3 sm:grid-cols-2">
        {data?.map((offer) => {
          const status = offerStatus(offer, today)
          return (
            <button key={offer.id} type="button" onClick={() => setEditing(offer)} className="text-left">
              <Card className="h-full space-y-2 hover:bg-card-hover">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-display text-xl uppercase">{offer.name}</span>
                  <Amount cents={offer.price_cents} className="text-xl" />
                </div>
                {offer.condition && <p className="text-sm text-muted">{offer.condition}</p>}
                {offer.description && <p className="text-sm">{offer.description}</p>}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Badge tone={STATUS_TONE[status]}>{OFFER_STATUS_LABELS[status]}</Badge>
                  <span className="text-sm text-muted tabular">
                    du {formatDate(offer.starts_on)} au {formatDate(offer.ends_on)}
                  </span>
                </div>
              </Card>
            </button>
          )
        })}
      </div>

      {editing && <OfferDialog offer={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
