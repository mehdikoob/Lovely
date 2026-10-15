import { useEffect, useState } from 'react'
import { useRouteError } from 'react-router'
import { Button } from '@/components/ui'
import { isStaleBundleError, reloadForNewVersion } from '@/lib/staleBundle'

/**
 * Écran d'erreur des routes (remplace la page technique de React Router).
 * Nouvelle version en ligne → rechargement automatique ; sinon message et bouton « Recharger ».
 */
export function RouteError() {
  const error = useRouteError()
  const stale = isStaleBundleError(error)
  const [reloading, setReloading] = useState(false)

  useEffect(() => {
    if (stale) setReloading(reloadForNewVersion())
  }, [stale])

  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-16 text-center">
      <h1 className="text-3xl">{stale ? 'Nouvelle version disponible' : 'Un problème est survenu'}</h1>
      <p className="text-muted">
        {reloading
          ? 'Mise à jour en cours…'
          : stale
            ? "L'application a été mise à jour. Recharge la page pour continuer."
            : 'La page n’a pas pu s’afficher. Recharge-la ; tes saisies en attente sont conservées.'}
      </p>
      {!reloading && (
        <Button className="w-full" onClick={() => window.location.reload()}>
          Recharger
        </Button>
      )}
    </div>
  )
}
