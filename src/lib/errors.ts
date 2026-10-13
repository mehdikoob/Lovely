/**
 * Vrai si l'erreur vient du réseau (hors ligne, serveur injoignable) et non d'un refus du serveur.
 * Une erreur réseau justifie de réessayer plus tard ; un refus (code SQL) non.
 */
export function isNetworkError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const { code, message, status } = error as { code?: unknown; message?: unknown; status?: unknown }
  if (typeof code === 'string' && code !== '') return false
  if (status === 0) return true
  return typeof message === 'string' && /fetch|network|load failed|timeout/i.test(message)
}

/**
 * Traduit une erreur Supabase/Postgres en message lisible.
 * Les triggers de la base lèvent déjà des messages en français (code P0001) : on les affiche tels quels.
 */
export function errorMessage(error: unknown): string {
  if (typeof error !== 'object' || error === null) return 'Une erreur est survenue. Réessaie.'
  const { code, message } = error as { code?: unknown; message?: unknown }

  switch (code) {
    case '23505':
      return 'Ce nom existe déjà.'
    case '23503':
      return 'Élément déjà utilisé dans des ventes : désactive-le plutôt que de le supprimer.'
    case '23514':
      return 'Valeur refusée par la base (montant ou donnée invalide).'
    case '42501':
      return "Action non autorisée pour ce compte."
    case 'P0001':
      return typeof message === 'string' ? message : 'Action refusée.'
  }
  if (typeof message === 'string' && /fetch|network/i.test(message)) {
    return 'Connexion impossible : vérifie ta connexion internet.'
  }
  return 'Une erreur est survenue. Réessaie.'
}
