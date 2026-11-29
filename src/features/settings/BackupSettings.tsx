import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Field } from '@/components/ui'
import { formatEuros } from '@/domain/money'
import { errorMessage } from '@/lib/errors'
import { fetchBackupEmail, sendBackupNow, updateBackupEmail } from '@/services/backup.service'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const KEY = ['backup-email'] as const

/** Sauvegarde mensuelle : le 5 de chaque mois, Excel des commandes du mois précédent envoyé par e-mail. */
export function BackupSettings() {
  const queryClient = useQueryClient()
  const current = useQuery({ queryKey: KEY, queryFn: fetchBackupEmail })
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | undefined>()
  const save = useMutation({ mutationFn: updateBackupEmail, onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }) })
  const send = useMutation({ mutationFn: () => sendBackupNow() })

  useEffect(() => {
    if (current.data !== undefined) setEmail(current.data)
  }, [current.data])

  function submit() {
    const value = email.trim()
    if (value && !EMAIL.test(value)) return setError('Adresse e-mail invalide.')
    setError(undefined)
    save.mutate(value)
  }

  const saved = (current.data ?? '').trim()

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-2xl">Sauvegarde mensuelle</h2>
        <p className="text-sm text-muted">
          Le <strong className="text-text">5 de chaque mois</strong>, un fichier Excel des commandes des <strong className="text-text">12 derniers mois</strong>{' '}
          (récap, un onglet par mois, produits, journées, montants et paiements) est envoyé automatiquement à cette adresse. Il est recalculé à
          chaque envoi : une commande saisie en retard apparaît dans le fichier suivant. Le dernier fichier reçu remplace les précédents.
        </p>
      </div>
      {current.isError && <Alert tone="danger">{errorMessage(current.error)}</Alert>}
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Adresse de réception" type="email" value={email} error={error} onChange={(e) => setEmail(e.target.value)} />
        <Button variant="secondary" disabled={save.isPending || current.data === undefined} onClick={submit}>
          Enregistrer
        </Button>
      </div>
      {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
      {save.isSuccess && <Alert tone="success">Adresse enregistrée.</Alert>}
      {!saved && current.isSuccess && <Alert tone="danger">Aucune adresse : la sauvegarde mensuelle n'est pas envoyée.</Alert>}

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Button variant="ghost" disabled={!saved || send.isPending} onClick={() => send.mutate()}>
          {send.isPending ? 'Envoi…' : 'Envoyer maintenant'}
        </Button>
        <span className="text-sm text-muted">Pour vérifier que tout fonctionne.</span>
      </div>
      {send.isError && <Alert tone="danger">{errorMessage(send.error)}</Alert>}
      {send.data && (
        <Alert tone="success">
          Sauvegarde envoyée à {send.data.sent_to} : 12 derniers mois, dont {send.data.orders} commande(s) et{' '}
          {formatEuros(send.data.total_cents)} le mois dernier.
        </Alert>
      )}
    </Card>
  )
}
